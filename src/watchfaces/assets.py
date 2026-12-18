from dataclasses import dataclass
from math import cos, radians, sin
from pathlib import Path

from PIL import Image, ImageDraw

CANVAS = (410, 502)
CENTER = (205, 251)
THUMBNAIL = (244, 298)
BLACK = (0, 0, 0, 255)
CAP_SIZE = (14, 132)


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


def read_png(path: Path) -> Image.Image:
    with Image.open(path) as image:
        if image.format != "PNG" or image.mode != "RGBA":
            raise ValueError(f"Se requiere un PNG RGBA: {path}")
        return image.copy()


def make_assets(directory: Path) -> None:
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

    for hand in HANDS:
        image = Image.new("RGBA", hand.size)
        x, y = hand.pivot
        ImageDraw.Draw(image).polygon(
            [(x, 2), (hand.size[0] - 1, 18), (hand.size[0] - 1, y + hand.tail),
             (1, y + hand.tail), (1, 18)],
            fill=hand.color,
        )
        image.save(directory / hand.filename)

    center = Image.new("RGBA", CAP_SIZE)
    draw = ImageDraw.Draw(center)
    top = CAP_SIZE[1] // 2 - 7
    draw.ellipse((0, top, 13, top + 13), fill="#202729")
    draw.ellipse((4, top + 4, 9, top + 9), fill="#f7f4e7")
    center.save(directory / "center.png")
