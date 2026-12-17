// Strand fur on WebGPU. Every frame a compute pass grows the visible strands from the coat field:
// it finds each strand's triangle and root by hashing, skins the root with the animal's bones,
// drops what is off screen or behind the body, and appends a small record to a buffer whose
// length feeds an indirect draw. The draw turns records into camera-facing ribbons in the vertex
// stage, so no strand is ever stored between frames. One coat buffer serves every animal that
// shares a body; one indirect draw covers all of them.

import {
  StorageBufferAttribute, IndirectStorageBufferAttribute, Mesh, BufferGeometry, BufferAttribute, NodeMaterial, Group,
  Vector3, Vector4, Matrix4, Frustum, DoubleSide
} from 'three/webgpu'
import {
  Fn, If, Return, uint, int, float, vec3, vec4, storage, uniform, uniformArray, instanceIndex, vertexIndex, atomicAdd, atomicStore, atomicLoad,
  select, min, max, clamp, sqrt, sin, cos, normalize, cross, dot, mix, smoothstep, abs, floor, length, varying, cameraPosition, cameraViewMatrix, exp
} from 'three/tsl'
import { coatField, resolveCoat, skinFromGeometry } from './coat.js'
import { coatLod, TimeBudget } from './lod.js'
import { agoutiMean } from './strand.js'
import { ribbonGeometry, ribbonMaterial } from './ribbon.js'
import { TuftSet } from './fallback.js'

const REC = 6 // vec4s per strand record
const TAU = Math.PI * 2

// ---- integer hashes, the twins of hash.js -------------------------------------------------
const hash32 = Fn(([x0]) => {
  const x = uint(x0).toVar()
  x.assign(x.bitXor(x.shiftRight(16)))
  x.assign(x.mul(uint(0x7feb352d)))
  x.assign(x.bitXor(x.shiftRight(15)))
  x.assign(x.mul(uint(0x846ca68b)))
  x.assign(x.bitXor(x.shiftRight(16)))
  return x
})
const rnd = h => float(h.bitAnd(uint(0xffffff))).div(16777216)
const bitrev = Fn(([i, bits]) => {
  const x = uint(i).toVar()
  x.assign(x.shiftRight(1).bitAnd(uint(0x55555555)).bitOr(x.bitAnd(uint(0x55555555)).shiftLeft(1)))
  x.assign(x.shiftRight(2).bitAnd(uint(0x33333333)).bitOr(x.bitAnd(uint(0x33333333)).shiftLeft(2)))
  x.assign(x.shiftRight(4).bitAnd(uint(0x0f0f0f0f)).bitOr(x.bitAnd(uint(0x0f0f0f0f)).shiftLeft(4)))
  x.assign(x.shiftRight(8).bitAnd(uint(0x00ff00ff)).bitOr(x.bitAnd(uint(0x00ff00ff)).shiftLeft(8)))
  x.assign(x.shiftRight(16).bitOr(x.shiftLeft(16)))
  return select(bits.equal(uint(0)), uint(0), x.shiftRight(uint(32).sub(bits)))
})
const cellHash = (x, y, z, seed) => hash32(uint(x).mul(uint(73856093)).bitXor(uint(y).mul(uint(19349663))).bitXor(uint(z).mul(uint(83492791))).bitXor(seed))

