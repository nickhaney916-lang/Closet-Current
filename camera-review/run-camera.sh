#!/bin/bash
set -euo pipefail
umask 077
w="$1"
node_bin="$2"
stage() { printf 'CAMERA_STAGE=%s\n' "$1" >&2; }
test "$(id -u)" -ne 0
cd "$w"
stage CHROMIUM_PREFLIGHT
/usr/bin/timeout --kill-after=5s 90s "$node_bin" "$w/runner-preflight.mjs" --qualification-only >"$w/preflight.json"
/usr/bin/python3 - "$w/preflight.json" <<'PY'
import json, sys
from pathlib import Path
p=Path(sys.argv[1])
assert 0 < p.stat().st_size < 4096
observed=json.loads(p.read_bytes())
wanted={'qualificationOnly':True,'appTestsRun':0,'chromium':'141.0.7390.37',
        'chromiumSandboxEvidence':True,'scope':'chromium-only','loopbackOnly':True}
assert observed == wanted
assert all(type(observed[k]) is type(v) for k,v in wanted.items())
PY
stage EXACT_NATIVE_DEPENDENCIES
"$node_bin" - <<'NODE'
const assert = require('node:assert/strict');
assert.equal(process.version, 'v22.23.1');
assert.equal(require('playwright/package.json').version, '1.56.1');
assert.equal(require('playwright-core/package.json').version, '1.56.1');
assert.equal(require('sharp').versions.sharp, '0.34.3');
NODE
stage EXACT_APP_BUILD
cd "$w/app"
/usr/bin/timeout --kill-after=5s 60s "$node_bin" scripts/build.mjs
(cd dist && LC_ALL=C find . -type f -print0 | LC_ALL=C sort -z | xargs -0 -r sha256sum) >"$w/dist.sha256"
test "$(wc -l <"$w/dist.sha256")" -eq 95
printf '%s  %s\n' 29c6589a9e97e1a017c8de9453ce03bec7042af1b392baa58614c89318709ccd "$w/dist.sha256" | sha256sum -c --status -
stage CHROMIUM_CAMERA
out=benchmark/camera-to-closet-75
test ! -e "$out"
/usr/bin/timeout --kill-after=5s 300s "$node_bin" scripts/test-camera-to-closet-79-browser.mjs --chromium-only
stage RECEIPT_VERIFICATION
test -f "$out/screenshots-manifest.json"
/usr/bin/python3 "$w/chromium-camera-receipt-review.py" "$out/results.json" --chromium-only >"$w/camera-receipt.json"
stage SUCCESS
