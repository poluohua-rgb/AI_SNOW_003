#!/usr/bin/env python3
"""Per-effect scores against the reference frames.

Gap frame f is capture file f+1 and time f/30. Reference JPEGs live in
/tmp/ref/frames. Recreation frames are either numbered PNGs (file f+1) or
named captures t_{f/30:.3f}.png.

    python3 tools/fidelity/effects.py --ours out/frames --out fidelity/runs/fx-baseline.json

Each effect reports onset and end error in frames (our event minus the
reference), on-screen extent (mask area as a fraction of the frame, and the
mask box), mask overlap (IoU), and the mean colour of the mask.
"""
import argparse, json
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
W, H = 720, 900
AREA = W * H

# kind: which mask. thresh: pixels before the effect counts as "on".
EFFECTS = [
    {'id': 'red_arrow', 'f0': 120, 'f1': 126, 'kind': 'hot', 'thresh': 1800},
    {'id': 'red_fire', 'f0': 124, 'f1': 140, 'kind': 'fire', 'thresh': 8000},
    {'id': 'red_smoke', 'f0': 132, 'f1': 152, 'kind': 'smoke', 'thresh': 6000},
    {'id': 'orange_beam', 'f0': 624, 'f1': 634, 'kind': 'hot', 'thresh': 2500},
    {'id': 'orange_fire', 'f0': 636, 'f1': 656, 'kind': 'fire', 'thresh': 8000},
    {'id': 'orange_smoke', 'f0': 650, 'f1': 678, 'kind': 'smoke', 'thresh': 8000},
    {'id': 'shockwave', 'f0': 348, 'f1': 358, 'kind': 'hot', 'thresh': 2500},
    {'id': 'frost_burst', 'f0': 350, 'f1': 372, 'kind': 'frost', 'thresh': 2500},
    {'id': 'tower_outline', 'f0': 792, 'f1': 826, 'kind': 'green', 'thresh': 1200},
    {'id': 'meat_arc', 'f0': 864, 'f1': 914, 'kind': 'pink', 'thresh': 6000},
    {'id': 'town_frost', 'f0': 928, 'f1': 956, 'kind': 'frost', 'thresh': 8000},
    {'id': 'muzzle', 'f0': 70, 'f1': 110, 'kind': 'hot', 'thresh': 1500},
    # Arrow alone: same camera as frame 116, so subtracting that hot mask drops the rifle flash, the campfire and the snow.
    {'id': 'red_arrow_streak', 'f0': 120, 'f1': 126, 'kind': 'hot', 'thresh': 1100, 'base': 116},
    # Ours is differenced against a no-shield render when that directory is passed, else against frame 760.
    # The reference is always differenced against its own frame 760 (the camera is locked).
    {'id': 'ice_shield', 'f0': 766, 'f1': 820, 'kind': 'aura', 'thresh': 2500, 'base': 760},
    {'id': 'campfire', 'f0': 74, 'f1': 95, 'kind': 'fire', 'thresh': 4000},
    {'id': 'furnace_flame', 'f0': 400, 'f1': 420, 'kind': 'fire', 'thresh': 4000},
    {'id': 'snow', 'f0': 40, 'f1': 55, 'kind': 'speck', 'thresh': 25},
    {'id': 'furnace_smash', 'f0': 695, 'f1': 708, 'kind': 'delta', 'thresh': 6000, 'base': 688},
]


def load(directory, gap):
    directory = Path(directory)
    named = directory / f't_{gap / 30:.3f}.png'
    if named.exists():
        return np.asarray(Image.open(named).convert('RGB'))
    numbered = directory / f'{gap + 1:04d}.jpg'
    if not numbered.exists():
        numbered = directory / f'{gap + 1:04d}.png'
    if not numbered.exists():
        return None
    return np.asarray(Image.open(numbered).convert('RGB'))


def aura_mask(a, base):
    """Pixels that got brighter and stayed pale versus a neighbour frame."""
    if base is None or base.shape != a.shape:
        return mask_of('frost', a)
    d = a.astype(np.int16) - base.astype(np.int16)
    bright = d.sum(axis=2) > 60
    pale = (a[:, :, 2].astype(np.int16) + 8 >= a[:, :, 0]) & (a[:, :, 0] > 160)
    m = bright & pale
    m[:, 640:] = False
    m[:80, :] = False
    return m


def speck_mask(a):
    """Bright specks that stand above their neighbours. A stand-in for falling snow."""
    r = a[:, :, 0].astype(np.int16)
    g = a[:, :, 1].astype(np.int16)
    b = a[:, :, 2].astype(np.int16)
    lum = 0.3 * r + 0.5 * g + 0.2 * b
    c = lum[1:-1, 1:-1]
    m = np.zeros(lum.shape, dtype=bool)
    m[1:-1, 1:-1] = (
        (c > 188)
        & (c > lum[:-2, 1:-1] + 12)
        & (c > lum[2:, 1:-1] + 12)
        & (c > lum[1:-1, :-2] + 12)
        & (c > lum[1:-1, 2:] + 12)
    )
    m[:30, :] = False
    m[:, 640:] = False
    return m


