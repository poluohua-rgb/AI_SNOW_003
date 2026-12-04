#!/usr/bin/env python3
"""Bakes every texture in the set to public/assets/textures/ and writes manifest.json.

Usage: python3 tools/assets/bake.py [name ...]     (no names: bake all)

All maps are original and procedural (seeded numpy noise, Voronoi, stroke primitives).
Colours come from palettes measured on the reference frames (ref-stats.json, gap analysis section 4);
tune.json applies per-texture colour gain and contrast found by the scoring loop.
"""
import json
import os
import sys

import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(__file__))
from texlib import (cell_values, gauss_blur, grade, hexrgb, norm01, normal_from_height, ramp, rng,  # noqa: E402
                    smoothstep, spectral, voronoi)

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
OUT = os.path.join(ROOT, 'public', 'assets', 'textures')
TUNE = json.load(open(os.path.join(HERE, 'tune.json'))) if os.path.exists(os.path.join(HERE, 'tune.json')) else {}
H = hexrgb
MANIFEST = {}
RECIPES = {}


def recipe(name, size, wrap='repeat', role='albedo', **meta):
    def deco(fn):
        RECIPES[name] = (fn, size, wrap, role, meta)
        return fn
    return deco


def save(name, arr, role, wrap, size, meta, alpha=None):
    os.makedirs(OUT, exist_ok=True)
    a = np.clip(arr, 0, 1)
    if role == 'albedo' and name in TUNE:
        t = TUNE[name]
        if t.get('detail', 1.0) != 1.0:
            base = gauss_blur(a, a.shape[1] / 96)
            a = np.clip(base + (a - base) * t['detail'], 0, 1)
        a = grade(a, t.get('gain', (1, 1, 1)), t.get('contrast', 1.0), chroma=t.get('chroma', 1.0), tone=t.get('tone', 0.0))
    img = (a * 255 + 0.5).astype(np.uint8)
    if alpha is not None:
        img = np.dstack([img, (np.clip(alpha, 0, 1) * 255 + 0.5).astype(np.uint8)])
    fn = f'{name}.webp'
    q = 95 if role in ('normal',) else 90
    Image.fromarray(img).save(os.path.join(OUT, fn), 'WEBP', quality=q, method=6)
    MANIFEST[name] = {
        'file': fn, 'size': list(arr.shape[1::-1]), 'role': role, 'wrap': wrap,
        'colorSpace': 'srgb' if role in ('albedo', 'emissive') else 'linear',
        'alpha': alpha is not None, 'source': 'procedural', 'generator': f'tools/assets/bake.py:{name}', **meta,
    }


def emit(name, *maps):
    """maps: (suffix, array, role[, alpha])"""
    fn, size, wrap, role, meta = RECIPES[name]
    for m in maps:
        suffix, arr, r = m[0], m[1], m[2]
        save(name + suffix, arr, r, wrap, size, meta, m[3] if len(m) > 3 else None)


def uv(size):
    h, w = (size, size) if np.isscalar(size) else size
    v, u = np.mgrid[0:h, 0:w].astype(np.float32)
    return u / w, v / h


def mix(a, b, t):
    t = t[..., None] if np.ndim(t) == 2 else t
    return a * (1 - t) + b * t


def col(c, shape):
    return np.broadcast_to(np.array(c, np.float32), shape + (3,)).copy()


def shade(rgb, k):
    """Multiply an image by a per-pixel factor (HxW)."""
    return rgb * k[..., None]


# ------------------------------------------------------------------ terrain

@recipe('snow', 1024, worldTile=24, use='ground plane, tiled')
def snow():
    n = 1024
    low = spectral(n, 11, beta=3.2, fmin=1, fmax=10)
    mid = spectral(n, 12, beta=2.0, fmin=8, fmax=60)
    ripple = spectral(n, 13, beta=2.4, fmin=2, fmax=40, stretch=(7, 1))
    base = col(H('#eef3fa'), (n, n))
    cool = col(H('#dfe7f3'), (n, n))
    rgb = mix(base, cool, smoothstep(0.35, 0.8, low) * 0.55)
    rgb = shade(rgb, 1 + (mid - 0.5) * 0.006 + (ripple - 0.5) * 0.006)
    cross = spectral(n, 14, beta=2.4, fmin=2, fmax=40, stretch=(1, 7))
    hgt = low * 0.6 + ripple * 0.28 + cross * 0.13 + mid * 0.05
    emit('snow', ('', rgb, 'albedo'), ('_n', normal_from_height(gauss_blur(hgt, 1.5) * 18, 1.0), 'normal'))


@recipe('dirt_patch', 1024, wrap='clamp', use='thawed ground disc; alpha is the snow edge')
def dirt_patch():
    n = 1024
    u, v = uv(n)
    r = np.hypot(u - 0.5, v - 0.5) * 2
    edge_n = spectral(n, 21, beta=2.6, fmin=2, fmax=24)
    mott = spectral(n, 22, beta=2.6, fmin=3, fmax=60)
    fine = spectral(n, 23, beta=1.2, fmin=40, fmax=400)
    rr = r + (edge_n - 0.5) * 0.16
    alpha = 1 - smoothstep(0.72, 0.98, rr)
    rgb = ramp(np.clip(rr, 0, 1), [(0.0, H('#cf9a8b')), (0.55, H('#c89487')), (0.85, H('#b4796f')), (1.0, H('#c7a3a3'))])
    rgb = shade(rgb, 1 + (mott - 0.5) * 0.10 + (fine - 0.5) * 0.05)
    f1, f2, cid = voronoi(512, 900, 24, jitter=0.9)
    peb = np.kron(smoothstep(4.0, 1.0, f1) * (cell_values(cid, 25) > 0.82), np.ones((2, 2)))
    rgb = mix(rgb, col(H('#8e6a66'), (n, n)), peb * 0.35)
    hgt = mott * 0.7 + fine * 0.2 + peb * 0.3
    emit('dirt_patch', ('', rgb, 'albedo', alpha), ('_n', normal_from_height(hgt * 6, 1.0), 'normal'))


