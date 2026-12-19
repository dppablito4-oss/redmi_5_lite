from dataclasses import dataclass, replace
from math import cos, radians, sin
from pathlib import Path

from PIL import Image, ImageDraw

CANVAS = (410, 502)
CENTER = (205, 251)
THUMBNAIL = (244, 298)
BLACK = (0, 0, 0, 255)
CAP_SIZE = (14, 132)
NATIVE_CAP_SIZE = (20, 20)


@dataclass(frozen=True)
class Hand:
    name: str
    size: tuple[int, int]
    pivot: tuple[int, int]
    color: str
    tail: int

    @property
    def filename(self) -> str:
        return f"{self.name}.png"


HANDS = (
    Hand("hour", (20, 130), (10, 90), "#f7f4e7", 10),
    Hand("minute", (12, 143), (6, 126), "#7de2e7", 12),
    Hand("second", (6, 171), (3, 148), "#ff6555", 18),
)
# Full-height indexed resources and centered pivots observed on firmware 5.2.154.
NATIVE_HANDS = tuple(
    replace(hand, size=(width, CANVAS[1]), pivot=(width // 2, CENTER[1]))
    for hand, width in zip(HANDS, (20, 20, 44), strict=True)
)
WIDE_HANDS = tuple(
    replace(hand, size=(width, CANVAS[1]), pivot=(width // 2, CENTER[1]))
    for hand, width in zip(NATIVE_HANDS, (64, 80, 44), strict=True)
)
WIDE_CAP_SIZE = (56, 56)


@dataclass(frozen=True)
class Geometry:
    hands: tuple[Hand, ...]
    cap_size: tuple[int, int]

    @property
    def images(self) -> tuple[tuple[str, tuple[int, int]], ...]:
        return (("background.png", CANVAS), *((hand.filename, hand.size) for hand in self.hands),
                ("center.png", self.cap_size))


LEGACY_GEOMETRY = Geometry(HANDS, CAP_SIZE)
NATIVE_GEOMETRY = Geometry(NATIVE_HANDS, NATIVE_CAP_SIZE)
WIDE_GEOMETRY = Geometry(WIDE_HANDS, WIDE_CAP_SIZE)


def face_geometry(native: bool, wide_hands: bool = False) -> Geometry:
    if wide_hands:
        if not native:
            raise ValueError("Las agujas anchas requieren el formato nativo")
        return WIDE_GEOMETRY
    return NATIVE_GEOMETRY if native else LEGACY_GEOMETRY


def read_png(path: Path) -> Image.Image:
    with Image.open(path) as image:
        if image.format != "PNG" or image.mode != "RGBA":
            raise ValueError(f"Se requiere un PNG RGBA: {path}")
        return image.copy()


def quantize_rgba(image: Image.Image, colors: int) -> Image.Image:
    method = Image.Quantize.FASTOCTREE if image.mode == "RGBA" else Image.Quantize.MEDIANCUT
    result = image.quantize(colors=colors, method=method, dither=Image.Dither.NONE).convert("RGBA")
    if image.mode == "RGBA":
        # Preserve fully empty margins and an opaque pivot after palette quantization.
        alpha = result.getchannel("A").point([0 if value <= 4 else 255 if value >= 248 else value
                                              for value in range(256)])
        result.putalpha(alpha)
    return result


def make_assets(directory: Path, *, native: bool = False) -> None:
    directory.mkdir(parents=True, exist_ok=True)
    background = Image.new("RGBA", CANVAS, BLACK)
    draw = ImageDraw.Draw(background)
    for index in range(60):
        angle = radians(index * 6)
        major = index % 5 == 0
        inner_radius = 161 if major else 171
        points = [
            (round(CENTER[0] + radius * sin(angle)), round(CENTER[1] - radius * cos(angle)))
            for radius in (inner_radius, 177)
        ]
        draw.line(points, fill="#d2d6d5" if major else "#40474a", width=4 if major else 2)
    background.save(directory / "background.png")

    for hand, target in zip(HANDS, NATIVE_HANDS if native else HANDS, strict=True):
        image = Image.new("RGBA", hand.size)
        x, y = hand.pivot
        ImageDraw.Draw(image).polygon(
            [(x, 2), (hand.size[0] - 1, 18), (hand.size[0] - 1, y + hand.tail),
             (1, y + hand.tail), (1, 18)],
            fill=hand.color,
        )
        if native:
            padded = Image.new("RGBA", target.size)
            padded.alpha_composite(image, (target.pivot[0] - x, target.pivot[1] - y))
            image = padded
        image.save(directory / hand.filename)

    cap = NATIVE_CAP_SIZE if native else CAP_SIZE
    center = Image.new("RGBA", cap)
    draw = ImageDraw.Draw(center)
    left, top = cap[0] // 2 - 7, cap[1] // 2 - 7
    draw.ellipse((left, top, left + 13, top + 13), fill="#202729")
    draw.ellipse((left + 4, top + 4, left + 9, top + 9), fill="#f7f4e7")
    center.save(directory / "center.png")
