import argparse
from math import cos, pi, sin
from pathlib import Path

from PIL import Image, ImageColor, ImageDraw, ImageFilter, ImageFont, ImageOps

from watchfaces.assets import BLACK, CANVAS, CENTER, NATIVE_CAP_SIZE, NATIVE_HANDS, quantize_rgba
from watchfaces.complications import draw_panels, write_glyphs
from watchfaces.dial import LONG_HOUR_REACH, LONG_MINUTE_REACH, LONG_SECOND_REACH, dial_arc, dial_point, shorten_hand
from watchfaces.validate import validate_assets


SCALE = 3
GOLD = "#f6d78e"
DARK_GOLD = "#67431e"
INK = "#1b1811"
CREAM = "#f7e7bf"


def scaled(x, y):
    return round(x * SCALE), round(y * SCALE)


def box(left, top, right, bottom):
    return (*scaled(left, top), *scaled(right, bottom))


def polygon(draw, points, color):
    draw.polygon([scaled(x, y) for x, y in points], fill=color)


def blank(size, mode="RGBA"):
    return Image.new(mode, scaled(*size))


def indexed_png(image, size, count):
    return quantize_rgba(image.resize(size, Image.Resampling.LANCZOS), count)


def suit(draw, kind, x, y, r, color):
    if kind == "diamond":
        polygon(draw, [(x, y - r), (x + 0.76 * r, y), (x, y + r), (x - 0.76 * r, y)], color)
        return
    if kind == "club":
        for dx, dy in ((0, -0.41), (-0.44, 0.10), (0.44, 0.10)):
            mx, my = x + dx * r, y + dy * r
            half = 0.48 * r
            draw.ellipse(box(mx - half, my - half, mx + half, my + half), fill=color)
    else:
        points = []
        direction = -1 if kind == "heart" else 1
        for sample in range(48):
            t = sample * 2 * pi / 48
            px = sin(t) ** 3
            py = (13 * cos(t) - 5 * cos(2 * t) - 2 * cos(3 * t) - cos(4 * t)) / 18
            points.append((x + r * px, y + direction * r * py))
        polygon(draw, points, color)
    if kind in ("spade", "club"):
        polygon(draw, [(x - 0.10 * r, y), (x + 0.10 * r, y), (x + 0.39 * r, y + 0.93 * r),
                       (x - 0.39 * r, y + 0.93 * r)], color)