/** One coat on the GPU: its field, buffers, kernels and the ribbon mesh that draws every animal wearing it. */
class CoatSet {
  constructor(system, coat, plan, key) {
    this.system = system; this.coat = coat; this.plan = plan; this.key = key
    this.joints = plan.joints.length
    this.instances = []
    const o = system.options, spec = coat.spec
    this.capacity = o.capacity
    this.maxEntries = o.maxInstances * coat.patches.length
    // static buffers: the coat field, triangles, root prefix and patches
    const P = coat.patches
    const patchData = new Uint32Array(P.length * 4)
    P.forEach((p, i) => { patchData.set([p.tri0, p.tri1, p.slot0, p.slots | (p.bits << 24)], i * 4) })
    this.buf = {
      vertex: new StorageBufferAttribute(coat.vertex, 4),
      skin: new StorageBufferAttribute(coat.skin, 4),
      tris: new StorageBufferAttribute(coat.triangles, 1),
      prefix: new StorageBufferAttribute(coat.prefix, 1),
      patch: new StorageBufferAttribute(patchData, 4),
      bones: new StorageBufferAttribute(new Float32Array(o.maxInstances * this.joints * 16), 4),
      inst: new StorageBufferAttribute(new Float32Array(o.maxInstances * 4), 4),
      entry: new StorageBufferAttribute(new Uint32Array(this.maxEntries * 4), 4),
      entryLod: new StorageBufferAttribute(new Float32Array(this.maxEntries * 4), 4),
      record: new StorageBufferAttribute(new Float32Array(this.capacity * REC * 4), 4),
      args: new IndirectStorageBufferAttribute(new Uint32Array([0, 0, 0, 0, 0]), 1)
    }
    const nv = coat.count, nt = coat.triangles.length / 3
    const S = {
      vertex: storage(this.buf.vertex, 'vec4', nv * 4).toReadOnly(),
      skin: storage(this.buf.skin, 'vec4', nv * 2).toReadOnly(),
      tris: storage(this.buf.tris, 'uint', nt * 3).toReadOnly(),
      prefix: storage(this.buf.prefix, 'uint', nt + 1).toReadOnly(),
      patch: storage(this.buf.patch, 'uvec4', P.length).toReadOnly(),
      bones: storage(this.buf.bones, 'vec4', o.maxInstances * this.joints * 4).toReadOnly(),
      inst: storage(this.buf.inst, 'vec4', o.maxInstances).toReadOnly(),
      entry: storage(this.buf.entry, 'uvec4', this.maxEntries).toReadOnly(),
      entryLod: storage(this.buf.entryLod, 'vec4', this.maxEntries).toReadOnly(),
      record: storage(this.buf.record, 'vec4', this.capacity * REC),
      args: storage(this.buf.args, 'uint', 5).toAtomic()
    }
    this.S = S
    this.u = {
      threads: uniform(0, 'uint'), entries: uniform(0, 'uint'), capacity: uniform(this.capacity, 'uint'), joints: uniform(this.joints, 'uint'),
      seed: uniform(spec.seed >>> 0, 'uint'), clump: uniform(spec.clump * spec.bodyLength), under: uniform(spec.under), underLength: uniform(spec.underLength),
      planes: uniformArray([0, 1, 2, 3, 4, 5].map(() => new Vector4()), 'vec4'),
      camera: uniform(new Vector3()), time: uniform(0), wind: uniform(new Vector3()), ribbonPoints: uniform(o.points)
    }
    this.kernels = this._kernels()
    this.mesh = this._mesh()
    this.drawn = 0
  }

