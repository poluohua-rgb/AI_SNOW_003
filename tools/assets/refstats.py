#!/usr/bin/env python3
"""Measures the reference statistics of every material region in regions.json.

Usage: python3 tools/assets/refstats.py [ref_frames_dir]   (default out/ref, 1-based PNG or JPG frames)
Writes tools/assets/ref-stats.json. Only numbers are stored; no reference pixels are kept or reused.
"""
import json
import os
import sys

import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(__file__))
from stats import keep_mask, merge, region_stats  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
ref_dir = sys.argv[1] if len(sys.argv) > 1 else 'out/ref'


def frame(n):
    for ext in ('png', 'jpg'):
        p = os.path.join(ref_dir, f'{n:04d}.{ext}')
        if os.path.exists(p):
            return np.asarray(Image.open(p).convert('RGB'))
    raise FileNotFoundError(f'reference frame {n} not found in {ref_dir}')


regions = json.load(open(os.path.join(HERE, 'regions.json')))
out = {}
for name, spec in regions.items():
    if name.startswith('_'):
        continue
    parts = []
    for f, x0, y0, x1, y1 in (r[:5] for r in spec['ref']):
        img = frame(f)
        mask = np.zeros(img.shape[:2], bool)
        mask[y0:y1, x0:x1] = True
        mask &= keep_mask(img, spec.get('keep'))
        parts.append(region_stats(img, mask))
    out[name] = merge(parts)
    s = out[name]
    print(f"{name:12s} n={s['n']:6d} rgb={'#%02x%02x%02x' % tuple(int(v) for v in s['rgb'])} "
          f"L={s['lab'][0]:.1f} sdL={s['sd'][0]:.1f} spec16={s['spec16'] and [v and round(v, 2) for v in s['spec16']]}")
json.dump(out, open(os.path.join(HERE, 'ref-stats.json'), 'w'), indent=1)
