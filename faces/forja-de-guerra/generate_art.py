import argparse
from math import cos, pi, sin
from pathlib import Path

from PIL import Image, ImageColor, ImageDraw, ImageEnhance, ImageFilter, ImageFont, ImageOps

from watchfaces.assets import BLACK, CANVAS, CENTER, NATIVE_CAP_SIZE, NATIVE_HANDS, quantize_rgba
from watchfaces.complications import draw_panels, write_glyphs
from watchfaces.dial import LONG_HOUR_REACH, LONG_MINUTE_REACH, LONG_SECOND_REACH, dial_arc, dial_point, shorten_hand
from watchfaces.validate import validate_assets


SCALE = 3
BONE = "#f2eadc"
BRONZE = "#b98b4a"
DARK_BRONZE = "#4e361c"
GOLD = "#e8c47a"
IRON = "#1c2229"
FROST_BRIGHT = "#e8f6ff"
FROST_CYAN = "#4cc3f7"
FROST_DEEP = "#1b4f72"
EMBER_CORE = "#fff0cc"
EMBER_GOLD = "#ffaa44"
EMBER_RED = "#ff4b2b"
SPARTAN_RED = "#a61c20"
SPARTAN_DARK = "#3a0e10"


def scaled(x, y):
    return round(x * SCALE), round(y * SCALE)


def box(left, top, right, bottom):
    return (*scaled(left, top), *scaled(right, bottom))


def polygon(draw, points, color):
    draw.polygon([scaled(x, y) for x, y in points], fill=color)


def blank(size, mode="RGBA"):
    return Image.new(mode, scaled(*size))


def spartan_crest(draw, cx, cy):
    # Original twin-chevron forged emblem below XII.
    polygon(
        draw,
        [(cx, cy - 11), (cx + 12, cy + 5), (cx + 7, cy + 5), (cx, cy - 4),
         (cx - 7, cy + 5), (cx - 12, cy + 5)],
        DARK_BRONZE,
    )
    polygon(
        draw,
        [(cx, cy - 9), (cx + 10, cy + 4), (cx + 6.5, cy + 4), (cx, cy - 4.5),
         (cx - 6.5, cy + 4), (cx - 10, cy + 4)],
        SPARTAN_RED,
    )
    polygon(
        draw,
        [(cx, cy - 3), (cx + 6.5, cy + 6), (cx + 3.8, cy + 6), (cx, cy + 1),
         (cx - 3.8, cy + 6), (cx - 6.5, cy + 6)],
        GOLD,
    )
    polygon(draw, [(cx, cy - 13), (cx + 2.2, cy - 10.5), (cx, cy - 8), (cx - 2.2, cy - 10.5)], FROST_CYAN)


