#!/bin/sh
# Rebuilds every site model from the client's files, then compresses them.
# Usage: ./build-all.sh <folder with the raw .glb files> <out-dir> [python]
set -e
cd "$(dirname "$0")"
RAW=$1; OUT=$2; PY=${3:-python3}
mkdir -p "$OUT/web"
pids=""
run() { "$PY" "$@" & pids="$pids $!"; }
run reagan.py "$RAW/rrc.glb" "$OUT"
run lewisville.py "$RAW/lew1.glb" "$RAW/lew2.glb" "$OUT"
run leander.py "$RAW/leander.glb" "$OUT"
run centro.py "$RAW/centro.glb" "$OUT"
run rio.py "$RAW/rio-acre.glb" "$RAW/rio-commercial.glb" "$OUT"
for p in $pids; do wait "$p"; done
for f in "$OUT"/*.glb; do node ../compress-site-model.mjs "$f" "$OUT/web/$(basename "$f")"; done