@recipe('trench', 256, use='end-card and loot-run snow trench, u across, v along')
def trench():
    n = 256
    u, v = uv(n)
    streak = spectral(n, 31, beta=2.0, fmin=2, fmax=60, stretch=(1, 10))
    across = np.abs(u - 0.5) * 2
    rgb = ramp(across, [(0, H('#bdc1d8')), (0.55, H('#c5c9de')), (0.8, H('#a7a0b8')), (1.0, H('#dce4f0'))])
    rgb = shade(rgb, 1 + (streak - 0.5) * 0.05)
    emit('trench', ('', rgb, 'albedo'))


# ------------------------------------------------------------------- fences

def bark_rgb(n, seed, dark, mid, light):
    grain = spectral(n, seed, beta=1.8, fmin=3, fmax=120, stretch=(1, 14))
    broad = spectral(n, seed + 1, beta=2.6, fmin=1, fmax=8, stretch=(1, 4))
    t = np.clip(grain * 0.7 + broad * 0.3, 0, 1)
    rgb = ramp(t, [(0.0, H(dark)), (0.5, H(mid)), (1.0, H(light))])
    cracks = smoothstep(0.83, 0.93, spectral(n, seed + 2, beta=1.4, fmin=6, fmax=80, stretch=(1, 22)))
    rgb = shade(rgb, 1 - cracks * 0.35)
    return rgb, grain * 0.6 + broad * 0.2 - cracks * 0.5


@recipe('bark', 512, use='fence posts and logs: u around the log, v along it')
def bark():
    rgb, hgt = bark_rgb(512, 41, '#4b2f31', '#6a4642', '#8a5d54')
    emit('bark', ('', rgb, 'albedo'), ('_n', normal_from_height(hgt * 7, 1.0), 'normal'))


@recipe('stake', 512, use='orange camp stakes: pale sawn wood, u around, v along')
def stake():
    rgb, hgt = bark_rgb(512, 53, '#74432f', '#a76541', '#d39c6c')
    emit('stake', ('', rgb, 'albedo'), ('_n', normal_from_height(hgt * 5, 1.0), 'normal'))


@recipe('tower_log', 512, use='watchtower logs: dark plum-brown bark, u around, v along')
def tower_log():
    rgb, hgt = bark_rgb(512, 47, '#2a1a26', '#3e2737', '#6a5266')
    emit('tower_log', ('', rgb, 'albedo'), ('_n', normal_from_height(hgt * 7, 1.0), 'normal'))


@recipe('endgrain', 256, wrap='clamp', use='log end caps (CylinderGeometry cap UVs, centre at 0.5, 0.5)')
def endgrain():
    n = 256
    u, v = uv(n)
    r = np.hypot(u - 0.5, v - 0.5) * 2
    wob = spectral(n, 51, beta=3, fmin=1, fmax=6)
    rings = 0.5 + 0.5 * np.sin(2 * np.pi * (r * 7.5 + (wob - 0.5) * 0.5))
    rgb = mix(col(H('#d2c6c9'), (n, n)), col(H('#bca4a6'), (n, n)), smoothstep(0.3, 0.8, rings) * 0.75)
    rgb = mix(rgb, col(H('#9c8084'), (n, n)), smoothstep(0.12, 0.0, r) * 0.6)
    rim = smoothstep(0.86, 0.93, r)
    rgb = mix(rgb, col(H('#513138'), (n, n)), rim)
    ang = np.arctan2(v - 0.5, u - 0.5)
    crack = smoothstep(0.03, 0.0, np.abs(np.sin(ang - 0.7))) * (r < 0.75) * (r > 0.1)
    rgb = shade(rgb, 1 - crack * 0.3)
    emit('endgrain', ('', rgb, 'albedo'), ('_n', normal_from_height((rings * 0.4 - rim) * 4, 1.0), 'normal'))


BANDS = {'blue': '#2c58b4', 'red': '#8e2f48', 'orange': '#e8902e'}


@recipe('band', [128, 256], use='painted fence band; band is white (tint with the material colour), band_<camp> are painted; u around, v across')
def band():
    h, w = 128, 256
    u, v = uv((h, w))
    weave = spectral((h, w), 61, beta=1.6, fmin=4, fmax=60, stretch=(12, 1))
    grain = spectral((h, w), 62, beta=1.8, fmin=3, fmax=80, stretch=(1, 8))
    edge = smoothstep(0.1, 0.0, v) + smoothstep(0.9, 1.0, v)
    k = 0.94 + (weave - 0.5) * 0.06 + (grain - 0.5) * 0.22 - edge * 0.18
    meta = RECIPES['band'][4]
    save('band', shade(col((1, 1, 1), (h, w)), k), 'albedo', 'repeat', [w, h], meta)
    for name, c in BANDS.items():
        save(f'band_{name}', shade(col(H(c), (h, w)), k), 'albedo', 'repeat', [w, h], meta)


@recipe('charred', 512, use='burnt fence spikes')
def charred():
    n = 512
    f1, f2, cid = voronoi(n, 160, 71, jitter=0.9, aspect=(0.6, 1.6))
    crack = smoothstep(3.0, 0.5, f2 - f1)
    tone = cell_values(cid, 72)
    grain = spectral(n, 73, beta=1.8, fmin=4, fmax=100, stretch=(1, 10))
    rgb = ramp(tone * 0.6 + grain * 0.4, [(0, H('#181a26')), (0.6, H('#242636')), (1, H('#323446'))])
    rgb = mix(rgb, col(H('#4a4858'), (n, n)), crack * 0.5)
    ember = crack * smoothstep(0.75, 0.95, spectral(n, 74, beta=2.0, fmin=2, fmax=20))
    em = mix(col((0, 0, 0), (n, n)), col(H('#ff6a1e'), (n, n)), ember)
    emit('charred', ('', rgb, 'albedo'), ('_e', em, 'emissive'), ('_n', normal_from_height((tone - crack) * 3, 1.0), 'normal'))


# ---------------------------------------------------------------- buildings