  _kernels() {
    const { S, u, coat } = this, spec = coat.spec
    const reset = Fn(() => { atomicStore(S.args.element(1), uint(0)) })().compute(1)

    const cull = Fn(() => {
      const g = instanceIndex
      If(g.greaterThanEqual(u.threads), () => { Return() })
      // the work entry that owns this thread: the last with start <= g
      const lo = uint(0).toVar(), hi = u.entries.sub(1).toVar()
      for (let i = 0; i < 18; i++) {
        const mid = lo.add(hi).add(1).shiftRight(1)
        If(lo.lessThan(hi), () => { If(S.entry.element(mid).x.lessThanEqual(g), () => { lo.assign(mid) }).Else(() => { hi.assign(mid.sub(1)) }) })
      }
      const e = S.entry.element(lo), lod = S.entryLod.element(lo)
      const j = g.sub(e.x), inst = e.y, pt = S.patch.element(e.z)
      const slots = pt.w.bitAnd(uint(0xffffff)), bits = pt.w.shiftRight(24)
      const local = bitrev(j, bits)
      If(local.greaterThanEqual(slots), () => { Return() })
      // the last strands of a patch fade in by width, so the share changes without a pop
      const fade = clamp(lod.x.sub(float(j)), 0, 1)
      const slot = pt.z.add(local)
      // the triangle: last t in [tri0, tri1) with prefix[t] <= slot
      const tl = pt.x.toVar(), th = pt.y.sub(1).toVar()
      for (let i = 0; i < 16; i++) {
        const mid = tl.add(th).add(1).shiftRight(1)
        If(tl.lessThan(th), () => { If(S.prefix.element(mid).lessThanEqual(slot), () => { tl.assign(mid) }).Else(() => { th.assign(mid.sub(1)) }) })
      }
      const t = tl, k = slot.sub(S.prefix.element(t))
      const h = hash32(hash32(t.bitXor(u.seed)).add(k)).toVar()
      const a0 = rnd(h).toVar(), b0 = rnd(h.add(1)).toVar()
      If(a0.add(b0).greaterThan(1), () => { a0.assign(float(1).sub(a0)); b0.assign(float(1).sub(b0)) })
      const bary = [float(1).sub(a0).sub(b0), a0, b0]
      const vs = [0, 1, 2].map(q => S.tris.element(t.mul(3).add(q)))
      const ch = q => S.vertex.element(vs[0].mul(4).add(q)).mul(bary[0]).add(S.vertex.element(vs[1].mul(4).add(q)).mul(bary[1])).add(S.vertex.element(vs[2].mul(4).add(q)).mul(bary[2]))
      const c0 = ch(0).toVar(), c1 = ch(1).toVar(), c2 = ch(2).toVar(), c3 = ch(3).toVar()
      // skin: a blend of up to twelve bone matrices, weighted by bary times skin weight
      const m0 = vec4(0).toVar(), m1 = vec4(0).toVar(), m2 = vec4(0).toVar(), m3 = vec4(0).toVar()
      const base = inst.mul(u.joints)
      for (let q = 0; q < 3; q++) {
        const si = S.skin.element(vs[q].mul(2)), sw = S.skin.element(vs[q].mul(2).add(1)).mul(bary[q])
        for (const c of ['x', 'y', 'z', 'w']) {
          const b = base.add(uint(si[c])).mul(4), w = sw[c]
          m0.addAssign(S.bones.element(b).mul(w)); m1.addAssign(S.bones.element(b.add(1)).mul(w))
          m2.addAssign(S.bones.element(b.add(2)).mul(w)); m3.addAssign(S.bones.element(b.add(3)).mul(w))
        }
      }
      const xf = p => m0.xyz.mul(p.x).add(m1.xyz.mul(p.y)).add(m2.xyz.mul(p.z))
      const root = xf(c0.xyz).add(m3.xyz).toVar(), nrm = normalize(xf(c1.xyz)).toVar()
      const under = rnd(h.add(3)).lessThan(u.under), jit = rnd(h.add(4))
      const len = c0.w.mul(select(under, u.underLength.mul(jit.mul(0.5).add(0.75)), jit.mul(0.36).add(0.82))).toVar()
      If(len.lessThanEqual(1e-5), () => { Return() })
      // off screen or behind the body: gone
      const reach = len.mul(1.1)
      for (let i = 0; i < 6; i++) {
        const pl = u.planes.element(i)
        If(dot(pl.xyz, root).add(pl.w).lessThan(reach.negate()), () => { Return() })
      }
      const toCam = normalize(u.camera.sub(root)), facing = dot(nrm, toCam)
      If(facing.lessThan(-0.55), () => { Return() })
      // far away the strands thin out inside the outline and stay on it as fins
      const ws = float(e.w.bitAnd(uint(0xffff))).div(65535), wf = float(e.w.shiftRight(16)).div(65535)
      const sil = float(1).sub(smoothstep(0.12, 0.45, abs(facing)))
      const layer = ws.add(float(1).sub(ws).mul(sil).mul(wf)).toVar()
      If(layer.lessThan(0.02), () => { Return() })
      // the clump: nearest point of a jittered grid in bind space, the twin of clumpOf
      const hc = u.clump, f = c0.xyz.div(hc).sub(0.5), bc = floor(f), best = float(1e9).toVar(), cc = vec3(0).toVar(), cid = uint(0).toVar()
      for (let q = 0; q < 8; q++) {
        const ix = int(bc.x).add(q & 1), iy = int(bc.y).add((q >> 1) & 1), iz = int(bc.z).add((q >> 2) & 1)
        const hh = cellHash(ix, iy, iz, u.seed).toVar()
        const cp = vec3(float(ix).add(rnd(hh).mul(0.8)).add(0.1), float(iy).add(rnd(hh.add(1)).mul(0.8)).add(0.1), float(iz).add(rnd(hh.add(2)).mul(0.8)).add(0.1)).mul(hc)
        const dd = dot(cp.sub(c0.xyz), cp.sub(c0.xyz))
        If(dd.lessThan(best), () => { best.assign(dd); cc.assign(cp); cid.assign(hh) })
      }
      const bn = normalize(c1.xyz), off = cc.sub(c0.xyz), offT = off.sub(bn.mul(dot(off, bn)))
      // a lock leans its own way a little
      const dir0 = normalize(c2.xyz), turn = rnd(cid.add(7)).sub(0.5).mul(select(under, float(0.24), float(0.6)))
      const dirB = dir0.mul(cos(turn)).add(cross(bn, dir0).mul(sin(turn)))
      const dir = normalize(xf(dirB)), clump0 = xf(offT), cm = length(clump0), cmax = len.mul(0.6)
      // a hair reaches at most part of its length towards its clump
      const clump = select(cm.greaterThan(cmax), clump0.mul(cmax.div(max(cm, 1e-9))), clump0)
      const ip = S.inst.element(inst)
      // wind gusts move each lock a little differently
      const gust = sin(u.time.mul(2.3).add(dot(cc, vec3(3.1, 1.7, 2.3))).add(rnd(cid).mul(TAU))).mul(0.35).add(0.65)
      const sway = ip.xyz.add(u.wind.mul(gust))
      const width = c1.w.mul(lod.y).mul(fade).mul(layer).mul(select(under, float(0.7), float(1.2)))
      const lift = c2.w.add(select(under, float(0.3), float(0))).add(rnd(h.add(5)).sub(0.5).mul(0.3))
      const phase = rnd(h.add(6))
      // pack: tint for the undercoat, ambient occlusion from the body, flags in the sign
      const idx = atomicAdd(S.args.element(1), uint(1))
      If(idx.lessThan(u.capacity), () => {
        const r = idx.mul(REC)
        S.record.element(r).assign(vec4(root, len))
        S.record.element(r.add(1)).assign(vec4(nrm, width))
        S.record.element(r.add(2)).assign(vec4(dir, lift))
        S.record.element(r.add(3)).assign(vec4(c3.xyz, select(under, max(c3.w, 0.02).negate(), max(c3.w, 0.02))))
        S.record.element(r.add(4)).assign(vec4(clump, float(lod.z).add(phase.mul(0.999))))
        S.record.element(r.add(5)).assign(vec4(sway, lod.w))
      })
    })().computeKernel([64])

    const clampArgs = Fn(() => {
      const n = atomicLoad(S.args.element(1))
      atomicStore(S.args.element(1), min(n, u.capacity))
    })().compute(1)
    return { reset, cull, clampArgs }
  }

