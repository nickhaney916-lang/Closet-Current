#!/usr/bin/env bash
set -euo pipefail
umask 077
export LC_ALL=C
adopted=4d6707271af689941169cb9baa9a6867eefdab5c
tree=f8a78d0953e0f22aa7cb1f9ced79248c822c1b71
base=docker.io/library/debian@sha256:110eb7328fd5fe79e6ffe98b9049db1d444f645f6978f5b3575aefdf998d4dea
[[ ${APPROVED_LANE:-} = historical-v3-webkit-320 && ${GITHUB_EVENT_NAME:-} = workflow_dispatch ]]
[[ ${GITHUB_REPOSITORY:-} = nickhaney916-lang/Closet-Current && ${GITHUB_ACTOR_ID:-} = 340202496 ]]
[[ ${GITHUB_REF:-} = refs/heads/research/assignment47-camera-ci-review-HOLD && ${GITHUB_REF_PROTECTED:-} = true && ${GITHUB_RUN_ATTEMPT:-} = 1 ]]
[[ ${GITHUB_SHA:-} =~ ^[a-f0-9]{40}$ && ${GITHUB_RUN_ID:-} =~ ^[0-9]+$ && $(uname -m) = x86_64 ]]
[[ $(git -C ci-inputs rev-parse HEAD) = "$GITHUB_SHA" ]]
src="$GITHUB_WORKSPACE/_adopted"
inputs="$GITHUB_WORKSPACE/ci-inputs/m181-webkit-review"
old="$GITHUB_WORKSPACE/_historical_v3"
review="$GITHUB_WORKSPACE/ci-inputs/v3-webkit-review"
older=c2b1ae41603d476358af39eba99008914fac8046
[[ ${RUNNER_ENVIRONMENT:-} = github-hosted && $(id -u) -ne 0 ]]
grep -Fxq 'VERSION_ID="22.04"' /etc/os-release
check_tree() {
  local src="$1" head="$2" tree="$3"
  [[ $(git -C "$src" rev-parse HEAD) = "$head" && $(git -C "$src" rev-parse 'HEAD^{tree}') = "$tree" ]]
  local dirty
  dirty=$(git -C "$src" status --porcelain --untracked-files=no)
  [[ -z $dirty ]]
  git -C "$src" ls-tree -r HEAD -- public scripts/build.mjs | awk '$1!="100644" && $1!="100755"{bad=1} END{exit (bad || NR==0)}'
}
check_tree "$src" "$adopted" "$tree"
check_tree "$old" "$older" d8879b394118cff8a02e7d63c7298fedf61b1f8e
sha256sum -c --status <<PINNED_INPUTS
2b86c6cf687f4f97fdeaf8d988aef4336056a6eba95824a04d76fe60c91b7d6a  $inputs/Dockerfile
0773488209a481b1d51db97504581a4fd129598d5da7d6cc30357f8ff1d802e1  $inputs/packages.tsv
f34272f9cd1d2c1c8e5f367dc626bb89ffd867e744f3b97d8a594c716b817f43  $review/runner.mjs
6f82d4ccbcaf316bcb15f069df3509bcf89c5403988569ab0fa0c9945e9727c9  $review/entrypoint.sh
24e989bc6ec4be9990518521903ddeaff431d61b7ace60db38505c6059da3c1f  $review/verify.mjs
PINNED_INPUTS
unset DOCKER_HOST DOCKER_CONTEXT DOCKER_TLS DOCKER_TLS_VERIFY DOCKER_CERT_PATH DOCKER_AUTH_CONFIG
docker_local=(docker --host unix:///var/run/docker.sock)
stage=FETCH
tmp=$(mktemp -d)
# The enclosing temp directory is private; staged bytes must be readable by UID 1000.
umask 022
img="a1812-webkit-v3:${GITHUB_RUN_ID}"
ctr="a1812-webkit-v3-${GITHUB_RUN_ID}"
cleanup() {
  result=$?
  trap - EXIT
  "${docker_local[@]}" rm -f "$ctr" >/dev/null 2>&1 || :
  "${docker_local[@]}" image rm "$img" >/dev/null 2>&1 || :
  rm -rf -- "$tmp"
  if ((result)); then printf 'A1812_V3_WEBKIT_320_HOLD phase=%s\n' "$stage"; fi
  exit "$result"
}
trap cleanup EXIT
mkdir -p "$tmp/payload/"{adopted,older,fixtures} "$tmp/debs" "$tmp/node" "$tmp/payload/node_modules/"{playwright,playwright-core} "$tmp/browsers/webkit-2215"
git -C "$src" archive HEAD -- public scripts/build.mjs | tar -x -C "$tmp/payload/adopted"
git -C "$old" archive HEAD -- public scripts/build.mjs | tar -x -C "$tmp/payload/older"
for name in commons-0003 commons-0023; do
  git -C "$src" show "HEAD:benchmark/fixtures/$name.jpg" > "$tmp/payload/fixtures/$name.jpg"
done
sha256sum -c --status <<FIXTURES
cb909d7ad9c3940bfa4db0cc50b2ea7025faebe3dcec8fe80067f900760bba64  $tmp/payload/fixtures/commons-0003.jpg
5be4cb0d7017987d8625caf53ac979f0c78245617dc5828aec5f77ae8f4ea8ef  $tmp/payload/fixtures/commons-0023.jpg
FIXTURES
cp "$review/runner.mjs" "$tmp/payload/runner.mjs"
fetch() { curl --proto '=https' --proto-redir '=https' -fLsS --retry 1 --connect-timeout 12 --max-time 45 --max-filesize "$2" "$1" -o "$3"; }
fetch https://nodejs.org/dist/v22.23.1/node-v22.23.1-linux-x64.tar.xz 45000000 "$tmp/node.tar.xz"
printf '%s  %s\n' 9749e988f437343b7fa832c69ded82a312e41a03116d766797ac14f6f9eee578 "$tmp/node.tar.xz" | sha256sum -c --status
tar -xJ -f "$tmp/node.tar.xz" -C "$tmp/node" --strip-components=2 -- node-v22.23.1-linux-x64/bin/node
fetch https://playwright.download.prss.microsoft.com/dbazure/download/playwright/builds/webkit/2215/webkit-debian-13.zip 170000000 "$tmp/webkit.zip"
printf '%s  %s\n' d5151b805a036f9e9d0e09c58242977ed296750c25c7c63fb625f54ed770cbb3 "$tmp/webkit.zip" | sha256sum -c --status
unzip -q "$tmp/webkit.zip" -d "$tmp/browsers/webkit-2215"
for pkg in playwright playwright-core; do
  case $pkg in
    playwright) expected='aFi5B0WovBHTEvpM3DzXTUaeN6eN0qWnTkKx4NQaH4Wvcmc153PdaY2UBdSYKaGYw+UyWXSVyxDUg5DoPEttjw==' ;;
    playwright-core) expected='hutraynyn31F+Bifme+Ps9Vq59hKuUCz7H1kDOcBs+2oGguKkWTU50bBWrtz34OUWmIwpBTWDxaRPXrIXkgvmQ==' ;;
  esac
  fetch "https://registry.npmjs.org/$pkg/-/$pkg-1.56.1.tgz" 20000000 "$tmp/$pkg.tgz"
  [[ $(openssl dgst -sha512 -binary "$tmp/$pkg.tgz" | openssl base64 -A) = "$expected" ]]
  tar -xz -f "$tmp/$pkg.tgz" --strip-components=1 -C "$tmp/payload/node_modules/$pkg"