def boards(n, count, seed, lit, mid, edge, seam, along='v', seam_w=0.07):
    """Ribbed boards: 'count' boards across u, each shaded like a shallow rib."""
    u, v = uv(n)
    x = (u if along == 'v' else v) * count
    i = np.floor(x)
    f = x - i
    rib = np.sin(np.pi * np.clip((f - seam_w) / (1 - 2 * seam_w), 0, 1))
    tone = cell_values(i.astype(np.int32) % count, seed)
    rgb = ramp(rib, [(0.0, H(edge)), (0.6, H(mid)), (1.0, H(lit))])
    rgb = shade(rgb, 0.93 + tone * 0.12)
    s = smoothstep(seam_w, 0.0, np.minimum(f, 1 - f))
    rgb = mix(rgb, col(H(seam), (n, n)), s)
    return rgb, rib * 0.8 - s


def snow_drifts(n, seed, cover, ridge=True):
    """Mask of sculpted snow drifts on a roof: u across the slope, v from eave (0) to ridge (1)."""
    u, v = uv(n)
    blob = spectral(n, seed, beta=2.8, fmin=1.5, fmax=14)
    bias = smoothstep(0.75, 1.0, v) * 0.35 * ridge + smoothstep(0.12, 0.0, v) * 0.25
    bias += smoothstep(0.08, 0.0, np.minimum(u, 1 - u)) * 0.25
    field = blob + bias
    thr = np.quantile(field, 1 - cover)
    m = smoothstep(thr - 0.02, thr + 0.02, field)
    shadow = np.clip(m - np.roll(smoothstep(thr - 0.02, thr + 0.02, field), 10, 0), 0, 1)
    return m, field - thr, shadow


@recipe('roof_blue', 1024, use='blue cabin and town roofs: u across the slope, v from eave to ridge')
def roof_blue():
    n = 1024
    rgb, hgt = boards(n, 9, 81, '#3b7be0', '#2a5cb6', '#2650a2', '#163370', seam_w=0.06)
    m, depth, sh = snow_drifts(n, 82, 0.45)
    snowc = ramp(np.clip(depth * 6, 0, 1), [(0, H('#b9c8e3')), (0.3, H('#dde6f2')), (1, H('#eef3fa'))])
    rgb = mix(rgb, col(H('#7996c5'), (n, n)), sh * 0.8)
    rgb = mix(rgb, snowc, m)
    rgb, hgt = roof_trim(rgb, hgt, 85)
    emit('roof_blue', ('', rgb, 'albedo'), ('_n', normal_from_height((hgt * 0.4 + m * 2 + np.clip(depth, 0, 0.3) * 3) * 3, 1.0), 'normal'))


@recipe('roof_town', 1024, use='town cabin roofs: roof_blue boards under heavier snow')
def roof_town():
    n = 1024
    rgb, hgt = boards(n, 9, 83, '#4a86e6', '#3364bd', '#2a55a6', '#1a3a7a', seam_w=0.06)
    m, depth, sh = snow_drifts(n, 84, 0.6)
    snowc = ramp(np.clip(depth * 6, 0, 1), [(0, H('#b9c8e3')), (0.3, H('#dde6f2')), (1, H('#eef3fa'))])
    rgb = mix(rgb, col(H('#7996c5'), (n, n)), sh * 0.8)
    rgb = mix(rgb, snowc, m)
    rgb, hgt = roof_trim(rgb, hgt, 86)
    emit('roof_town', ('', rgb, 'albedo'), ('_n', normal_from_height((hgt * 0.4 + m * 2 + np.clip(depth, 0, 0.3) * 3) * 3, 1.0), 'normal'))


def roof_trim(rgb, hgt, seed, width=0.045):
    """Riveted blue-grey metal trim along both side edges and the eave (v = 0); the ridge cap covers v = 1."""
    n = rgb.shape[0]
    u, v = uv(n)
    d = np.minimum(np.minimum(u, 1 - u), v)
    trim = smoothstep(width, width - 0.006, d)
    bevel = np.clip(d / width, 0, 1)
    tone = ramp(bevel, [(0, H('#3c466e')), (0.5, H('#56628e')), (1, H('#7480aa'))])
    rgb = mix(rgb, tone, trim)
    rivets = np.zeros((n, n), np.float32)
    for cu, cv in [(width / 2, width / 2), (1 - width / 2, width / 2), (width / 2, 0.5), (1 - width / 2, 0.5),
                   (width / 2, 0.95), (1 - width / 2, 0.95), (0.33, width / 2), (0.66, width / 2)]:
        rivets = np.maximum(rivets, smoothstep(0.011, 0.006, np.hypot(u - cu, v - cv)))
    rgb = mix(rgb, col(H('#9aa6c8'), (n, n)), rivets)
    return rgb, hgt * (1 - trim) + trim * (0.6 + bevel * 0.4) + rivets * 0.3


def shingles(n, seed, rows, per_row, size, lit, mid, dark, edge):
    """Short rounded planks laid in staggered rows (u across, v eave to ridge). Returns colour, mask and height."""
    rg = rng(seed)
    u, v = uv(n)
    mask = np.zeros((n, n), np.float32)
    tone = np.zeros((n, n), np.float32)
    rim = np.zeros((n, n), np.float32)
    hw, hh = size
    for r in range(rows):
        cv = (r + 0.5) / rows + (rg.random() - 0.5) * 0.04
        for c in range(per_row):
            cu = (c + 0.5 + (0.5 if r % 2 else 0) + (rg.random() - 0.5) * 0.25) / per_row % 1
            ang = (rg.random() - 0.5) * 0.3
            w_ = hw * (0.85 + rg.random() * 0.3)
            h_ = hh * (0.8 + rg.random() * 0.35)
            dx = (u - cu + 0.5) % 1 - 0.5
            dy = v - cv
            x = dx * np.cos(ang) + dy * np.sin(ang)
            y = -dx * np.sin(ang) + dy * np.cos(ang)
            rr = min(w_, h_) * 0.6
            qx, qy = np.abs(x) - w_ + rr, np.abs(y) - h_ + rr
            sd = np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - rr
            inside = smoothstep(0.003, -0.003, sd)
            take = inside > mask
            mask = np.where(take, inside, mask)
            tone = np.where(take, rg.random(), tone)
            rim = np.where(take, smoothstep(-0.012, 0.0, sd), rim)
    grain = spectral(n, seed + 1, beta=1.8, fmin=4, fmax=120, stretch=(1, 10))
    t = np.clip(grain * 0.6 + tone * 0.4, 0, 1)
    rgb = ramp(t, [(0, H(dark)), (0.5, H(mid)), (1, H(lit))])
    rgb = mix(rgb, col(H(edge), (n, n)), rim * 0.8)
    return rgb, mask, mask * (1 - rim * 0.6) + grain * 0.1 * mask


