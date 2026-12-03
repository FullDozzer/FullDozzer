# -*- coding: utf-8 -*-
"""Генератор новогодних сцен меню 1280x720 (плоская иллюстрация в стиле референса)."""
import math
import random
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

W, H = 1280, 720
# Палитра снята с референса (логотип в колпаке Санты, котики, гирлянда,
# подарки) — та же, что в bot.py (S_*/COL_*) и menu_art.py.
CREAM = (254, 242, 213)
CREAM_LIGHT = (255, 245, 225)
CREAM_DEEP = (250, 234, 205)
RED = (181, 51, 36)
RED_DARK = (155, 48, 35)
GREEN = (91, 92, 62)
GREEN_DARK = (61, 60, 43)
GOLD = (192, 136, 71)
GOLD_LIGHT = (253, 226, 165)
TAN = (203, 165, 137)
TAN_DARK = (194, 154, 124)
INK = (62, 53, 36)
WHITE = (254, 243, 219)
BROWN = (147, 82, 49)

ROOT = Path(__file__).resolve().parent.parent
LOGO = ROOT / "assets" / "logo" / "logo-red.png"
OUT = ROOT / "assets" / "menu"


def load_logo(height):
    im = Image.open(LOGO).convert("RGBA")
    w = round(height * im.width / im.height)
    return im.resize((w, height), Image.LANCZOS)


def snowflake(draw, cx, cy, r, color, width=3):
    for k in range(6):
        ang = math.radians(60 * k + 15)
        x2 = cx + r * math.cos(ang)
        y2 = cy + r * math.sin(ang)
        draw.line((cx, cy, x2, y2), fill=color, width=width)
        # small branches
        for t in (0.45, 0.7):
            bx = cx + r * t * math.cos(ang)
            by = cy + r * t * math.sin(ang)
            for s in (-1, 1):
                bang = ang + s * math.radians(35)
                draw.line((bx, by, bx + r * 0.28 * math.cos(bang),
                           by + r * 0.28 * math.sin(bang)), fill=color, width=max(1, width - 1))


def draw_garland(draw, seed=0):
    # green garland top-left + gold lights + red ornament
    draw.arc((-140, -180, 420, 260), start=20, end=150, fill=GREEN, width=26)
    draw.arc((-140, -180, 420, 260), start=20, end=150, fill=GREEN_DARK, width=8)
    lights = [(30, 18), (120, 52), (215, 78), (305, 92)]
    for i, (x, y) in enumerate(lights):
        r = 16 + (i % 2) * 3
        draw.ellipse((x - r, y - r, x + r, y + r), fill=GOLD_LIGHT, outline=GOLD, width=2)
        draw.ellipse((x - r + 4, y - r + 4, x + r - 4, y + r - 4), fill=(255, 240, 200))
    # ornament
    ox, oy, orr = 70, 200, 52
    draw.line((ox, oy - orr - 18, ox, oy - orr), fill=GOLD, width=5)
    draw.rectangle((ox - 14, oy - orr - 26, ox + 14, oy - orr - 8), fill=GOLD, outline=RED_DARK, width=2)
    draw.ellipse((ox - orr, oy - orr, ox + orr, oy + orr), fill=RED, outline=RED_DARK, width=3)
    snowflake(draw, ox, oy, 26, WHITE, width=3)


def draw_tree(draw, x, y, s=1.0):
    # x,y = top of star; s scale
    star_r = 16 * s
    draw.polygon([(x, y), (x + star_r * 0.35, y + star_r * 0.7), (x + star_r, y + star_r * 0.75),
                  (x + star_r * 0.55, y + star_r * 1.15), (x + star_r * 0.7, y + star_r * 1.8),
                  (x, y + star_r * 1.35), (x - star_r * 0.7, y + star_r * 1.8),
                  (x - star_r * 0.55, y + star_r * 1.15), (x - star_r, y + star_r * 0.75),
                  (x - star_r * 0.35, y + star_r * 0.7)], fill=GOLD, outline=RED_DARK)
    layers = [(70, 0), (95, 55), (120, 115)]
    cy = y + 28 * s
    for w, dy in layers:
        ww = w * s
        top = cy + dy * s
        bot = top + 70 * s
        draw.polygon([(x, top), (x - ww / 2, bot), (x + ww / 2, bot)], fill=GREEN, outline=GREEN_DARK)
        # gold dots
        for dx in (-ww * 0.22, 0, ww * 0.22):
            draw.ellipse((x + dx - 5 * s, top + 38 * s - 5 * s, x + dx + 5 * s, top + 38 * s + 5 * s), fill=GOLD_LIGHT)
    trunk_w = 22 * s
    draw.rectangle((x - trunk_w / 2, cy + 185 * s, x + trunk_w / 2, cy + 215 * s), fill=BROWN)