done
# Only fixed public Debian pool paths supplied by the digest-checked lock.
python3 -I - "$inputs/packages.tsv" "$tmp/debs" <<'PY'
import concurrent.futures, hashlib, pathlib, re, subprocess, sys
lock, dest = map(pathlib.Path,sys.argv[1:])
rows=[line.split('\t') for line in lock.read_text().splitlines()]
assert len(rows)==377 and len({r[5].split('/')[-1] for r in rows})==377
assert sum(int(r[4]) for r in rows)==216840712
def verify_file(file, size, digest):
    if file.stat().st_size != size:
        raise ValueError('Debian package size mismatch')
    checksum=hashlib.sha256()
    with file.open('rb') as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b''):
            checksum.update(block)
    if checksum.hexdigest() != digest:
        raise ValueError('Debian package SHA-256 mismatch')
def fetch(r):
    name,version,arch,digest,size,path=r
    assert re.fullmatch(r'pool/main/[a-zA-Z0-9+._~%/-]+\.deb',path) and '..' not in path.split('/')
    assert arch in ('amd64','all') and re.fullmatch(r'[a-f0-9]{64}',digest)
    f=dest/path.split('/')[-1]
    subprocess.run(['curl','--proto','=https','--proto-redir','=https','-fLsS','--retry','1','--connect-timeout','12','--max-time','45','--max-filesize',size,'https://deb.debian.org/debian/'+path,'-o',f],check=True)
    verify_file(f, int(size), digest)
