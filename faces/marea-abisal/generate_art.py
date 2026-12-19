"""Paint an original bathysphere-inspired analog dial with Pillow."""

import argparse
from math import cos, exp, radians, sin
from pathlib import Path
from random import Random

from PIL import Image, ImageDraw, ImageFilter, ImageFont

from watchfaces.assets import BLACK, CANVAS, CENTER, WIDE_CAP_SIZE, WIDE_HANDS, quantize_rgba
from watchfaces.complications import write_glyphs
from watchfaces.dial import dial_arc, dial_point

SCALE = 4
BRASS = "#bea36a"
PEARL = "#e8dcc0"
LUME = "#a4eede"


def px(points):
    return [(round(x * SCALE), round(y * SCALE)) for x, y in points]


def path(draw, points, fill, width=1):
    draw.line(px(points), fill=fill, width=max(1, round(width * SCALE)), joint="curve")


def disc(draw, x, y, radius, fill):
    draw.ellipse(px(((x - radius, y - radius), (x + radius, y + radius))), fill=fill)


def poly(draw, points, fill):
    draw.polygon(px(points), fill=fill)


def water():
    """Layer low-frequency currents, coastal contours and suspended particles."""
    width, height = CANVAS
    rng = Random(215)
    field = Image.new("RGB", CANVAS)
    values = []
    for y in range(height):
        for x in range(width):
            radial = ((x - 205) / 207) ** 2 + ((y - 250) / 273) ** 2
            wave = sin(x * 0.038 + y * 0.020 + 1.3 * sin(y * 0.047)) ** 8
            beam = exp(-((x - 118 - 0.21 * y) / 57) ** 2) + 0.48 * exp(-((x - 281 + 0.17 * y) / 36) ** 2)
            light = 4 + 10 * min(1, radial) + 15 * wave * min(1, radial)
            light += 26 * exp(-y / 170) * beam + rng.random() * 2.2
            values.append((round(0.16 * light), round(0.69 * light), round(0.78 * light + 3)))
    field.putdata(values)
    field = field.resize(tuple(side * SCALE for side in CANVAS), Image.Resampling.BICUBIC)
    currents = Image.new("RGBA", field.size)
    draw = ImageDraw.Draw(currents)
    for i in range(11):
        points = [(x, 10 + i * 7 + 8 * sin(x / 41 + 0.43 * i) + 6 * cos(x / 27 + i * 0.24))
                  for x in range(-5, 420, 3)]
        path(draw, points, (101, 210, 182, 29 - i * 2), 0.7)

    for handedness in (-1, 1):
        shore = 18 if handedness > 0 else 392
        for i in range(14):
            points = [(shore + handedness * (i * 6 + 14 * sin(y / 24 + i / 4) +
                                             13 * cos(y / 47 - 0.4 * i)), y)
                      for y in range(329, 506, 3)]
            path(draw, points, (59, 166, 146, 40 - i * 2), 0.75)

    for i in range(174):
        x, y = rng.uniform(14, 396), rng.uniform(22, 486)
        if 115 < x < 295 and 107 < y < 407:
            continue
        r = rng.choice((0.4, 0.45, 0.55, 0.65, 1.1, 1.6))
        disc(draw, x, y, r, (138, 222, 192, rng.randint(24, 100)))
        if i % 12 == 0:
            draw.ellipse(px(((x - 2.8, y - 2.8), (x + 2.8, y + 2.8))),
                         outline=(111, 194, 176, 112), width=2)
    # A small shoal of rays seen in silhouette through the upper-right glass.
    shape = ((-15, 2), (-8, -5), (-2, -5), (2, -8), (6, -4), (14, -2),
             (9, 3), (5, 3), (2, 7), (-3, 8), (-2, 5), (-7, 3))
    for x, y, scale in ((324, 120, 1.0), (342, 105, 0.62), (359, 118, 0.39)):
        silhouette = [(x + u * scale, y + v * scale) for u, v in shape]
        poly(draw, silhouette, (35, 116, 112, 120))
        path(draw, ((x - 2 * scale, y + 6 * scale), (x - 6 * scale, y + 12 * scale),
                    (x - 11 * scale, y + 14 * scale)), (82, 170, 145, 129), 0.65)
    return Image.alpha_composite(field.convert("RGBA"), currents)


