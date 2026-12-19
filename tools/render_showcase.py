"""Regenera la portada con python tools/render_showcase.py --font C:/Windows/Fonts/bahnschrift.ttf."""

import argparse
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont


ROOT = Path(__file__).resolve().parents[1]
IMAGE_DIR = ROOT / "docs/images"
SIZE = (1440, 720)


def atmosphere():
    background = Image.new("RGB", (360, 180), "#0b1015")
    for center, radius, color, strength in (
        ((70, 86), (92, 67), "#254349", 160),
        ((180, 78), (112, 73), "#632c36", 190),
        ((287, 88), (83, 64), "#3a4a2a", 160),
    ):
        x, y = center
        rx, ry = radius
        light = Image.new("L", background.size)
        ImageDraw.Draw(light).ellipse((x - rx, y - ry, x + rx, y + ry), fill=strength)
        background = Image.composite(Image.new("RGB", background.size, color), background,
                                     light.filter(ImageFilter.GaussianBlur(36)))
    ground = Image.new("L", background.size)
    draw = ImageDraw.Draw(ground)
    for y in range(92, 180):
        draw.line((0, y, 359, y), fill=round(240 * ((y - 92) / 87) ** 1.4))
    background = Image.composite(Image.new("RGB", background.size, "#0a0d10"), background, ground)
    return background.resize(SIZE, Image.Resampling.BICUBIC).convert("RGBA")


def mount(path, width, tilt, rim):
    with Image.open(path) as source:
        height = round(width * source.height / source.width)
        face = source.convert("RGBA").resize((width, height), Image.Resampling.LANCZOS)
    border = 12
    card = Image.new("RGBA", (width + 2 * border, height + 2 * border))
    right, bottom = card.width - 1, card.height - 1
    frame = ImageDraw.Draw(card)
    frame.rounded_rectangle((0, 0, right, bottom), radius=49, fill="#080b0e", outline=rim, width=2)
    frame.rounded_rectangle((4, 4, right - 4, bottom - 4), radius=46, outline="#353538", width=1)
    frame.rounded_rectangle((9, 9, right - 9, bottom - 9), radius=41, outline="#14181a", width=2)
    shape = Image.new("L", face.size)
    ImageDraw.Draw(shape).rounded_rectangle((0, 0, width - 1, height - 1), radius=38, fill=255)
    card.paste(face, (border, border), shape)
    return card.rotate(tilt, resample=Image.Resampling.BICUBIC, expand=True)


def place(canvas, card, center):
    x, y = center
    left, top = x - card.width // 2, y - card.height // 2
    mask = Image.new("L", canvas.size)
    mask.paste(card.getchannel("A"), (left, top + 19))
    shade = Image.new("RGBA", canvas.size, "#000000")
    shade.putalpha(mask.filter(ImageFilter.GaussianBlur(27)).point(lambda alpha: 3 * alpha // 4))
    canvas.alpha_composite(shade)
    canvas.alpha_composite(card, (left, top))


def label(draw, title, center, font, color, tracking):
    x, y = center
    widths = [font.getlength(letter) for letter in title]
    left = x - (sum(widths) + tracking * (len(title) - 1)) / 2
    for letter, width in zip(title, widths, strict=True):
        draw.text((left, y), letter, font=font, fill=color, anchor="ls")
        left += width + tracking


def render(font_path):
    canvas = atmosphere()
    place(canvas, mount(ROOT / "bins/forja-de-guerra/vista-previa.png", 278, 9, "#687178"), (304, 344))
    place(canvas, mount(ROOT / "bins/royal-flush/vista-previa.png", 278, -9, "#6b6045"), (1136, 344))
    place(canvas, mount(ROOT / "bins/stranger-abyss/vista-previa.png", 354, 0, "#9a5b62"), (720, 315))

    draw = ImageDraw.Draw(canvas)
    side = ImageFont.truetype(str(font_path), 25)
    main = ImageFont.truetype(str(font_path), 33)
    label(draw, "FORJA DE GUERRA", (304, 618), side, "#d0d7d9", 2.5)
    label(draw, "STRANGER ABYSS", (720, 618), main, "#fff1df", 3.5)
    label(draw, "ROYAL FLUSH", (1136, 618), side, "#e1d2ad", 2.5)
    return canvas.convert("RGB")


def main():
    parser = argparse.ArgumentParser(description="Compone la portada del README con los renders originales")
    parser.add_argument("--font", type=Path, required=True)
    args = parser.parse_args()
    render(args.font).save(IMAGE_DIR / "watchface-showcase.webp", "WEBP", quality=89, method=6)


if __name__ == "__main__":
    main()