@recipe('roof_gold', 1024, use='orange camp roofs (warm state): wooden shingles on a snowy deck, riveted trim; u across, v eave to ridge')
def roof_gold():
    n = 1024
    snow_n = spectral(n, 94, beta=2.6, fmin=2, fmax=30)
    deck = ramp(snow_n, [(0, H('#d9cdb8')), (0.5, H('#e8dfcb')), (1, H('#f3ede0'))])
    sh, mask, hgt = shingles(n, 91, rows=3, per_row=6, size=(0.05, 0.15), lit='#e3a46e', mid='#c9834f', dark='#a8653c', edge='#7a4428')
    rgb = mix(deck, sh, mask)
    rgb, hgt = roof_trim(rgb, hgt, 95)
    emit('roof_gold', ('', rgb, 'albedo'), ('_n', normal_from_height(gauss_blur(hgt, 1.0) * 4, 1.0), 'normal'))


@recipe('logwall', 512, use='cabin and tower walls: horizontal logs, u along the wall')
def logwall():
    n = 512
    u, v = uv(n)
    rows = 6
    y = v * rows
    f = y - np.floor(y)
    prof = np.sin(np.pi * f)
    grain = spectral(n, 101, beta=1.8, fmin=4, fmax=120, stretch=(14, 1))
    rgb = ramp(prof * 0.75 + grain * 0.25, [(0, H('#2a2130')), (0.45, H('#3c3145')), (1, H('#5c464e'))])
    knots = smoothstep(0.9, 0.97, spectral(n, 102, beta=2.2, fmin=6, fmax=40))
    rgb = shade(rgb, 1 - knots * 0.25)
    emit('logwall', ('', rgb, 'albedo'), ('_n', normal_from_height((prof + grain * 0.2) * 4, 1.0), 'normal'))


@recipe('window', 128, wrap='clamp', use='multi-pane window for the basic winMat; near-white panes so winMat.color sets the warmth')
def window():
    n = 128
    u, v = uv(n)
    frame = (np.minimum.reduce([u, v, 1 - u, 1 - v]) < 0.1) | (np.abs(u - 0.5) < 0.04) | (np.abs(v - 0.5) < 0.04)
    glow = 1 - np.hypot(u - 0.5, v - 0.55) * 0.7
    rgb = mix(col(H('#fff2d8'), (n, n)) * (0.72 + 0.28 * glow[..., None]), col(H('#4a3428'), (n, n)), frame.astype(np.float32))
    emit('window', ('', rgb, 'emissive'))


@recipe('metal', 512, use='furnace T1 cast iron: vertical plates, two riveted bands')
def metal():
    n = 512
    u, v = uv(n)
    plates = 8
    x = u * plates
    seam = smoothstep(0.06, 0.0, np.minimum(x % 1, 1 - x % 1))
    tone = cell_values(np.floor(x).astype(np.int32), 111)
    mott = spectral(n, 112, beta=2.4, fmin=2, fmax=60)
    rgb = ramp(mott * 0.6 + tone * 0.4, [(0, H('#5e4652')), (0.5, H('#6d515f')), (1, H('#92717b'))])
    rgb = mix(rgb, col(H('#3a2a33'), (n, n)), seam * 0.4)
    bands = np.zeros((n, n), np.float32)
    rivets = np.zeros((n, n), np.float32)
    for c in (0.18, 0.82):
        bands = np.maximum(bands, smoothstep(0.05, 0.035, np.abs(v - c)))
        rx = (u * plates * 3) % 1 - 0.5
        rivets = np.maximum(rivets, smoothstep(0.012, 0.006, np.hypot(rx / (plates * 3), v - c)))
    rgb = mix(rgb, col(H('#4a3843'), (n, n)), bands * 0.6)
    rgb = mix(rgb, col(H('#a58a93'), (n, n)), rivets * 0.5)
    emit('metal', ('', gauss_blur(rgb, 1.2), 'albedo'), ('_n', normal_from_height(gauss_blur(bands * 0.6 + rivets * 0.6 - seam * 0.4, 2.0) * 2, 1.0), 'normal'))


@recipe('molten', 256, use='furnace vent / lava (emissive)')
def molten():
    n = 256
    u, v = uv(n)
    flow = spectral(n, 121, beta=2.2, fmin=2, fmax=30)
    r = np.hypot(u - 0.5, v - 0.5) * 2
    t = np.clip(1 - r * 0.7 + (flow - 0.5) * 0.5, 0, 1)
    rgb = ramp(t, [(0, H('#e0601a')), (0.45, H('#ffb43a')), (0.8, H('#fff490')), (1, H('#fffbe0'))])
    emit('molten', ('', rgb, 'emissive'))


@recipe('dark_iron', 512, use='furnace T2 dome and T3 tower: obsidian gunmetal with straps')
def dark_iron():
    n = 512
    u, v = uv(n)
    mott = spectral(n, 131, beta=2.2, fmin=2, fmax=60)
    rgb = ramp(mott, [(0, H('#0d0613')), (0.6, H('#1d1726')), (1, H('#2d273c'))])
    strap = smoothstep(0.035, 0.02, np.minimum(np.abs((u * 6) % 1 - 0.5), 1)) * 0
    x = (u * 6) % 1
    strap = smoothstep(0.06, 0.04, np.abs(x - 0.5))
    hb = smoothstep(0.04, 0.025, np.abs(v - 0.3)) + smoothstep(0.04, 0.025, np.abs(v - 0.7))
    rgb = mix(rgb, col(H('#050307'), (n, n)), np.clip(strap + hb, 0, 1) * 0.8)
    emit('dark_iron', ('', rgb, 'albedo'), ('_n', normal_from_height((np.clip(strap + hb, 0, 1) + mott * 0.2) * 4, 1.0), 'normal'))


