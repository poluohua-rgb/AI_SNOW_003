#!/usr/bin/env python3
"""Fits tune.json (per-texture linear-light gain and contrast) from a scored harness run.

Usage: python3 tools/assets/tune.py <run_dir> [--rate 0.8]
Then: python3 tools/assets/bake.py && node tools/assets/capture.mjs --out <next> && python3 tools/assets/score.py <next>

Gain moves each texture's rendered mean colour towards the reference (ratio in linear light, damped by
--rate); contrast moves the L standard deviation ratio towards 1. Both are fitted under the current render
pipeline, so refit after any lighting or tone-mapping change.
"""
import argparse
import json
import os

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
# region -> textures it drives (the first is fitted; the rest share its values)
TEXTURES = {
    'snow': ['snow'], 'dirt': ['dirt_patch'], 'fence_bark': ['bark'], 'fence_band': ['band_blue'],
    'fence_band_red': ['band_red'], 'roof_blue': ['roof_blue'], 'roof_gold': ['roof_gold'], 'furnace': ['metal'],
    'tower_wood': ['tower_log'], 'town_wall': ['wall_banner', 'stone_blocks'], 'town_roof': ['roof_town'],
    'bear_white': ['bear_fur'], 'bear_scales': ['bear_scales'], 'parka': ['parka_chief', 'parka_chief_sleeve'],
    'meat': ['meat'], 'sticks': ['split_wood'], 'charred': ['charred'], 'fence_orange': ['stake'],
}
LIMITS = {'gain': (0.25, 6.0), 'contrast': (0.25, 2.5), 'chroma': (0.6, 1.6), 'tone': (-0.3, 0.3), 'detail': (0.25, 3.0)}

# Near-white albedos only clip under more gain; their brightness comes from the material's emissive lift.
GAIN_MAX = {'bear_fur': 1.2, 'snow': 1.2}
# Character textures keep at least this much fine detail when --detail fits the spectrum.
DETAIL_MIN = {k: 0.6 for k in ('bear_fur', 'bear_scales', 'parka_chief', 'parka_chief_sleeve')}


def lin(hexc):
    c = np.array([int(hexc[i:i + 2], 16) for i in (1, 3, 5)]) / 255.0
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


ap = argparse.ArgumentParser()
ap.add_argument('run')
ap.add_argument('--rate', type=float, default=0.8)
ap.add_argument('--detail', action='store_true', help='also fit the high-frequency detail gain from the spectrum')
ap.add_argument('--only', default='', help='comma-separated regions to refit; the rest keep their entries')
args = ap.parse_args()
score = json.load(open(os.path.join(args.run, 'score.json')))['materials']
path = os.path.join(HERE, 'tune.json')
tune = json.load(open(path)) if os.path.exists(path) else {}
# roof_blue's window mixes roof and snow patches, and per-channel gain oscillates on it; it stays as fitted on v2.
FROZEN = {'roof_blue'}
for region, names in TEXTURES.items():
    if region in FROZEN or (args.only and region not in args.only.split(',')):
        continue
    r = score.get(region)
    if not r or r.get('missing'):
        continue
    t = tune.get(names[0], {'gain': [1.0, 1.0, 1.0], 'contrast': 1.0})
    ratio = (lin(r['ref_rgb']) + 1e-3) / (lin(r['our_rgb']) + 1e-3)
    gain = np.clip(np.array(t['gain']) * ratio ** args.rate, LIMITS['gain'][0], GAIN_MAX.get(names[0], LIMITS['gain'][1]))
    contrast = float(np.clip(t['contrast'] * (1 / max(r['sd_ratio'][0], 0.05)) ** (args.rate * 0.75), *LIMITS['contrast']))
    c0 = t.get('chroma', 1.0)
    c0 = [c0, c0] if np.isscalar(c0) else c0
    chroma = [round(float(np.clip(c * (1 / max(r['sd_ratio'][k], 0.05)) ** (args.rate * 0.75), *LIMITS['chroma'])), 4) for k, c in ((1, c0[0]), (2, c0[1]))]
    tone = t.get('tone', 0.0)
    if r['sd_ratio'][2] < 0.8 and chroma[1] >= LIMITS['chroma'][1] * 0.9:
        tone = round(float(np.clip(tone + 0.1 * args.rate, *LIMITS['tone'])), 4)
    detail = t.get('detail', 1.0)
    diag = r.get('diag', {})
    hi = []
    for key in ('spec16', 'spec32'):
        ref_b, our_b = diag.get(key, [None, None])
        if ref_b and our_b:
            hi += [10 * (o - f) for f, o in list(zip(ref_b, our_b))[-2:] if f is not None and o is not None]
    if hi and args.detail:
        detail = float(np.clip(detail * 10 ** (-np.mean(hi) / 20 * args.rate), DETAIL_MIN.get(names[0], LIMITS['detail'][0]), LIMITS['detail'][1]))
    entry = {'gain': [round(float(g), 4) for g in gain], 'contrast': round(contrast, 4), 'chroma': chroma, 'tone': tone, 'detail': round(detail, 4)}
    for n in names:
        tune[n] = entry
    print(f"{region:14s} -> {names[0]:12s} {entry}")
json.dump(dict(sorted(tune.items())), open(path, 'w'), indent=1)
