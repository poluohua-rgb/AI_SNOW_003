#!/usr/bin/env python3
"""Scores harness renders against the reference statistics, per material.

Usage: python3 tools/assets/score.py <run_dir> [--ref-frames /tmp/ref/frames] [--sheet out.png]
<run_dir> comes from tools/assets/capture.mjs (beauty/, id/, cats.json). Writes <run_dir>/score.json.

Our pixels for a material: harness category mask inside the reference rectangle grown by 'grow' px
(default 80), eroded by 2 px; if that leaves fewer than 400 px, the whole-frame category mask is used
(reported as 'frame'). Renders get a JPEG q80 round trip to match the reference's codec loss.
"""
import argparse
import io
import json
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, os.path.dirname(__file__))
from stats import compare, erode, keep_mask, merge, region_stats  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
ap = argparse.ArgumentParser()
ap.add_argument('run')
ap.add_argument('--ref-frames', default='/tmp/ref/frames')
ap.add_argument('--sheet', default=None)
args = ap.parse_args()

regions = json.load(open(os.path.join(HERE, 'regions.json')))
refstats = json.load(open(os.path.join(HERE, 'ref-stats.json')))
cats = {k: np.array([int(v[i:i + 2], 16) for i in (1, 3, 5)]) for k, v in json.load(open(os.path.join(args.run, 'cats.json')))}


def load(kind, f, jpeg=False):
    im = Image.open(os.path.join(args.run, kind, f'{f:04d}.png')).convert('RGB')
    if jpeg:
        b = io.BytesIO()
        im.save(b, 'JPEG', quality=80)
        im = Image.open(b).convert('RGB')
    return np.asarray(im)


def ref_frame(f):
    for ext in ('jpg', 'png'):
        p = os.path.join(args.ref_frames, f'{f:04d}.{ext}')
        if os.path.exists(p):
            return Image.open(p).convert('RGB')
    raise FileNotFoundError(p)


results = {}
crops = []
for name, spec in regions.items():
    if name.startswith('_'):
        continue
    cols = [cats[c] for c in (spec['cat'] if isinstance(spec['cat'], list) else [spec['cat']])]
    grow = spec.get('grow', 80)
    parts, how, boxes = [], [], []
    for entry in spec['ref']:
        f, x0, y0, x1, y1 = entry[:5]
        beauty = load('beauty', f, jpeg=True)
        idimg = load('id', f).astype(int)
        cm = np.zeros(idimg.shape[:2], bool)
        for col in cols:
            cm |= np.abs(idimg - col).max(-1) < 14
        wx0, wy0, wx1, wy1 = entry[5] if len(entry) > 5 else spec.get('win', [x0 - grow, y0 - grow, x1 + grow, y1 + grow])
        win = np.zeros(cm.shape, bool)
        win[max(0, wy0):wy1, max(0, wx0):wx1] = True
        cm = erode(cm, 2) & keep_mask(beauty, spec.get('keep'))
        m = cm & win
        mode = 'win'
        if m.sum() < 400:
            m = cm
            mode = 'frame'
        if m.sum() < 60:
            how.append('missing')
            continue
        parts.append(region_stats(beauty, m))
        how.append(mode)
        ys, xs = np.nonzero(m)
        cx, cy = int(np.median(xs)), int(np.median(ys))
        w, h = x1 - x0, y1 - y0
        boxes.append((f, (x0, y0, x1, y1), (cx - w // 2, cy - h // 2, cx - w // 2 + w, cy - h // 2 + h)))
    ours = merge(parts)
    if not ours:
        results[name] = {'cat': spec['cat'], 'missing': True, 'how': how}
        print(f'{name}: no pixels of {spec["cat"]}')
        continue
    c = compare(refstats[name], ours)
    c.update({'cat': spec['cat'], 'how': how, 'n': ours['n'],
              'ref_rgb': '#%02x%02x%02x' % tuple(int(v) for v in refstats[name]['rgb']),
              'our_rgb': '#%02x%02x%02x' % tuple(int(v) for v in ours['rgb']),
              'ref_sd': [round(v, 1) for v in refstats[name]['sd']], 'our_sd': [round(v, 1) for v in ours['sd']],
              'diag': {k: [refstats[name].get(k), ours.get(k)] for k in ('spec16', 'spec32', 'orient')}})
    results[name] = c
    if boxes:
        crops.append((name, boxes[0]))

print(f"{'material':12s} {'score':>5s} {'dE':>5s} {'sdL':>5s} {'spec':>5s} {'orient':>6s}  ref      ours     how")
scores = []
for k, r in results.items():
    if r.get('missing'):
        print(f'{k:12s}  missing ({r["cat"]})')
        continue
    scores.append(r['score'])
    print(f"{k:12s} {r['score']:5.3f} {r['dE']:5.1f} {r['sd_ratio'][0]:5.2f} {r['spec_db'] if r['spec_db'] is not None else '-':>5} {r['orient']:6.3f}  "
          f"{r['ref_rgb']}  {r['our_rgb']}  {','.join(r['how'])}{'  PASS' if r['pass'] else ''}")
print(f'mean score {np.mean(scores):.3f} over {len(scores)} materials')
json.dump({'materials': results, 'mean': round(float(np.mean(scores)), 3)}, open(os.path.join(args.run, 'score.json'), 'w'), indent=1)

if args.sheet:
    font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 12)
    S = 150
    sheet = Image.new('RGB', (4 * (2 * S + 12), ((len(crops) + 3) // 4) * (S + 18)), (25, 25, 30))
    for i, (name, (f, rb, ob)) in enumerate(crops):
        x, y = (i % 4) * (2 * S + 12), (i // 4) * (S + 18)
        ref = ref_frame(f).crop(rb)
        ours = Image.open(os.path.join(args.run, 'beauty', f'{f:04d}.png')).convert('RGB').crop(ob)
        for j, im in enumerate((ref, ours)):
            im = im.copy()
            im.thumbnail((S, S))
            sheet.paste(im, (x + j * (S + 2), y + 16))
        r = results[name]
        ImageDraw.Draw(sheet).text((x + 2, y + 1), f"{name} {r['score']:.2f} dE{r['dE']:.0f}", fill=(255, 230, 90), font=font)
    sheet.save(args.sheet)
    print('sheet', args.sheet)
