#!/usr/bin/env python3
"""Side-by-side sheets: reference frame (left) vs. recreation (right) at given times.
Usage: compare.py <ref_frames_dir> <mine_dir> <out.png> t1,t2,... [cols] [scale]"""
import sys
from PIL import Image, ImageDraw, ImageFont
sys.argv = [a for a in sys.argv]
ARGS = [a for a in sys.argv if not a.startswith('--')]
ref, mine, out, times = ARGS[1], ARGS[2], ARGS[3], [float(x) for x in ARGS[4].split(',')]
cols = int(ARGS[5]) if len(ARGS) > 5 else 4
scale = float(ARGS[6]) if len(ARGS) > 6 else 0.35
w, h = int(720 * scale), int(900 * scale)
rows = (len(times) + cols - 1) // cols
pad = 6
W = Image.new('RGB', (cols * (2 * w + pad), rows * (h + 22)), (20, 20, 24))
d = ImageDraw.Draw(W)
try:
    font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 14)
except Exception:
    font = ImageFont.load_default()
for i, t in enumerate(times):
    n = min(1110, int(round(t * 30)) + 1)
    a = Image.open(f'{ref}/{n:04d}.jpg').resize((w, h), Image.LANCZOS)
    try:
        b = Image.open(f'{mine}/t_{t:.3f}.png').convert('RGB').resize((w, h), Image.LANCZOS)
    except FileNotFoundError:
        b = Image.open(f'{mine}/{n:04d}.png').convert('RGB').resize((w, h), Image.LANCZOS)
    x = (i % cols) * (2 * w + pad)
    y = (i // cols) * (h + 22)
    if '--grid' in sys.argv:
        for im in (a, b):
            g = ImageDraw.Draw(im)
            for k in range(1, 10):
                g.line([(k * w // 10, 0), (k * w // 10, h)], fill=(255, 0, 255) if k == 5 else (90, 90, 90), width=1)
                g.line([(0, k * h // 10), (w, k * h // 10)], fill=(255, 0, 255) if k == 5 else (90, 90, 90), width=1)
    W.paste(a, (x, y + 20))
    W.paste(b, (x + w, y + 20))
    d.text((x + 4, y + 2), f'{t:.2f}s   reference | recreation', fill=(255, 230, 90), font=font)
W.save(out)
print(out, W.size)
