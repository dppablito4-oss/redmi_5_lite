import argparse
from math import cos, pi, sin
from pathlib import Path

from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageFont, ImageOps

from watchfaces.assets import BLACK, CANVAS, CENTER, NATIVE_CAP_SIZE, NATIVE_HANDS, quantize_rgba
from watchfaces.complications import draw_panels, write_glyphs
from watchfaces.dial import LONG_HOUR_REACH, LONG_MINUTE_REACH, LONG_SECOND_REACH, dial_point, shorten_hand
from watchfaces.validate import validate_assets


SCALE = 3


def scaled(points):
    return [(round(x * SCALE), round(y * SCALE)) for x, y in points]


def dial(art, font_path, *, stranger_abyss=False, rectangular=False):
    size = tuple(value * SCALE for value in CANVAS)
    layer = ImageOps.fit(art.convert("RGB"), size, Image.Resampling.LANCZOS)
    layer = ImageEnhance.Brightness(layer).enhance(0.9)
    frame = Image.new("L", size)
    x1, y1 = size
    ImageDraw.Draw(frame).rounded_rectangle((5 * SCALE, 5 * SCALE, x1 - 5 * SCALE, y1 - 5 * SCALE),
                                            radius=104 * SCALE, fill=255)
    layer = Image.composite(layer, Image.new("RGB", size), frame.filter(ImageFilter.GaussianBlur(6 * SCALE)))
    cx, cy = CENTER
    draw = ImageDraw.Draw(layer)

    for minute in range(60):
        angle = minute * pi / 30
        major = minute % 5 == 0
        pin = minute % 15 == 0
        start_x, start_y = (172, 208) if major else (179, 217)
        points = [dial_point(angle, ax, ay, rectangular=rectangular)
                  for ax, ay in ((start_x, start_y), (188, 227))]
        color = "#ffdfc1" if pin else "#ed765e" if major else "#9c313a"
        width = 4 if pin else 3 if major else 1
        draw.line(scaled(points), fill="#3b1117", width=(width + 2) * SCALE)
        draw.line(scaled(points), fill=color, width=width * SCALE)

    regular_size, cardinal_size = (30, 45) if stranger_abyss else (33, 43)
    if rectangular:
        regular_size, cardinal_size = 29, 43
    fonts = {False: ImageFont.truetype(str(font_path), regular_size * SCALE),
             True: ImageFont.truetype(str(font_path), cardinal_size * SCALE)}
    halo = Image.new("L", size)
    glow = Image.new("L", size)
    halo_draw = ImageDraw.Draw(halo)
    glow_draw = ImageDraw.Draw(glow)
    labels = []
    for hour in range(1, 13):
        angle = hour * pi / 6
        cardinal = hour % 3 == 0
        radius_x, radius_y = (149, 181)
        if stranger_abyss:
            radius_x, radius_y = (151, 181) if cardinal else (149, 177)
        x, y = scaled([dial_point(angle, radius_x, radius_y, rectangular=rectangular)])[0]
        number = str(hour)
        font = fonts[cardinal]
        color = "#f0bfae" if stranger_abyss and not cardinal else "#ffebd3"
        if stranger_abyss or rectangular:
            left, top, right, bottom = font.getbbox(number, anchor="mm")
            x -= (left + right) // 2
            y -= (top + bottom) // 2
        labels.append((x, y, number, font, color))
        halo_draw.text((x, y), number, font=font, anchor="mm", fill=220,
                       stroke_width=5 * SCALE, stroke_fill=220)
        glow_draw.text((x, y), number, font=font, anchor="mm", fill=175,
                       stroke_width=2 * SCALE, stroke_fill=175)
    layer = Image.composite(Image.new("RGB", size, "#120508"), layer,
                            halo.filter(ImageFilter.GaussianBlur(4 * SCALE)))
    layer = Image.composite(Image.new("RGB", size, "#a92429"), layer,
                            glow.filter(ImageFilter.GaussianBlur(2 * SCALE)))
    draw = ImageDraw.Draw(layer)
    for x, y, number, font, color in labels:
        draw.text((x, y), number, font=font, anchor="mm", fill=color,
                  stroke_width=1 * SCALE, stroke_fill="#541817")
    if rectangular:
        draw_panels(draw, SCALE, font_path, "#170a12", "#814453", "#e6aca7")
    draw.ellipse(((cx - 5) * SCALE, (cy - 5) * SCALE, (cx + 5) * SCALE, (cy + 5) * SCALE), fill="#000000")

    layer = quantize_rgba(layer.resize(CANVAS, Image.Resampling.LANCZOS), 144)
    for point in ((0, 0), (CANVAS[0] - 1, 0), (0, CANVAS[1] - 1),
                  (CANVAS[0] - 1, CANVAS[1] - 1), CENTER):
        layer.putpixel(point, BLACK)
    return layer