def draw_cat(draw, cx, cy, s=1.0, hat=True):
    # cat head: circle + ears, closed eyes, whiskers
    r = 52 * s
    # ears
    draw.polygon([(cx - r * 0.85, cy - r * 0.55), (cx - r * 0.55, cy - r * 1.25), (cx - r * 0.15, cy - r * 0.75)], fill=WHITE, outline=TAN_DARK)
    draw.polygon([(cx + r * 0.85, cy - r * 0.55), (cx + r * 0.55, cy - r * 1.25), (cx + r * 0.15, cy - r * 0.75)], fill=WHITE, outline=TAN_DARK)
    draw.ellipse((cx - r, cy - r, cx + r, cy + r), fill=WHITE, outline=TAN_DARK, width=3)
    # eyes (closed arcs)
    for ex in (cx - r * 0.42, cx + r * 0.42):
        draw.arc((ex - 12 * s, cy - 8 * s, ex + 12 * s, cy + 10 * s), start=200, end=340, fill=INK, width=3)
    # whiskers
    for side in (-1, 1):
        for dy in (-6, 2, 10):
            x0 = cx + side * r * 0.55
            y0 = cy + dy * s
            draw.line((x0, y0, x0 + side * 22 * s, y0 + dy * 0.4 * s), fill=TAN_DARK, width=2)
    if hat:
        # santa hat on top
        hx, hy = cx + r * 0.35, cy - r * 0.95
        draw.polygon([(hx - 34 * s, hy), (hx + 10 * s, hy - 52 * s), (hx + 44 * s, hy - 6 * s)], fill=RED, outline=RED_DARK)
        draw.ellipse((hx + 34 * s, hy - 62 * s, hx + 58 * s, hy - 38 * s), fill=WHITE, outline=TAN_DARK)
        draw.rectangle((hx - 38 * s, hy - 10 * s, hx + 48 * s, hy + 4 * s), fill=WHITE, outline=TAN_DARK)


def draw_gifts(draw, x, y, s=1.0):
    # two stacked gifts bottom-right
    draw.rectangle((x, y + 52 * s, x + 150 * s, y + 118 * s), fill=RED, outline=RED_DARK, width=3)
    draw.rectangle((x + 66 * s, y + 52 * s, x + 84 * s, y + 118 * s), fill=CREAM_LIGHT)
    draw.rectangle((x + 18 * s, y, x + 132 * s, y + 52 * s), fill=RED, outline=RED_DARK, width=3)
    draw.rectangle((x + 66 * s, y, x + 84 * s, y + 52 * s), fill=CREAM_LIGHT)
    # bow
    draw.ellipse((x + 52 * s, y - 18 * s, x + 76 * s, y + 6 * s), fill=GOLD_LIGHT, outline=GOLD, width=2)
    draw.ellipse((x + 76 * s, y - 18 * s, x + 100 * s, y + 6 * s), fill=GOLD_LIGHT, outline=GOLD, width=2)


def draw_tv(draw, x, y, s=1.0):
    # retro TV with tree on screen
    draw.rounded_rectangle((x, y, x + 220 * s, y + 170 * s), radius=28 * s, fill=(232, 220, 205), outline=TAN_DARK, width=3)
    draw.rounded_rectangle((x + 18 * s, y + 18 * s, x + 160 * s, y + 152 * s), radius=18 * s, fill=(58, 74, 62), outline=INK, width=3)
    draw_tree(draw, x + 89 * s, y + 34 * s, s=0.55)
    draw.ellipse((x + 178 * s, y + 40 * s, x + 200 * s, y + 62 * s), fill=INK)
    draw.ellipse((x + 178 * s, y + 74 * s, x + 200 * s, y + 96 * s), fill=INK)


def draw_books(draw, x, y, s=1.0):
    cols = [RED, GREEN, GOLD]
    for i, c in enumerate(cols):
        yy = y + i * 34 * s
        ww = (170 - i * 18) * s
        draw.rectangle((x, yy, x + ww, yy + 28 * s), fill=c, outline=INK, width=2)
        draw.rectangle((x + ww - 18 * s, yy + 3 * s, x + ww - 4 * s, yy + 25 * s), fill=WHITE)


def draw_bell(draw, x, y, s=1.0):
    draw.ellipse((x - 8 * s, y - 18 * s, x + 8 * s, y + 2 * s), fill=GOLD, outline=RED_DARK, width=2)
    draw.polygon([(x - 44 * s, y + 78 * s), (x - 30 * s, y + 8 * s), (x + 30 * s, y + 8 * s), (x + 44 * s, y + 78 * s)], fill=GOLD, outline=RED_DARK)
    draw.rectangle((x - 52 * s, y + 78 * s, x + 52 * s, y + 94 * s), fill=RED, outline=RED_DARK, width=2)
    draw.ellipse((x - 12 * s, y + 96 * s, x + 12 * s, y + 120 * s), fill=RED_DARK)


