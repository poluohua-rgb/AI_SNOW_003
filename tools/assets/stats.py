"""Texture statistics for masked image regions, shared by refstats.py and score.py.

Terms (per region):
  lab      mean CIELAB colour
  sd       Lab standard deviation per channel
  spec16/32 mean log10 luma power per octave band from 16- and 32-px Hann-windowed tiles inside the mask
  orient   8-bin gradient-orientation histogram (0..pi), magnitude weighted, normalised
"""
import numpy as np

BANDS = [(1 / 32, 1 / 16), (1 / 16, 1 / 8), (1 / 8, 1 / 4), (1 / 4, 0.5)]


def srgb_to_lab(rgb):
    c = rgb.astype(np.float64) / 255.0
    lin = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    m = np.array([[0.4124564, 0.3575761, 0.1804375], [0.2126729, 0.7151522, 0.0721750], [0.0193339, 0.1191920, 0.9503041]])
    xyz = lin @ m.T / np.array([0.95047, 1.0, 1.08883])
    f = np.where(xyz > (6 / 29) ** 3, np.cbrt(xyz), xyz / (3 * (6 / 29) ** 2) + 4 / 29)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1)


def de2000(l1, l2):
    L1, a1, b1 = l1
    L2, a2, b2 = l2
    C1, C2 = np.hypot(a1, b1), np.hypot(a2, b2)
    Cb = (C1 + C2) / 2
    G = 0.5 * (1 - np.sqrt(Cb ** 7 / (Cb ** 7 + 25 ** 7)))
    a1p, a2p = (1 + G) * a1, (1 + G) * a2
    C1p, C2p = np.hypot(a1p, b1), np.hypot(a2p, b2)
    h1p = np.degrees(np.arctan2(b1, a1p)) % 360
    h2p = np.degrees(np.arctan2(b2, a2p)) % 360
    dLp, dCp = L2 - L1, C2p - C1p
    dh = h2p - h1p
    if C1p * C2p == 0:
        dh = 0
    elif dh > 180:
        dh -= 360
    elif dh < -180:
        dh += 360
    dHp = 2 * np.sqrt(C1p * C2p) * np.sin(np.radians(dh / 2))
    Lbp, Cbp = (L1 + L2) / 2, (C1p + C2p) / 2
    hbp = h1p + h2p
    if C1p * C2p != 0:
        hbp = (h1p + h2p + 360) / 2 if abs(h1p - h2p) > 180 else (h1p + h2p) / 2
    T = 1 - 0.17 * np.cos(np.radians(hbp - 30)) + 0.24 * np.cos(np.radians(2 * hbp)) + 0.32 * np.cos(np.radians(3 * hbp + 6)) - 0.20 * np.cos(np.radians(4 * hbp - 63))
    SL = 1 + 0.015 * (Lbp - 50) ** 2 / np.sqrt(20 + (Lbp - 50) ** 2)
    SC, SH = 1 + 0.045 * Cbp, 1 + 0.015 * Cbp * T
    RT = -2 * np.sqrt(Cbp ** 7 / (Cbp ** 7 + 25 ** 7)) * np.sin(np.radians(60 * np.exp(-(((hbp - 275) / 25) ** 2))))
    return float(np.sqrt((dLp / SL) ** 2 + (dCp / SC) ** 2 + (dHp / SH) ** 2 + RT * (dCp / SC) * (dHp / SH)))


def keep_mask(rgb, keep):
    """Boolean mask of pixels passing a regions.json 'keep' filter ({L_min, L_max, a_min, a_max})."""
    if not keep:
        return np.ones(rgb.shape[:2], bool)
    lab = srgb_to_lab(rgb)
    m = np.ones(rgb.shape[:2], bool)
    for key, ch, op in (('L_min', 0, np.greater_equal), ('L_max', 0, np.less_equal), ('a_min', 1, np.greater_equal), ('a_max', 1, np.less_equal)):
        if key in keep:
            m &= op(lab[..., ch], keep[key])
    return m


def erode(mask, r):
    m = mask.copy()
    for _ in range(r):
        m = m & np.roll(m, 1, 0) & np.roll(m, -1, 0) & np.roll(m, 1, 1) & np.roll(m, -1, 1)
    return m