@recipe('planks', 512, use='watchtower, rack and sled timber: boards along v, u across')
def planks():
    n = 512
    rgb, hgt = boards(n, 5, 141, '#7a5f72', '#664f62', '#4e3a4c', '#2a1a24', seam_w=0.05)
    grain = spectral(n, 142, beta=1.8, fmin=4, fmax=160, stretch=(1, 16))
    rgb = shade(rgb, 0.85 + grain * 0.25)
    u, v = uv(n)
    nails = np.zeros((n, n), np.float32)
    for c in (0.08, 0.92):
        nails = np.maximum(nails, smoothstep(0.012, 0.006, np.hypot(((u * 5) % 1 - 0.5) / 5, v - c)))
    rgb = mix(rgb, col(H('#2c2830'), (n, n)), nails)
    emit('planks', ('', rgb, 'albedo'), ('_n', normal_from_height((hgt + grain * 0.3) * 4, 1.0), 'normal'))


@recipe('stone_blocks', 512, use='town wall towers and gatehouse masonry, snow dusting on top edges')
def stone_blocks():
    n = 512
    u, v = uv(n)
    rows = 8
    y = v * rows
    ri = np.floor(y).astype(np.int32)
    off = (ri % 2) * 0.5 + (cell_values(ri, 151) - 0.5) * 0.2
    x = u * 4 + off
    ci = np.floor(x).astype(np.int32)
    fx, fy = x % 1, y % 1
    mortar = smoothstep(0.05, 0.02, np.minimum.reduce([fx, 1 - fx, fy * 2, (1 - fy) * 2]))
    tone = cell_values((ri * 37 + ci * 11) % 997, 152)
    mott = spectral(n, 153, beta=2.0, fmin=6, fmax=120)
    rgb = ramp(tone * 0.6 + mott * 0.4, [(0, H('#47465c')), (0.5, H('#5e5d77')), (1, H('#727190'))])
    dust = smoothstep(0.75, 0.95, 1 - fy) * smoothstep(0.4, 0.7, spectral(n, 154, beta=2.0, fmin=4, fmax=40))
    rgb = mix(rgb, col(H('#b7b4cb'), (n, n)), dust * 0.8)
    rgb = mix(rgb, col(H('#2f2e3e'), (n, n)), mortar * 0.8)
    emit('stone_blocks', ('', rgb, 'albedo'), ('_n', normal_from_height((1 - mortar) * 3 + mott * 0.5, 1.0), 'normal'))


@recipe('wall_banner', 512, use='lower fortress wall: cobalt panels framed in dark stone')
def wall_banner():
    n = 512
    u, v = uv(n)
    panels = 3
    x = (u * panels) % 1
    frame = smoothstep(0.06, 0.04, np.minimum(x, 1 - x)) + smoothstep(0.1, 0.08, np.minimum(v, 1 - v))
    cloth = spectral(n, 161, beta=1.8, fmin=4, fmax=80, stretch=(1, 6))
    rgb = ramp(cloth, [(0, H('#6a86c0')), (0.5, H('#7f97c8')), (1, H('#93a6cf'))])
    rgb = mix(rgb, col(H('#6a6a86'), (n, n)), np.clip(frame, 0, 1))
    emit('wall_banner', ('', rgb, 'albedo'), ('_n', normal_from_height((1 - np.clip(frame, 0, 1)) * 2 + cloth * 0.3, 1.0), 'normal'))


# -------------------------------------------------------------------- props

@recipe('pine', 256, use='pine tiers (ConeGeometry UVs: u around, v up the slant)')
def pine():
    # Reference spruces: each tier is a snow load (#dee6f1, cool shading) over a ragged dark fringe of needles
    # (#66738e..#a2acbf) along its lower rim, with icicle-like drips of snow running into the fringe.
    n = 256
    u, v = uv(n)
    snowv = spectral(n, 174, beta=2.0, fmin=3, fmax=40)
    snow = ramp(snowv, [(0, H('#c3cde0')), (0.5, H('#d6dfec')), (1, H('#e6edf6'))])
    snow = shade(snow, 1 - 0.12 * smoothstep(0.3, 0.75, v))
    # The needles show over the lower half of each tier, dark slate under the haze, broken by clumps of snow
    # caught on the branches.
    needles = spectral(n, 171, beta=1.6, fmin=6, fmax=80, stretch=(1, 5))
    dark = ramp(needles, [(0, H('#6e7a94')), (0.5, H('#8590a8')), (1, H('#a2acc1'))])
    rag = (spectral(n, 172, beta=1.8, fmin=4, fmax=24, stretch=(4, 1)) - 0.5) * 0.3
    drips = smoothstep(0.62, 0.8, spectral(n, 175, beta=1.4, fmin=8, fmax=40, stretch=(8, 1))) * 0.2
    edge = 0.6 + rag + drips
    fringe = smoothstep(edge - 0.025, edge + 0.025, v)
    clumps = smoothstep(0.62, 0.72, spectral(n, 176, beta=1.6, fmin=6, fmax=30, stretch=(3, 1)))
    rgb = mix(snow, dark, fringe * (1 - 0.85 * clumps))
    rgb = shade(rgb, 1 - 0.25 * smoothstep(0.9, 1.0, v))
    emit('pine', ('', rgb, 'albedo'))