def draw_megaphone(draw, x, y, s=1.0):
    draw.polygon([(x, y + 30 * s), (x + 110 * s, y), (x + 110 * s, y + 90 * s), (x, y + 60 * s)], fill=RED, outline=RED_DARK)
    draw.rectangle((x + 110 * s, y, x + 128 * s, y + 90 * s), fill=RED_DARK)
    draw.rectangle((x + 18 * s, y + 60 * s, x + 44 * s, y + 110 * s), fill=INK)
    for i in range(3):
        r = (20 + i * 16) * s
        draw.arc((x + 128 * s, y + 45 * s - r, x + 128 * s + r * 2, y + 45 * s + r), start=300, end=60, fill=TAN_DARK, width=4)


def base_scene(seed, logo_h=330, logo_cx=None, logo_cy=None):
    rnd = random.Random(seed)
    img = Image.new("RGB", (W, H), CREAM)
    # diagonal light bands (soft, blurred)
    band = Image.new("RGB", (W, H), CREAM)
    bd = ImageDraw.Draw(band)
    # light bands
    bd.polygon([(0, 120), (W, 0), (W, 110), (0, 260)], fill=CREAM_LIGHT)
    bd.polygon([(0, 380), (W, 240), (W, 330), (0, 480)], fill=CREAM_LIGHT)
    bd.polygon([(0, 600), (W, 470), (W, 560), (0, 700)], fill=CREAM_DEEP)
    band = band.filter(ImageFilter.GaussianBlur(18))
    img = Image.blend(img, band, 0.55)
    draw = ImageDraw.Draw(img, "RGBA")
    # dots
    for _ in range(26):
        x = rnd.randint(20, W - 20)
        y = rnd.randint(20, H - 20)
        # keep center + bottom-left chip area clean
        if abs(x - W / 2) < 320 and abs(y - H / 2) < 200:
            continue
        if x < 460 and y > H - 170:
            continue
        r = rnd.randint(4, 9)
        draw.ellipse((x - r, y - r, x + r, y + r), fill=TAN + (160,))
    # snowflakes
    for _ in range(7):
        x = rnd.randint(60, W - 60)
        y = rnd.randint(60, H - 60)
        if abs(x - W / 2) < 330 and abs(y - H / 2) < 210:
            continue
        if x < 460 and y > H - 170:
            continue
        r = rnd.randint(18, 38)
        snowflake(draw, x, y, r, TAN_DARK + (200,), width=3)
    # logo center
    logo = load_logo(logo_h)
    cx = logo_cx if logo_cx is not None else W // 2
    cy = logo_cy if logo_cy is not None else H // 2 - 10
    img.paste(logo, (cx - logo.width // 2, cy - logo.height // 2), logo)
    draw = ImageDraw.Draw(img)
    return img, draw


def save(img, name):
    path = OUT / f"{name}.jpg"
    img.save(path, "JPEG", quality=90, optimize=True)
    print(f"saved {path} {img.size} {img.mode}")


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    # menu: garland + gifts
    img, d = base_scene(1)
    draw_garland(d)
    draw_gifts(d, 1040, 540, 1.0)
    save(img, "menu")
    # groups: tree + cat + gifts
    img, d = base_scene(2)
    draw_tree(d, 150, 40, 1.0)
    draw_cat(d, 1090, 130, 1.0)
    draw_gifts(d, 1050, 545, 0.9)
    save(img, "groups")
    # teachers: cat + garland + tree small
    img, d = base_scene(3)
    draw_garland(d)
    draw_cat(d, 1080, 140, 1.1)
    draw_tree(d, 1120, 420, 0.8)
    save(img, "teachers")
    # cheats: books + snowflakes + cat small
    img, d = base_scene(4)
    draw_books(d, 1030, 520, 1.0)
    draw_cat(d, 170, 130, 0.9)
    draw_tree(d, 1150, 60, 0.7)
    save(img, "cheats")
    # notifications: bell + gifts + garland
    img, d = base_scene(5)
    draw_garland(d)
    draw_bell(d, 1090, 110, 1.0)
    draw_gifts(d, 1050, 545, 0.9)
    save(img, "notifications")
    # help: cat + tree + gifts
    img, d = base_scene(6)
    draw_cat(d, 160, 140, 1.0)
    draw_tree(d, 1100, 50, 1.0)
    draw_gifts(d, 1040, 545, 1.0)
    save(img, "help")
    # broadcast: megaphone + TV + garland
    img, d = base_scene(7)
    draw_garland(d)
    draw_megaphone(d, 980, 90, 1.0)
    draw_tv(d, 1010, 420, 1.0)
    save(img, "broadcast")


if __name__ == "__main__":
    main()