def delta_mask(a, base):
    if base is None or base.shape != a.shape:
        return np.zeros(a.shape[:2], dtype=bool)
    d = np.abs(a.astype(np.int16) - base.astype(np.int16)).sum(axis=2)
    m = d > 80
    m[:80, :] = False
    m[:, 640:] = False
    return m


def mask_of(kind, a, base=None):
    r = a[:, :, 0].astype(np.int16)
    g = a[:, :, 1].astype(np.int16)
    b = a[:, :, 2].astype(np.int16)
    if kind == 'fire':
        m = (r > 165) & (r > g + 35) & (r > b + 60) & (g > 45) & (b < 180)
        m[:100, :240] = False
    elif kind == 'hot':
        m = (r > 220) & (g > 180) & (b > 120) & (r > b) & (g > b - 10)
        m[:80, :] = False
    elif kind == 'smoke':
        lum = 0.3 * r + 0.5 * g + 0.2 * b
        m = (lum < 42) & (r < 65) & (np.abs(r - b) < 30) & (g <= r + 5)
        m[:80, :] = False
    elif kind == 'frost':
        lum = 0.3 * r + 0.5 * g + 0.2 * b
        m = (lum > 232) & (b + 4 > r) & (g + 2 > r) & (b > 215)
        m[:160, :] = False
        m[780:, :] = False
    elif kind == 'green':
        m = (g > 140) & (g > r + 35) & (g > b + 20)
    elif kind == 'pink':
        m = (r > 150) & (r > g + 15) & (b > g - 5) & (b > 80) & (r < 250) & (g < 210) & (b > r - 80)
        m[:90, :] = False
    else:
        raise ValueError(kind)
    m[:, 640:] = False
    return m


def box_of(m):
    ys, xs = np.where(m)
    if len(xs) == 0:
        return None
    return [int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1]


def gray_small(img):
    """Same luma the film scorer uses: bilinear 180×225, Rec.709 weights."""
    small = Image.fromarray(img).resize((180, 225), Image.BILINEAR)
    arr = np.asarray(small).astype(np.float64)
    return 0.2126 * arr[:, :, 0] + 0.7152 * arr[:, :, 1] + 0.0722 * arr[:, :, 2]


def ssim_global(a, b):
    C1 = (0.01 * 255) ** 2
    C2 = (0.03 * 255) ** 2
    mu_a, mu_b = a.mean(), b.mean()
    va, vb = a.var(), b.var()
    cov = ((a - mu_a) * (b - mu_b)).mean()
    return float((2 * mu_a * mu_b + C1) * (2 * cov + C2) / ((mu_a ** 2 + mu_b ** 2 + C1) * (va + vb + C2)))


def window_ssim(effect, ref_dir, ours_dir):
    """Mean SSIM against the reference over the effect's own frames."""
    vals = []
    for gap in range(effect['f0'], effect['f1'] + 1):
        ref = load(ref_dir, gap)
        our = load(ours_dir, gap)
        if ref is None or our is None:
            continue
        vals.append(ssim_global(gray_small(ref), gray_small(our)))
    if not vals:
        return None
    return round(float(np.mean(vals)), 4)


def mean_color(a, m):
    if not m.any():
        return None
    c = a[m].mean(axis=0)
    return [round(float(v), 1) for v in c]


def first_last(counts, thresh):
    on = [i for i, c in counts if c >= thresh]
    if not on:
        return None, None
    return on[0], on[-1]


def effect_mask(kind, img, base_img=None):
    if kind == 'aura':
        return aura_mask(img, base_img)
    if kind == 'speck':
        return speck_mask(img)
    if kind == 'delta':
        return delta_mask(img, base_img)
    m = mask_of(kind, img)
    # Drop hot pixels that were already there (muzzle, campfire, snow) so the arrow is the streak.
    if base_img is not None and kind == 'hot':
        m = m & ~mask_of(kind, base_img)
    return m