@recipe('stones', 256, use='campfire and furnace hearth stones')
def stones():
    n = 256
    mott = spectral(n, 181, beta=2.2, fmin=2, fmax=60)
    spots = smoothstep(0.75, 0.9, spectral(n, 182, beta=1.4, fmin=10, fmax=80))
    rgb = ramp(mott, [(0, H('#6b5f63')), (0.5, H('#857a7e')), (1, H('#9a8e88'))])
    rgb = mix(rgb, col(H('#693328'), (n, n)), spots * 0.4)
    emit('stones', ('', rgb, 'albedo'), ('_n', normal_from_height(mott * 4, 1.0), 'normal'))


@recipe('split_wood', 256, use='flying sticks / planks from the bear burst: u across, v along')
def split_wood():
    n = 256
    u, v = uv(n)
    grain = spectral(n, 191, beta=1.6, fmin=4, fmax=100, stretch=(1, 12))
    rgb = ramp(grain, [(0, H('#c98f86')), (0.5, H('#d7a9a5')), (1, H('#e8c6bf'))])
    rim = smoothstep(0.18, 0.0, np.minimum(u, 1 - u))
    rgb = mix(rgb, col(H('#f5f1f4'), (n, n)), rim * 0.8)
    emit('split_wood', ('', rgb, 'albedo'))


@recipe('timber', 256, use='carried plank stacks and rack logs: dark bark with lit ridges')
def timber():
    rgb, hgt = bark_rgb(256, 201, '#3f2626', '#5a3633', '#a87458')
    emit('timber', ('', rgb, 'albedo'), ('_n', normal_from_height(hgt * 6, 1.0), 'normal'))


@recipe('meat', 256, use='meat chunks: marbled pink steak')
def meat():
    n = 256
    u, v = uv(n)
    warp = spectral(n, 211, beta=2.4, fmin=1, fmax=10)
    fat = 0.5 + 0.5 * np.sin(2 * np.pi * (v * 3 + warp * 1.5))
    fat = smoothstep(0.82, 0.98, fat)
    lean = spectral(n, 212, beta=2.2, fmin=2, fmax=40)
    # raw cuts: deep red lean grading to pink, with pale fat marbling
    rgb = ramp(lean, [(0, H('#8a2438')), (0.45, H('#c04c66')), (1, H('#e690a8'))])
    rgb = mix(rgb, col(H('#f6dae2'), (n, n)), fat * 0.8)
    emit('meat', ('', rgb, 'albedo'))


@recipe('ice', 512, use='ice ball / frost crust: pale blue with cracks')
def ice():
    n = 512
    f1, f2, cid = voronoi(n, 60, 221, jitter=1.0)
    crack = smoothstep(2.5, 0.5, f2 - f1)
    cloud = spectral(n, 222, beta=2.4, fmin=2, fmax=30)
    rgb = ramp(cloud, [(0, H('#b4c8e6')), (0.5, H('#d5e4f5')), (1, H('#f0f6fc'))])
    rgb = mix(rgb, col(H('#ffffff'), (n, n)), crack * 0.7)
    emit('ice', ('', rgb, 'albedo'), ('_n', normal_from_height((cloud - crack) * 3, 1.0), 'normal'))


# --------------------------------------------------------------- characters

def quilt(n, seed, lit, mid, dark, rows=3):
    """Smooth padded cloth: soft vertical folds, faint fabric tooth and a few shallow seams."""
    u, v = uv(n)
    y = v * rows
    f = y - np.floor(y)
    puff = np.sin(np.pi * f) ** 0.5
    folds = spectral(n, seed + 100, beta=2.6, fmin=2, fmax=14, stretch=(1, 4))
    fabric = spectral(n, seed, beta=1.4, fmin=8, fmax=200)
    rgb = ramp(folds * 0.6 + puff * 0.25 + fabric * 0.15, [(0, H(dark)), (0.5, H(mid)), (1, H(lit))])
    stitch = smoothstep(0.015, 0.0, np.minimum(f, 1 - f))
    # vertical panel seams (side seams and two front panels) with a dashed top-stitch beside each
    pu = np.mod(u * 4, 1)
    seam = smoothstep(0.012, 0.0, np.minimum(pu, 1 - pu))
    dash = smoothstep(0.008, 0.0, np.abs(np.minimum(pu, 1 - pu) - 0.03)) * (np.mod(v * 90, 1) < 0.6)
    rgb = mix(rgb, col(H(dark), (n, n)), stitch * 0.3 + seam * 0.35)
    rgb = mix(rgb, col(H(lit), (n, n)), dash * 0.35)
    return rgb, folds * 0.6 + puff * 0.3 - stitch * 0.3 - seam * 0.3


PARKAS = {
    'chief': ('#2a80b0', '#22628f', '#1a4a72', True),
    'recruit': ('#5282c8', '#385689', '#27406c', False),
    'red': ('#a82834', '#8e3341', '#793e48', True),
    'orange': ('#c8563a', '#a84432', '#7a2f2a', False),
    'end': ('#80585e', '#66464b', '#4a3236', False),
}


@recipe('leather', 256, use='survivor harness straps, belt and pouches: worn brown leather with stitched edges (u along the strap)')
def leather():
    n = 256
    u, v = uv(n)
    grain = spectral(n, 301, beta=1.8, fmin=6, fmax=90)
    wear = spectral(n, 302, beta=2.6, fmin=1.5, fmax=10)
    t = grain * 0.55 + wear * 0.45
    rgb = ramp(t, [(0, H('#473035')), (0.45, H('#6b3a31')), (0.8, H('#894433')), (1, H('#a05a40'))])
    # stitch rows near both strap edges
    edge = np.minimum(v, 1 - v)
    stitch = smoothstep(0.03, 0.015, np.abs(edge - 0.12)) * (np.mod(u * 24, 1) < 0.55)
    rgb = mix(rgb, col(H('#c49a7a'), (n, n)), stitch * 0.55)
    rgb = mix(rgb, col(H('#3a262a'), (n, n)), smoothstep(0.06, 0.0, edge) * 0.6)
    emit('leather', ('', rgb, 'albedo'), ('_n', normal_from_height(grain * 1.5 - stitch * 0.6 - smoothstep(0.06, 0.0, edge), 1.0), 'normal'))


