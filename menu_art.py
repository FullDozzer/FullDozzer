# -*- coding: utf-8 -*-
"""Фирменная графика: логотип и картинки меню.

Новогодний дизайн: тёплый кремовый фон ``#FEF2D5``, фирменный красный
``#B53324``, оливково-зелёный и золотой — как на референсе с логотипом
в колпаке Санты, котиками, гирляндой и подарками.

* ``assets/logo/logo.png`` — логотип (графит на прозрачном). Цвет меняется
  через альфа-маску: белый логотип на красной плашке, красный — на
  кремовой карточке. ``logo-red.png`` — готовый красный вариант.
* ``assets/menu/*.jpg`` — новогодние сцены меню в одном стиле: кремовый
  фон с мягкими диагональными бликами, красный логотип по центру,
  снежинки, гирлянда, ёлка, котики, подарки и ретро-телевизор.
* ``menu_card()`` собирает карточку экрана: сцена + красная плашка
  с логотипом и названием раздела. Плашка рисуется на лету, поэтому
  сцены лежат в репозитории «чистыми» и переиспользуются с любыми
  подписями.
"""

from functools import lru_cache
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ASSETS_DIR = Path(__file__).resolve().parent / "assets"
FONTS_DIR = Path(__file__).resolve().parent / "fonts"
LOGO_PATH = ASSETS_DIR / "logo" / "logo.png"
MENU_DIR = ASSETS_DIR / "menu"

# Формат карточки меню: широкий баннер 16:9 — под кнопками Telegram.
CARD_WIDTH = 1280
CARD_HEIGHT = 720

INK = (62, 53, 36)          # тёмный тёплый графит (текст) #3E3524
PAPER = (255, 255, 255)
BRAND = (181, 51, 36)       # фирменный красный #B53324
CREAM = (254, 242, 213)     # тёплый кремовый фон #FEF2D5

# Экран -> сцена. Ключи используются в bot.py как имена картинок.
SCENES = {
    "menu": "menu.jpg",
    "groups": "groups.jpg",
    "teachers": "teachers.jpg",
    "cheats": "cheats.jpg",
    "notifications": "notifications.jpg",
    "help": "help.jpg",
    "broadcast": "broadcast.jpg",
}

_FONT_FILES = {
    "regular": "Inter-Regular.ttf",
    "medium": "Inter-Medium.ttf",
    "semibold": "Inter-SemiBold.ttf",
    "bold": "Inter-Bold.ttf",
}


@lru_cache(maxsize=None)
def _logo_mask() -> Image.Image:
    """Альфа-маска логотипа (режим L), один раз с диска."""
    with Image.open(LOGO_PATH) as image:
        return image.convert("RGBA").split()[-1].copy()


@lru_cache(maxsize=None)
def logo_aspect() -> float:
    """Отношение ширины логотипа к высоте (для вёрстки)."""
    mask = _logo_mask()
    return mask.width / mask.height


@lru_cache(maxsize=64)
def logo_image(height: int, color: str = "#3E3524") -> Image.Image:
    """Логотип высотой ``height`` px в цвете ``color`` (RGBA)."""
    height = max(1, int(height))
    mask = _logo_mask()
    width = max(1, round(height * mask.width / mask.height))
    resized = mask.resize((width, height), Image.LANCZOS)
    logo = Image.new("RGBA", resized.size, color)
    logo.putalpha(resized)
    return logo


@lru_cache(maxsize=None)
def _font(size: int, weight: str = "semibold") -> ImageFont.FreeTypeFont:
    name = _FONT_FILES.get(weight, _FONT_FILES["semibold"])
    return ImageFont.truetype(str(FONTS_DIR / name), int(size))


@lru_cache(maxsize=None)
def scene(name: str) -> Image.Image:
    """Сцена меню, вписанная в формат карточки (обрезка по центру)."""
    filename = SCENES.get(name)
    if not filename:
        raise KeyError(f"Неизвестная сцена меню: {name}")
    path = MENU_DIR / filename
    with Image.open(path) as image:
        image = image.convert("RGB")
    scale = max(CARD_WIDTH / image.width, CARD_HEIGHT / image.height)
    size = (max(CARD_WIDTH, round(image.width * scale)),
            max(CARD_HEIGHT, round(image.height * scale)))
    if size != image.size:
        image = image.resize(size, Image.LANCZOS)
    left = (size[0] - CARD_WIDTH) // 2
    top = (size[1] - CARD_HEIGHT) // 2
    return image.crop((left, top, left + CARD_WIDTH, top + CARD_HEIGHT))


def _text_width(text: str, font, spacing: float) -> float:
    if not text:
        return 0.0
    return sum(font.getlength(ch) for ch in text) + spacing * (len(text) - 1)


def _draw_spaced(draw: ImageDraw.ImageDraw, xy, text: str, font, fill,
                 spacing: float) -> None:
    x, y = xy
    for ch in text:
        draw.text((x, y), ch, font=font, fill=fill)
        x += font.getlength(ch) + spacing


def _chip(title: str) -> Image.Image:
    """Плашка «логотип + название раздела» (RGBA, 2x суперсэмпл)."""
    ss = 2
    logo_h = 46
    pad_x = 26
    gap = 20
    title = (title or "").upper()
    font = _font(27 * ss, "semibold")
    spacing = 2.6 * ss
    logo = logo_image(logo_h * ss, "#FFFFFF")
    text_w = _text_width(title, font, spacing) if title else 0
    inner_w = logo.width + (gap * ss + text_w if title else 0)
    width = int(round(pad_x * ss * 2 + inner_w))
    height = 78 * ss
    chip = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    draw = ImageDraw.Draw(chip)
    draw.rounded_rectangle((0, 0, width - 1, height - 1), radius=24 * ss,
                           fill=BRAND + (255,))
    chip.alpha_composite(logo, (pad_x * ss, (height - logo.height) // 2))
    if title:
        ascent, descent = font.getmetrics()
        text_y = (height - (ascent + descent)) // 2
        _draw_spaced(draw, (pad_x * ss + logo.width + gap * ss, text_y),
                     title, font, PAPER + (255,), spacing)
    return chip.resize((width // ss, height // ss), Image.LANCZOS)


def _paste_chip(card: Image.Image, chip: Image.Image, x: int, y: int) -> None:
    """Наклеить плашку на карточку: сначала мягкая тень, потом сама плашка."""
    blur, dy, alpha = 16, 8, 96
    pad = blur * 3
    shadow = Image.new("L", (chip.width + pad * 2, chip.height + pad * 2), 0)
    ImageDraw.Draw(shadow).rounded_rectangle(
        (pad, pad + dy, pad + chip.width, pad + chip.height + dy),
        radius=24, fill=alpha,
    )
    shadow = shadow.filter(ImageFilter.GaussianBlur(blur))
    card.paste(Image.new("RGB", shadow.size, (0, 0, 0)), (x - pad, y - pad),
               shadow)
    card.paste(chip, (x, y), chip)


@lru_cache(maxsize=32)
def menu_card(name: str, title: str = "") -> Image.Image:
    """Карточка экрана: сцена + плашка с логотипом и названием (RGB)."""
    card = scene(name).copy()
    chip = _chip(title)
    _paste_chip(card, chip, 40, CARD_HEIGHT - 40 - chip.height)
    return card


def menu_card_bytes(name: str, title: str = "") -> bytes:
    """JPEG карточки меню (для отправки в Telegram)."""
    from io import BytesIO

    buffer = BytesIO()
    menu_card(name, title).convert("RGB").save(
        buffer, "JPEG", quality=88, optimize=True, progressive=True,
    )
    return buffer.getvalue()
