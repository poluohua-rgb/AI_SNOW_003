#!/usr/bin/env bash
# Renders the ad frame by frame in headless Chrome (exactly 30 fps, 720x900) and muxes the audio track.
# Needs the dev server (npm run dev) or a preview server running; pass its address in URL if it is not the default.
# Usage: tools/record.sh [output.mp4]
set -euo pipefail
cd "$(dirname "$0")/.."
OUT=${1:-out/ai-shot-003.mp4}
URL=${URL:-http://127.0.0.1:5173/}
rm -rf out/frames
mkdir -p out/frames "$(dirname "$OUT")"
node tools/capture.mjs --out out/frames --url "$URL" --fps 30 --duration 37.0
ffmpeg -y -v error -framerate 30 -i out/frames/%04d.png -i public/assets/audio.m4a \
  -c:v libx264 -pix_fmt yuv420p -crf 16 -preset medium -c:a copy -movflags +faststart "$OUT"
echo "wrote $OUT"
