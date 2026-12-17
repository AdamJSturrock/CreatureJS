#!/bin/zsh
# Pack the website from the commit checked out here and put it on the gh-pages branch, which GitHub Pages serves.
# Files of the version before stay for one more round, so a page opened just before an update still finds its parts.
set -e
cd "$(dirname "$0")/.."
[ -z "$(git status --porcelain)" ] || { echo "Commit your changes first."; exit 1 }
sha=$(git rev-parse --short HEAD); site=$(mktemp -d); work=$(mktemp -d)
node tools/site.mjs --out "$site"
git fetch -q origin
if git rev-parse -q --verify origin/gh-pages > /dev/null; then git worktree add -q --detach "$work/w" origin/gh-pages
else git worktree add -q --detach "$work/w" HEAD; (cd "$work/w" && git checkout -q --orphan gh-pages-new && git rm -rfq .); fi
cd "$work/w"
last=$(cat parts.txt 2>/dev/null || true)
for f in assets/*(N); do grep -qx "${f:t}" <<< "$last" || git rm -q "$f"; done
find . -maxdepth 1 -not -name .git -not -name assets -not -name . -exec rm -rf {} +
cp -R "$site"/. .; ls "$site/assets" > parts.txt
git add -A; git commit -qm "Site from $sha"; git push -q origin HEAD:refs/heads/gh-pages; echo "published $sha as $(git rev-parse --short HEAD)"
cd - > /dev/null; git worktree remove --force "$work/w"; git branch -qD gh-pages-new 2>/dev/null || true
