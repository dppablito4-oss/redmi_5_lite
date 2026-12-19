"""Draw the Stranger Abyss biomechanical variant on the native hand canvases."""

import argparse
from math import sin, tau
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

from watchfaces.assets import Hand, NATIVE_HANDS, quantize_rgba
from watchfaces.dial import LONG_HOUR_REACH, LONG_MINUTE_REACH, LONG_SECOND_REACH

SCALE = 8


class Sprite:
    def __init__(self, hand: Hand) -> None:
        self.hand = hand
        self.image = Image.new("RGBA", tuple(value * SCALE for value in hand.size))
        self.draw = ImageDraw.Draw(self.image)

    def points(self, points):
        # Geometry is relative to the pivot, with distance toward 12 increasing upward.
        px, py = self.hand.pivot
        return [(round((px + x) * SCALE), round((py - y) * SCALE)) for x, y in points]

    def line(self, points, color, width):
        self.draw.line(self.points(points), fill=color, width=max(1, round(width * SCALE)), joint="curve")

    def polygon(self, points, color):
        self.draw.polygon(self.points(points), fill=color)

    def finish(self) -> Image.Image:
        image = self.image.resize(self.hand.size, Image.Resampling.LANCZOS)
        result = quantize_rgba(image, 144)
        clear = image.getchannel("A").point([255 if value < 5 else 0 for value in range(256)])
        result.paste((0, 0, 0, 0), mask=clear)
        r, g, b, _ = result.getpixel(self.hand.pivot)
        result.putpixel(self.hand.pivot, (r, g, b, 255))
        return result


def contour(keys, *, ribs=False):
    """Interpolate a spine and a half-width from (reach, offset, half-width) keys."""
    def point(y, side):
        for (start, left, low), (end, right, high) in zip(keys, keys[1:]):
            if y <= end:
                fraction = max(0, (y - start) / (end - start))
                smooth = fraction * fraction * (3 - 2 * fraction)
                radius = low + (high - low) * fraction
                if ribs:
                    radius *= 0.97 + 0.03 * sin(y * tau / 6.6)
                return left + (right - left) * smooth + side * radius, y
        return keys[-1][1], y

    return point


def band(sprite, profile, start, end, left, right, color):
    count = max(1, round((end - start) * 2))
    distances = [start + (end - start) * index / count for index in range(count + 1)]
    sprite.polygon(
        [profile(y, left) for y in distances] + [profile(y, right) for y in reversed(distances)],
        color,
    )


def hour(sprite):
    reach = LONG_HOUR_REACH
    profile = contour(
        ((-9, 0, 0), (-5, 0, 6), (7, 0, 8.2), (24, -1.1, 7.5),
         (48, 3.4, 5.6), (66, 3.5, 4.7), (88, -1.0, 3.4),
         (104, -4.8, 1.5), (111, -3.2, 0.9), (reach, 0, 0)),
        ribs=True,
    )
    for left, right, color in (
        (-1, 1, "#10070d"),
        (-0.94, 0.91, "#3b111b"),
        (-0.90, -0.65, "#a23c46"),
        (-0.65, 0.66, "#591b2a"),
        (-0.52, -0.14, "#843542"),
        (-0.13, 0.70, "#35101c"),
        (0.72, 0.90, "#741927"),
    ):
        band(sprite, profile, -9, reach, left, right, color)

    for index in range(17):
        y = 7 + index * 6.05
        shape = ((1.1, -0.88), (0, -0.52), (-0.9, -0.06), (-0.5, 0.42), (0.8, 0.81))
        sprite.line([profile(y + dy, side) for dy, side in shape], "#220911", 0.95)
        sprite.line(
            [profile(y + 1.3 + dy, side) for dy, side in shape[:3]],
            "#d46d71" if index % 3 == 1 else "#a44a56", 0.65,
        )
        if index % 2 == 0:
            sprite.line([profile(y + 1.2, 0.38), profile(y + 2, 0.69)], "#9c2c3a", 0.55)

    for start, end in ((16, 22), (44, 49), (73, 78), (96, 103), (108, 114)):
        band(sprite, profile, start, end, -0.88, -0.78, "#e18485")


def minute(sprite):
    reach = LONG_MINUTE_REACH
    profile = contour((
        (-8, 0, 0), (-5, 0, 3.6), (9, 0, 3.7), (30, -1.4, 3.05),
        (54, 1.65, 2.65), (76, 1.25, 2.25), (105, -2.3, 1.8),
        (124, 1.1, 1.35), (146, -0.85, 0.9), (160, 0.8, 0.65), (reach, 0, 0),
    ))
    forks = (
        (29, -1, ((-5.4, 36), (-7.0, 47), (-8.4, 51))),
        (48, 1, ((5.9, 56), (7.4, 66), (9, 77))),
        (76, -1, ((-4.5, 84), (-6.8, 93), (-8.8, 99))),
        (97, 1, ((4.3, 106), (5.4, 118), (8.6, 127))),
        (124, -1, ((-4.0, 134), (-5.8, 144), (-8.5, 150))),
        (144, 1, ((3.5, 149), (5.0, 159), (7.1, 163))),
    )
    for y, side, tips in forks:
        points = (profile(y, 0), *tips)
        for index, (start, end) in enumerate(zip(points, points[1:])):
            width = (2.5, 1.6, 0.8)[index]
            sprite.line((start, end), "#4c121e", width)
            sprite.line([(x - 0.25 * side, d) for x, d in (start, end)], "#b54f58", width * 0.40)

    for left, right, color in (
        (-1, 1, "#240b13"),
        (-0.89, 0.83, "#741e30"),
        (-0.80, -0.37, "#bd515c"),
        (-0.35, 0.15, "#8c3342"),
        (0.18, 0.70, "#441321"),
        (0.70, 0.86, "#a9273b"),
    ):
        band(sprite, profile, -8, reach, left, right, color)
    for start, end in ((12, 23), (33, 41), (58, 66), (87, 94), (108, 113), (133, 139), (153, 165)):
        band(sprite, profile, start, end, -0.71, -0.48, "#f18c83")


def second(sprite):
    reach = LONG_SECOND_REACH
    trace = ((0, -14), (0.85, -7), (0, 0), (-0.7, 14), (1.3, 24), (0.5, 31),
             (-1.5, 48), (-2.9, 52), (-1.9, 65), (0.7, 74), (0.1, 85),
             (2.7, 98), (0.8, 104), (1.2, 115), (-1.9, 126), (-1.0, 132),
             (-2.4, 147), (0.8, 157), (-0.5, 166), (0, reach))
    mask = Image.new("L", sprite.image.size)
    ImageDraw.Draw(mask).line(sprite.points(trace), fill=215, width=3 * SCALE, joint="curve")
    glow = Image.new("RGBA", sprite.image.size, "#fc1824")
    glow.putalpha(mask.filter(ImageFilter.GaussianBlur(1.2 * SCALE)))
    sprite.image.alpha_composite(glow)
    for color, start_width in (("#a70b22", 2.3), ("#ff313b", 1.52), ("#ffb08e", 0.68)):
        for start, end in zip(trace, trace[1:]):
            width = start_width * (1 - 0.66 * max(0, (start[1] + end[1]) / 2) / reach)
            sprite.line((start, end), color, width)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True, help="Directory for the three RGBA sprites")
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    for hand, draw_hand in zip(NATIVE_HANDS, (hour, minute, second), strict=True):
        sprite = Sprite(hand)
        draw_hand(sprite)
        sprite.finish().save(args.out / hand.filename)


if __name__ == "__main__":
    main()
