#!/usr/bin/env bash
set -euo pipefail

# Run with Emscripten 4.0.21 active, CMake 4.1.3 and Ninja 1.13.0.
# The caller supplies a clean libjpeg-turbo source checkout and a build directory.
jpeg_source="$(realpath "$1")"
build_dir="$(realpath -m "$2")"
app_root="$(cd "$(dirname "$0")/../.." && pwd)"
test "$(git -C "$jpeg_source" rev-parse HEAD)" = af9c1c268520a29adf98cad5138dafe612b3d318
test -z "$(git -C "$jpeg_source" status --porcelain)"
emcc --version | sed -n '1p' | grep -F '4.0.21'

emcmake cmake -S "$jpeg_source" -B "$build_dir" -G Ninja \
  -DENABLE_SHARED=OFF -DENABLE_STATIC=ON -DWITH_SIMD=OFF \
  -DWITH_TURBOJPEG=OFF -DCMAKE_BUILD_TYPE=Release
cmake --build "$build_dir" --target jpeg-static

emcc -Oz -I"$jpeg_source/src" -I"$build_dir" \
  "$app_root/vendor/strict-jpeg/validate.c" "$build_dir/libjpeg.a" \
  --no-entry -sMODULARIZE=1 -sEXPORT_ES6=1 -sENVIRONMENT=web,worker,node \
  -sALLOW_MEMORY_GROWTH=1 -sMAXIMUM_MEMORY=201326592 -sABORTING_MALLOC=0 \
  -sEXPORTED_FUNCTIONS=_validate_jpeg,_malloc,_free -sEXPORTED_RUNTIME_METHODS=HEAPU8 \
  -o "$app_root/public/strict-jpeg-core.mjs"
chmod 644 "$app_root/public/strict-jpeg-core.wasm"