  _mesh() {
    const { coat, system } = this, Pmax = system.options.points
    const g = ribbonGeometry(Pmax)
    this.buf.args.array.set([g.index.count, 0, 0, 0, 0])
    g.setIndirect(this.buf.args)
    const R = storage(this.buf.record, 'vec4', this.capacity * REC).toReadOnly()
    const rec = q => R.element(instanceIndex.mul(REC).add(q))
    const fetch = () => {
      const r0 = rec(0), r1 = rec(1), r2 = rec(2), r3 = rec(3), r4 = rec(4), r5 = rec(5)
      return { root: r0.xyz, L: r0.w, n: r1.xyz, width: r1.w, d: r2.xyz, lift: r2.w, color: r3.xyz, flag: r3.w, clump: r4.xyz, pw: r4.w, sway: r5.xyz, m: r5.w }
    }
    const m = ribbonMaterial({ fetch, spec: coat.spec, uniforms: system.uniforms })
    const mesh = new Mesh(g, m)
    mesh.frustumCulled = false
    mesh.castShadow = system.options.shadows
    mesh.receiveShadow = true
    mesh.name = 'fur:' + (this.plan.clade ?? 'coat')
    return mesh
  }

  /** One frame: bones, patch culling and detail per patch, then the compute pass. */
  frame(ctx) {
    const { coat, buf, u, system } = this, opt = system.options, J = this.joints, bones = buf.bones.array, inst = buf.inst.array
    const entry = buf.entry.array, entryLod = buf.entryLod.array, P = coat.patches, cam = ctx.cam, F = ctx.frustum
    let ne = 0, threads = 0
    for (let k = 0; k < 6; k++) { const p = F.planes[k], e = u.planes.array[k]; e.x = p.normal.x; e.y = p.normal.y; e.z = p.normal.z; e.w = p.constant }
    u.camera.value.copy(cam)
    u.time.value = ctx.time
    u.wind.value.copy(ctx.wind)
    for (const it of this.instances) {
      const c = it.creature, bm = c.skeleton.boneMatrices
      bones.set(bm.subarray(0, J * 16), it.index * J * 16)
      inst.set([it.sway.x, it.sway.y, it.sway.z, 0], it.index * 4)
      if (c.visible === false || !c.parent) continue
      for (let pi = 0; pi < P.length; pi++) {
        const p = P[pi], o = p.bone * 16
        // the patch's centre and cone, moved by its main bone
        const x = p.centre[0], y = p.centre[1], z = p.centre[2]
        const wx = bm[o] * x + bm[o + 4] * y + bm[o + 8] * z + bm[o + 12]
        const wy = bm[o + 1] * x + bm[o + 5] * y + bm[o + 9] * z + bm[o + 13]
        const wz = bm[o + 2] * x + bm[o + 6] * y + bm[o + 10] * z + bm[o + 14]
        const sc = Math.hypot(bm[o], bm[o + 1], bm[o + 2]), rad = p.radius * sc * 1.15
        let out = false
        for (let k = 0; k < 6 && !out; k++) { const pl = F.planes[k]; if (pl.normal.x * wx + pl.normal.y * wy + pl.normal.z * wz + pl.constant < -rad) out = true }
        if (out) continue
        const dx = cam.x - wx, dy = cam.y - wy, dz = cam.z - wz, dist = Math.hypot(dx, dy, dz)
        const ax = (bm[o] * p.axis[0] + bm[o + 4] * p.axis[1] + bm[o + 8] * p.axis[2]) / sc
        const ay = (bm[o + 1] * p.axis[0] + bm[o + 5] * p.axis[1] + bm[o + 9] * p.axis[2]) / sc
        const az = (bm[o + 2] * p.axis[0] + bm[o + 6] * p.axis[1] + bm[o + 10] * p.axis[2]) / sc
        // the whole cone faces away and the camera is not inside the patch: hidden behind the body
        const sinSpread = Math.sqrt(Math.max(0, 1 - p.cos * p.cos)), facing = (ax * dx + ay * dy + az * dz) / Math.max(dist, 1e-6)
        if (p.cos > -0.2 && dist > rad && facing < -sinSpread - 0.35) continue
        const lod = coatLod(coat, ctx.K / Math.max(dist - rad * 0.5, 1e-3), { spacing: opt.spacing, budget: ctx.scale, points: opt.points })
        const forced = ctx.share !== null && ctx.share !== undefined, share = forced ? ctx.share : lod.share
        if (share <= 0 || (!forced && lod.strands <= 0 && lod.fins <= 0)) continue
        const full = 1 << p.bits, want = Math.min(full, share * full), n = Math.min(full, Math.ceil(want))
        if (n <= 0 || ne >= this.maxEntries) continue
        const widthScale = forced ? 1 / Math.max(share, 1e-6) : lod.widthScale
        const pts = forced ? Math.max(3, Math.round(opt.points * Math.sqrt(share))) : lod.points
        const ws = forced ? 1 : lod.strands, wf = forced ? 0 : lod.fins
        entry[ne * 4] = threads; entry[ne * 4 + 1] = it.index; entry[ne * 4 + 2] = pi; entry[ne * 4 + 3] = (Math.round(ws * 65535) | (Math.round(wf * 65535) << 16)) >>> 0
        entryLod[ne * 4] = want; entryLod[ne * 4 + 1] = Math.min(widthScale, 64); entryLod[ne * 4 + 2] = pts; entryLod[ne * 4 + 3] = 1 / Math.max(share, 1e-6)
        threads += n; ne++
      }
    }
    this.mesh.visible = threads > 0
    u.threads.value = threads; u.entries.value = Math.max(1, ne)
    for (const b of [buf.bones, buf.inst]) b.needsUpdate = true
    for (const [b, used] of [[buf.entry, ne * 4], [buf.entryLod, ne * 4]]) { b.clearUpdateRanges?.(); b.addUpdateRange?.(0, Math.max(4, used)); b.needsUpdate = true }
    if (threads > 0) {
      const r = ctx.renderer
      r.compute(this.kernels.reset)
      r.compute(this.kernels.cull, threads)
      r.compute(this.kernels.clampArgs)
    }
    // the count is not read back; the threads are an upper bound for the cost model
    this.drawn = threads
    return { threads, entries: ne }
  }