def _tiles(mask, t):
    h, w = mask.shape
    out = []
    for y in range(0, h - t + 1, t // 2):
        for x in range(0, w - t + 1, t // 2):
            if mask[y:y + t, x:x + t].all():
                out.append((y, x))
    return out


def _spectrum(luma, tiles, t):
    """Mean log10 luma power per octave band; bands below 1/t cycles/px are dropped (None)."""
    win = np.outer(np.hanning(t), np.hanning(t))
    fy = np.fft.fftfreq(t)[:, None]
    fx = np.fft.fftfreq(t)[None, :]
    fr = np.sqrt(fx ** 2 + fy ** 2)
    acc = np.zeros(len(BANDS))
    rng = np.random.default_rng(0)
    pick = tiles if len(tiles) <= 400 else [tiles[i] for i in rng.choice(len(tiles), 400, replace=False)]
    for y, x in pick:
        p = luma[y:y + t, x:x + t]
        p = (p - p.mean()) * win
        pw = np.abs(np.fft.fft2(p)) ** 2 / (t * t)
        for bi, (lo, hi) in enumerate(BANDS):
            sel = (fr >= lo) & (fr < hi)
            acc[bi] += pw[sel].mean() if sel.any() else np.nan
    acc /= len(pick)
    return [None if not np.isfinite(a) else float(np.log10(a + 1e-6)) for a in acc]


def region_stats(rgb, mask):
    """rgb: HxWx3 uint8, mask: HxW bool. Returns a dict of statistics, or None if the mask is too small."""
    n = int(mask.sum())
    if n < 60:
        return None
    lab = srgb_to_lab(rgb)
    px = lab[mask]
    luma = lab[..., 0]
    spec = {}
    for t in (16, 32):
        tiles = _tiles(mask, t)
        if len(tiles) >= 2:
            spec[t] = _spectrum(luma, tiles, t)
    gy, gx = np.gradient(luma)
    mag = np.hypot(gx, gy)
    ang = np.mod(np.arctan2(gy, gx), np.pi)
    sel = erode(mask, 1)
    hist, _ = np.histogram(ang[sel], bins=8, range=(0, np.pi), weights=mag[sel])
    hist = (hist / hist.sum()).tolist() if hist.sum() > 0 else [1 / 8] * 8
    return {
        'n': n,
        'lab': px.mean(0).tolist(),
        'sd': px.std(0).tolist(),
        'spec16': spec.get(16),
        'spec32': spec.get(32),
        'orient': hist,
        'rgb': rgb[mask].mean(0).tolist(),
    }


def merge(stats_list):
    """Pixel-weighted merge of several region_stats results (used when a material has several reference rectangles)."""
    s = [x for x in stats_list if x]
    if not s:
        return None
    w = np.array([x['n'] for x in s], float)
    w /= w.sum()
    out = {'n': int(sum(x['n'] for x in s))}
    for k in ('lab', 'sd', 'orient', 'rgb'):
        out[k] = (np.array([x[k] for x in s]) * w[:, None]).sum(0).tolist()
    for key in ('spec16', 'spec32'):
        sp = [(x[key], wi) for x, wi in zip(s, w) if x.get(key)]
        if not sp:
            out[key] = None
            continue
        bands = []
        for bi in range(len(BANDS)):
            vals = [(a[bi], b) for a, b in sp if a[bi] is not None]
            bands.append(sum(a * b for a, b in vals) / sum(b for _, b in vals) if vals else None)
        out[key] = bands
    return out


def compare(ref, ours):
    """Scores ours against ref. Returns the terms and a 0..1 match score."""
    dE = de2000(ref['lab'], ours['lab'])
    sd_ratio = [(o + 0.5) / (r + 0.5) for r, o in zip(ref['sd'], ours['sd'])]
    diffs = []
    for key in ('spec16', 'spec32'):
        if ref.get(key) and ours.get(key):
            diffs += [abs(10 * (o - r)) for r, o in zip(ref[key], ours[key]) if r is not None and o is not None]
    spec_db = float(np.mean(diffs)) if diffs else None
    orient = float(0.5 * np.abs(np.array(ref['orient']) - np.array(ours['orient'])).sum())
    s = [max(0.0, 1 - dE / 10), max(0.0, 1 - float(np.mean(np.abs(np.log2(sd_ratio))))), 1 - orient]
    if spec_db is not None:
        s.append(max(0.0, 1 - spec_db / 6))
    passed = dE <= 2.0 and all(0.9 <= x <= 1.1 for x in sd_ratio) and (spec_db is None or spec_db <= 1.5) and orient <= 0.15
    return {'dE': round(dE, 2), 'sd_ratio': [round(x, 2) for x in sd_ratio], 'spec_db': None if spec_db is None else round(spec_db, 2),
            'orient': round(orient, 3), 'score': round(float(np.mean(s)), 3), 'pass': passed}
