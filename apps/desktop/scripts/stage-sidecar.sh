#!/usr/bin/env bash
# Builds the C++ analysis worker and stages it as a Tauri sidecar (bundle.externalBin), named with the
# Rust target triple as Tauri requires. Run from apps/desktop (npm run stage-sidecar).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
TRIPLE="$(rustc -vV | sed -n 's/^host: //p')"
cmake -S "$ROOT/engine" -B "$ROOT/engine/build" -G Ninja -DCMAKE_BUILD_TYPE=Release >/dev/null
cmake --build "$ROOT/engine/build" --target submotif-analyze >/dev/null
mkdir -p "$ROOT/apps/desktop/src-tauri/binaries"
EXT=""; [[ "$TRIPLE" == *windows* ]] && EXT=".exe"
cp "$ROOT/engine/build/submotif-analyze$EXT" "$ROOT/apps/desktop/src-tauri/binaries/submotif-analyze-$TRIPLE$EXT"
echo "staged submotif-analyze for $TRIPLE"
