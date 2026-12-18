import argparse
from math import cos, pi, sin
from pathlib import Path

from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageFont, ImageOps

from watchfaces.assets import BLACK, CANVAS, CENTER, NATIVE_CAP_SIZE, NATIVE_HANDS


SCALE = 3


def scaled(points):
    return [(round(x * SCALE), round(y * SCALE)) for x, y in points]


def palette_limit(image, colors):
    method = Image.Quantize.FASTOCTREE if image.mode == "RGBA" else Image.Quantize.MEDIANCUT
    result = image.quantize(colors=colors, method=method, dither=Image.Dither.NONE).convert("RGBA")
    if image.mode == "RGBA":
        # Preserve fully empty margins and an opaque pivot after palette quantization.
        alpha = result.getchannel("A").point([0 if value <= 4 else 255 if value >= 248 else value
                                             for value in range(256)])
        result.putalpha(alpha)
    return result


def dial(art, font_path):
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
        points = [(cx + ax * sin(angle), cy - ay * cos(angle))
                  for ax, ay in ((start_x, start_y), (188, 227))]
        color = "#ffdfc1" if pin else "#ed765e" if major else "#9c313a"
        width = 4 if pin else 3 if major else 1
        draw.line(scaled(points), fill="#3b1117", width=(width + 2) * SCALE)
        draw.line(scaled(points), fill=color, width=width * SCALE)

    fonts = {
        False: ImageFont.truetype(str(font_path), 33 * SCALE),
        True: ImageFont.truetype(str(font_path), 43 * SCALE),
    }
    halo = Image.new("L", size)
    glow = Image.new("L", size)
    labels = []
    for hour in range(1, 13):
        angle = hour * pi / 6
        x, y = scaled([(cx + 149 * sin(angle), cy - 181 * cos(angle))])[0]
        number = str(hour)
        font = fonts[hour % 3 == 0]
        labels.append((x, y, number, font))
        ImageDraw.Draw(halo).text((x, y), number, font=font, anchor="mm", fill=220,
                                  stroke_width=5 * SCALE, stroke_fill=220)
        ImageDraw.Draw(glow).text((x, y), number, font=font, anchor="mm", fill=175,
                                  stroke_width=2 * SCALE, stroke_fill=175)
    layer = Image.composite(Image.new("RGB", size, "#120508"), layer,
                            halo.filter(ImageFilter.GaussianBlur(4 * SCALE)))
    layer = Image.composite(Image.new("RGB", size, "#a92429"), layer,
                            glow.filter(ImageFilter.GaussianBlur(2 * SCALE)))
    draw = ImageDraw.Draw(layer)
    for x, y, number, font in labels:
        draw.text((x, y), number, font=font, anchor="mm", fill="#ffebd3",
                  stroke_width=1 * SCALE, stroke_fill="#541817")
    draw.ellipse(((cx - 5) * SCALE, (cy - 5) * SCALE, (cx + 5) * SCALE, (cy + 5) * SCALE), fill="#000000")

    layer = palette_limit(layer.resize(CANVAS, Image.Resampling.LANCZOS), 144)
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
    return palette_limit(image.resize(hand.size, Image.Resampling.LANCZOS), 112)


def hub():
    image = Image.new("RGBA", tuple(value * SCALE for value in NATIVE_CAP_SIZE))
    draw = ImageDraw.Draw(image)
    for inset, color in ((1, "#25090f"), (2, "#e7745c"), (3.5, "#4b111a"), (5, "#a0232b"), (6.5, "#3c0b16")):
        low = round(inset * SCALE)
        high = round((NATIVE_CAP_SIZE[0] - inset) * SCALE)
        draw.ellipse((low, low, high, high), fill=color)
    draw.line(scaled([(7, 7), (10, 9), (13, 7), (12, 10), (14, 13)]), fill="#ffddae", width=2)
    return palette_limit(image.resize(NATIVE_CAP_SIZE, Image.Resampling.LANCZOS), 96)


def main():
    parser = argparse.ArgumentParser(description="Genera los cinco PNG de Abismo Carmesi")
    parser.add_argument("art", type=Path, help="Fondo artístico sin numeración ni agujas")
    parser.add_argument("--font", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=False)
    with Image.open(args.art) as art:
        dial(art, args.font).save(args.out / "background.png")

    styles = (
        (105, 8.3, 3.0, -3.0, ("#340b13", "#ac4054", "#ffe0cc", "#e67a78")),
        (134, 6.3, -1.9, 1.0, ("#300c1b", "#ad606d", "#ffd7bb", "#e2999a")),
        (184, 3.2, 4.0, -2.3, ("#551220", "#fa4050", "#ffb99a", "#ff7880")),
    )
    for hand, style in zip(NATIVE_HANDS, styles, strict=True):
        tendril(hand, *style).save(args.out / hand.filename)
    hub().save(args.out / "center.png")


if __name__ == "__main__":
    main()
