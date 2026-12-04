#!/usr/bin/env python3
"""Contact sheet of the baked colour maps: python3 tools/assets/sheet.py <out.png> [filter]"""
import json, os, sys
from PIL import Image, ImageDraw, ImageFont
D = 'public/assets/textures'
M = json.load(open(os.path.join(D, 'manifest.json')))['textures']
flt = sys.argv[2] if len(sys.argv) > 2 else ''
names = [k for k, v in M.items() if v['role'] != 'normal' and flt in k]
T = 200
font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 13)
cols = 8
W = Image.new('RGB', (cols * (T + 4), ((len(names) + cols - 1) // cols) * (T + 20)), (30, 30, 34))
for i, k in enumerate(names):
    im = Image.open(os.path.join(D, M[k]['file']))
    if im.mode == 'RGBA':
        bg = Image.new('RGBA', im.size, (212, 223, 236, 255)); bg.alpha_composite(im); im = bg
    im = im.convert('RGB'); im.thumbnail((T, T))
    x, y = (i % cols) * (T + 4), (i // cols) * (T + 20)
    W.paste(im, (x, y + 18)); ImageDraw.Draw(W).text((x + 2, y + 2), k, fill=(255, 230, 90), font=font)
W.save(sys.argv[1]); print(sys.argv[1], len(names))
