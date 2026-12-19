"""Generate the larger Stranger Abyss hands and center at native resolution."""

import argparse
from math import atan2, cos, exp, hypot, sin, sqrt
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter

from generate_biomechanical_hands import SCALE, Sprite, contour
from watchfaces.assets import WIDE_CAP_SIZE, WIDE_HANDS, quantize_rgba

HOUR_REACH = 120
MINUTE_REACH = 168
SECOND_REACH = 185


def red_material(shade):
    shade = max(0, min(1, shade))
    return (round(18 + 226 * shade), round(6 + 142 * shade ** 1.6),
            round(13 + 132 * shade ** 1.4), 255)


def flesh(sprite, profile, tail, reach, *, segmented=False):
    """Shade a rounded cross-section and cast shadows along the ribs."""
    pixels = sprite.image.load()
    px, py = sprite.hand.pivot
    for row in range((py - reach) * SCALE, (py + tail) * SCALE):
        y = py - (row + 0.5) / SCALE
        center, _ = profile(y, 0)
        edge, _ = profile(y, 1)
        radius = edge - center
        if radius <= 0:
            continue
        left = max(0, int((px + center - radius) * SCALE))
        right = min(sprite.image.width, int((px + center + radius) * SCALE) + 1)
        for column in range(left, right):
            s = ((column + 0.5) / SCALE - px - center) / radius
            if abs(s) >= 1:
                continue
            depth = sqrt(1 - s * s)
            highlight = exp(-((s + 0.46 + 0.08 * sin(y / 15)) / 0.22) ** 2)
            rim = exp(-((s - 0.88) / 0.11) ** 2) + 0.85 * exp(-((s + 0.89) / 0.1) ** 2)
            grain = sin(1.7 * y + 17 * s) * cos(0.92 * y - 47 * s) * 0.033
            light = 0.07 + 0.15 * depth + 0.43 * highlight + 0.26 * rim + grain
            if segmented:
                groove = (y + 3.8 * s * s - 1.1 * s + 0.5 * sin(y / 9)) / 7.6
                phase = groove % 1
                light *= 1 - 0.64 * exp(-((phase - 0.2) / 0.085) ** 2)
                light += (0.08 + 0.18 * highlight) * exp(-((phase - 0.46) / 0.14) ** 2)
            pixels[column, row] = red_material(light)


def hour(sprite):
    profile = contour((
        (-12, 0, 0), (-7, 0, 12), (0, 0, 15), (11, -1, 18),
        (26, -2, 19), (34, -2, 19), (42, 1.5, 17), (52, 5, 14),
        (65, 9, 10.5), (80, 3, 8.4), (94, -10, 6.5),
        (102, -14, 5.3), (110, -12.5, 3.75), (115, -7, 3.5),
        (118, -3.4, 2.6), (HOUR_REACH, 0, 0.7),
    ))
    flesh(sprite, profile, 12, HOUR_REACH, segmented=True)