@recipe('knit', 256, use='recruit knit cap: cerulean rib knit (u around, v up), 16 ribs per repeat')
def knit():
    n = 256
    u, v = uv(n)
    ribs = 16
    fu = np.mod(u * ribs, 1)
    fv = np.mod(v * ribs * 1.6 + np.abs(fu - 0.5) * 0.9, 1)
    loop = np.sin(np.pi * fu) ** 0.6 * (0.6 + 0.4 * np.sin(np.pi * fv))
    fuzz = spectral(n, 311, beta=1.3, fmin=20, fmax=128)
    t = np.clip(loop * 0.8 + fuzz * 0.2, 0, 1)
    rgb = ramp(t, [(0, H('#1f3560')), (0.35, H('#385689')), (0.75, H('#4a74b4')), (1, H('#5a86c8'))])
    emit('knit', ('', rgb, 'albedo'), ('_n', normal_from_height(loop * 2.5, 1.0), 'normal'))


@recipe('parka', 512, use='parka torso per variant (u around, front at u = 0; v up); _sleeve = the same cloth without the harness')
def parka():
    for i, (k, (lit, mid, dark, harness)) in enumerate(PARKAS.items()):
        rgb, hgt = quilt(512, 240 + i, lit, mid, dark)
        if harness:
            # the cross-harness is geometry with its own 'leather' material, so the coat carries no straps
            save(f'parka_{k}_sleeve', rgb, 'albedo', 'repeat', 512, RECIPES['parka'][4])
        save(f'parka_{k}', rgb, 'albedo', 'repeat', 512, RECIPES['parka'][4])
        save(f'parka_{k}_n', normal_from_height(hgt * 3, 1.0), 'normal', 'repeat', 512, RECIPES['parka'][4])


@recipe('fur_trim', 512, use='hood rim, cuffs, hem, beard: fluffy cream fur')
def fur_trim():
    n = 512
    clump = spectral(n, 251, beta=2.6, fmin=5, fmax=40)
    tufts = spectral(n, 253, beta=1.8, fmin=16, fmax=90)
    strands = spectral(n, 252, beta=1.4, fmin=10, fmax=200, stretch=(1, 6))
    f1, f2, _ = voronoi(n, 70, 254, jitter=0.9)
    tuft = smoothstep(0.0, 0.6, (f2 - f1) / (f2 + 1e-6))
    t = np.clip(clump * 0.45 + tufts * 0.2 + strands * 0.17 + tuft * 0.18, 0, 1)
    rgb = ramp(t, [(0, H('#a9acbf')), (0.45, H('#cbcedd')), (1, H('#e6e7ef'))])
    emit('fur_trim', ('', rgb, 'albedo'), ('_n', normal_from_height(t * 5, 1.0), 'normal'))


def face_map(n, beard):
    """Equirectangular head map for makeSurvivor's head sphere (r 0.25): front (+z) is u = 0.25, v runs top (0) to
    bottom (1). The eyes are separate spheres at x = +-0.09, y = 0.04, which is du = +-0.117, dv = -0.051 here."""
    h, w = n // 2, n
    u, v = uv((h, w))
    skin = ramp(spectral((h, w), 261, beta=2.4, fmin=2, fmax=30), [(0, H('#e9a86f')), (1, H('#f2b992'))])
    du, dv = (u - 0.25) * 2, v - 0.5
    blush = smoothstep(0.07, 0.0, np.hypot(np.abs(du) - 0.16, (dv - 0.0) * 1.4))
    rgb = mix(skin, col(H('#f08a7a'), (h, w)), blush * 0.4)
    for s_ in (-1, 1):
        x = du - s_ * 0.117
        brow = smoothstep(0.016, 0.008, np.abs(dv + 0.105 + s_ * x * 0.3)) * (np.abs(x) < 0.06)
        rgb = mix(rgb, col(H('#5a3526'), (h, w)), brow.astype(np.float32))
        lid = smoothstep(0.035, 0.0, np.hypot(x, (dv + 0.051) * 1.2)) * 0.25
        rgb = shade(rgb, 1 - lid)
    nose = smoothstep(0.035, 0.0, np.hypot(du, dv - 0.0))
    rgb = shade(rgb, 1 - nose * 0.08)
    # a lit nose tip over a soft shadow below it, and a small mouth line
    rgb = mix(rgb, col(H('#f7c8a4'), (h, w)), smoothstep(0.018, 0.0, np.hypot(du, (dv + 0.006) * 1.3)) * 0.5)
    rgb = shade(rgb, 1 - smoothstep(0.03, 0.0, np.hypot(du * 0.8, dv - 0.03)) * 0.12)
    mouth = smoothstep(0.008, 0.002, np.abs(dv - 0.075 + du * du * 2)) * (np.abs(du) < 0.05)
    rgb = mix(rgb, col(H('#8a4a3e'), (h, w)), mouth * 0.7)
    if beard:
        mus = smoothstep(0.022, 0.01, np.abs(dv - 0.045 - np.abs(du) * 0.35)) * (np.abs(du) < 0.13)
        strands = spectral((h, w), 262, beta=1.2, fmin=20, fmax=200, stretch=(6, 1))
        rgb = mix(rgb, ramp(strands, [(0, H('#4f2e22')), (1, H('#8a5640'))]), mus.astype(np.float32))
    return rgb


@recipe('face', 512, wrap='clamp', use='head sphere equirect map; face_beard adds brows + moustache')
def face():
    meta = RECIPES['face'][4]
    save('face', face_map(512, False), 'albedo', 'clamp', 512, meta)
    save('face_beard', face_map(512, True), 'albedo', 'clamp', 512, meta)


