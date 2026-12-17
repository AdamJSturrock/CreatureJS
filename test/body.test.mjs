// Body: shapes, field, mesher, sweeps, and every clade meshed sound.
import { PlanBuilder } from '../src/core/plan.js'
import { Field } from '../src/body/field.js'
import { meshProblems } from '../src/body/check.js'

{
  const { default: test } = await import('node:test')
  const { default: assert } = await import('node:assert/strict')

  // A plain rod along +Z with one primitive on it, at unit scale.
  const rod = add => {
    const b = new PlanBuilder()
    const c = b.chain({ name: 'body', points: [[0, 0, -1], [0, 0, 1]], radius: 0.2 })
    add(b, c)
    return b.finish({ size: 2.4, measure: 'length', ground: false })
  }

  test('box mass is flat sided with rounded edges', () => {
    const plan = rod((b, on) => b.mass({ on, shape: 'box', at: [0, 0, 0], r: [0.5, 0.3, 0.3], round: 0.05, blend: 0.001 }))
    const f = new Field(plan), u = plan.unit
    assert.ok(Math.abs(f.eval(0.5 * u, 0, 0)) < 1e-3)
    assert.ok(Math.abs(f.eval(0.5 * u, 0.2 * u, 0.2 * u)) < 1e-3)
    // The sharp corner is outside by about round * (sqrt(3) - 1).
    const corner = f.eval(0.5 * u, 0.3 * u, 0.3 * u)
    assert.ok(corner > 0.02 * u && corner < 0.05 * u, `corner ${corner}`)
  })

  test('capsule mass tapers between its two radii', () => {
    const plan = rod((b, on) => b.mass({ on, shape: 'capsule', at: [0.2, 0, -0.5], to: [0.2, 0, 0.5], r: [0.3, 0.1], blend: 0.001 }))
    const f = new Field(plan), u = plan.unit
    assert.ok(Math.abs(f.eval(0.5 * u, 0, -0.5 * u)) < 2e-3)
    assert.ok(Math.abs(f.eval(0.3 * u, 0, 0.5 * u)) < 2e-3)
    assert.throws(() => rod((b, on) => b.mass({ on, shape: 'capsule', at: [0, 0, 0], r: 0.1 })), /needs `to`/)
  })

  test('crease cuts a shallow groove that fades at its ends', () => {
    const depth = 0.03, plain = new Field(rod(() => {}))
    const plan = rod((b, on) => b.mass({ on, shape: 'crease', at: [0, 0.2, -0.6], to: [0, 0.2, 0.6], r: 0.05, depth }))
    const f = new Field(plan), u = plan.unit
    assert.equal(plan.masses.length, 0)
    assert.equal(plan.carves.length, 1)
    const cut = f.eval(0, 0.2 * u, 0) - plain.eval(0, 0.2 * u, 0)
    assert.ok(Math.abs(cut - depth * u) < 1e-4, `cut ${cut}`)
    assert.ok(Math.abs(f.eval(0.1 * u, 0.2 * u, 0) - plain.eval(0.1 * u, 0.2 * u, 0)) < 1e-9)
    assert.ok(Math.abs(f.eval(0, 0.2 * u, 0.6 * u) - plain.eval(0, 0.2 * u, 0.6 * u)) < 1e-9)
  })

  test('wedge is a keel with a sharp ridge and a bevel you set', () => {
    const plan = rod((b, on) => b.mass({ on, shape: 'wedge', at: [0, 0.2, -0.5], to: [0, 0.2, 0.5], r: [0.2, 0.3], round: 0.02, base: 0.1, blend: 0.001 }))
    const f = new Field(plan), u = plan.unit, at = (x, y, z) => f.eval(x * u, y * u, z * u) / u
    // The ridge is at 0.3 above its foot, the side walls at 0.2 across.
    assert.ok(Math.abs(at(0, 0.5, 0)) < 0.005, `ridge ${at(0, 0.5, 0)}`)
    assert.ok(Math.abs(at(0.2, 0.15, 0)) < 0.005, `wall ${at(0.2, 0.15, 0)}`)
    // Halfway up a flank the slope is a plane: the field there is the distance to it.
    const n = Math.hypot(0.3, 0.2), off = 0.05
    assert.ok(Math.abs(at(0.1 + off * 0.3 / n, 0.35 + off * 0.2 / n, 0) - off) < 0.01)
    // A sharper bevel keeps the flank up close to the ridge; a soft one rounds it over.
    const soft = new Field(rod((b, on) => b.mass({ on, shape: 'wedge', at: [0, 0.2, -0.5], to: [0, 0.2, 0.5], r: [0.2, 0.3], round: 0.08, base: 0.1, blend: 0.001 })))
    assert.ok(soft.eval(0.02 * u, 0.47 * u, 0) < f.eval(0.02 * u, 0.47 * u, 0) - 0.01 * u)
  })

  test('hollow presses the skin in softly and makes no paint region', () => {
    const plain = new Field(rod(() => {})), depth = 0.04
    const plan = rod((b, on) => b.carve({ on, shape: 'hollow', at: [0, 0.2, 0], r: [0.15, 0.1, 0.2], depth }))
    const f = new Field(plan), u = plan.unit, dent = (x, y, z) => (f.eval(x * u, y * u, z * u) - plain.eval(x * u, y * u, z * u)) / u
    assert.ok(Math.abs(dent(0, 0.2, 0) - depth) < 1e-3, `dent ${dent(0, 0.2, 0)}`)
    assert.ok(Math.abs(dent(0, 0.2, 0.25)) < 1e-9)
    assert.equal(plan.regions[plan.carves[0].region], 'skin')
    // Leaning towards +z moves the deepest point that way.
    const lean = new Field(rod((b, on) => b.carve({ on, shape: 'hollow', at: [0, 0.2, 0], r: [0.15, 0.1, 0.2], depth, dir: [0, 0, 1], lean: 0.8 })))
    const ahead = lean.eval(0, 0.2 * u, 0.06 * u) - plain.eval(0, 0.2 * u, 0.06 * u), behind = lean.eval(0, 0.2 * u, -0.06 * u) - plain.eval(0, 0.2 * u, -0.06 * u)
    assert.ok(ahead > behind * 1.3, `ahead ${ahead} behind ${behind}`)
  })

  test('unknown shapes throw', () => {
    assert.throws(() => rod((b, on) => b.mass({ on, shape: 'blob', at: [0, 0, 0], r: 0.1 })), /Unknown shape/)
  })

  test('a tapered chain has no ring where its segments meet', () => {
    // Radius falls steeply then levels off: the old union of round-ended segments bulged at every joint.
    const b = new PlanBuilder()
    b.chain({ name: 'body', joints: 6, points: [[0, 0, -1], [0, 0.05, -0.3], [0, 0, 0.3], [0, 0.05, 1]], radius: [0.4, 0.15, 0.14, 0.05] })
    const plan = b.finish({ size: 2, ground: false }), f = new Field(plan), c = plan.chains[0]
    // March the silhouette: radius along the chain should be smooth, so its second difference stays small.
    const R = []
    for (let i = 0; i <= 200; i++) {
      const t = 0.02 + 0.96 * i / 200, p = c.point(t), up = c.frame(t).up
      let lo = 0, hi = c.radiusAt(t) * 3
      for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (f.eval(p[0] + up[0] * m, p[1] + up[1] * m, p[2] + up[2] * m) > 0) hi = m; else lo = m }
      R.push(lo)
    }
    // The old union of round-ended segments is rough at about 40 of these samples. A bend still
    // leaves a small flat where the joint is round, so allow a few.
    let rough = 0
    for (let i = 1; i < R.length - 1; i++) if (Math.abs(R[i - 1] - 2 * R[i] + R[i + 1]) > 2e-4 * plan.size) rough++
    assert.ok(rough <= 10, `${rough} rough samples`)
  })

  test('the mesh checker catches holes and flipped faces', () => {
    // A closed tetrahedron, then the same with one face removed and with one face reversed.
    const tet = { count: 4, position: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1]), part: new Int16Array(4).fill(-1),
      skinIndex: new Float32Array(16), skinWeight: new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]) }
    tet.normal = new Float32Array([-1, -1, -1, 1, 0, 0, 0, 1, 0, 0, 0, 1].map((x, i, a) => x / Math.hypot(a[i - i % 3], a[i - i % 3 + 1], a[i - i % 3 + 2])))
    const faces = [0, 2, 1, 0, 1, 3, 0, 3, 2, 1, 2, 3], make = f => ({ ...tet, index: new Uint16Array(f), groups: [{ slot: 0, start: 0, count: f.length }] })
    assert.deepEqual(meshProblems(make(faces), 1), [])
    assert.match(meshProblems(make(faces.slice(3)), 1).join(), /open edges/)
    assert.match(meshProblems(make([0, 1, 2, ...faces.slice(3)]), 1).join(), /used twice|face against/)
  })

  test('validateBody finds floating, unrooted and buried parts', async () => {
    const { buildBody } = await import('../src/body/build.js')
    const { validateBody } = await import('../src/body/validate.js')
    const make = add => {
      const b = new PlanBuilder()
      const c = b.chain({ name: 'body', joints: 3, points: [[0, 1, -1], [0, 1, 0], [0, 1, 1]], radius: 0.3 })
      add(b, c)
      return b.finish({ size: 2, ground: false })
    }
    const kinds = plan => validateBody(plan, buildBody(plan, 'herd')).map(p => p.kind)
    // Sound: a spike standing on the back.
    assert.deepEqual(kinds(make((b, on) => b.part('spike', { on, t: 0.5, theta: 0, length: 0.3, radius: 0.05 }))), [])
    // Floating well above the body, and pointing back into it from inside.
    const loose = kinds(make((b, on) => b.part('spike', { on, at: [0, 2.2, 0], dir: [0, 1, 0], length: 0.3, radius: 0.05 })))
    assert.ok(loose.includes('island') && loose.includes('root'), loose.join())
    // Parts now turn away from the body, so bury one by hand: its far half moved to the body's axis.
    const plan = make((b, on) => b.part('spike', { on, t: 0.5, theta: 0, length: 0.3, radius: 0.05 })), mesh = buildBody(plan, 'herd'), axis = plan.chains[0].point(0.5)
    for (let v = 0; v < mesh.count; v++) if (mesh.part[v] === 0 && mesh.field[v * 4 + 3] > 0.5) mesh.position.set(axis, v * 3)
    const buried = validateBody(plan, mesh).map(p => p.kind)
    assert.ok(buried.includes('stab'), buried.join())
  })

  test('skin bends without tearing: every joint at 60% of its limit', async () => {
    const { resolveGenome, grow } = await import('../src/genome/genome.js')
    await import('../src/clades/index.js')
    const { buildBody } = await import('../src/body/build.js')
    const { Pose, skinMesh } = await import('../src/motion/pose.js')
    const { qAxis, norm, perp, sub, cross } = await import('../src/core/math.js')
    const stress = plan => {
      const pose = new Pose(plan)
      for (const j of plan.joints) {
        const next = plan.joints.find(k => k.parent === j.id)?.pos, bone = next ? norm(sub(next, j.pos)) : [0, 0, 1]
        const L = j.limit, axis = L?.axis ? norm(L.axis) : perp(j.id % 2 ? [1, 0, 0] : [0, 1, 0], bone)
        const angle = L ? (L.axis ? (Math.abs(L.max ?? 0) > Math.abs(L.min ?? 0) ? L.max : L.min) : L.max) * 0.6 : 0.5
        if (angle) pose.turn(j.id, qAxis(axis, angle))
      }
      return pose.fk()
    }
    // Edge stretch at the 99th percentile, and faces that turn against their own skinned normals.
    const measure = (mesh, posed) => {
      const P = mesh.position, Q = posed.position, N = posed.normal, I = mesh.index, g = mesh.groups.find(g => g.slot === 0), r = []
      let flips = 0, faces = 0
      for (let t = g.start; t < g.start + g.count; t += 3) {
        const v = [I[t], I[t + 1], I[t + 2]]
        if (mesh.part[v[0]] >= 0) continue
        faces++
        for (let e = 0; e < 3; e++) {
          const a = v[e] * 3, b = v[(e + 1) % 3] * 3, l0 = Math.hypot(P[a] - P[b], P[a + 1] - P[b + 1], P[a + 2] - P[b + 2])
          if (l0 > 1e-6) r.push(Math.hypot(Q[a] - Q[b], Q[a + 1] - Q[b + 1], Q[a + 2] - Q[b + 2]) / l0)
        }
        const f = i => [Q[v[i] * 3], Q[v[i] * 3 + 1], Q[v[i] * 3 + 2]], n = cross(sub(f(1), f(0)), sub(f(2), f(0)))
        let m = 0
        for (const i of v) m += n[0] * N[i * 3] + n[1] * N[i * 3 + 1] + n[2] * N[i * 3 + 2]
        if (m < 0) flips++
      }
      r.sort((a, b) => a - b)
      return { p99: r[Math.floor(r.length * 0.99)], flips: flips / faces }
    }
    for (const clade of ['stalker', 'bellowsback', 'sicklecrest']) {
      const plan = grow(resolveGenome({ clade, seed: 1 })), mesh = buildBody(plan, 'herd'), pose = stress(plan)
      const soft = measure(mesh, skinMesh(plan, pose, mesh))
      assert.ok(soft.p99 < 2.6 && soft.flips < 0.03, `${clade}: p99 stretch ${soft.p99.toFixed(2)}, flips ${(soft.flips * 100).toFixed(1)}%`)
      // Positive control: each vertex wholly on its strongest joint tears far more.
      const hard = { ...mesh, skinWeight: mesh.skinWeight.slice() }
      for (let v = 0; v < mesh.count; v++) {
        let k = 0
        for (let i = 1; i < 4; i++) if (hard.skinWeight[v * 4 + i] > hard.skinWeight[v * 4 + k]) k = i
        for (let i = 0; i < 4; i++) hard.skinWeight[v * 4 + i] = i === k ? 1 : 0
      }
      const torn = measure(mesh, skinMesh(plan, pose, hard))
      assert.ok(torn.p99 > soft.p99 * 1.15 || torn.flips > soft.flips * 1.5, `${clade}: hard weights ${torn.p99.toFixed(2)} ${torn.flips.toFixed(3)} vs ${soft.p99.toFixed(2)} ${soft.flips.toFixed(3)}`)
    }
  })

  // Every clade, a few seeds, each seed at one quality in turn: fast enough to run often.
  test('every clade meshes watertight, outward and well weighted', { timeout: 120000 }, async () => {
    const { CLADES, resolveGenome, grow } = await import('../src/genome/genome.js')
    await import('../src/clades/index.js')
    const { buildBody } = await import('../src/body/build.js')
    // One seed per clade by default (BODY_SEEDS=n for more), the quality turning over all four.
    const seeds = +(process.env.BODY_SEEDS ?? 1), bad = []
    let n = 0
    for (const clade of CLADES.keys()) for (let seed = 1; seed <= seeds; seed++) {
      const quality = ['far', 'herd', 'game', 'hero'][n++ % 4]
      try {
        // Known: in sheets about one cell thick, surface nets rarely winds a pair of triangles the
        // same way along one edge. Up to four such edges pass; open edges and inward faces never do.
        const plan = grow(resolveGenome({ clade, seed })), mesh = buildBody(plan, quality)
        const problems = meshProblems(mesh, plan.joints.length, plan).filter(p => !/^[1-4] edges used twice the same way$/.test(p))
        if (problems.length) bad.push(`${clade} ${seed} ${quality}: ${problems.join('; ')}`)
      } catch (e) { bad.push(`${clade} ${seed} ${quality}: threw ${e.message}`) }
    }
    assert.deepEqual(bad, [])
  })
}
