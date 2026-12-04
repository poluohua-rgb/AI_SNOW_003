#!/usr/bin/env bash
# cmp.sh <name> <t1,t2,...> [cols] [scale]  -> /tmp/work/<name>.png
set -e
rm -rf /tmp/work/shots && mkdir -p /tmp/work/shots
node tools/capture.mjs --out /tmp/work/shots --times "$2" 2>&1 | grep -v "^wrote" || true
python3 tools/compare.py /tmp/ref/frames /tmp/work/shots /tmp/work/$1.png "$2" ${3:-4} ${4:-0.35} ${5:-}
