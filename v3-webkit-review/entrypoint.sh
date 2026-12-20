#!/usr/bin/env bash
set -euo pipefail
[[ ${M181_ENGINE:-} = webkit && ${M181_WIDTH:-} = 320 && $(id -u) = 1000 && $(node -v) = v22.23.1 ]]
grep -Eq '^NoNewPrivs:[[:space:]]+1$' /proc/self/status
[[ $(tail -n +3 /proc/net/dev | cut -d: -f1 | tr -d ' ') = lo ]]
[[ ! -S /var/run/docker.sock ]]
mkdir /tmp/m181
cp -R /opt/m181/. /tmp/m181/
cd /tmp/m181
trap 'printf "A1812_V3_WEBKIT_320_BOOT_HOLD phase=%s\n" "$phase"' ERR
phase=HISTORICAL_BUILD
(cd older && node scripts/build.mjs)
phase=ADOPTED_BUILD
(cd adopted && node scripts/build.mjs)
phase=WEBKIT
printf "%s\n" "A1812_V3_WEBKIT_320_TRACE phase=modules"
node runner.mjs "$PWD/older/dist" "$PWD/adopted/dist" "$PWD/fixtures"
