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
mkdir "$tmp"/{run,home,logs}
git -C "$app" archive HEAD | tar -x -C "$tmp/run"
check_blob() {
 local path=$1 expected=$2
 test -f "$path" && test ! -L "$path"
 test "$(git hash-object --no-filters -- "$path")" = "$expected"
}
stage_test() {
 local path=$1 before=$2 after=$3
 check_blob "$tmp/run/$path" "$before"
 check_blob "$input/photo-inputs/$path" "$after"
 cp "$input/photo-inputs/$path" "$tmp/run/$path"
 check_blob "$tmp/run/$path" "$after"
}
check_blob "$tmp/run/benchmark/locked-photo-sources.json" 5af9b4412e861d6cb6c638e4a414aedcb813f16e
check_blob "$tmp/run/research/native-photo-readiness-08/native-readiness-panel.mjs" c290fa628a5d04e3e13c31659da708bfead3a8b6
check_blob "$tmp/run/research/user-photo-3d-01/photo-readiness.mjs" 055632d876d3d058f702b62a6e31599abdbbcf47
check_blob "$tmp/run/research/native-photo-readiness-revocation-151/photo-readiness-lease.mjs" 32805fd521a58fcb520be90ff2b00640bce7dfaf
check_blob "$tmp/run/benchmark/fixtures/commons-0001.jpg" b885d49d8bb9cb1d4566bd2925aea9bf5453d067
check_blob "$tmp/run/benchmark/fixtures/commons-0002.jpg" f773db7a8ea5171268e4e683166b4ecc9127cb1e
check_blob "$tmp/run/benchmark/fixtures/commons-0003.jpg" 698b509619a98f570e3e3babc8267a074c59782d
check_blob "$tmp/run/benchmark/fixtures/commons-0014.jpg" d8e7530b858fee9636456bed681409325c23e5ee
check_blob "$tmp/run/benchmark/fixtures/commons-0016.jpg" 877876962bffa0b1fb8c20f0641c395b8d1a63f5
check_blob "$tmp/run/benchmark/fixtures/commons-0021.jpg" 989b017cd86e1c06156cd49393c1b5ccf74cd2db
check_blob "$tmp/run/benchmark/fixtures/commons-0023.jpg" 7f83060c3df0ac2d24b564dca6304300f964631b
check_blob "$tmp/run/benchmark/fixtures/commons-0024.jpg" f162577e70f24b416fea3b5ee4d4ffe5cee8c72c
check_blob "$tmp/run/benchmark/fixtures/commons-0035.jpg" 7fb23969dfc0383932f6790108c9d37ccd1b117c
check_blob "$tmp/run/benchmark/fixtures/commons-0041.jpg" afa5b57a5512eef20908dbca8c5eb760b0bb24fc
check_blob "$tmp/run/benchmark/fixtures/validation-0003.jpg" f4217da3a098eccaa0ef1b2f664500169c6bf792
check_blob "$tmp/run/benchmark/fixtures/commons-0049.jpg" b46852fcab64290a304159fd207be85cd789d39c
check_blob "$tmp/run/benchmark/fixtures/commons-0053.jpg" badc65761327b896a066a07ad7875a02539a84f3
check_blob "$tmp/run/benchmark/fixtures/commons-0059.jpg" c6279d5af47af1f2ad3edcb34c1d0eb33c7444ee
check_blob "$tmp/run/benchmark/fixtures/validation-0001.jpg" 169c41f7f15c8a162459a5c366a21d5d11bc5ee1
(cd "$tmp/run"; sha256sum -c --status <<'FIXTURES'
d20d66d4173f56c47e35540f081ecdfcee6e019df665ee245d967d126e117684  benchmark/fixtures/commons-0001.jpg
fef606d6ed7354a2238f1bcc2584942747ca6fa4a2b16b2e9eec21f639d10667  benchmark/fixtures/commons-0002.jpg
cb909d7ad9c3940bfa4db0cc50b2ea7025faebe3dcec8fe80067f900760bba64  benchmark/fixtures/commons-0003.jpg
d1074e4375b5e60f1bc43996c41b168dcb67425c9d0fac376e43719ecf9fe35f  benchmark/fixtures/commons-0014.jpg
e0510f06c475fa048585e6ff437359cb4255ce3a425e40a69dc54cc337f5ab24  benchmark/fixtures/commons-0016.jpg
04c0ca5bed1bee26e83be98b9a992619b0777811a7fb8a99fe955939334bbd8c  benchmark/fixtures/commons-0021.jpg
5be4cb0d7017987d8625caf53ac979f0c78245617dc5828aec5f77ae8f4ea8ef  benchmark/fixtures/commons-0023.jpg
8e28473b101c70a5e4b7daae819a0342405bfcb7abbf4850dbbb4e801dd7ac4f  benchmark/fixtures/commons-0024.jpg
9fd067b0919d519eb7924ebd5c4ddf0bc0f3956cfd229fe1ab12c16cccb085ca  benchmark/fixtures/commons-0035.jpg
0e4d278fe02d2e527a5b73a08407dda8a57e5597260dc08461bc83e720cf2278  benchmark/fixtures/commons-0041.jpg
de3fa07115e6e2805ff492506a6c99ad9674e675eef0e5e0642e2227207d7c7a  benchmark/fixtures/validation-0003.jpg
819ff96e55abf6f79cb99b5abca1870bc0bccfc669681bbc755562be9dbab547  benchmark/fixtures/commons-0049.jpg
e7a617cd23a159864f619e8397d5f37d48b684e47dddc4ad6b46b14481042019  benchmark/fixtures/commons-0053.jpg
f7b8eea8f6d741a5f685119cc5c92f69300a5f294940162429e3febd1482f44c  benchmark/fixtures/commons-0059.jpg
7953018d9f4bba2998b68d16fce4a59e4189e66d40f82b24459cb1200b4394c0  benchmark/fixtures/validation-0001.jpg
FIXTURES
)
stage_test tests/native-photo-readiness-08.test.mjs 45372a76c23cd2dd6c8f365f22ca77010456ecb3 9aef751763691f744a3e3f123978aabf00ba4d35
stage_test tests/user-photo-3d-01.test.mjs 6767f3f5b4715f6b1eb5452e23098c76d6b687af c9397570005c475531d07395310953f4bcaa2a1b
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
  printf 'PHOTO_REGRESSION_SUITE_OK path=%s checks=%s\n' "$path" "$count"
 else
  printf 'PHOTO_REGRESSION_SUITE_NOT_ACCEPTED path=%s exit=%s\n' "$path" "$status"
  grep -E '^# (tests|pass|fail|skipped|cancelled|todo) [0-9]+$|^not ok [0-9]+' "$log" | cut -c1-240 || true
  bad=1
 fi
}
run_one tests/native-photo-readiness-08.test.mjs 5
run_one tests/user-photo-3d-01.test.mjs 9
find public -type f -print0 | sort -z | xargs -0 sha256sum > "$tmp/public-after.sha256"
cmp "$tmp/public-before.sha256" "$tmp/public-after.sha256"
test -z "$(git -C "$app" status --porcelain=v1 --untracked-files=all)"
test "$bad" -eq 0
printf 'PHOTO_REGRESSION_OK adopted=4d6707271af689941169cb9baa9a6867eefdab5c ci=%s suites=2 checks=14\n' "$GITHUB_SHA"