  dispose() { this.mesh.geometry.dispose(); this.mesh.material.dispose() }
}

const _m = new Matrix4(), _f = new Frustum(), _v = new Vector3(), _c = new Vector3()

// A real coat replaces the body's tuft cards: they are the last triangles of the body's draw group,
// after the flesh, so the group simply ends before them. showCards puts them back.
const isCard = (g, v) => (g.attributes.field && g.attributes.field.getW(v) > 1e-4) || (g.attributes.uv && (g.attributes.uv.getX(v) !== 0 || g.attributes.uv.getY(v) !== 0))
function hideCards(g) {
  if (g.userData.furCards !== undefined) return
  const body = g.groups.find(x => x.materialIndex === 0), ix = g.index
  if (!body) { g.userData.furCards = 0; return }
  let end = body.start + body.count
  while (end - 3 >= body.start && isCard(g, ix.getX(end - 1)) && isCard(g, ix.getX(end - 2)) && isCard(g, ix.getX(end - 3))) end -= 3
  g.userData.furCards = body.start + body.count - end
  body.count = end - body.start
}
function showCards(g) {
  const n = g.userData.furCards
  if (!n) { delete g.userData.furCards; return }
  const body = g.groups.find(x => x.materialIndex === 0)
  if (body) body.count += n
  delete g.userData.furCards
}