def cubic(points):
    for index in range(65):
        t = index / 64
        weights = ((1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * (1 - t) * t * t, t ** 3)
        yield tuple(sum(w * p[axis] for w, p in zip(weights, points, strict=True)) for axis in (0, 1))


def branch(sprite, points, width):
    samples = list(cubic(points))
    widths = [width * (1 - i / 64) ** 0.8 + 0.24 for i in range(65)]
    # Use joined tapered ribbons so the roots blend into the trunk.
    for offset, thickness, color in ((0, 1, "#260a14"), (0, 0.77, "#7f1c2e"),
                                     (-0.25, 0.27, "#d85c62"), (0.19, 0.16, "#ae2738")):
        left, right = [], []
        for i, ((x, y), radius) in enumerate(zip(samples, widths, strict=True)):
            a, b = samples[max(0, i - 1)], samples[min(i + 1, 64)]
            nx, ny = b[1] - a[1], a[0] - b[0]
            norm = hypot(nx, ny)
            nx, ny = nx / norm, ny / norm
            for edge, sign in ((left, -1), (right, 1)):
                distance = (offset + sign * thickness) * radius / 2
                edge.append((x + nx * distance, y + ny * distance))
        sprite.polygon(left + right[::-1], color)


def minute(sprite):
    profile = contour((
        (-10, 0, 0), (-5, 0, 8), (0, 0, 9), (28, -3, 9), (50, -3, 7.5),
        (70, 4.7, 6.8), (91, 3, 5.6), (110, -5, 5.0), (130, -3, 4.0),
        (148, 3, 3.0), (158, 3, 2.5), (MINUTE_REACH, 0.5, 2.5),
    ))
    # Distances are measured from the outer edge of the stem.
    forks = ((38, -1, 22, 27), (56, 1, 23, 31), (78, -1, 17, 32),
             (96, 1, 24, 31), (115, -1, 21, 34), (135, 1, 18, 28))
    for y, side, length, height in forks:
        x, _ = profile(y, side)
        branch(sprite, ((x - side * 1.6, y), (x + side * length * 0.88, y + height * 0.18),
                        (x + side * length * 0.32, y + height * 0.90),
                        (x + side * length, y + height)), 4.1)
    flesh(sprite, profile, 10, MINUTE_REACH)


def second(sprite):
    trace = ((0, -12), (2, -5), (0, 0), (-3, 11), (2, 23), (-1, 32),
             (4, 46), (12, 54), (7, 67), (8, 80), (-1, 92), (2, 102),
             (-7, 111), (-12, 125), (-8, 130), (-9, 140), (2, 152),
             (-2, 158), (3, 169), (-2, 178), (0, SECOND_REACH))
    points = sprite.points(trace)
    core = Image.new("L", sprite.image.size)
    draw = ImageDraw.Draw(core)
    draw.line(points, fill=255, width=4 * SCALE, joint="curve")
    for x, y in points[:-1]:
        draw.ellipse((x - 2 * SCALE, y - 2 * SCALE, x + 2 * SCALE - 1, y + 2 * SCALE - 1), fill=255)
    # The halo falls off over four pixels from the core. Clip it at the point.
    halo = Image.new("L", core.size)
    halo_draw = ImageDraw.Draw(halo)
    halo_draw.line(points, fill=255, width=12 * SCALE, joint="curve")
    for x, y in points:
        halo_draw.ellipse((x - 6 * SCALE, y - 6 * SCALE, x + 6 * SCALE - 1, y + 6 * SCALE - 1), fill=255)
    glow_alpha = core.filter(ImageFilter.GaussianBlur(2.2 * SCALE)).point(
        [min(255, round(value * 1.8)) for value in range(256)]
    )
    glow = Image.new("RGBA", core.size, "#f00a29")
    glow.putalpha(ImageChops.multiply(halo, glow_alpha))
    sprite.image.alpha_composite(glow)
    hot = Image.new("RGBA", core.size, "#ff383b")
    hot.putalpha(core)
    sprite.image.alpha_composite(hot)
    sprite.line(trace, "#ffc5aa", 2.15)
    sprite.line(trace, "#fff1d3", 0.72)
    top = (sprite.hand.pivot[1] - SECOND_REACH) * SCALE
    sprite.image.paste((0, 0, 0, 0), (0, 0, sprite.image.width, top))


def center():
    width, height = WIDE_CAP_SIZE
    disc = Image.new("RGBA", (width * SCALE, height * SCALE))
    pixels = disc.load()
    for row in range(disc.height):
        dy = (row + 0.5) / SCALE - height / 2
        for column in range(disc.width):
            dx = (column + 0.5) / SCALE - width / 2
            radius = hypot(dx, dy)
            angle = atan2(dy, dx)
            spokes = (0.5 + 0.5 * cos(12 * angle)) ** 5
            edge = 20.7 + 7.3 * spokes
            if radius > edge:
                continue
            if radius >= 17.6:
                steel_rim = exp(-((radius - 18.8) / 0.75) ** 2)
                spike = (0.43 + 0.28 * sin(3 * angle + radius)) * spokes
                light = 0.12 + (0.38 + 0.31 * cos(angle + 2.15)) * steel_rim + spike
                light += 0.25 * exp(-((radius - edge + 0.8) / 0.78) ** 2)
            else:
                glass = exp(-(((dx + 5.8) / 5.2) ** 2 + ((dy + 9.0) / 3.1) ** 2))
                bounce = exp(-(((dx - 5.0) / 5.9) ** 2 + ((dy - 10.3) / 2.8) ** 2))
                fissure = exp(-((sin(3 * angle + radius * 0.21) + 0.28 * sin(radius)) / 0.13) ** 2)
                light = 0.13 + 0.62 * glass + 0.38 * bounce + 0.42 * fissure
                light += 0.22 * exp(-((radius - 16) / 1.4) ** 2)
            red, green, blue, alpha = red_material(light)
            pixels[column, row] = min(255, round(red * 1.13)), round(green * 0.85), round(blue * 0.66), alpha
    result = quantize_rgba(disc.resize(WIDE_CAP_SIZE, Image.Resampling.LANCZOS), 180)
    result.paste((0, 0, 0, 0), mask=result.getchannel("A").point([255] + [0] * 255))
    return result


def write_hand(draw_hand, hand, reach, directory):
    sprite = Sprite(hand)
    draw_hand(sprite)
    image = sprite.finish()
    # Suppress the Lanczos ringing beyond the geometric tip.
    tip = hand.pivot[1] - reach
    image.paste((0, 0, 0, 0), (0, 0, hand.size[0], tip))
    image.save(directory / hand.filename)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    for draw_hand, hand, reach in zip((hour, minute, second), WIDE_HANDS,
                                      (HOUR_REACH, MINUTE_REACH, SECOND_REACH), strict=True):
        write_hand(draw_hand, hand, reach, args.out)
    center().save(args.out / "center.png")


if __name__ == "__main__":
    main()