def stack_chip(draw, cx, cy, radius):
    outer = box(cx - radius, cy - radius, cx + radius, cy + radius)
    draw.ellipse(outer, fill="#a92325", outline="#7a4025", width=SCALE)
    for angle in range(0, 360, 60):
        draw.arc(outer, angle + 3, angle + 24, fill="#ffe2a9", width=max(SCALE, round(radius * SCALE / 3)))
    inner = radius * 0.56
    draw.ellipse(box(cx - inner, cy - inner, cx + inner, cy + inner), fill="#182117", outline=GOLD,
                 width=max(1, SCALE // 2))
    suit(draw, "spade", cx, cy, inner * 0.64, GOLD)


def fan(canvas, font_path, *, y_offset=0):
    font = ImageFont.truetype(str(font_path), 11 * SCALE)
    for rank, x, y, angle in zip(("10", "J", "Q", "K", "A"), (156, 177, 202, 227, 252),
                                 (392, 384, 380, 383, 391), (28, 17, 5, -10, -24), strict=True):
        card = blank((36, 53))
        draw = ImageDraw.Draw(card)
        draw.rounded_rectangle(box(1.8, 1.4, 34.2, 51.5), radius=3 * SCALE, fill=CREAM,
                               outline=DARK_GOLD, width=SCALE)
        draw.rounded_rectangle(box(4, 3, 32, 49.5), radius=2 * SCALE, outline="#d0ac69", width=1)
        draw.text(scaled(6, 5.5), rank, fill=INK, font=font, anchor="lt")
        suit(draw, "spade", 10, 20, 3.2, INK)
        suit(draw, "spade", 21, 31, 7.0, INK)
        rotated = card.rotate(angle, Image.Resampling.BICUBIC, expand=True)
        px, py = scaled(x, y + y_offset)
        canvas.alpha_composite(rotated, (px - rotated.width // 2, py - rotated.height // 2))


def dial(art, font_path, *, rectangular=False):
    surface = ImageOps.fit(art.convert("RGB"), scaled(*CANVAS), Image.Resampling.LANCZOS)
    frame = blank(CANVAS, "L")
    w, h = CANVAS
    ImageDraw.Draw(frame).rounded_rectangle(box(3, 3, w - 4, h - 4), radius=102 * SCALE, fill=255)
    surface = Image.composite(surface, blank(CANVAS, "RGB"), frame.filter(ImageFilter.GaussianBlur(4 * SCALE)))
    surface = surface.convert("RGBA")
    draw = ImageDraw.Draw(surface)
    cx, cy = CENTER

    for ax, ay, color, width in ((188, 228, DARK_GOLD, 5), (186, 226, "#d7a854", 2),
                                 (183, 223, "#ffe5a0", 1), (176, 215, "#607047", 1)):
        if rectangular:
            draw.line([scaled(*point) for point in dial_arc(ax, ay)], fill=color, width=width * SCALE)
        else:
            draw.ellipse(box(cx - ax, cy - ay, cx + ax, cy + ay), outline=color, width=width * SCALE)
    for minute in range(60):
        t = minute * pi / 30
        if minute % 5 == 0:
            x, y = dial_point(t, 171, 207, rectangular=rectangular)
            radial = (sin(t), -cos(t))
            tangent = (cos(t), sin(t))
            points = [(x + dl * radial[0] + dw * tangent[0], y + dl * radial[1] + dw * tangent[1])
                      for dl, dw in ((-8, 0), (0, 5), (8, 0), (0, -5))]
            polygon(draw, points, "#b47c36")
            polygon(draw, [points[0], points[1], points[2]], GOLD)
        else:
            draw.line((scaled(*dial_point(t, 168, 205, rectangular=rectangular)),
                       scaled(*dial_point(t, 174, 212, rectangular=rectangular))), fill="#bd8e4d", width=SCALE)

    fan(surface, font_path, y_offset=-70 if rectangular else 0)
    draw = ImageDraw.Draw(surface)
    numerals = (("12", 205, 72, 49), ("3", 354, 251, 46), ("6", 205, 443, 46), ("9", 56, 251, 46))
    if rectangular:
        numerals = [
            (str(hour or 12), *dial_point(hour * pi / 6, 148, 184, rectangular=True), 43 if hour % 3 == 0 else 27)
            for hour in range(12)
        ]
    for label, x, y, points in numerals:
        font = ImageFont.truetype(str(font_path), points * SCALE)
        draw.text(scaled(x + 1, y + 2), label, fill="#3a2416", font=font, anchor="mm", stroke_width=2 * SCALE)
        draw.text(scaled(x, y), label, fill=GOLD, font=font, anchor="mm",
                  stroke_width=SCALE, stroke_fill=DARK_GOLD)
    suits = (("heart", 113, 113, "#d33335"), ("spade", 297, 113, "#161912"),
             ("club", 110, 354, "#181912"), ("diamond", 300, 354, "#ba262c"))
    for (kind, x, y, color), (new_x, new_y) in zip(suits, ((100, 190), (310, 190), (82, 308), (328, 308)), strict=True):
        radius = 13 if rectangular else 17
        x, y = (new_x, new_y) if rectangular else (x, y)
        suit(draw, kind, x, y, radius, GOLD)
        suit(draw, kind, x, y, radius - 2.6, color)
    if rectangular:
        draw_panels(draw, SCALE, font_path, "#14261e", DARK_GOLD, GOLD)

    draw.ellipse(box(cx - 14, cy - 14, cx + 14, cy + 14), outline="#c19444", width=SCALE)
    draw.ellipse(box(cx - 5, cy - 5, cx + 5, cy + 5), fill="#000000")
    reduced = surface.convert("RGB").resize(CANVAS, Image.Resampling.LANCZOS)
    # Reserve the reds for small suit symbols that the scene-wide palette can wash out.
    palette = reduced.quantize(colors=124)
    accent = [channel for color in ("#d33335", "#ba262c", "#741c24", "#da7956")
              for channel in ImageColor.getrgb(color)]
    palette.putpalette(palette.getpalette()[:124 * 3] + accent)
    result = reduced.quantize(palette=palette, dither=Image.Dither.NONE).convert("RGBA")
    for point in (CENTER, (0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)):
        result.putpixel(point, BLACK)
    return result


def card_hand(hand, rank, length, half, font_path):
    image = blank(hand.size)
    draw = ImageDraw.Draw(image)
    x, y = hand.pivot
    top = y - length
    outline = [(x, top), (x + half, top + 15), (x + half - 1, top + 46), (x + 4, y + 9),
               (x - 4, y + 9), (x - half + 1, top + 46), (x - half, top + 15)]
    polygon(draw, outline, DARK_GOLD)
    polygon(draw, [(x, top + 2), (x + half - 1, top + 16), (x + half - 2, top + 46), (x + 3, y + 7),
                   (x - 3, y + 7), (x - half + 2, top + 46), (x - half + 1, top + 16)], GOLD)
    polygon(draw, [(x, top + 4), (x + half - 2.2, top + 17), (x + half - 3, top + 44), (x + 2, y - 4),
                   (x - 2, y - 4), (x - half + 3, top + 44), (x - half + 2.2, top + 17)], CREAM)
    font = ImageFont.truetype(str(font_path), 12 * SCALE)
    draw.text(scaled(x, top + 21), rank, font=font, anchor="mm", fill=INK)
    suit(draw, "spade", x, top + 34, 3.8, INK)
    draw.line((scaled(x, top + 47), scaled(x, y - 13)), fill="#b58443", width=SCALE)
    return indexed_png(image, hand.size, 100)


def seconds_hand(hand, *, long_hands=False):
    image = blank(hand.size)
    draw = ImageDraw.Draw(image)
    x, y = hand.pivot
    polygon(draw, [(x, y - LONG_SECOND_REACH), (x + 2, y - 7), (x + 3, y + 15),
                   (x - 3, y + 15), (x - 2, y - 7)], "#a92126")
    visible_reach = LONG_SECOND_REACH if long_hands else 173
    draw.line((scaled(x - 0.4, y - visible_reach), scaled(x - 1, y + 13)), fill="#ff6760", width=SCALE)
    stack_chip(draw, x, y - 166, 6)
    return indexed_png(image, hand.size, 96)


def main():
    parser = argparse.ArgumentParser(description="Genera los cinco PNG de Royal Flush")
    parser.add_argument("art", type=Path)
    parser.add_argument("--font", type=Path, required=True)
    parser.add_argument("--rectangular", action="store_true", help="Dial rectangular con datos del reloj")
    parser.add_argument("--long-hands", action="store_true", help="Agujas extendidas para el dial rectangular")
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    if args.long_hands and not args.rectangular:
        parser.error("--long-hands requiere --rectangular")
    args.out.mkdir(parents=True, exist_ok=False)
    with Image.open(args.art) as art:
        dial(art, args.font, rectangular=args.rectangular).save(args.out / "background.png")
    hour, minute, second = NATIVE_HANDS
    hands = (
        card_hand(hour, "K", LONG_HOUR_REACH if args.long_hands else 105, 9, args.font),
        card_hand(minute, "A", LONG_MINUTE_REACH if args.long_hands else 137, 7.2 if args.long_hands else 8.3, args.font),
        seconds_hand(second, long_hands=args.long_hands),
    )
    for hand, image, reach in zip(NATIVE_HANDS, hands, (108, 120, 131), strict=True):
        if args.rectangular and not args.long_hands:
            image = shorten_hand(image, hand, reach)
        image.save(args.out / hand.filename)
    hub = blank(NATIVE_CAP_SIZE)
    stack_chip(ImageDraw.Draw(hub), 10, 10, 9.2)
    indexed_png(hub, NATIVE_CAP_SIZE, 96).save(args.out / "center.png")
    if args.rectangular:
        write_glyphs(args.out, args.font, CREAM)
    validate_assets(args.out, native=True, complications=args.rectangular)


if __name__ == "__main__":
    main()