@recipe('bear_fur', 1024, use='white bear body: u around, v along the body (sphere / capsule UVs)')
def bear_fur():
    n = 1024
    breakup = spectral(n, 271, beta=2.6, fmin=1.5, fmax=14)
    strands = spectral(n, 272, beta=1.4, fmin=12, fmax=300, stretch=(1, 8))
    clumps = spectral(n, 273, beta=2.0, fmin=8, fmax=60, stretch=(1, 3))
    u, v = uv(n)
    # Fur locks lying tailwards along v: overlapping soft flicks, lit at the tip and shadowed at the root, in
    # staggered rows so the direction reads at a distance without a hard pattern.
    rows, per = 40, 56
    fv = v * rows + spectral(n, 274, beta=2.4, fmin=2, fmax=16) * 0.8
    row = np.floor(fv)
    fu = u * per + np.where(np.mod(row, 2) == 1, 0.5, 0) + spectral(n, 275, beta=2.2, fmin=3, fmax=24) * 0.6
    lu, lv = fu - np.floor(fu) - 0.5, fv - row
    lock = np.clip(1 - (lu * 2.2) ** 2 - (1 - lv) * 0.25, 0, 1) * lv
    t = breakup * 0.55 + clumps * 0.17 + strands * 0.13 + lock * 0.15
    rgb = ramp(t, [(0, H('#b4b8c6')), (0.35, H('#dadce4')), (0.7, H('#e8eaf0')), (1, H('#f6f6f9'))])
    # v runs top (0) to underside (1) on the body spheres and down the legs: cool body shading into a
    # darker underbelly and paws, with the strand noise breaking up the boundary.
    belly = smoothstep(0.55, 0.95, v + (clumps - 0.5) * 0.12)
    rgb = mix(rgb, ramp(t, [(0, H('#a0a5b8')), (1, H('#c2c6d4'))]), belly * 0.6)
    rgb = mix(rgb, col(H('#6a6775'), (n, n)), smoothstep(0.92, 1.0, v) * 0.3)
    emit('bear_fur', ('', rgb, 'albedo'), ('_n', normal_from_height((clumps * 0.5 + strands * 0.25 + lock * 0.25) * 3, 1.0), 'normal'))


@recipe('bear_scales', 1024, use='armoured bear back and flanks: overlapping pangolin scales; v runs head (0) to tail (1)')
def bear_scales():
    # Overlapping pangolin scales: rows of rounded plates whose free edge points tailwards (v+). Head-side rows
    # lie on top, so each pixel belongs to the head-most disc covering it; that tiles exactly (12 rows x 7 columns).
    n = 1024
    rows, cols = 12, 7
    rh, cw = n / rows, n / cols
    R = cw * 0.6
    yy, xx = np.mgrid[0:n, 0:n].astype(np.float32)
    hgt = np.zeros((n, n), np.float32)
    dyv = np.zeros((n, n), np.float32)
    tone = np.zeros((n, n), np.float32)
    covered = np.zeros((n, n), bool)
    base = np.floor(yy / rh)
    for off in (1, 0, -1):
        k = base + off
        cy = k * rh
        shift = np.where(np.mod(k, 2) == 1, cw / 2, 0)
        for dc in (-1, 0, 1):
            ci = np.round((xx - shift) / cw) + dc
            cx = ci * cw + shift
            dx = (xx - cx) / R
            dy = (yy - cy) / R
            d = np.sqrt(dx * dx + dy * dy)
            inside = d < 1
            kk = np.mod(k, rows).astype(np.int32)
            cc = np.mod(ci, cols).astype(np.int32)
            tv = cell_values(kk * cols + cc, 283)
            hgt = np.where(inside, 1 - d ** 2, hgt)
            dyv = np.where(inside, dy, dyv)
            tone = np.where(inside, tv, tone)
            covered |= inside
    edge = smoothstep(0.16, 0.02, hgt)
    # the reference plates catch a pale rim along their free (tailward) edge just above the crevice
    rim = smoothstep(0.1, 0.24, hgt) * smoothstep(0.42, 0.26, hgt) * smoothstep(0.1, 0.5, dyv)
    grain = spectral(n, 284, beta=1.6, fmin=20, fmax=200)
    t = np.clip(0.95 - np.clip(dyv, 0, 1) * 0.4 + (tone - 0.5) * 0.22 + (grain - 0.5) * 0.06, 0, 1) * (0.6 + 0.4 * np.sqrt(hgt))
    rgb = ramp(t, [(0, H('#7c7f9c')), (0.3, H('#9195b1')), (0.6, H('#b2b6ca')), (0.85, H('#d5dae9')), (1, H('#e4e8f2'))])
    rgb = mix(rgb, col(H('#eef1f8'), (n, n)), rim * 0.45)
    rgb = mix(rgb, col(H('#6a6986'), (n, n)), edge * 0.65)
    emit('bear_scales', ('', rgb, 'albedo'), ('_n', normal_from_height(gauss_blur(hgt, 1.5) * 5, 1.0), 'normal'))


@recipe('bear_belly', 512, use='armoured bear snout, chest and belly: smooth cool-grey fur')
def bear_belly():
    n = 512
    t = spectral(n, 291, beta=2.2, fmin=2, fmax=40) * 0.7 + spectral(n, 292, beta=1.4, fmin=12, fmax=150, stretch=(1, 6)) * 0.3
    rgb = ramp(t, [(0, H('#a2aac0')), (0.6, H('#bcc2d3')), (1, H('#d0d5e2'))])
    emit('bear_belly', ('', rgb, 'albedo'))


def main(names):
    todo = names or list(RECIPES)
    mpath = os.path.join(OUT, 'manifest.json')
    if names and os.path.exists(mpath):
        MANIFEST.update(json.load(open(mpath)).get('textures', {}))
    for name in todo:
        RECIPES[name][0]()
        print('baked', name)
    doc = {
        '_doc': 'Texture set for src/assets. Every entry is original procedural art (source: procedural). '
                'The optional "crops" source (reference-derived art) is disabled until the user confirms rights to the in-game art.',
        'sources': {'procedural': True, 'crops': False},
        'textures': dict(sorted(MANIFEST.items())),
    }
    json.dump(doc, open(mpath, 'w'), indent=1)
    json.dump(doc, open(os.path.join(ROOT, 'src', 'assets', 'texture-manifest.json'), 'w'), indent=1)


if __name__ == '__main__':
    main(sys.argv[1:])
