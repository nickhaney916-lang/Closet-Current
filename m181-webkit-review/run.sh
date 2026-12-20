#!/usr/bin/env bash
set -euo pipefail
export LC_ALL=C
adopted=4d6707271af689941169cb9baa9a6867eefdab5c
tree=f8a78d0953e0f22aa7cb1f9ced79248c822c1b71
base=docker.io/library/debian@sha256:110eb7328fd5fe79e6ffe98b9049db1d444f645f6978f5b3575aefdf998d4dea
[[ ( ${APPROVED_LANE:-} =~ ^m181-webkit-(320|wide)$ || ${APPROVED_LANE:-} = jpeg-webkit-320 ) && ${GITHUB_EVENT_NAME:-} = workflow_dispatch ]]
[[ ${GITHUB_REPOSITORY:-} = nickhaney916-lang/Closet-Current && ${GITHUB_ACTOR_ID:-} = 340202496 ]]
[[ ${GITHUB_REF:-} = refs/heads/research/assignment47-camera-ci-review-HOLD && ${GITHUB_REF_PROTECTED:-} = true && ${GITHUB_RUN_ATTEMPT:-} = 1 ]]
[[ ${GITHUB_SHA:-} =~ ^[a-f0-9]{40}$ && ${GITHUB_RUN_ID:-} =~ ^[0-9]+$ && $(uname -m) = x86_64 ]]
[[ $(git -C ci-inputs rev-parse HEAD) = "$GITHUB_SHA" ]]
src="$GITHUB_WORKSPACE/_adopted"
inputs="$GITHUB_WORKSPACE/ci-inputs/m181-webkit-review"
[[ $(git -C "$src" rev-parse HEAD) = "$adopted" && $(git -C "$src" rev-parse 'HEAD^{tree}') = "$tree" ]]
[[ -z $(git -C "$src" status --porcelain --untracked-files=no) ]]
[[ $(git -C "$src" rev-parse HEAD:scripts/test-main181-zero-proposal-native-browser.mjs) = ea1a5bdb7f0617c71695f9b0382afd6ff7d5f089 ]]
[[ $(git -C "$src" rev-parse HEAD:benchmark/locked-photo-sources.json) = 5af9b4412e861d6cb6c638e4a414aedcb813f16e ]]
printf '%s  %s\n' 0773488209a481b1d51db97504581a4fd129598d5da7d6cc30357f8ff1d802e1 "$inputs/packages.tsv" | sha256sum -c --status
git -C "$src" ls-tree -r HEAD -- public scripts/build.mjs scripts/test-main181-zero-proposal-native-browser.mjs benchmark/fixtures/commons-0003.jpg benchmark/locked-photo-sources.json |
  awk '$1!="100644" && $1!="100755"{bad=1} END{exit (bad||NR!=99)}'
