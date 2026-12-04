#!/usr/bin/env python3
"""On-screen layout, size and path scores.

Projects the staged actors and camp rings through the same camera the director
uses, and compares them with the gap-analysis boxes. Positions are percent of
the frame. A colour-blob detector was tried on the frames and rejected: snow
and the fence steal the boxes, so sizes from it are not a score.

    node tools/fidelity/project.mjs
    python3 tools/fidelity/layout.py
"""
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]

def main():
    proc = subprocess.run(['node', 'tools/fidelity/project.mjs'], cwd=ROOT, capture_output=True, text=True)
    if proc.returncode != 0:
        sys.stderr.write(proc.stderr)
        sys.exit(proc.returncode)
    data = json.loads(proc.stdout)
    if len(sys.argv) > 1:
        Path(sys.argv[1]).write_text(proc.stdout)
    for r in data['checks']:
        e = r['err']
        print(f"{r['shot']} {r['id']:8} f{r['file']:<4} "
              f"dCx {e.get('cx', '-'):>6} dCy {e.get('cy', '-'):>6} "
              f"dH {e.get('h', '-'):>6} size% {r['size_err_h_pct']}")
    for s in data['shots']:
        print(f"  {s['id']} layout rms {s['layout_rms_px']} px   size rms {s['size_err_h_pct_rms']}%")

if __name__ == '__main__':
    main()
