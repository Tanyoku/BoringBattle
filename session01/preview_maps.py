#!/usr/bin/env python3
"""Approximate stage preview from game tile data (layout sanity check).

This is not the game renderer: it paints the authored body/top/edge colors so
the tile layout, spawns and platform reachability can be eyeballed.
"""
import json
import os
import subprocess
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
NODE = r"C:\Users\hp\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe"
TILE = 48
SCALE = 0.55

script = r"""
const fs = require('fs');
const vm = require('vm');
const ctx = { window: {}, console };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync('js/data.js', 'utf8'), ctx);
const p = ctx.window.SF.DATA.sampleProject();
console.log(JSON.stringify({ materials: p.materials, arenas: p.arenas }));
"""
payload = subprocess.check_output([NODE, "-e", script], cwd=ROOT)
data = json.loads(payload.decode('utf-8'))
mats = {m['id']: m for m in data['materials']}


def hexrgb(c):
    c = c.lstrip('#')
    return tuple(int(c[i:i + 2], 16) for i in (0, 2, 4))


def mix(a, b, t):
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))


for arena in data['arenas']:
    if arena['id'] not in ('arena_plain', 'arena_steps', 'arena_pads'):
        continue
    w, h = arena['width'], arena['height']
    tw, th = round(TILE * SCALE), round(TILE * SCALE)
    img = Image.new('RGB', (w * tw, h * th), (10, 15, 20))
    d = ImageDraw.Draw(img)
    for y in range(h):
        for x in range(w):
            tid = arena['tiles'][y][x]
            if not tid:
                continue
            m = mats[tid]
            body = hexrgb(m['color'])
            top = hexrgb(m['topColor'])
            edge = hexrgb(m['edgeColor'])
            d.rectangle([x * tw, y * th, (x + 1) * tw - 1, (y + 1) * th - 1], fill=body)
            above = arena['tiles'][y - 1][x] if y > 0 else None
            if not above:
                d.rectangle([x * tw, y * th, (x + 1) * tw - 1, y * th + max(2, th // 5)], fill=top)
                d.rectangle([x * tw, y * th, (x + 1) * tw - 1, y * th + 1], fill=edge)
            if tid == 'pad':
                # bounce coils
                for i in range(2):
                    yy = y * th + th // 2 + i * max(2, th // 6)
                    d.line([x * tw + tw * .2, yy + 2, x * tw + tw * .5, yy, x * tw + tw * .8, yy + 2],
                           fill=(255, 225, 180), width=1)
    # spawns
    spawns = arena['spawns']
    for key, col in (('p1', (120, 255, 190)), ('p2', (255, 160, 120)), ('e2', (255, 210, 110)), ('e3', (255, 210, 110))):
        s = spawns[key]
        px, py = s['x'] * tw, s['y'] * th
        d.ellipse([px - 9, py - 22, px + 9, py - 4], outline=col, width=2)
        d.text((px - 6, py - 20), key.upper(), fill=col)
    out = os.path.join(os.path.dirname(os.path.abspath(__file__)), f"preview-{arena['id']}.png")
    img.save(out)
    print(out)
