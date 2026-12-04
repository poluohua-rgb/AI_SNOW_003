#!/usr/bin/env bash
# Decode the reference video to lossless PNG frames in out/ref/0001.png ...
# File NNNN is t = (N-1)/30 s, the same numbering as out/frames and as ffmpeg.
# Gap-analysis frame fN is this file N+1.
set -euo pipefail
cd "$(dirname "$0")/../.."
REF="${REF_VIDEO:-reference/AI_SNOW_003.mp4}"
STORE="/cursor/stores/bc-8e04081f-d3ac-483e-b7aa-f8fb9d63dc55/uploads/AI_SNOW_003_34fc.mp4"
if [[ ! -f "$REF" && -f "$STORE" ]]; then
  mkdir -p reference
  cp "$STORE" "$REF"
fi
mkdir -p out/ref
if [[ -f out/ref/1110.png ]]; then
  echo "out/ref already has 1110 frames"
  exit 0
fi
ffmpeg -y -v error -i "$REF" -start_number 1 out/ref/%04d.png
echo "wrote $(ls out/ref | wc -l) frames"