def score_effect(effect, ref_dir, ours_dir, noshield_dir=None, fxoff_dir=None):
    kind, thresh = effect['kind'], effect['thresh']
    base_gap = effect.get('base')
    ref_base = load(ref_dir, base_gap) if base_gap is not None else None
    our_base = load(ours_dir, base_gap) if base_gap is not None else None
    frames = []
    # a few frames of shoulder so an early or late event is still seen
    for gap in range(effect['f0'] - 4, effect['f1'] + 5):
        ref = load(ref_dir, gap)
        our = load(ours_dir, gap)
        if ref is None or our is None:
            continue
        our_b = our_base
        # Ice aura: difference against a render of the same frame with the shield hidden.
        if kind == 'aura' and noshield_dir:
            bare = load(noshield_dir, gap)
            if bare is not None:
                our_b = bare
        mr, mo = effect_mask(kind, ref, ref_base), effect_mask(kind, our, our_b)
        inter = np.logical_and(mr, mo).sum()
        union = np.logical_or(mr, mo).sum()
        frames.append({
            'f': gap,
            'ref': int(mr.sum()),
            'our': int(mo.sum()),
            'iou': round(float(inter / union), 3) if union else None,
            'ref_box': box_of(mr),
            'our_box': box_of(mo),
            'ref_color': mean_color(ref, mr),
            'our_color': mean_color(our, mo),
        })
    ref_on = first_last([(r['f'], r['ref']) for r in frames], thresh)
    our_on = first_last([(r['f'], r['our']) for r in frames], thresh)
    inside = [r for r in frames if effect['f0'] <= r['f'] <= effect['f1']]
    ious = [r['iou'] for r in inside if r['iou'] is not None and (r['ref'] > thresh * 0.4 or r['our'] > thresh * 0.4)]

    def extent(key):
        vals = [r[key] / AREA for r in inside]
        return None if not vals else round(float(np.mean(vals)), 4)

    def color_distance():
        pairs = [(r['ref_color'], r['our_color']) for r in inside if r['ref_color'] and r['our_color'] and r['ref'] > 200]
        if not pairs:
            return None
        d = [float(np.linalg.norm(np.array(a) - np.array(b))) for a, b in pairs]
        return round(float(np.mean(d)), 1)

    def span(key):
        boxes = [r[key] for r in inside if r[key] and r['ref' if 'ref' in key else 'our'] > thresh * 0.4]
        if not boxes:
            return None
        w = np.mean([(b[2] - b[0]) / W for b in boxes])
        h = np.mean([(b[3] - b[1]) / H for b in boxes])
        return [round(float(w), 3), round(float(h), 3)]

    onset = None if ref_on[0] is None or our_on[0] is None else our_on[0] - ref_on[0]
    end = None if ref_on[1] is None or our_on[1] is None else our_on[1] - ref_on[1]
    row = {
        'id': effect['id'],
        'kind': kind,
        'window': [effect['f0'], effect['f1']],
        'frames_scored': len(frames),
        'onset_frame': {'ref': ref_on[0], 'ours': our_on[0], 'err': onset},
        'end_frame': {'ref': ref_on[1], 'ours': our_on[1], 'err': end},
        'extent_area': {'ref': extent('ref'), 'ours': extent('our')},
        'extent_box': {'ref': span('ref_box'), 'ours': span('our_box')},
        'iou_mean': None if not ious else round(float(np.mean(ious)), 3),
        'color_distance': color_distance(),
        'missing_ours': our_on[0] is None,
        'missing_ref': ref_on[0] is None,
    }
    if fxoff_dir:
        on = window_ssim(effect, ref_dir, ours_dir)
        off = window_ssim(effect, ref_dir, fxoff_dir)
        # An effect may stay only when it does not lower SSIM against the reference.
        delta = None if on is None or off is None else round(on - off, 4)
        row['ssim'] = {
            'on': on,
            'off': off,
            'delta': delta,
            'fail': delta is not None and delta < -1e-4,
            'frames': None if on is None else 'scored',
        }
    return row


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--ref', default='/tmp/ref/frames')
    ap.add_argument('--ours', default='out/frames')
    ap.add_argument('--noshield', default='')
    ap.add_argument('--fxoff', default='', help='same frames rendered with ?fxoff=1')
    ap.add_argument('--out', default='')
    args = ap.parse_args()
    report = [score_effect(e, args.ref, args.ours, args.noshield or None, args.fxoff or None) for e in EFFECTS]
    text = json.dumps({'effects': report}, indent=2)
    if args.out:
        out = Path(args.out)
        if not out.is_absolute():
            out = ROOT / out
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(text + '\n')
        print(out)
    for r in report:
        oe = r['onset_frame']['err']
        ee = r['end_frame']['err']
        ssim = r.get('ssim')
        flag = ''
        if ssim and ssim['delta'] is not None:
            flag = f" ssim {ssim['on']} vs off {ssim['off']} ({ssim['delta']:+})"
            if ssim['fail']:
                flag += ' FAIL'
        print(f"{r['id']:16} onset {oe} end {ee} iou {r['iou_mean']} "
              f"area {r['extent_area']['ref']}->{r['extent_area']['ours']} "
              f"dE {r['color_distance']} miss {r['missing_ours']}{flag}")
    if args.fxoff:
        failed = [r['id'] for r in report if r.get('ssim', {}).get('fail')]
        print('ssim below fxoff:', ', '.join(failed) if failed else 'none')


if __name__ == '__main__':
    main()