unset DOCKER_HOST DOCKER_CONTEXT DOCKER_TLS DOCKER_TLS_VERIFY DOCKER_CERT_PATH DOCKER_AUTH_CONFIG
docker_local=(docker --host unix:///var/run/docker.sock)
stage=FETCH
tmp=$(mktemp -d)
img="m181-webkit-ci:${GITHUB_RUN_ID}"
ctr="m181-webkit-${GITHUB_RUN_ID}"
cleanup() {
  result=$?
  trap - EXIT
  "${docker_local[@]}" rm -f "$ctr" >/dev/null 2>&1 || :
  "${docker_local[@]}" image rm "$img" >/dev/null 2>&1 || :
  rm -rf -- "$tmp"
  if ((result)); then printf 'M181_WEBKIT_%s_HOLD phase=%s\n' "${APPROVED_LANE#m181-webkit-}" "$stage"; fi
  exit "$result"
}
trap cleanup EXIT
mkdir -p "$tmp/payload" "$tmp/debs" "$tmp/node" "$tmp/payload/node_modules/"{playwright,playwright-core} "$tmp/browsers/webkit-2215"
git -C "$src" archive HEAD -- public scripts/build.mjs scripts/test-main181-zero-proposal-native-browser.mjs benchmark/fixtures/commons-0003.jpg benchmark/locked-photo-sources.json |
  tar -x -C "$tmp/payload"
printf '%s  %s\n' cb909d7ad9c3940bfa4db0cc50b2ea7025faebe3dcec8fe80067f900760bba64 "$tmp/payload/benchmark/fixtures/commons-0003.jpg" | sha256sum -c --status
if [[ $APPROVED_LANE == jpeg-webkit-320 ]]; then
  mkdir -p "$tmp/payload/jpeg-webkit-review"
  (
    cd "$GITHUB_WORKSPACE/ci-inputs"
    sha256sum -c --status <<'JPEG_INPUTS'
e64a7cd2eb9f37b9ebab8b401862978701fc7ea48dd189f1c78e1a8a09b24739  jpeg-browser-review/jpeg-caller.mjs
d8cb5d73e633051c1b7f5b1a7fe268d7bd322ab85a483039443fdb7ea6dea9fc  jpeg-browser-review/baseline.jpg
d7b9d56acf90586db46a489889d5db7f76e5b796865bf9a1b527242ad8a73844  jpeg-browser-review/truncated-entropy.jpg
8414fe00adddafc9d02d39d801f96d150c1c7dde5ba1dfafa06b3db3a2066ff7  jpeg-browser-review/forged-eoi.jpg
75fe9b3da8f347a6a4e6cb7eabb395fee8fe5c8c88345f4b5c5424e2b6061250  jpeg-webkit-review/policy.mjs
80695a1266e7c1a65c8af285175124f432a814deba7b9d8e6c62d9a797c24c2d  jpeg-webkit-review/run.mjs
JPEG_INPUTS
    cp jpeg-browser-review/{jpeg-caller.mjs,baseline.jpg,truncated-entropy.jpg,forged-eoi.jpg} "$tmp/payload/jpeg-webkit-review/"
    cp jpeg-webkit-review/{policy.mjs,run.mjs} "$tmp/payload/jpeg-webkit-review/"
  )
fi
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
cp "$inputs/entrypoint.sh" "$tmp/entrypoint.sh"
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
  printf 'M181_WEBKIT_%s_BUILD_SIGNATURE=%s\n' "${APPROVED_LANE#m181-webkit-}" "$reason"
  exit "$build_rc"
fi
if [[ $APPROVED_LANE == jpeg-webkit-320 ]]; then
  stage=JPEG_ISOLATED_WEBKIT_320
  "${docker_local[@]}" run --rm --name "$ctr" --network none --read-only --user 1000:1000 \
    --cap-drop ALL --security-opt no-new-privileges --pids-limit 128 --shm-size 256m \
    --tmpfs /tmp:rw,nosuid,nodev,size=768m,mode=1777 \
    -e HOME=/tmp -e M181_ENGINE=webkit -e M181_WIDTH=320 -e JPEG_WEBKIT_320=1 \
    "$img" >"$tmp/runtime-jpeg.log" 2>&1 || {
      # Fixed finite diagnostic: never print raw browser output, secrets, or fixture rows.
      grep -E '^JPEG_WEBKIT_LOCAL_320_HOLD phase=WEBKIT_320_[A-Z_]+$' "$tmp/runtime-jpeg.log" | tail -n 1 || :
      exit 1
    }
  stage=JPEG_RECEIPT
  grep -qx 'M181_WEBKIT_LOOPBACK_OK' "$tmp/runtime-jpeg.log"
  grep -qx 'JPEG_WEBKIT_LOCAL_320_BEHAVIOR_OK' "$tmp/runtime-jpeg.log"
  receipt=$(sed -n 's/^JPEG_WEBKIT_LOCAL_320_RECEIPT_SHA256=\([a-f0-9]\{64\}\)$/\1/p' "$tmp/runtime-jpeg.log")
  [[ $receipt =~ ^[a-f0-9]{64}$ ]]
  printf 'JPEG_WEBKIT_LOCAL_320_OK adopted=%s ci=%s engine=webkit width=320 cases=4 downloads=0 receipt_sha256=%s synthetic_auth=true signed_backend=false\n' "$adopted" "$GITHUB_SHA" "$receipt"
elif [[ $APPROVED_LANE == m181-webkit-320 ]]; then
stage=ISOLATED_WEBKIT
"${docker_local[@]}" run --rm --name "$ctr" --network none --read-only --user 1000:1000 \
  --cap-drop ALL --security-opt no-new-privileges --pids-limit 128 --shm-size 256m \
  --tmpfs /tmp:rw,nosuid,nodev,size=768m,mode=1777 \
  -e HOME=/tmp -e M181_ENGINE=webkit -e M181_WIDTH=320 \
  "$img" >"$tmp/runtime.log" 2>&1
stage=RECEIPT
grep -q '^M181_WEBKIT_LOOPBACK_OK$' "$tmp/runtime.log"
grep -Eq '^M181_NORMAL_NATIVE_ZERO_PROPOSAL_FAIL_CLOSED_PASS \{"engine":"webkit","width":320,' "$tmp/runtime.log"
receipt=$(sed -n 's/^M181_WEBKIT_RECEIPT_SHA256=\([a-f0-9]\{64\}\)$/\1/p' "$tmp/runtime.log")
[[ $receipt =~ ^[a-f0-9]{64}$ ]]
printf 'M181_WEBKIT_320_OK adopted=%s ci=%s engine=webkit width=320 receipt_sha256=%s synthetic_auth=true\n' "$adopted" "$GITHUB_SHA" "$receipt"
else
  result=0
  for width in 390 430; do
    stage="ISOLATED_WEBKIT_$width"
    out="$tmp/runtime-$width.log"
    if ! "${docker_local[@]}" run --rm --name "$ctr" --network none --read-only --user 1000:1000 \
      --cap-drop ALL --security-opt no-new-privileges --pids-limit 128 --shm-size 256m \
      --tmpfs /tmp:rw,nosuid,nodev,size=768m,mode=1777 \
      -e HOME=/tmp -e M181_ENGINE=webkit -e "M181_WIDTH=$width" "$img" >"$out" 2>&1; then
      printf 'M181_WEBKIT_WIDE_CASE_HOLD width=%s phase=ISOLATED_WEBKIT\n' "$width"
      result=1
      continue
    fi
    stage="RECEIPT_$width"
    receipt=$(sed -n 's/^M181_WEBKIT_RECEIPT_SHA256=\([a-f0-9]\{64\}\)$/\1/p' "$out")
    if [[ ! $receipt =~ ^[a-f0-9]{64}$ ]] ||
      ! grep -q '^M181_WEBKIT_LOOPBACK_OK$' "$out" ||
      ! grep -Fq "M181_NORMAL_NATIVE_ZERO_PROPOSAL_FAIL_CLOSED_PASS {\"engine\":\"webkit\",\"width\":$width," "$out"; then
      printf 'M181_WEBKIT_WIDE_CASE_HOLD width=%s phase=RECEIPT\n' "$width"
      result=1
      continue
    fi
    printf 'M181_WEBKIT_WIDE_CASE_OK adopted=%s ci=%s engine=webkit width=%s receipt_sha256=%s synthetic_auth=true\n' "$adopted" "$GITHUB_SHA" "$width" "$receipt"
  done
  stage=WIDE_RESULT
  (( result == 0 )) || exit "$result"
  printf 'M181_WEBKIT_WIDE_OK widths=390,430\n'
fi