def dial(art, font_path, *, rectangular=False):
    size = scaled(*CANVAS)
    surface = ImageOps.fit(art.convert("RGB"), size, Image.Resampling.LANCZOS)
    surface = ImageEnhance.Brightness(surface).enhance(0.86)
    surface = ImageEnhance.Contrast(surface).enhance(1.08)

    # Smooth AMOLED rounded-corner mask.
    w, h = CANVAS
    frame = blank(CANVAS, "L")
    ImageDraw.Draw(frame).rounded_rectangle(box(3, 3, w - 4, h - 4), radius=102 * SCALE, fill=255)
    surface = Image.composite(surface, blank(CANVAS, "RGB"), frame.filter(ImageFilter.GaussianBlur(5 * SCALE)))

    # Subtle dark central veil to keep hands razor-legible.
    cx, cy = CENTER
    veil = blank(CANVAS, "L")
    ImageDraw.Draw(veil).ellipse(box(cx - 128, cy - 148, cx + 128, cy + 148), fill=115)
    surface = Image.composite(Image.new("RGB", size, "#090b0f"), surface,
                              veil.filter(ImageFilter.GaussianBlur(28 * SCALE)))

    surface = surface.convert("RGBA")
    draw = ImageDraw.Draw(surface)

    # Engraved dual-bevel oval forged outer bezel rings.
    for ax, ay, color, width in (
        (190, 230, "#12151a", 6),
        (188, 228, DARK_BRONZE, 4),
        (186, 226, BRONZE, 2),
        (178, 217, "#2c3138", 1),
    ):
        if rectangular:
            draw.line([scaled(*point) for point in dial_arc(ax, ay)], fill=color, width=width * SCALE)
        else:
            draw.ellipse(box(cx - ax, cy - ay, cx + ax, cy + ay), outline=color, width=width * SCALE)

    # Dual frost-blue (upper-left) / crimson-ember (lower-right) rim accents.
    if rectangular:
        for start, end, color in ((235, 380, FROST_CYAN), (415, 560, EMBER_RED)):
            draw.line([scaled(*point) for point in dial_arc(184, 224, start, end)], fill=color, width=SCALE)
    else:
        draw.arc(box(cx - 184, cy - 224, cx + 184, cy + 224), 145, 290, fill=FROST_CYAN, width=SCALE)
        draw.arc(box(cx - 184, cy - 224, cx + 184, cy + 224), 325, 110, fill=EMBER_RED, width=SCALE)

    # 60 forged minute ticks and 12 chiseled spearhead hour markers.
    for minute in range(60):
        t = minute * pi / 30
        radial = (sin(t), -cos(t))
        tangent = (cos(t), sin(t))
        if minute % 5 == 0:
            cardinal = minute % 15 == 0
            x, y = dial_point(t, 170, 206, rectangular=rectangular)
            tip_len = 11 if cardinal else 8
            half_w = 4.6 if cardinal else 3.2
            pts = [
                (x + tip_len * radial[0], y + tip_len * radial[1]),
                (x + half_w * tangent[0], y + half_w * tangent[1]),
                (x - (tip_len + 2) * radial[0], y - (tip_len + 2) * radial[1]),
                (x - half_w * tangent[0], y - half_w * tangent[1]),
            ]
            outline_pts = [
                (x + (tip_len + 1.4) * radial[0], y + (tip_len + 1.4) * radial[1]),
                (x + (half_w + 1.2) * tangent[0], y + (half_w + 1.2) * tangent[1]),
                (x - (tip_len + 3.2) * radial[0], y - (tip_len + 3.2) * radial[1]),
                (x - (half_w + 1.2) * tangent[0], y - (half_w + 1.2) * tangent[1]),
            ]
            polygon(draw, outline_pts, "#101216")
            polygon(draw, pts, BRONZE)
            # Split bevel highlight: frost left, ember right, bone on cardinals.
            facet_color = BONE if cardinal else (FROST_CYAN if minute >= 35 or minute <= 5 else EMBER_GOLD)
            polygon(draw, [pts[0], pts[1], pts[2]], facet_color)
        else:
            p0 = scaled(*dial_point(t, 168, 204, rectangular=rectangular))
            p1 = scaled(*dial_point(t, 175, 212, rectangular=rectangular))
            tick_color = "#6f8fa6" if minute >= 35 or minute <= 5 else "#8d5846"
            draw.line((p0, p1), fill=tick_color, width=max(1, round(1.3 * SCALE)))

    spartan_crest(draw, cx, 320 if rectangular else 118)

    # Bold chiseled Roman numerals at the four cardinals.
    numerals = (
        ("XII", 205, 73, 44, SPARTAN_RED),
        ("III", 347, 251, 38, EMBER_RED),
        ("VI", 205, 434, 41, EMBER_RED),
        ("IX", 62, 251, 38, FROST_CYAN),
    )
    if rectangular:
        roman = ("XII", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI")
        numerals = [
            (text, *dial_point(hour * pi / 6, 145, 177, rectangular=True),
             38 if hour % 3 == 0 else 24, FROST_CYAN if hour >= 7 else EMBER_RED)
            for hour, text in enumerate(roman)
        ]
    halo = blank(CANVAS, "L")
    for text, x, y, size_pt, _ in numerals:
        font = ImageFont.truetype(str(font_path), size_pt * SCALE)
        ImageDraw.Draw(halo).text(scaled(x, y), text, font=font, anchor="mm", fill=220,
                                  stroke_width=4 * SCALE, stroke_fill=220)
    surface = Image.composite(Image.new("RGB", size, "#090a0d").convert("RGBA"), surface,
                              halo.filter(ImageFilter.GaussianBlur(3 * SCALE)))
    draw = ImageDraw.Draw(surface)
    for text, x, y, size_pt, stroke_color in numerals:
        font = ImageFont.truetype(str(font_path), size_pt * SCALE)
        draw.text(scaled(x + 1, y + 2), text, font=font, anchor="mm", fill="#0c0d10",
                  stroke_width=2 * SCALE)
        draw.text(scaled(x, y), text, font=font, anchor="mm", fill=BONE,
                  stroke_width=max(1, round(1.1 * SCALE)), stroke_fill=stroke_color)
    if rectangular:
        draw_panels(draw, SCALE, font_path, "#17191e", DARK_BRONZE, GOLD)

    # Subtle central collar ring and dark center well.
    draw.ellipse(box(cx - 14, cy - 14, cx + 14, cy + 14), outline=BRONZE, width=SCALE)
    draw.ellipse(box(cx - 5, cy - 5, cx + 5, cy + 5), fill="#000000")

    # Reserve vivid frost & ember accents so quantization never washes them out.
    reduced = surface.convert("RGB").resize(CANVAS, Image.Resampling.LANCZOS)
    accents = (FROST_BRIGHT, FROST_CYAN, FROST_DEEP, EMBER_CORE, EMBER_GOLD, EMBER_RED, SPARTAN_RED, GOLD, BONE)
    base_colors = 144 - len(accents)
    palette = reduced.quantize(colors=base_colors)
    accent_bytes = [channel for color in accents for channel in ImageColor.getrgb(color)]
    palette.putpalette(palette.getpalette()[:base_colors * 3] + accent_bytes)
    result = reduced.quantize(palette=palette, dither=Image.Dither.NONE).convert("RGBA")
    for point in (CENTER, (0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)):
        result.putpixel(point, BLACK)
    return result


def frost_axe_hour(hand, length=106):
    # Broad double-bevel frost war-axe / cleaver blade: unmistakable hour hand.
    image = blank(hand.size)
    draw = ImageDraw.Draw(image)
    x, y = hand.pivot
    top = y - length
    # Dark forged iron outer silhouette + pommel tail.
    polygon(draw, [
        (x, top), (x + 5.5, top + 14), (x + 8.6, top + 34), (x + 7.2, top + 58),
        (x + 4.4, y + 6), (x + 3.2, y + 14), (x - 3.2, y + 14), (x - 4.4, y + 6),
        (x - 7.2, top + 58), (x - 8.6, top + 34), (x - 5.5, top + 14),
    ], IRON)
    # Glacial silver-white bevel blade.
    polygon(draw, [
        (x, top + 2.5), (x + 4.6, top + 15), (x + 7.0, top + 34), (x + 5.5, top + 56),
        (x + 2.8, y + 4), (x - 2.8, y + 4), (x - 5.5, top + 56),
        (x - 7.0, top + 34), (x - 4.6, top + 15),
    ], FROST_BRIGHT)
    # Shaded right bevel for forged metallic depth.
    polygon(draw, [
        (x, top + 2.5), (x + 4.6, top + 15), (x + 7.0, top + 34), (x + 5.5, top + 56),
        (x + 2.8, y + 4), (x, y + 4),
    ], "#b7d8ee")
    # Glowing cyan rune fuller down the center.
    polygon(draw, [
        (x, top + 16), (x + 2.2, top + 34), (x + 1.3, y - 10),
        (x - 1.3, y - 10), (x - 2.2, top + 34),
    ], FROST_CYAN)
    # Bronze cross-band & pommel.
    draw.rectangle(box(x - 4.5, y - 8, x + 4.5, y + 3), fill=BRONZE, outline=DARK_BRONZE, width=max(1, SCALE // 2))
    draw.rectangle(box(x - 3.2, y + 8, x + 3.2, y + 14), fill=GOLD, outline=DARK_BRONZE, width=max(1, SCALE // 2))
    return quantize_rgba(image.resize(hand.size, Image.Resampling.LANCZOS), 96)


def chaos_blade_minute(hand, length=142):
    # Sleek, elongated molten-ember war-blade: clearly longer and slimmer than hour hand.
    image = blank(hand.size)
    draw = ImageDraw.Draw(image)
    x, y = hand.pivot
    top = y - length
    # Blackened iron outer blade with bronze cross-guard.
    polygon(draw, [
        (x, top), (x + 4.6, top + 24), (x + 6.4, top + 64), (x + 4.0, y - 16),
        (x + 7.6, y - 9), (x + 4.0, y - 3), (x + 3.4, y + 15),
        (x - 3.4, y + 15), (x - 4.0, y - 3), (x - 7.6, y - 9),
        (x - 4.0, y - 16), (x - 6.4, top + 64), (x - 4.6, top + 24),
    ], "#261214")
    # Molten crimson-orange inner edge.
    polygon(draw, [
        (x, top + 3.5), (x + 3.6, top + 25), (x + 4.8, top + 64), (x + 2.8, y - 14),
        (x - 2.8, y - 14), (x - 4.8, top + 64), (x - 3.6, top + 25),
    ], EMBER_RED)
    # Amber glowing blade channel.
    polygon(draw, [
        (x, top + 12), (x + 2.1, top + 36), (x + 2.4, top + 68), (x + 1.4, y - 18),
        (x - 1.4, y - 18), (x - 2.4, top + 68), (x - 2.1, top + 36),
    ], EMBER_GOLD)
    # White-hot core fuller.
    draw.line((scaled(x, top + 22), scaled(x, y - 24)), fill=EMBER_CORE, width=max(1, round(1.2 * SCALE)))
    # Bronze guard & pommel.
    polygon(draw, [
        (x - 7.4, y - 9), (x, y - 14), (x + 7.4, y - 9), (x, y - 4),
    ], GOLD)
    draw.rectangle(box(x - 2.8, y + 9, x + 2.8, y + 15), fill=BRONZE, outline=DARK_BRONZE, width=max(1, SCALE // 2))
    return quantize_rgba(image.resize(hand.size, Image.Resampling.LANCZOS), 96)


def spartan_spear_second(hand):
    # Thin burnished gold/steel shaft with winged crimson spearhead and plume counterweight.
    image = blank(hand.size)
    draw = ImageDraw.Draw(image)
    x, y = hand.pivot
    # Shaft.
    polygon(draw, [
        (x - 0.9, y - 166), (x + 0.9, y - 166),
        (x + 1.8, y + 16), (x - 1.8, y + 16),
    ], GOLD)
    draw.line((scaled(x - 0.4, y - 164), scaled(x - 0.4, y + 14)), fill=BONE, width=max(1, SCALE // 2))
    # Winged Spartan spearhead (half-width <= 6.8 px, length 180 px -> hypot + 2 < 183 < 205).
    polygon(draw, [
        (x, y - LONG_SECOND_REACH), (x + 4.8, y - 162), (x + 6.8, y - 154), (x + 2.4, y - 156),
        (x + 1.6, y - 146), (x - 1.6, y - 146), (x - 2.4, y - 156),
        (x - 6.8, y - 154), (x - 4.8, y - 162),
    ], SPARTAN_DARK)
    polygon(draw, [
        (x, y - 177), (x + 3.6, y - 162), (x + 5.2, y - 156), (x + 1.5, y - 157.5),
        (x - 1.5, y - 157.5), (x - 5.2, y - 156), (x - 3.6, y - 162),
    ], EMBER_RED)
    polygon(draw, [
        (x, y - 174), (x + 1.5, y - 162), (x, y - 158), (x - 1.5, y - 162),
    ], EMBER_CORE)
    # Forked crimson plume counterweight.
    polygon(draw, [
        (x - 2.2, y + 12), (x + 2.2, y + 12),
        (x + 4.2, y + 20), (x, y + 16.5), (x - 4.2, y + 20),
    ], SPARTAN_RED)
    draw.ellipse(box(x - 3.8, y - 3.8, x + 3.8, y + 3.8), fill=GOLD, outline=DARK_BRONZE, width=max(1, SCALE // 2))
    result = quantize_rgba(image.resize(hand.size, Image.Resampling.LANCZOS), 96)
    r, g, b, _ = result.getpixel(hand.pivot)
    result.putpixel(hand.pivot, (r, g, b, 255))
    return result


def guardian_shield_cap():
    # Concentric hammered antique-gold shield boss with Spartan crimson ring.
    image = blank(NATIVE_CAP_SIZE)
    draw = ImageDraw.Draw(image)
    w = NATIVE_CAP_SIZE[0]
    for inset, color in (
        (0.8, "#1b1410"),
        (1.6, GOLD),
        (3.0, DARK_BRONZE),
        (3.8, SPARTAN_RED),
        (5.8, IRON),
        (7.2, BONE),
    ):
        draw.ellipse(box(inset, inset, w - inset, w - inset), fill=color)
    draw.line((scaled(8.2, 8.2), scaled(10.8, 10.8)), fill="#ffffff", width=max(1, SCALE // 2))
    return quantize_rgba(image.resize(NATIVE_CAP_SIZE, Image.Resampling.LANCZOS), 80)


def main():
    parser = argparse.ArgumentParser(description="Genera los cinco PNG de Forja de Guerra")
    parser.add_argument("art", type=Path, help="Fondo artistico sin numeracion ni agujas")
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
        frost_axe_hour(hour, LONG_HOUR_REACH) if args.long_hands else frost_axe_hour(hour),
        chaos_blade_minute(minute, LONG_MINUTE_REACH) if args.long_hands else chaos_blade_minute(minute),
        spartan_spear_second(second),
    )
    for hand, image, reach in zip(NATIVE_HANDS, hands, (108, 120, 129), strict=True):
        if args.rectangular and not args.long_hands:
            image = shorten_hand(image, hand, reach)
        image.save(args.out / hand.filename)
    guardian_shield_cap().save(args.out / "center.png")
    if args.rectangular:
        write_glyphs(args.out, args.font, BONE)
    validate_assets(args.out, native=True, complications=args.rectangular)


if __name__ == "__main__":
    main()