/**
 * Fur for every furred creature in a scene, on WebGPURenderer with the WebGPU backend.
 *
 *   const fur = new Fur(renderer)
 *   scene.add(fur.object)
 *   herd.forEach(c => fur.add(c))
 *   // each frame, after updating the creatures and before rendering:
 *   fur.update(camera, dt)
 */
export class Fur {
  /**
   * @param {object} renderer  an initialised WebGPURenderer
   * @param {object} [options]
   * @param {number} [options.budget]       milliseconds of GPU time for all coats (default 4)
   * @param {number} [options.maxInstances] animals per coat (default 64)
   * @param {number} [options.capacity]     most strands drawn per coat per frame (default 1.2 million)
   * @param {number} [options.points]       most points per strand (default 12)
   * @param {number} [options.spacing]      pixels between visible roots (default 1.4)
   * @param {boolean} [options.shadows]     strands cast shadows (default true)
   * @param {number} [options.tufts]        tufts per coat on WebGL2 (default 24000)
   * @param {boolean} [options.cards]       keep the body's own tuft cards under the coat (default false)
   */
  constructor(renderer, options = {}) {
    this.renderer = renderer
    this.options = { budget: 4, maxInstances: 64, capacity: 1200000, points: 12, spacing: 1.4, shadows: true, tufts: 24000, cards: false, ...options }
    this.object = new Group()
    this.object.name = 'xeno.fur'
    this.sets = new Map()
    this.byCreature = new Map()
    this.budget = new TimeBudget(this.options.budget)
    this.uniforms = { pxScale: uniform(1000), wet: uniform(0), gloss: uniform(0.07), sheen: uniform(0.18), rim: uniform(0.9) }
    this.wind = new Vector3()
    this.time = 0
    this.stats = { strands: 0, threads: 0, entries: 0, coats: 0, animals: 0, scale: 1 }
    /** Forced strand share for every animal (0..1), or null for automatic. For comparisons and tests. */
    this.share = null
    /** Compute shaders and indirect draws on the WebGPU backend; instanced tufts on WebGL2. */
    this.compute = options.compute ?? !!renderer.backend?.isWebGPUBackend
  }

  /** Wet (1) or dry (0) coats: wet hair darkens, clumps into points, hangs and shines. */
  set wet(v) { this.uniforms.wet.value = v }
  get wet() { return this.uniforms.wet.value }

