#!/usr/bin/env bash
set -euo pipefail
umask 077
export LC_ALL=C
test "$GITHUB_REF_PROTECTED" = true
test "$GITHUB_EVENT_NAME" = workflow_dispatch
test "$GITHUB_RUN_ATTEMPT" = 1
test "$GITHUB_REF" = refs/heads/research/assignment47-camera-ci-review-HOLD
test "$GITHUB_REPOSITORY" = nickhaney916-lang/Closet-Current
test "$GITHUB_ACTOR_ID" = 340202496
test "${APPROVED_LANE:-}" = corrected-six-node22
. /etc/os-release
test "$ID:$VERSION_ID:$(uname -m)" = ubuntu:24.04:x86_64
nodebin=$(command -v node)
test "$("$nodebin" --version)" = v22.23.1
test "$(sha256sum "$nodebin" | cut -d' ' -f1)" = 93956de2e59480474a7b46571da1651180b1a050cdf32641ebec4ce6e478e068
git --version
python3 --version
app="$GITHUB_WORKSPACE/adopted"
ci="$GITHUB_WORKSPACE/ci-inputs"
input="$ci/regression-ci-review/corrected-six"
test "$(git -C "$ci" rev-parse HEAD)" = "$GITHUB_SHA"
test "$(git -C "$app" rev-parse HEAD)" = 4d6707271af689941169cb9baa9a6867eefdab5c
test "$(git -C "$app" rev-parse HEAD^{tree})" = f8a78d0953e0f22aa7cb1f9ced79248c822c1b71
test "$(git -C "$app" rev-parse HEAD:tests)" = 28355a6029d30849a1a6471ab8f5f9799d1b47ec
test -z "$(git -C "$app" status --porcelain=v1 --untracked-files=all)"
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
mkdir "$tmp"/{run,home,logs}
git -C "$app" archive HEAD | tar -x -C "$tmp/run"
check_blob() {
 local path=$1 expected=$2
 test -f "$path"
 test ! -L "$path"
 test "$(git hash-object --no-filters -- "$path")" = "$expected"
}
stage_test() {
 local path=$1 before=$2 after=$3
 check_blob "$tmp/run/$path" "$before"
 check_blob "$input/$path" "$after"
 cp "$input/$path" "$tmp/run/$path"
 check_blob "$tmp/run/$path" "$after"
}
check_blob "$tmp/run/public/strict-jpeg.mjs" f5f805953349e133b1b49eef2a3c8f0792fca6ca
check_blob "$tmp/run/public/cloud-backup-bridge.js" 86b8b50609343d95d03dd15a61b6d621671a5042
check_blob "$tmp/run/public/cloud-backup-engine.js" 0522e1f4ba52f8547fcf2c426fffea13fb1c1c7b
check_blob "$tmp/run/public/trends.js" dea3172c3a543b737790d78027c6ef05aff0d6bb
check_blob "$tmp/run/public/cloud-backup.js" c9d4fb2202a9455bbe676876e0aa1c5593ccd78e
check_blob "$tmp/run/public/outfit-board.js" 101a4842dbccb8e6b5db95b915431690d4929ba6
check_blob "$tmp/run/public/app.js" db529e3f5002930b55178c695aa87203e2318111
check_blob "$tmp/run/public/taxonomy.js" f4114baed6b1521b55110b67faf65efb1ad48931
check_blob "$tmp/run/public/strict-jpeg-core.mjs" fe3c457c2f36d18fd255f2a2f19f0ab9ae15d1f8
check_blob "$tmp/run/public/strict-jpeg-core.wasm" 2de86acac0ec4c7570b26d2983d1b2741555da9a
test ! -e "$tmp/run/tests/fixtures/synthetic-jpeg.mjs"
test ! -L "$tmp/run/tests/fixtures/synthetic-jpeg.mjs"
check_blob "$input/tests/fixtures/synthetic-jpeg.mjs" 9ccda3fb2115e5b224b79eda0be304d5ac2487bb
mkdir -p "$(dirname "$tmp/run/tests/fixtures/synthetic-jpeg.mjs")"
cp "$input/tests/fixtures/synthetic-jpeg.mjs" "$tmp/run/tests/fixtures/synthetic-jpeg.mjs"
check_blob "$tmp/run/tests/fixtures/synthetic-jpeg.mjs" 9ccda3fb2115e5b224b79eda0be304d5ac2487bb
printf '%s  %s\n' '5a45df856649cc435a4b33bfdc9168e7c4dfe4e6ff0258aaa7198c7949a0da3d' "$tmp/run/tests/fixtures/synthetic-jpeg.mjs" | sha256sum -c --status -
test ! -e "$tmp/run/tests/fixtures/strict-jpeg/rgb_420.jpg"
test ! -L "$tmp/run/tests/fixtures/strict-jpeg/rgb_420.jpg"
check_blob "$input/tests/fixtures/strict-jpeg/rgb_420.jpg" 35ec95934705910306a7067316b9f7fb61d0e964
mkdir -p "$(dirname "$tmp/run/tests/fixtures/strict-jpeg/rgb_420.jpg")"
cp "$input/tests/fixtures/strict-jpeg/rgb_420.jpg" "$tmp/run/tests/fixtures/strict-jpeg/rgb_420.jpg"
check_blob "$tmp/run/tests/fixtures/strict-jpeg/rgb_420.jpg" 35ec95934705910306a7067316b9f7fb61d0e964
printf '%s  %s\n' 'd8cb5d73e633051c1b7f5b1a7fe268d7bd322ab85a483039443fdb7ea6dea9fc' "$tmp/run/tests/fixtures/strict-jpeg/rgb_420.jpg" | sha256sum -c --status -
stage_test tests/main1054-malformed-draft-insert-veto.test.mjs e9d8f0ec60e168755538b4b74c7441686e7a923b 82a7c0a6ad00799072a36625d4931668eaf81551
stage_test tests/mission3-bounded-cloud-json.test.cjs 1312a6d7698b7bed8e4d45d1fa5c0ff46882e335 24038c4e4a7b8d68ec5a53c4e3b6c288c4cb7c2d
stage_test tests/mission3-bounded-private-jpeg-response.test.cjs e42e250c82474ee375b38ce88973c7bbc02d1c98 b7b9b7446ba494194e7d422d11332400b759016a
stage_test tests/mission3-cloud-photo-queue.test.cjs 50481c5ffcad86636f6bf9cf351548ca1ace0623 721dbff19c90e3636636f20b2b4002c695867293
stage_test tests/mission3-cloud-restore-owner-lease.test.cjs 361f32ed8378ca31a9ffcd63750c9eff5bdffa84 90b4a169bb4698ac8cf6c5f8bce3955fb17b02d1
stage_test tests/mission3-private-mutation-epoch.test.cjs c28f59096df29ec8edbe9f0773e1903e88659849 4da48f60ea1ed40388a6576def051969c1abdb23
# Install only the reviewed package before entering the no-egress namespace.
npm_bin=$(command -v npm)
test "$("$npm_bin" --version)" = 10.9.8
mkdir "$tmp/deps"
check_blob "$input/deps/package.json" 302da2613b32158bc96475141892a0248ccee1a2
cp "$input/deps/package.json" "$tmp/deps/package.json"
check_blob "$input/deps/package-lock.json" 79c2ef1195d98fe8d600abde78e58940b12c363f
cp "$input/deps/package-lock.json" "$tmp/deps/package-lock.json"
test ! -e "$tmp/run/node_modules"
test ! -L "$tmp/run/node_modules"
(cd "$tmp/deps"; env -i PATH="$(dirname "$nodebin"):/usr/bin:/bin" HOME="$tmp/home" npm_config_cache="$tmp/npm-cache" "$npm_bin" ci --ignore-scripts --no-audit --no-fund --registry=https://registry.npmjs.org/ >"$tmp/logs/npm.log" 2>&1)
node_pkg="$tmp/deps/node_modules/fake-indexeddb"
test -d "$node_pkg"
test ! -L "$node_pkg"
"$nodebin" -p 'require(process.argv[1]).version' "$node_pkg/package.json" | grep -Fxq 6.2.4
mkdir "$tmp/run/node_modules"
cp -a "$node_pkg" "$tmp/run/node_modules/"
cd "$tmp/run"
# Fail closed if an unprivileged, no-egress network namespace cannot be established.
uid=$(id -u); gid=$(id -g)
test "$uid" -ne 0
isolated=(sudo -n /usr/bin/unshare --net -- /usr/bin/setpriv --reuid="$uid" --regid="$gid" --clear-groups --no-new-privs
          /usr/bin/env -i PATH=/usr/bin:/bin HOME="$tmp/home" TMPDIR="$tmp" LC_ALL=C)
# Check inside a new namespace using the identical launcher used for each suite.
"${isolated[@]}" /usr/bin/python3 -c 'import os,socket,sys; assert os.getuid()==int(sys.argv[1]) and socket.if_nameindex()==[(1,"lo")] and "NoNewPrivs:\t1" in open("/proc/self/status",encoding="ascii").read().splitlines()' "$uid"
find public -type f -print0 | sort -z | xargs -0 sha256sum > "$tmp/public-before.sha256"
verify_tap() {
 python3 - "$1" "$2" <<'PY'
import re,sys
s=open(sys.argv[1],encoding="utf-8").read()
n=int(sys.argv[2])
for k,v in {"tests":n,"pass":n,"fail":0,"skipped":0,"cancelled":0,"todo":0}.items():
 if re.findall(r"^# "+k+r" ([0-9]+)\s*$",s,re.M)!=[str(v)]:
  sys.exit("missing or unexpected TAP total: "+k)
PY
}
bad=0
run_one() {
 local path=$1 count=$2 status=0 log="$tmp/logs/${1##*/}.tap"
 "${isolated[@]}" /usr/bin/timeout --kill-after=5s 75s "$nodebin" --test --test-reporter=tap --test-concurrency=1 --test-timeout=60000 "$path" > "$log" 2>&1 || status=$?
 if test "$status" -eq 0 && verify_tap "$log" "$count"; then
  printf 'CORRECTED_SIX_SUITE_OK path=%s checks=%s\n' "$path" "$count"
 else
  printf 'CORRECTED_SIX_SUITE_NOT_ACCEPTED path=%s exit=%s\n' "$path" "$status"
  grep -E '^# (tests|pass|fail|skipped|cancelled|todo) [0-9]+$|^not ok [0-9]+' "$log" | cut -c1-240 || true
  bad=1
 fi
}
run_one tests/main1054-malformed-draft-insert-veto.test.mjs 38
run_one tests/mission3-bounded-cloud-json.test.cjs 7
run_one tests/mission3-bounded-private-jpeg-response.test.cjs 5
run_one tests/mission3-cloud-photo-queue.test.cjs 5
run_one tests/mission3-cloud-restore-owner-lease.test.cjs 12
run_one tests/mission3-private-mutation-epoch.test.cjs 9
find public -type f -print0 | sort -z | xargs -0 sha256sum > "$tmp/public-after.sha256"
cmp "$tmp/public-before.sha256" "$tmp/public-after.sha256"
test -z "$(git -C "$app" status --porcelain=v1 --untracked-files=all)"
test "$bad" -eq 0
printf 'CORRECTED_SIX_OK adopted=4d6707271af689941169cb9baa9a6867eefdab5c ci=%s suites=6 checks=76\n' "$GITHUB_SHA"