def dial_ring(draw):
    for width, height, color, stroke in (
        (196, 239, "#162b2a", 3.8), (193, 236, "#6b5c40", 1.2),
        (190, 233, "#b49865", 0.7), (177, 218, "#3a514a", 0.75),
    ):
        path(draw, dial_arc(width, height), color, stroke)

    for i in range(60):
        angle = radians(i * 6)
        major = i % 5 == 0
        inner = dial_point(angle, 166 if major else 177, 202 if major else 218, rectangular=True)
        outer = dial_point(angle, 184, 226, rectangular=True)
        if major:
            path(draw, (inner, outer), "#6e5a37", 5.1)
            path(draw, (inner, outer), "#dbc596", 2.9)
            path(draw, (inner, outer), "#f1dfb2", 0.8)
        else:
            path(draw, (inner, outer), "#79a39a" if i % 5 in (1, 4) else "#4a716b", 1.05)

    for degree in (37, 143, 217, 323):
        x, y = dial_point(radians(degree), 187, 230, rectangular=True)
        disc(draw, x, y, 3.4, "#101f1e")
        disc(draw, x, y, 2.5, BRASS)
        disc(draw, x, y, 1.65, "#65583a")
        path(draw, ((x - 1.1, y + 0.9), (x + 1.15, y - 0.9)), "#1d3230", 0.7)


def type_and_instruments(canvas, serif, sans):
    draw = ImageDraw.Draw(canvas)
    markers = ImageFont.truetype(str(serif), 36 * SCALE)
    for hour in (12, 3, 6, 9):
        x, y = dial_point(radians(hour * 30), 152, 187, rectangular=True)
        label = str(hour)
        left, top, right, bottom = markers.getbbox(label, anchor="mm")
        x -= (left + right) / (2 * SCALE)
        y -= (top + bottom) / (2 * SCALE)
        draw.text((x * SCALE, y * SCALE), label, font=markers, anchor="mm", fill=PEARL,
                  stroke_width=round(SCALE * 0.55), stroke_fill="#413d2d")

    for degree in (30, 60, 120, 150, 210, 240, 300, 330):
        a = radians(degree)
        x, y = dial_point(a, 151, 184, rectangular=True)
        dx, dy = sin(a), -cos(a)
        poly(draw, ((x + dx * 6, y + dy * 6), (x - dy * 2.8, y + dx * 2.8),
                    (x - dx * 6, y - dy * 6), (x + dy * 2.8, y - dx * 2.8)), "#80af9e")
        path(draw, ((x - dx * 3.1, y - dy * 3.1), (x + dx * 3.1, y + dy * 3.1)), LUME, 0.8)

    # The date and activity frames leave the compiler's native data positions intact.
    draw.rounded_rectangle(px(((143, 105), (267, 175))), radius=15 * SCALE, fill="#463e2a")
    draw.rounded_rectangle(px(((144, 106), (266, 174))), radius=14 * SCALE, outline=BRASS, width=5)
    draw.rounded_rectangle(px(((147, 109), (263, 171))), radius=11 * SCALE,
                           fill="#092123", outline="#55756c", width=4)
    path(draw, ((173, 146), (236, 146)), "#2c5b53", 0.6)
    inside = ImageFont.truetype(str(sans), 16 * SCALE)
    draw.text((205 * SCALE, 130 * SCALE), "/", font=inside, fill=BRASS, anchor="mm")
    label_font = ImageFont.truetype(str(sans), 10 * SCALE)
    for x, label in ((152, "PASOS"), (258, "KCAL")):
        for radius, color in ((40, "#0d2c2d"), (39, "#9a7d52"), (37.7, "#4a6257"),
                              (36, "#0b2326"), (34.8, "#0e2b2d"), (33.5, "#0a2023")):
            disc(draw, x, 382, radius, color)
        for offset in (-16, 16):
            disc(draw, x + offset, 361, 1.3, "#87bfaa")
        draw.text((x * SCALE, 370 * SCALE), label, font=label_font, fill=BRASS, anchor="mm")
        path(draw, ((x - 17, 378), (x + 17, 378)), "#365e55", 0.6)

    # Spaced lettering above the date bears the model name.
    title = ImageFont.truetype(str(sans), 9 * SCALE)
    label = "MAREA ABISAL"
    widths = [title.getlength(letter) / SCALE for letter in label]
    gap = 1.8
    x = 205 - (sum(widths) + gap * (len(widths) - 1)) / 2
    for letter, width in zip(label, widths, strict=True):
        draw.text((x * SCALE, 89 * SCALE), letter, font=title, fill="#b7cdba", anchor="lm")
        x += width + gap


def dial(serif, sans):
    canvas = water()
    dial_ring(ImageDraw.Draw(canvas))
    type_and_instruments(canvas, serif, sans)
    canvas = quantize_rgba(canvas.resize(CANVAS, Image.Resampling.LANCZOS).convert("RGB"), 208).convert("RGBA")
    for point in ((0, 0), (409, 0), (0, 501), (409, 501), CENTER):
        canvas.putpixel(point, BLACK)
    return canvas