def tendril(hand, length, half_width, bend, twist, colors):
    image = Image.new("RGBA", tuple(value * SCALE for value in hand.size))
    draw = ImageDraw.Draw(image)
    px, py = hand.pivot

    def spine(t):
        return px + bend * sin(pi * t) + twist * sin(2 * pi * t), py - length * t

    def radius(t):
        return 0.35 + half_width * (1 - max(t, 0)) ** 0.75

    def track(t, fraction):
        x, y = spine(t)
        return x + radius(t) * fraction, y

    def band(left, right, samples, color):
        outline = [track(t, left) for t in samples] + [track(t, right) for t in reversed(samples)]
        draw.polygon(scaled(outline), fill=color)

    start = -hand.tail / length
    samples = [start + (1 - start) * i / 140 for i in range(141)]
    edge, skin, light, rib = colors
    band(-1, 1, samples, edge)
    band(-0.77, 0.71, samples, skin)
    band(-0.68, -0.36, samples, light)
    band(0.18, 0.36, samples, rib)
    for i in range(2, 16):
        t = i / 18
        draw.line(scaled([track(t + 0.009, -0.72), track(t - 0.009, -0.10), track(t + 0.002, 0.60)]),
                  fill=edge, width=SCALE)
        draw.line(scaled([track(t + 0.009, -0.67), track(t + 0.005, -0.40)]),
                  fill=light, width=max(1, SCALE // 2))
    return quantize_rgba(image.resize(hand.size, Image.Resampling.LANCZOS), 112)


def stranger_tendril(hand, *, long_hands=False):
    geometry = {
        "hour": (99, 8.6, 0.55, 1.9, -2.5),
        "minute": (118, 7.1, 0.75, -2.4, 1.6),
        "second": (133, 2.9, 0.78, 8.1, -3.7),
    }
    if long_hands:
        geometry = {
            "hour": (LONG_HOUR_REACH, 9.0, 0.49, 1.8, -1.8),
            "minute": (LONG_MINUTE_REACH, 7.7, 0.59, -2.2, 1.5),
            "second": (LONG_SECOND_REACH, 2.9, 0.78, 8.1, -3.7),
        }
    palettes = {
        "hour": ("#2d0912", "#7e2a3d", "#d67378", "#ffe1c6"),
        "minute": ("#291120", "#754353", "#b78188", "#f9cab8"),
        "second": ("#400e1b", "#8f2630", "#e45153", "#ffd2a5"),
    }
    length, half_width, taper, bend, twist = geometry[hand.name]
    edge, flesh, ridge, glint = palettes[hand.name]
    px, py = hand.pivot
    image = Image.new("RGBA", tuple(value * SCALE for value in hand.size))
    draw = ImageDraw.Draw(image)

    def track(position, side):
        x = px + bend * sin(pi * position) + twist * sin(2 * pi * position)
        width = 0.35 + (half_width - 0.35) * (1 - max(0, position)) ** taper
        return x + side * width, py - position * length

    start = -hand.tail / length
    samples = [start + (1 - start) * index / 140 for index in range(141)]
    for left, right, color in ((-1, 1, edge), (-0.82, 0.78, flesh), (-0.80, -0.44, ridge)):
        outline = [track(t, left) for t in samples] + [track(t, right) for t in reversed(samples)]
        draw.polygon(scaled(outline), fill=color)

    if hand.name == "hour":
        for index in range(7):
            t = 0.13 + 0.098 * index
            x, y = track(t, 0.14)
            radius = 2.55 - 1.6 * t
            bounds = scaled([(x - radius, y - radius), (x + radius, y + radius)])
            draw.ellipse(bounds, fill=edge, outline=ridge, width=max(1, round(radius * 1.1)))
            draw.point(scaled([(x - radius / 2, y - radius / 2)])[0], fill=glint)
        accent = [track(index / 140, -0.65) for index in range(21, 122)]
    elif hand.name == "minute":
        for index in range(9):
            t = 0.15 + 0.078 * index
            draw.line(scaled([track(t, -0.15), track(t + 0.022, 0.43), track(t + 0.04, 0.62)]),
                      fill=edge, width=SCALE)
        accent = [track(index / 140, -0.48) for index in range(19, 127)]
    else:
        x, y = track(0.93, 0)
        draw.polygon(scaled([(x - 1.2, y + 2), (x + 5.3, y - 10),
                             (x + 2.9, y - 1), (x + 0.2, y + 1)]), fill=ridge)
        accent = [track(index / 140, -0.36) for index in range(15, 134)]
    draw.line(scaled(accent), fill=glint, width=max(1, SCALE // 2))
    return quantize_rgba(image.resize(hand.size, Image.Resampling.LANCZOS), 112)


def hub():
    image = Image.new("RGBA", tuple(value * SCALE for value in NATIVE_CAP_SIZE))
    draw = ImageDraw.Draw(image)
    for inset, color in ((1, "#25090f"), (2, "#e7745c"), (3.5, "#4b111a"), (5, "#a0232b"), (6.5, "#3c0b16")):
        low = round(inset * SCALE)
        high = round((NATIVE_CAP_SIZE[0] - inset) * SCALE)
        draw.ellipse((low, low, high, high), fill=color)
    draw.line(scaled([(7, 7), (10, 9), (13, 7), (12, 10), (14, 13)]), fill="#ffddae", width=2)
    return quantize_rgba(image.resize(NATIVE_CAP_SIZE, Image.Resampling.LANCZOS), 96)


def main():
    parser = argparse.ArgumentParser(description="Genera los PNG de Abismo Carmesi o Stranger Abyss")
    parser.add_argument("art", type=Path, help="Fondo artístico sin numeración ni agujas")
    parser.add_argument("--stranger-abyss", action="store_true", help="Genera la revisión Stranger Abyss")
    parser.add_argument("--rectangular", action="store_true", help="Dial rectangular con datos del reloj")
    parser.add_argument("--long-hands", action="store_true", help="Agujas extendidas para Stranger Abyss")
    parser.add_argument("--font", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    if args.long_hands and not (args.stranger_abyss and args.rectangular):
        parser.error("--long-hands requiere --stranger-abyss y --rectangular")
    args.out.mkdir(parents=True, exist_ok=False)
    with Image.open(args.art) as art:
        dial(art, args.font, stranger_abyss=args.stranger_abyss,
             rectangular=args.rectangular).save(args.out / "background.png")

    styles = (
        (105, 8.3, 3.0, -3.0, ("#340b13", "#ac4054", "#ffe0cc", "#e67a78")),
        (134, 6.3, -1.9, 1.0, ("#300c1b", "#ad606d", "#ffd7bb", "#e2999a")),
        (184, 3.2, 4.0, -2.3, ("#551220", "#fa4050", "#ffb99a", "#ff7880")),
    )
    for hand, style, reach in zip(NATIVE_HANDS, styles, (108, 120, 131), strict=True):
        image = stranger_tendril(hand, long_hands=args.long_hands) if args.stranger_abyss else tendril(hand, *style)
        if args.rectangular and not args.long_hands:
            image = shorten_hand(image, hand, reach)
        image.save(args.out / hand.filename)
    hub().save(args.out / "center.png")
    if args.rectangular:
        write_glyphs(args.out, args.font, "#ffddcc")
    validate_assets(args.out, native=True, complications=args.rectangular)


if __name__ == "__main__":
    main()
