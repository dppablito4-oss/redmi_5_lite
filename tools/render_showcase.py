"""Regenera la portada en cuadrícula con los renders y manifiestos del catálogo.

python tools/render_showcase.py --font C:/Windows/Fonts/bahnschrift.ttf --mono-font C:/Windows/Fonts/consola.ttf
"""

import argparse
import json
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont, ImageOps


ROOT = Path(__file__).resolve().parents[1]
FEATURED = ("forja-de-guerra", "stranger-abyss", "royal-flush")
FACE_SIZE = (320, round(320 * 502 / 410))
CARD_SIZE = (348, 494)
MARGIN = 54
GAP = 24
TOP = 173


def draw_card(canvas, draw, folder, x, name_font, file_font):
    directory = ROOT / "bins" / folder
    manifest = json.loads((directory / "manifiesto.json").read_text(encoding="utf-8"))
    title, filename = manifest["title"], manifest["artifact"]
    if not (directory / filename).is_file():
        raise FileNotFoundError(directory / filename)

    card_width, card_height = CARD_SIZE
    draw.rounded_rectangle((x, TOP, x + card_width - 1, TOP + card_height - 1),
                           radius=18, fill="#161b22", outline="#30363d", width=2)

    preview_x = x + (card_width - FACE_SIZE[0]) // 2
    preview_y = TOP + 14
    with Image.open(directory / "vista-previa.png") as source:
        preview = ImageOps.contain(source.convert("RGB"), FACE_SIZE, Image.Resampling.LANCZOS)
    screen = Image.new("RGB", FACE_SIZE, "#07090c")
    screen.paste(preview, ((screen.width - preview.width) // 2, (screen.height - preview.height) // 2))
    mask = Image.new("L", FACE_SIZE)
    border = (0, 0, screen.width - 1, screen.height - 1)
    ImageDraw.Draw(mask).rounded_rectangle(border, radius=38, fill=255)
    ImageDraw.Draw(screen).rounded_rectangle(border, radius=38, outline="#30363d", width=2)
    canvas.paste(screen, (preview_x, preview_y), mask)

    text_y = preview_y + screen.height
    draw.text((preview_x, text_y + 20), title, fill="#f0f6fc", font=name_font, anchor="lt")
    draw.text((preview_x, text_y + 55), filename, fill="#a5afb9", font=file_font, anchor="lt")


def render(font_path, mono_font_path):
    width = 2 * MARGIN + len(FEATURED) * CARD_SIZE[0] + (len(FEATURED) - 1) * GAP
    canvas = Image.new("RGB", (width, TOP + CARD_SIZE[1] + 44), "#0d1117")
    draw = ImageDraw.Draw(canvas)
    title_font = ImageFont.truetype(str(font_path), 53)
    subtitle_font = ImageFont.truetype(str(font_path), 24)
    name_font = ImageFont.truetype(str(font_path), 29)
    file_font = ImageFont.truetype(str(mono_font_path), 19)

    draw.text((MARGIN, 42), "Esferas analógicas", fill="#f0f6fc", font=title_font,
              anchor="lt", stroke_width=1, stroke_fill="#f0f6fc")
    draw.text((MARGIN, 111), "Redmi Watch 5 Lite  ·  Firmware 5.2.154  ·  Gadgetbridge",
              fill="#79c0ff", font=subtitle_font, anchor="lt")
    draw.line((MARGIN, 150, width - MARGIN - 1, 150), fill="#30363d", width=2)

    for index, folder in enumerate(FEATURED):
        x = MARGIN + index * (CARD_SIZE[0] + GAP)
        draw_card(canvas, draw, folder, x, name_font, file_font)
    return canvas


def main():
    parser = argparse.ArgumentParser(description="Compone la portada del README con los renders del catálogo")
    parser.add_argument("--font", type=Path, required=True)
    parser.add_argument("--mono-font", type=Path, help="Fuente para los nombres de archivo")
    args = parser.parse_args()
    output = ROOT / "docs/images/watchface-showcase.webp"
    render(args.font, args.mono_font or args.font).save(output, "WEBP", quality=89, method=6)


if __name__ == "__main__":
    main()
