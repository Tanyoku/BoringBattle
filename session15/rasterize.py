"""Session15: rasterize the recorder JSON with Pillow.

Pillow has no path renderer, so each op is drawn as a polygon (fill) or a thick
polyline (stroke) on a transparent overlay and then alpha-composited. Gradients
were already sampled to one colour by the recorder, so this is a flat-colour
approximation of the flat-geometric art — good enough to check silhouettes,
proportions and composition.

Usage: python session15/rasterize.py [name ...]
"""
import json
import os
import sys

from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
ART = os.path.join(HERE, "art")


def rgba(c):
    r, g, b, a = c
    return (int(max(0, min(255, r))), int(max(0, min(255, g))), int(max(0, min(255, b))), int(max(0, min(255, a * 255))))


def draw_sheet(name):
    with open(os.path.join(ART, name + ".json"), "r", encoding="utf-8") as f:
        data = json.load(f)
    w, h = int(data["width"]), int(data["height"])
    img = Image.new("RGBA", (w, h), (11, 15, 20, 255))
    for op in data.get("ops", []):
        pts = [(p[0], p[1]) for p in op["pts"] if isinstance(p, list) and len(p) == 2]
        if len(pts) < 2:
            continue
        color = rgba(op.get("c") or [255, 255, 255, 1])
        if color[3] <= 1:
            continue
        # skip primitives entirely off-canvas
        xs = [p[0] for p in pts]
        ys = [p[1] for p in pts]
        if max(xs) < -40 or min(xs) > w + 40 or max(ys) < -40 or min(ys) > h + 40:
            continue
        layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        d = ImageDraw.Draw(layer)
        try:
            if op["t"] == "fill":
                if len(pts) >= 3:
                    d.polygon(pts, fill=color)
                else:
                    d.line(pts, fill=color, width=1)
            else:
                width = max(1, int(round(op.get("w", 1))))
                seq = list(pts)
                if op.get("closed") and len(seq) > 2:
                    seq.append(seq[0])
                d.line(seq, fill=color, width=width, joint="curve")
                # round caps
                if op.get("cap") == "round" and width > 2:
                    r = width / 2.0
                    for p in (seq[0], seq[-1]):
                        d.ellipse([p[0] - r, p[1] - r, p[0] + r, p[1] + r], fill=color)
        except Exception as exc:  # noqa: BLE001 - a bad primitive must not stop the sheet
            print("  skipped op:", exc)
            continue
        img = Image.alpha_composite(img, layer)
    out = os.path.join(ART, name + ".png")
    img.convert("RGB").save(out)
    print("wrote", out, f"({w}x{h})")


def main():
    names = sys.argv[1:]
    if not names:
        names = [f[:-5] for f in sorted(os.listdir(ART)) if f.endswith(".json")]
    for n in names:
        draw_sheet(n)


if __name__ == "__main__":
    main()