  /**
   * Grow fur on a creature (src/runtime/creature.js). Creatures without a furred skin are left bare.
   * @param {object} creature
   * @param {object} [coat]  overrides for the coat description (see COATS in coat.js)
   * @returns {boolean} whether it got a coat
   */
  add(creature, coat) {
    if (this.byCreature.has(creature)) return true
    const spec = resolveCoat(creature.plan, coat)
    if (!spec) return false
    const key = JSON.stringify(creature.genome) + JSON.stringify(coat ?? null)
    let set = this.sets.get(key)
    if (!set) {
      const geometry = creature._levels?.get('game') ?? creature.mesh.geometry
      const field = coatField(creature.plan, skinFromGeometry(geometry, creature.plan), spec)
      set = this.compute ? new CoatSet(this, field, creature.plan, key) : new TuftSet(this, field, creature.plan, key)
      this.sets.set(key, set)
      this.object.add(set.mesh)
    }
    if (set.instances.length >= this.options.maxInstances) return false
    const inst = { creature, index: set.instances.length, sway: new Vector3(), vel: new Vector3(), last: null, follow: new Vector3() }
    set.instances.push(inst)
    this.byCreature.set(creature, { set, inst })
    return true
  }

  /** Take a creature's coat away. */
  remove(creature) {
    const e = this.byCreature.get(creature)
    if (!e) return
    const list = e.set.instances
    list.splice(list.indexOf(e.inst), 1)
    for (const g of new Set([creature.mesh.geometry, ...(creature._levels?.values() ?? [])])) showCards(g)
    list.forEach((x, i) => { x.index = i })
    this.byCreature.delete(creature)
  }

  /**
   * Cull, choose detail and grow this frame's strands. Call after the creatures' update() and
   * before rendering. `measured` is the GPU time of the last frame's coats in milliseconds, when
   * the host can time it; without it the share follows a cost model.
   * @param {import('three').Camera} camera
   * @param {number} [dt]
   * @param {number} [measured]
   */
  update(camera, dt = 1 / 60, measured) {
    const r = this.renderer, size = r.getDrawingBufferSize(_v), H = size.y
    this.time += dt
    camera.updateMatrixWorld()
    const fov = camera.isPerspectiveCamera ? camera.fov : 50
    const K = H / (2 * Math.tan(fov * Math.PI / 360)) / (camera.zoom ?? 1)
    this.uniforms.pxScale.value = K
    _m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    _f.setFromProjectionMatrix(_m, camera.coordinateSystem)
    const cam = camera.getWorldPosition(_c)
    // the time budget: measured when the host gives it, else modelled from last frame's work
    const est = this.stats.strands * this.options.points * 1.1e-6 + this.stats.threads * 0.9e-6
    const scale = this.share !== null ? 1 : this.budget.update(measured ?? est)
    const ctx = { cam, K, scale, share: this.share, frustum: _f, time: this.time, wind: this.wind, renderer: r }
    let strands = 0, threads = 0, entries = 0, animals = 0
    for (const set of this.sets.values()) {
      const n = set.instances.length
      if (!n) { set.mesh.visible = false; continue }
      for (const it of set.instances) this._follow(it, dt)
      const out = set.frame(ctx)
      threads += out.threads; entries += out.entries; animals += n
      strands += set.drawn
    }
    this.stats = { strands, threads, entries, coats: this.sets.size, animals, scale, path: this.compute ? 'webgpu' : 'webgl2' }
  }

  // Bones for this frame, and follow-through: the coat lags behind the body's acceleration and springs back.
  _follow(it, dt) {
    const c = it.creature
    if (this.options.cards === false) hideCards(c.mesh.geometry)
    c.updateWorldMatrix(true, true)
    c.skeleton.update()
    const pos = c.getWorldPosition(_v)
    if (it.last) {
      const v = pos.clone().sub(it.last).divideScalar(Math.max(dt, 1e-4)), acc = v.clone().sub(it.vel).divideScalar(Math.max(dt, 1e-4))
      it.vel.copy(v)
      const kS = 60, damp = 9
      it.follow.addScaledVector(acc.multiplyScalar(-0.004).sub(it.sway.clone().multiplyScalar(kS)).sub(it.follow.clone().multiplyScalar(damp)), dt)
      it.sway.addScaledVector(it.follow, dt)
      it.sway.clampLength(0, 0.6)
    }
    it.last = pos.clone()
  }

  /** Read back how many strands were drawn last frame (slow: waits for the GPU). For tests and stats. */
  async countDrawn() {
    let total = 0
    for (const set of this.sets.values()) {
      if (!set.buf) { total += set.drawn; continue }
      const a = await this.renderer.getArrayBufferAsync(set.buf.args)
      total += new Uint32Array(a)[1]
    }
    return total
  }

  dispose() {
    for (const set of this.sets.values()) set.dispose()
    this.sets.clear(); this.byCreature.clear()
    this.object.clear()
  }
}
