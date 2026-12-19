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
. /etc/os-release
test "$ID:$VERSION_ID:$(uname -m)" = ubuntu:24.04:x86_64
nodebin=$(command -v node)
test "$("$nodebin" --version)" = v22.23.1
test "$(npm --version)" = 10.9.8
test "$(sha256sum "$nodebin" | cut -d' ' -f1)" = 93956de2e59480474a7b46571da1651180b1a050cdf32641ebec4ce6e478e068
git --version
python3 --version
app="$GITHUB_WORKSPACE/adopted"
ci="$GITHUB_WORKSPACE/ci-inputs"
input="$ci/regression-ci-review"
test "$(git -C "$ci" rev-parse HEAD)" = "$GITHUB_SHA"
test "$(git -C "$app" rev-parse HEAD)" = 4d6707271af689941169cb9baa9a6867eefdab5c
test "$(git -C "$app" rev-parse HEAD^{tree})" = f8a78d0953e0f22aa7cb1f9ced79248c822c1b71
test "$(git -C "$app" rev-parse HEAD:tests)" = 28355a6029d30849a1a6471ab8f5f9799d1b47ec
test -z "$(git -C "$app" status --porcelain=v1 --untracked-files=all)"
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
mkdir "$tmp"/{run,packages,home,logs}
git -C "$app" archive HEAD | tar -x -C "$tmp/run"
cp "$input"/{package.json,package-lock.json} "$tmp/packages/"
(
 cd "$tmp/packages"
 sha256sum -c <<'PINS'
6444f0ee0de631b1b477be366e824643310b30b45bf8b46ba58b9f081d7093f4  package.json
3155a1b567114234bb073b8c7658900eb7156bf766d39a33b96740346a48b4e0  package-lock.json
PINS
 env -i PATH="$PATH" HOME="$tmp/home" npm ci --ignore-scripts --no-audit --no-fund \
   --registry=https://registry.npmjs.org/ --cache "$tmp/npm-cache" --fetch-retries=0
 test "$(sha256sum package-lock.json | cut -d' ' -f1)" = 3155a1b567114234bb073b8c7658900eb7156bf766d39a33b96740346a48b4e0
)
mv "$tmp/packages/node_modules" "$tmp/run/"
check_blob() {
 local path=$1 expected=$2
 test -f "$path" && test ! -L "$path"
 test "$(git hash-object --no-filters -- "$path")" = "$expected"
}
stage_test() {
 local path=$1 before=$2 after=$3
 check_blob "$tmp/run/$path" "$before"
 check_blob "$input/wear-inputs/$path" "$after"
 cp "$input/wear-inputs/$path" "$tmp/run/$path"
 check_blob "$tmp/run/$path" "$after"
}
stage_add() {
 local path=$1 expected=$2
 test ! -e "$tmp/run/$path" && test ! -L "$tmp/run/$path"
 check_blob "$input/wear-inputs/$path" "$expected"
 cp "$input/wear-inputs/$path" "$tmp/run/$path"
 check_blob "$tmp/run/$path" "$expected"
}
stage_test tests/assignment44-outfit-organization.test.mjs daacd2b754f5e42739ac0e7fede41cf95f15c7f6 e1e95a4ac825b94e23d4e87199b60c6fe4da0613
stage_test tests/assignment45-wear-transaction.test.mjs 287a963e57927112a57853c8ff1f5c6608335951 c1a199f9b3ce1cdf483e6bec4b1406f42f136de3
stage_test tests/p1656-outfit-wear.test.cjs dbcd2e121c154602dfd58a8064aeec2c6d7a73f4 197710d18b6a8aa579a6dceede2ba875fb13397e
stage_add tests/organization-regression-fixture.mjs e78c9d65a739a69d8de4b586a38367435d49d6cf
stage_add tests/fixture-reviewed-baseline.jpg 35ec95934705910306a7067316b9f7fb61d0e964
cd "$tmp/run"
# Fail closed if an unprivileged, no-egress network namespace cannot be established.
uid=$(id -u); gid=$(id -g)
isolated=(sudo -n /usr/bin/unshare --net -- /usr/bin/setpriv --reuid="$uid" --regid="$gid" --clear-groups --no-new-privs
          /usr/bin/env -i PATH=/usr/bin:/bin HOME="$tmp/home" TMPDIR="$tmp" LC_ALL=C)
# Check inside a new namespace using the identical launcher used for each suite.
"${isolated[@]}" /usr/bin/python3 -c 'import os,socket,sys; assert os.getuid()==int(sys.argv[1]) and socket.if_nameindex()==[(1,"lo")]' "$uid"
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
  printf 'WEAR_REGRESSION_SUITE_OK path=%s checks=%s\n' "$path" "$count"
 else
  printf 'WEAR_REGRESSION_SUITE_NOT_ACCEPTED path=%s exit=%s\n' "$path" "$status"
  grep -E '^# (tests|pass|fail|skipped|cancelled|todo) [0-9]+$|^not ok [0-9]+' "$log" | cut -c1-240 || true
  bad=1
 fi
}
run_one tests/assignment44-outfit-organization.test.mjs 6
run_one tests/assignment45-wear-transaction.test.mjs 6
run_one tests/p1656-outfit-wear.test.cjs 3
find public -type f -print0 | sort -z | xargs -0 sha256sum > "$tmp/public-after.sha256"
cmp "$tmp/public-before.sha256" "$tmp/public-after.sha256"
test -z "$(git -C "$app" status --porcelain=v1 --untracked-files=all)"
test "$bad" -eq 0
printf 'WEAR_REGRESSION_OK adopted=4d6707271af689941169cb9baa9a6867eefdab5c ci=%s suites=3 checks=15\n' "$GITHUB_SHA"