with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
    list(pool.map(fetch,rows))
PY
cp "$inputs/Dockerfile" "$tmp/Dockerfile"
cp "$review/entrypoint.sh" "$tmp/entrypoint.sh"
# Keep compressed archive duplicates and logs out of the build context.
printf '%s\n' '*' '!Dockerfile' '!entrypoint.sh' '!debs/' '!debs/*.deb' '!node/' '!node/node' '!payload/' '!payload/**' '!browsers/' '!browsers/**' > "$tmp/.dockerignore"
stage=PINNED_IMAGE
"${docker_local[@]}" pull --platform linux/amd64 "$base" >/dev/null
[[ $( "${docker_local[@]}" image inspect --format '{{.Id}}' "$base" ) = sha256:f1952adcbdce8c2687d152ce5685ae0e541bdbd73963e8a255f8f629ebf71b23 ]]
stage=OFFLINE_BUILD
if BUILDKIT_PROGRESS=plain "${docker_local[@]}" build --platform linux/amd64 --network none --pull=false -t "$img" "$tmp" >"$tmp/docker-build.log" 2>&1; then
  :
else
  build_rc=$?
  # Emit only a fixed signature label. Never print build text or mask failure.
  log="$tmp/docker-build.log"
  if grep -aFq 'No space left on device' "$log"; then
    reason=DISK_FULL
  elif grep -aFq 'Pathname to install is not absolute' "$log"; then
    reason=APT_LOCAL_PATH
  elif grep -aEq 'unmet dependencies|Unable to correct problems|held broken packages' "$log"; then
    reason=APT_DEPENDENCIES
  elif grep -aEq 'dpkg: error|Sub-process /usr/bin/dpkg returned an error' "$log"; then
    reason=DPKG_ERROR
  elif grep -aEq 'failed to compute cache key|failed to calculate checksum|COPY failed:' "$log"; then
    reason=BUILD_CONTEXT
  elif grep -aEq 'failed to resolve source metadata|failed to fetch anonymous token|toomanyrequests:' "$log"; then
    reason=BASE_RESOLUTION
  elif grep -aEq 'Cannot connect to the Docker daemon|error during connect:' "$log"; then
    reason=DOCKER_CONNECTION
  else
    reason=UNCLASSIFIED
  fi
  printf 'A1812_V3_WEBKIT_320_BUILD_SIGNATURE=%s\n' "$reason"
  exit "$build_rc"
