#!/bin/bash
set -euo pipefail
umask 077
w="$1"
node_bin="$2"
stage() { printf 'ROLLBACK_STAGE=%s\n' "$1" >&2; }
test "$(id -u)" -ne 0
cd "$w"
stage CHROMIUM_PREFLIGHT
/usr/bin/timeout --kill-after=5s 90s "$node_bin" "$w/runner-preflight.mjs" --qualification-only >"$w/preflight.json"
/usr/bin/python3 - "$w/preflight.json" <<'PY'
import json, sys
from pathlib import Path
p=Path(sys.argv[1])
assert 0 < p.stat().st_size < 4096
got=json.loads(p.read_bytes())
expected={'qualificationOnly':True,'appTestsRun':0,'chromium':'141.0.7390.37',
        'chromiumSandboxEvidence':True,'scope':'chromium-only','loopbackOnly':True}
assert got == expected
assert all(type(got[k]) is type(v) for k,v in expected.items())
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
for width in 320 390 430; do
  stage "CHROMIUM_$width"
  out="$w/rollback-$width"
  test ! -e "$out"
  A1814_ROLLBACK_DIAGNOSTIC_ENGINE=chromium A1814_ROLLBACK_DIAGNOSTIC_WIDTH="$width" \
    /usr/bin/timeout --kill-after=5s 150s "$node_bin" scripts/test-mission3-default-atomic-import-browser.mjs "$out"
  test -s "$out/results.json"
done
stage RECEIPT_VERIFICATION
/usr/bin/python3 "$w/check-partial-rollback.py" "$w/rollback-320/results.json" "$w/rollback-390/results.json" "$w/rollback-430/results.json" >"$w/rollback-receipt.json"
stage SUCCESS