def hands(hand):
    image = Image.new("RGBA", tuple(side * SCALE for side in hand.size))
    draw = ImageDraw.Draw(image)
    x, y = hand.pivot

    def place(points):
        return [(x + dx, y - dy) for dx, dy in points]

    if hand.name == "second":
        trace = ((0, -44), (0, 183))
        mask = Image.new("L", image.size)
        path(ImageDraw.Draw(mask), place(trace), 245, 2.8)
        glow = Image.new("RGBA", image.size, "#f08655")
        glow.putalpha(mask.filter(ImageFilter.GaussianBlur(2.1 * SCALE)))
        image.alpha_composite(glow)
        path(draw, place(trace), "#f39a6d", 1.8)
        path(draw, place(((0, 139), (0, 178))), "#ffe0a5", 0.7)
        for radius, color in ((5.3, "#5b4b35"), (4.2, BRASS), (2.9, "#b7f5d4")):
            disc(draw, x, y - 157, radius, color)
        for radius, color in ((4.5, "#967050"), (2.6, "#273e34")):
            disc(draw, x, y + 40, radius, color)
    else:
        hour = hand.name == "hour"
        length, span, shoulder, root, tail = (120, 18, 79, 31, 30) if hour else (176, 14.7, 123, 52, 23)
        body = ((0, length), (span, shoulder), (span - 5, root), (6, 8), (4, -tail),
                (-4, -tail), (-6, 8), (-span + 5, root), (-span, shoulder))
        poly(draw, place(body), "#43483b")
        poly(draw, place(((0, length - 3), (span - 1, shoulder), (span - 6, root), (0, 12),
                          (-span + 6, root), (-span + 1, shoulder))), "#ad9461" if hour else "#83b2a6")
        poly(draw, place(((0, length - 5), (span - 2, shoulder), (span - 7, root), (0, 14))),
             "#695b3d" if hour else "#3d6f68")
        inset = ((0, length - 19), (span - 5.7, shoulder - 1), (span - 10, root + 2),
                 (0, root - 5), (-span + 10, root + 2), (-span + 5.7, shoulder - 1))
        poly(draw, place(inset), "#172e2d")
        poly(draw, place(((0, length - 24), (span - 8.4, shoulder - 2), (span - 12.4, root + 6),
                          (0, root - 1), (-span + 12.4, root + 6), (-span + 8.4, shoulder - 2))),
             "#b8b67e" if hour else "#66bdac")
        poly(draw, place(((0, length - 24), (0, root - 1), (-span + 12.4, root + 6),
                          (-span + 8.4, shoulder - 2))), "#f1deb0" if hour else "#bcf1da")
        path(draw, place(((0, length - 1), (-span + 0.9, shoulder), (-span + 5.8, root), (-6, 10))),
             PEARL if hour else "#b5d6c7", 0.9)
        path(draw, place(((-3.2, -tail + 1), (-4, 7))), BRASS, 0.9)
        for d in (root + 2, shoulder - 7):
            disc(draw, x, y - d, 1.8, "#30574d")
            disc(draw, x, y - d, 0.9, "#dce4bd")

    result = quantize_rgba(image.resize(hand.size, Image.Resampling.LANCZOS), 128)
    r, g, b, _ = result.getpixel(hand.pivot)
    result.putpixel(hand.pivot, (r, g, b, 255))
    return result


def cap():
    size = WIDE_CAP_SIZE
    image = Image.new("RGBA", tuple(side * SCALE for side in size))
    draw = ImageDraw.Draw(image)
    for radius, color in ((27, "#112b2b"), (25.5, "#7b6c4c"), (24.5, "#c7ae78"),
                          (22.5, "#5e674d"), (21, "#152f30"), (19, "#204444"),
                          (17.5, "#0d262b")):
        disc(draw, 28, 28, radius, color)
    for degree in range(0, 360, 45):
        angle = radians(degree)
        dx, dy = sin(angle), cos(angle)
        extent = 14.5 if degree % 90 == 0 else 9.5
        poly(draw, ((28 + dx * extent, 28 - dy * extent), (28 + dy * 2, 28 + dx * 2),
                    (28 - dy * 2, 28 - dx * 2)), "#8eb39b" if degree % 90 else BRASS)
    for radius, color in ((4.7, "#133430"), (3.4, BRASS), (2.15, PEARL)):
        disc(draw, 28, 28, radius, color)
    return quantize_rgba(image.resize(size, Image.Resampling.LANCZOS), 96)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--serif", type=Path, required=True)
    parser.add_argument("--sans", type=Path, required=True)
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    dial(args.serif, args.sans).save(args.out / "background.png")
    for hand in WIDE_HANDS:
        hands(hand).save(args.out / hand.filename)
    cap().save(args.out / "center.png")
    write_glyphs(args.out, args.sans, LUME)


if __name__ == "__main__":
    main()