fi
stage=ISOLATED_WEBKIT
"${docker_local[@]}" run --rm --name "$ctr" --network none --read-only --user 1000:1000 \
  --cap-drop ALL --security-opt no-new-privileges --pids-limit 128 --shm-size 256m \
  --tmpfs /tmp:rw,nosuid,nodev,size=768m,mode=1777 \
  -e HOME=/tmp -e M181_ENGINE=webkit -e M181_WIDTH=320 \
  "$img" >"$tmp/runtime.log" 2>&1 || {
    # Never emit raw browser logs or payload data; at most five bounded markers.
    grep -aE '^A1812_V3_WEBKIT_320_TRACE phase=(modules|runtime-invariants|predecessor-manifest|adopted-manifest|fixture-digests|loopback-listener|temporary-input|predecessor-overlay|adopted-overlay|browser-launch|browser-version|predecessor-ui|home-add-gallery-(Tops|Bottoms)|explicit-owner-review-(Tops|Bottoms)|predecessor-v3-download|adopted-open|adopted-sign-in|adopted-empty|adopted-chooser|adopted-submit|adopted-commit-message|adopted-view-refresh|adopted-readback|adopted-jpeg-and-fields|adopted-outfit-and-id|adopted-reopen)$' "$tmp/runtime.log" | tail -n 1 || :
    grep -aE '^A1812_V3_WEBKIT_320_HOLD phase=(setup|cleanup|modules|runtime-invariants|predecessor-manifest|adopted-manifest|fixture-digests|loopback-listener|temporary-input|predecessor-overlay|adopted-overlay|browser-launch|browser-version|predecessor-ui|home-add-gallery-(Tops|Bottoms)|explicit-owner-review-(Tops|Bottoms)|predecessor-v3-download|adopted-open|adopted-sign-in|adopted-empty|adopted-chooser|adopted-submit|adopted-commit-message|adopted-view-refresh|adopted-readback|adopted-jpeg-and-fields|adopted-outfit-and-id|adopted-reopen)$' "$tmp/runtime.log" | tail -n 1 || :
    grep -aE '^A1812_V3_WEBKIT_320_BOOT_HOLD phase=(HISTORICAL_BUILD|ADOPTED_BUILD|WEBKIT)$' "$tmp/runtime.log" | tail -n 1 || :
    grep -aE '^A1812_V3_WEBKIT_320_IMPORT_CONFIRMATION state=(not-seen|accepted|rejected|handler-error)$' "$tmp/runtime.log" | tail -n 1 || :
    grep -aE '^A1812_V3_WEBKIT_320_IMPORT_STATUS state=(committed|canceled|missing-original-checksum|conflicting-original-checksum|duplicate-original|organization-version|organized-wardrobe|busy-cover|outfit-category-review|missing-original|wardrobe-locked|other|empty|unavailable)$' "$tmp/runtime.log" | tail -n 1 || :
    exit 78
  }
stage=EXACT_RECEIPT
values=$("$tmp/node/node" "$review/verify.mjs" "$tmp/runtime.log")
[[ $values =~ ^([a-f0-9]{64})[[:space:]]([a-f0-9]{64})$ ]]
receipt=${BASH_REMATCH[1]}
backup=${BASH_REMATCH[2]}
stage=CLEANUP
"${docker_local[@]}" image rm "$img" >/dev/null
remaining_container=$("${docker_local[@]}" ps -a --format '{{.Names}}' --filter "name=^/${ctr}$")
remaining_image=$("${docker_local[@]}" image ls --format '{{.ID}}' --filter "reference=$img")
[[ -z $remaining_container && -z $remaining_image ]]
rm -rf -- "$tmp"
[[ ! -e $tmp ]]
trap - EXIT
printf 'A1812_V3_WEBKIT_320_OK older=%s adopted=%s ci=%s backup_sha256=%s receipt_sha256=%s originals=2 outfits=1 reopen=true synthetic_auth=true cleanup=verified\n' "$older" "$adopted" "$GITHUB_SHA" "$backup" "$receipt"
