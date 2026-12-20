#!/usr/bin/env bash
set -euo pipefail
umask 077
test "$GITHUB_REPOSITORY" = nickhaney916-lang/Closet-Current
test "$GITHUB_ACTOR_ID" = 340202496
test "$GITHUB_REF" = refs/heads/research/assignment47-camera-ci-review-HOLD
test "$GITHUB_EVENT_NAME" = workflow_dispatch
test "$GITHUB_RUN_ATTEMPT" = 1
[[ $GITHUB_SHA =~ ^[a-f0-9]{40}$ && $GITHUB_RUN_ID =~ ^[0-9]+$ ]]
[[ $GITHUB_REF_PROTECTED = true && $RUNNER_ENVIRONMENT = github-hosted ]]
case "$APPROVED_LANE:${JPEG_SIGNED_WIDTH:-}" in
  fifth-webkit-signed:320|fifth-webkit-signed:390|fifth-webkit-signed:430) export JPEG_SIGNED_WIDTH ;;
  *) exit 78 ;;
esac
[[ $GITHUB_WORKSPACE = "$PWD" && $(git -C ci-inputs rev-parse HEAD) = "$GITHUB_SHA" ]]
[[ -z $(git -C ci-inputs status --porcelain) && $(git -C _adopted rev-parse HEAD) = 4d6707271af689941169cb9baa9a6867eefdab5c ]]
[[ -z $(git -C _adopted status --porcelain) ]]
[[ $(git -C _adopted rev-parse 'HEAD^{tree}') = f8a78d0953e0f22aa7cb1f9ced79248c822c1b71 ]]
test "$(id -u)" -ne 0
test "$(uname -m)" = x86_64
grep -Fxq 'ID=ubuntu' /etc/os-release
grep -Fxq 'VERSION_ID="22.04"' /etc/os-release
export LC_ALL=C
unset DOCKER_HOST DOCKER_CONTEXT DOCKER_TLS DOCKER_TLS_VERIFY DOCKER_CERT_PATH DOCKER_AUTH_CONFIG
w="$(mktemp -d "${RUNNER_TEMP:?}/closet-runtime-probe.XXXXXXXX")"
trap 'rm -rf -- "$w"' EXIT
mkdir "$w/home" "$w/docker" "$w/browser"
export HOME="$w/home" DOCKER_CONFIG="$w/docker"
d=(docker --host unix:///var/run/docker.sock)
phase=DOCKER_HOST
trap 'printf "HOLD: %s\n" "$phase"; exit 78' ERR
read -r ver platform < <("${d[@]}" version --format '{{.Server.Version}} {{.Server.Os}}/{{.Server.Arch}}' 2>"$w/docker.err")
test "$platform" = linux/amd64
[[ "$ver" =~ ^([0-9]+)\. ]]
(( BASH_REMATCH[1] >= 28 ))
phase=DOCKER_FIREWALL_CHAIN
sudo -n iptables -w 5 -C FORWARD -j DOCKER-USER >"$w/iptables.log" 2>&1
phase=CLI_PROVENANCE
release=https://github.com/supabase/cli/releases/download/v3.6.0
archive=supabase_3.6.0_linux_amd64.tar.gz
original="$PWD"
cd "$w"
curl -fsSL --proto '=https' --proto-redir '=https' --connect-timeout 10 --max-time 90 -o "$archive" "$release/$archive" >"$w/curl.log" 2>&1
echo "cbba6a39960ff3b4ca8c8052c0ae41dd150d15f0fa50fe1d86e29e2e96890327  $archive" | sha256sum -c --status
tar -xzf "$archive" --no-same-owner --no-same-permissions -- supabase
test -f supabase && test ! -L supabase
echo '3451936986c6d57470abe8237dbb8cfc4e7bf503aa37be23dc1ee2c672c6da5b  supabase' | sha256sum -c --status
test "$(env -i PATH=/usr/bin:/bin HOME="$w/home" SUPABASE_TELEMETRY_DISABLED=true timeout 8 ./supabase --version 2>"$w/cli.log")" = 3.6.0
phase=REVIEW_INPUTS
cd "$original"
# Work only on explicit, pinned inputs copied to a private directory outside the checkout.
cd ci-inputs
sha256sum -c --status <<'PINNED_INPUTS'
d79973f36adb1a930b5071549b92fc8e6a4f339daf1a80e92290741190d362d4  fifth-browser-review/witness.mjs
e75b59ab97c18ff778b559b2c753a0d0cb24f32e5c088950879d66969c30cb1e  fifth-browser-review/top.jpg
fc2ac24c2403be631a65e0ab9077b975b649082b7e31a70112604db5229ceb1d  fifth-browser-review/bottom.jpg
2b86c6cf687f4f97fdeaf8d988aef4336056a6eba95824a04d76fe60c91b7d6a  m181-webkit-review/Dockerfile
0773488209a481b1d51db97504581a4fd129598d5da7d6cc30357f8ff1d802e1  m181-webkit-review/packages.tsv
9a4148192c2007ea2203fe2134d4381441e79ad27946f90e86de1e7d423f8c85  m181-webkit-review/run.sh
d1742f152bc0bfaf35661a0fa7c9312d12e6824e7f1ef7c620781b57277ce453  signed-stack-review/images.json
9832a5756f33fd2ddae50c3fc4bcbf0efd776db2f976dffb282f89efa055c792  signed-stack-review/qualify.py
ca94ff5a03ed14180cf515c0d97272188598f31cf67905bfd84052d7f7ade1cd  signed-storage-review/adapter.py
7b28ce62334d5e23af851867dffe5e64e00063a46430700b680c37af3b26d662  signed-storage-review/catalog.py
34795875f8c18fdc0540f115093f8a17d43eb40f91aeac5731fbd39f60882959  signed-storage-review/fixture.jpg
126fc916eea522c989afa7a85a2ccc7d4404382d67012a7bc53df5825df58b1c  signed-storage-review/fixture_witness.py
a09c558b9dfded921b1c544969a1592b5105d2f9a6b6d4ebfee7cebb0890e637  signed-storage-review/namespace_guard.py
4ff061273659e6dd3afd83c65c3efc9ed38addc2eeb0b50854a4f890925cfc59  signed-storage-review/relay.py
1d27cdaff13d24781ca7c16f3da800599b2110137bdb81bf82174a8184b635b0  signed-storage-review/storage_lane.py
7b5ce0c5f61ba9f7a55280a70805639f14ace69b8501febe50a7a70b541cd9fc  jpeg-webkit-signed-review/unix_fixture_listener.py
1c0729d1b96e614e544cacbc3b2412a52115ff3dece6a4ec2d214d0df57a39dc  jpeg-webkit-signed-review/live_fixture_smoke.py
b0ab8fa874591283e072130309cdfe4f2b20cddebaa5bc4c74797ff5d3adc3e5  jpeg-webkit-signed-review/fixed-backend.mjs
e258e84ebc4a23d49e06f78c4c04e837e790282afcbb955ec8921703d4e8d5d5  fifth-webkit-signed-review/route-policy.mjs
27d71d78a694909ca568f7883347f2f4f9683fc1ea9e3e8555c406998d4f9beb  fifth-webkit-signed-review/signed-fifth.patch.b64
7d45cb9669a890fd278ed23bb97a59422e9b3ac64693dbf7655dddd7bbbedd81  fifth-webkit-signed-review/runner.mjs
ea2a1d94f77aa355b717738131db2ec3cccaf84f69b3b811573dfa041398bbac  fifth-webkit-signed-review/entrypoint.sh
6692b07bd767557370e008f29cb1eae43d42a4aa0cdafb1e513274575e6b20e5  fifth-webkit-signed-review/webkit_lane.py
PINNED_INPUTS
mkdir -p "$w"/{m181-webkit-review,signed-stack-review,signed-storage-review}
cp m181-webkit-review/run.sh "$w/m181-webkit-review/"
cp signed-stack-review/{qualify.py,images.json} "$w/signed-stack-review/"
cp signed-storage-review/{adapter.py,catalog.py,fixture.jpg,fixture_witness.py,namespace_guard.py,relay.py,storage_lane.py} "$w/signed-storage-review/"
cp fifth-webkit-signed-review/webkit_lane.py jpeg-webkit-signed-review/unix_fixture_listener.py "$w/signed-storage-review/"
patch="$w/signed-fifth.patch"
base64 --decode fifth-webkit-signed-review/signed-fifth.patch.b64 > "$patch"
printf '%s  %s\n' 7b67d38c23309475a47c53670b7b62e784321f40df975026536d0920568f5174 "$patch" | sha256sum -c --status
cd "$w"
git apply --check --whitespace=error "$patch"
git apply --whitespace=error "$patch"
sha256sum -c --status <<'STAGED_INPUTS'
392987510c02236fa986746530153c9a9eb2ca2449666eec867a849e63ece7f0  m181-webkit-review/run.sh
21b31d1f019cd8582f20fdc8af5e3c24f5233243fd329b4392972cf8bf1f8281  signed-stack-review/qualify.py
989adec73f99ccb7c61bb7033a9461601feb5bbcb59efe67f43e0f5a14a849a9  signed-storage-review/storage_lane.py
STAGED_INPUTS
cd "$original"
phase=LISTENER_PREFLIGHT
# Exercise the reviewed, no-browser TLS and socket cleanup witness first.
[[ $(id -u) -gt 0 && $(id -g) -gt 0 ]]
mkdir "$w/smoke"
cp ci-inputs/jpeg-webkit-signed-review/{unix_fixture_listener.py,live_fixture_smoke.py} "$w/smoke/"
env -i HOME="$w/home" PATH=/usr/bin:/bin LC_ALL=C /usr/bin/timeout 30s /usr/bin/python3 -B "$w/smoke/live_fixture_smoke.py"
phase="SIGNED_FIFTH_WEBKIT_$JPEG_SIGNED_WIDTH"
bash "$w/m181-webkit-review/run.sh" "$w"
phase=FINAL_CLEANUP
receipt=$(cat "$w/browser/result")
rm -rf -- "$w"
[[ ! -e $w ]]
trap - EXIT
printf '%s\n' "$receipt"
printf 'FIFTH_WEBKIT_%s_OK adopted=%s ci=%s commits=1 faults=1 signed_reload=true cleanup=verified\n' "$JPEG_SIGNED_WIDTH" "$(git -C _adopted rev-parse HEAD)" "$GITHUB_SHA"
