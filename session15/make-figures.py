"""Session15: compose the README figures from the offline-rendered art sheets.

These are rendered from the game's own canvas code (see render-art.js), not from
a browser screenshot — this environment blocks Chromium's IPC, so the usual
headless screenshot pass is not possible. Everything here is composed from
shots/art/*.png with Pillow.

Usage: python session15/make-figures.py
"""
import json
import os

from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
ART = os.path.join(HERE, "art")
OUT = HERE

BG = (9, 13, 18)
INK = (224, 232, 238)
FAINT = (138, 154, 166)
ACCENT = (191, 240, 255)

FONT = "C:/Windows/Fonts/msyh.ttc"
FONT_BOLD = "C:/Windows/Fonts/msyhbd.ttc"
FONT_MONO = "C:/Windows/Fonts/consola.ttf"


def font(size, bold=False):
    path = FONT_BOLD if bold else FONT
    try:
        return ImageFont.truetype(path, size)
    except Exception:  # noqa: BLE001
        return ImageFont.load_default()


def mono(size):
    try:
        return ImageFont.truetype(FONT_MONO, size)
    except Exception:  # noqa: BLE001
        return font(size)


def load(name):
    return Image.open(os.path.join(ART, name + ".png")).convert("RGB")


def label(draw, x, y, text, f, fill=INK):
    draw.text((x, y), text, font=f, fill=fill)


def panel(w, h, title=None, sub=None):
    img = Image.new("RGB", (w, h), BG)
    d = ImageDraw.Draw(img)
    if title:
        label(d, 18, 12, title, font(17, True))
    if sub:
        label(d, 18, 36, sub, font(11), FAINT)
    # a hairline frame
    d.rectangle([0, 0, w - 1, h - 1], outline=(26, 36, 45))
    return img, d


def paste_card(sheet, box, x, y, w, h, caption=None, caption_color=INK):
    """Crop `box` from `sheet`, fit it into w x h, and paste at (x, y)."""
    crop = sheet.crop(box)
    ratio = min(w / crop.width, h / crop.height)
    size = (max(1, int(crop.width * ratio)), max(1, int(crop.height * ratio)))
    crop = crop.resize(size, Image.LANCZOS)
    ox = x + (w - size[0]) // 2
    oy = y + (h - size[1]) // 2
    return crop, (ox, oy, caption)


def compose_bodies():
    body = load("body")
    W, H = 900, 470
    img, d = panel(W, H, "波澜 / Bolan — battle body", "drawn by js/render.js drawTide(): idle · 剑影 · 剑影 (late) · 镜海 · 镜海 attack")
    cells = [(0, "idle"), (1, "剑影"), (2, "剑影 (late)"), (3, "镜海"), (4, "镜海 · attack")]
    for i, (idx, cap) in enumerate(cells):
        cx = 90 + idx * 175
        crop = body.crop((max(0, cx - 80), 0, min(body.width, cx + 80), 380))
        ratio = min(158 / crop.width, 330 / crop.height)
        crop = crop.resize((int(crop.width * ratio), int(crop.height * ratio)), Image.LANCZOS)
        px = 20 + i * 173 + (158 - crop.width) // 2
        img.paste(crop, (px, 90 + (330 - crop.height)))
        label(d, 20 + i * 173, 432, cap, font(12), FAINT if idx < 3 else ACCENT)
    img.save(os.path.join(OUT, "shot-art-bolan.png"))
    print("wrote session15/shot-art-bolan.png")


def compose_jinghai():
    main = load("entry")
    mirror = load("entry-awakened")
    W, H = 900, 620
    img, d = panel(W, H, "镜海 / Mirror Sea — 觉醒立绘", "波澜 awakens: pale water, a mirror line, and a second self standing behind her")
    a = main.crop((30, 10, 430, 620))
    b = mirror.crop((30, 10, 430, 620))
    for i, (sheet, cap, col) in enumerate([(a, "波澜 (base)", FAINT), (b, "镜海 (awakened)", ACCENT)]):
        ratio = min(380 / sheet.width, 500 / sheet.height)
        sheet = sheet.resize((int(sheet.width * ratio), int(sheet.height * ratio)), Image.LANCZOS)
        img.paste(sheet, (60 + i * 430, 78))
        label(d, 60 + i * 430, 588, cap, font(13, True), col)
    img.save(os.path.join(OUT, "shot-entry-jinghai.png"))
    print("wrote shots/shot-entry-jinghai.png")


def compose_qi():
    proj = load("projectiles")
    W, H = 820, 260
    img, d = panel(W, H, "剑气 / Sword Qi", "the same projectile shape at size 20 · 40 · 70 (the ultimate reaches 170 at a full pool)")
    crops = [(20, 20, 200, 200), (170, 40, 400, 240), (430, 40, 760, 270)]
    caps = ["剑气 20 · 水花刀", "剑气 40", "剑气 70 · 大招 (0 energy)"]
    for i, ((x0, y0, x1, y1), cap) in enumerate(zip(crops, caps)):
        c = proj.crop((x0, y0, x1, y1))
        ratio = min(240 / c.width, 170 / c.height)
        c = c.resize((int(c.width * ratio), int(c.height * ratio)), Image.LANCZOS)
        img.paste(c, (30 + i * 268, 70))
        label(d, 30 + i * 268, 232, cap, font(11), FAINT)
    img.save(os.path.join(OUT, "shot-qi-sizes.png"))
    print("wrote shots/shot-qi-sizes.png")


def compose_relics():
    relics = load("relics")
    W, H = 720, 260
    img, d = panel(W, H, "New relics (v19)", "潮信歌 / 腐烂水果 / 仙人球 — vector icons drawn by drawRelicIcon()")
    names = [("潮信歌", "tide song · +20 shield on 水瀑流朦", ACCENT),
             ("腐烂水果", "−10% atk speed · −20% move speed", (154, 205, 50)),
             ("仙人球", "1 point of reflected damage", (127, 201, 139))]
    for i, (name, sub, col) in enumerate(names):
        c = relics.crop((26 + i * 130, 18, 100 + i * 130, 92))
        c = c.resize((int(c.width * 1.6), int(c.height * 1.6)), Image.LANCZOS)
        img.paste(c, (56 + i * 230, 62))
        label(d, 56 + i * 230, 200, name, font(14, True), col)
        label(d, 56 + i * 230, 222, sub, font(10), FAINT)
    img.save(os.path.join(OUT, "shot-relics-new.png"))
    print("wrote shots/shot-relics-new.png")


def main():
    os.makedirs(OUT, exist_ok=True)
    compose_bodies()
    compose_jinghai()
    compose_qi()
    compose_relics()


if __name__ == "__main__":
    main()
