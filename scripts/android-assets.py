#!/usr/bin/env python3
"""Generate every Android launcher icon, splash screen and Play Store image for Taalim Smart.

Usage:
    python3 -m venv /tmp/venv && /tmp/venv/bin/pip install pillow
    /tmp/venv/bin/python scripts/android-assets.py

Input  : store/assets/app-icon-1024.png  (master artwork, square, any background)
Output : android/app/src/main/res/**     (legacy icons, adaptive foreground, splash screens)
         store/play/icon-512.png         (Play Console app icon)
         store/play/feature-graphic-1024x500.png
The script is deterministic and safe to re-run.
"""
from __future__ import annotations

import os
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "store" / "assets" / "app-icon-1024.png"
RES = ROOT / "android" / "app" / "src" / "main" / "res"
STORE = ROOT / "store" / "play"
FONT_BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
NAVY = (16, 27, 53)
NAVY_2 = (27, 43, 82)
BLUE = (64, 91, 210)

DENSITIES = {"mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}


def load_master() -> Image.Image:
    img = Image.open(SRC).convert("RGB")
    # Trim the white surround the generator may add around the rounded square.
    bg = Image.new("RGB", img.size, (255, 255, 255))
    diff = Image.new("RGB", img.size)
    px = img.load()
    white = 245
    minx, miny, maxx, maxy = img.size[0], img.size[1], 0, 0
    for y in range(img.size[1]):
        for x in range(img.size[0]):
            r, g, b = px[x, y]
            if r < white or g < white or b < white:
                minx, miny = min(minx, x), min(miny, y)
                maxx, maxy = max(maxx, x), max(maxy, y)
    del bg, diff
    if maxx <= minx or maxy <= miny:
        return img
    cropped = img.crop((minx, miny, maxx + 1, maxy + 1))
    side = max(cropped.size)
    square = Image.new("RGB", (side, side), NAVY)
    square.paste(cropped, ((side - cropped.width) // 2, (side - cropped.height) // 2))
    return square.resize((1024, 1024), Image.LANCZOS)


def rounded(img: Image.Image, size: int, radius_ratio: float = 0.22) -> Image.Image:
    out = img.resize((size, size), Image.LANCZOS).convert("RGBA")
    mask = Image.new("L", (size * 4, size * 4), 0)
    ImageDraw.Draw(mask).rounded_rectangle(
        [0, 0, size * 4 - 1, size * 4 - 1], radius=int(size * 4 * radius_ratio), fill=255
    )
    mask = mask.resize((size, size), Image.LANCZOS)
    out.putalpha(mask)
    return out


def circular(img: Image.Image, size: int) -> Image.Image:
    out = img.resize((size, size), Image.LANCZOS).convert("RGBA")
    mask = Image.new("L", (size * 4, size * 4), 0)
    ImageDraw.Draw(mask).ellipse([0, 0, size * 4 - 1, size * 4 - 1], fill=255)
    mask = mask.resize((size, size), Image.LANCZOS)
    out.putalpha(mask)
    return out


def glyph(master: Image.Image) -> Image.Image:
    """Transparent cut-out of the cap + star, for the adaptive-icon foreground layer."""
    src = master.convert("RGB")
    px = src.load()
    alpha = Image.new("L", src.size, 0)
    ap = alpha.load()
    minx, miny, maxx, maxy = src.size[0], src.size[1], 0, 0
    for y in range(src.size[1]):
        for x in range(src.size[0]):
            r, g, b = px[x, y]
            keep = (b - r) > 85 or (r + g + b) > 460
            if keep:
                ap[x, y] = 255
                minx, miny = min(minx, x), min(miny, y)
                maxx, maxy = max(maxx, x), max(maxy, y)
    out = src.convert("RGBA")
    out.putalpha(alpha)
    if maxx > minx and maxy > miny:
        out = out.crop((minx, miny, maxx + 1, maxy + 1))
    return out


def adaptive_foreground(art: Image.Image, size: int) -> Image.Image:
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    target = int(size * 0.60)
    scale = min(target / art.width, target / art.height)
    resized = art.resize((max(1, int(art.width * scale)), max(1, int(art.height * scale))), Image.LANCZOS)
    canvas.paste(resized, ((size - resized.width) // 2, (size - resized.height) // 2), resized)
    return canvas


def splash(width: int, height: int, icon: Image.Image, with_text: bool = True) -> Image.Image:
    bg = Image.new("RGB", (width, height), NAVY)
    # subtle vertical gradient
    top, bottom = NAVY, NAVY_2
    for y in range(height):
        k = y / max(1, height - 1)
        color = tuple(int(top[i] + (bottom[i] - top[i]) * k) for i in range(3))
        ImageDraw.Draw(bg).line([(0, y), (width, y)], fill=color)
    size = int(min(width, height) * 0.30)
    mark = rounded(icon, size)
    x = (width - size) // 2
    y = int(height * 0.40) - size // 2
    bg.paste(mark, (x, y), mark)
    if with_text:
        draw = ImageDraw.Draw(bg)
        try:
            font = ImageFont.truetype(FONT_BOLD, max(18, int(min(width, height) * 0.055)))
        except OSError:
            font = ImageFont.load_default()
        text = "Taalim Smart"
        box = draw.textbbox((0, 0), text, font=font)
        draw.text(((width - (box[2] - box[0])) // 2, y + size + int(height * 0.035)), text, font=font, fill=(255, 255, 255))
    return bg


def feature_graphic(master: Image.Image) -> Image.Image:
    width, height = 1024, 500
    img = Image.new("RGB", (width, height), NAVY)
    draw = ImageDraw.Draw(img)
    for y in range(height):
        k = y / (height - 1)
        color = tuple(int(NAVY[i] + (NAVY_2[i] - NAVY[i]) * k) for i in range(3))
        draw.line([(0, y), (width, y)], fill=color)
    glow = Image.new("RGB", (width, height), NAVY)
    ImageDraw.Draw(glow).ellipse([width * 0.55, -height * 0.4, width * 1.25, height * 0.9], fill=(35, 55, 120))
    img = Image.blend(img, glow.filter(ImageFilter.GaussianBlur(90)), 0.55)
    draw = ImageDraw.Draw(img)
    size = 210
    mark = rounded(master, size)
    img.paste(mark, (width - size - 90, (height - size) // 2), mark)
    try:
        title = ImageFont.truetype(FONT_BOLD, 64)
        tagline = ImageFont.truetype(FONT_BOLD, 27)
    except OSError:
        title = tagline = ImageFont.load_default()
    draw.text((80, 150), "Taalim Smart", font=title, fill=(255, 255, 255))
    draw.text((84, 240), "Gérez votre établissement", font=tagline, fill=(198, 209, 245))
    draw.text((84, 276), "et vos inscriptions, simplement.", font=tagline, fill=(198, 209, 245))
    draw.rounded_rectangle([84, 330, 420, 386], radius=28, fill=BLUE)
    small = ImageFont.truetype(FONT_BOLD, 24)
    draw.text((112, 345), "taalim smart · Maroc", font=small, fill=(255, 255, 255))
    return img


def main() -> None:
    master = load_master()
    art = glyph(master)
    STORE.mkdir(parents=True, exist_ok=True)

    for density, factor in DENSITIES.items():
        folder = RES / f"mipmap-{density}"
        folder.mkdir(parents=True, exist_ok=True)
        legacy = int(48 * factor)
        rounded(master, legacy).save(folder / "ic_launcher.png")
        circular(master, legacy).save(folder / "ic_launcher_round.png")
        adaptive_foreground(art, int(108 * factor)).save(folder / "ic_launcher_foreground.png")

    ports = {"mdpi": (320, 480), "hdpi": (480, 800), "xhdpi": (720, 1280), "xxhdpi": (960, 1600), "xxxhdpi": (1280, 1920)}
    for density, (w, h) in ports.items():
        (RES / f"drawable-port-{density}").mkdir(parents=True, exist_ok=True)
        (RES / f"drawable-land-{density}").mkdir(parents=True, exist_ok=True)
        splash(w, h, master).save(RES / f"drawable-port-{density}" / "splash.png")
        splash(h, w, master).save(RES / f"drawable-land-{density}" / "splash.png")
    splash(480, 320, master, with_text=False).save(RES / "drawable" / "splash.png")

    rounded(master, 512, 0.0).save(STORE / "icon-512.png")
    feature_graphic(master).save(STORE / "feature-graphic-1024x500.png")
    print("assets written:")
    for p in sorted(STORE.glob("*.png")):
        print("  ", p.relative_to(ROOT), p.stat().st_size)
    print("   android launcher icons, adaptive foreground and splash screens updated")


if __name__ == "__main__":
    main()
