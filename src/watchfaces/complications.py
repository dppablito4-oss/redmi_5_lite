from dataclasses import dataclass
from pathlib import Path
from xml.etree import ElementTree as ET

from PIL import Image, ImageDraw, ImageFont

from .assets import quantize_rgba, read_png


DIGIT_SIZE = (14, 24)
WEEKDAY_SIZE = (70, 24)
DIGITS = tuple(f"data-{i}.png" for i in range(10))
WEEKDAYS = tuple(f"weekday-{i}.png" for i in range(7))


@dataclass(frozen=True)
class Number:
    name: str
    source: str
    position: tuple[int, int]
    count: int
    blanking: bool
    preview: str

    @property
    def size(self) -> tuple[int, int]:
        return self.count * DIGIT_SIZE[0], DIGIT_SIZE[1]


NUMBERS = (
    Number("DataDay", "1812", (168, 119), 2, False, "18"),
    Number("DataMonth", "1012", (214, 119), 2, False, "12"),
    Number("DataSteps", "821", (117, 382), 5, True, "6421"),
    Number("DataCalories", "823", (223, 382), 5, True, "318"),
)
WEEKDAY_POSITION = (170, 147)
PANELS = ((149, 111, 261, 176), (108, 359, 196, 406), (214, 359, 302, 406))
PANEL_LABELS = (("/", 205, 131), ("PASOS", 152, 374), ("KCAL", 258, 374))
WEEKDAY_LABELS = ("DOM", "LUN", "MAR", "MIÉ", "JUE", "VIE", "SÁB")
WEEKDAY_PREVIEW_INDEX = 5
SOURCES = tuple(number.source for number in NUMBERS) + ("2012",)
# EasyFace resolves Alignment=1 to the midpoint of the numerical layer in the BIN.
DATA_ANCHORS = tuple((number.position[0] + number.size[0] // 2, number.position[1])
                     for number in NUMBERS) + (WEEKDAY_POSITION,)
LISTS = ((DIGIT_SIZE, (*DIGITS, DIGITS[0])), (WEEKDAY_SIZE, WEEKDAYS))


def has_complications(root: ET.Element) -> bool:
    return root.find("Screen/Widget[@Name='DataDay']") is not None


def data_over_hands(root: ET.Element) -> bool:
    return has_complications(root) and root.find("Screen/Widget[2][@Shape='27']") is not None


def write_widgets(screen: ET.Element) -> None:
    for number in NUMBERS:
        x, y = number.position
        w, h = number.size
        ET.SubElement(screen, "Widget", Shape="32", Name=number.name, X=str(x), Y=str(y),
                      Width=str(w), Height=str(h), Alpha="255", Visible_Src="0",
                      Digits=str(number.count), Alignment="1", Spacing="0",
                      Blanking=str(int(number.blanking)), Value_Src=number.source,
                      BitmapList="|".join(LISTS[0][1]))
    x, y = WEEKDAY_POSITION
    w, h = WEEKDAY_SIZE
    ET.SubElement(screen, "Widget", Shape="31", Name="DataWeekday", X=str(x), Y=str(y),
                  Width=str(w), Height=str(h), Alpha="255", Visible_Src="0",
                  Index_Src=SOURCES[-1], DefaultIndex="0",
                  BitmapList="|".join(f"({i}):{name}" for i, name in enumerate(WEEKDAYS)))


def draw_panels(draw, scale: int, font_path: Path, fill: str, border: str, ink: str) -> None:
    for left, top, right, bottom in PANELS:
        draw.rounded_rectangle(tuple(value * scale for value in (left, top, right, bottom)),
                               radius=8 * scale, fill=fill, outline=border, width=scale)
    font = ImageFont.truetype(str(font_path), 13 * scale)
    for text, x, y in PANEL_LABELS:
        draw.text((x * scale, y * scale), text, font=font, anchor="mm", fill=ink)


def write_glyphs(directory: Path, font_path: Path, ink: str) -> None:
    for size, points, names, labels in (
        (DIGIT_SIZE, 18, DIGITS, "0123456789"),
        (WEEKDAY_SIZE, 14, WEEKDAYS, WEEKDAY_LABELS),
    ):
        width, height = size
        font = ImageFont.truetype(str(font_path), points * 3)
        for name, label in zip(names, labels, strict=True):
            glyph = Image.new("RGBA", (width * 3, height * 3))
            draw = ImageDraw.Draw(glyph)
            left, top, right, bottom = font.getbbox(label, anchor="mm")
            draw.text(((width * 3 - left - right) // 2, (height * 3 - top - bottom) // 2),
                      label, font=font, anchor="mm", fill=ink)
            quantize_rgba(glyph.resize(size, Image.Resampling.LANCZOS), 32).save(directory / name)


def render_data(canvas: Image.Image, directory: Path) -> None:
    # Example values are only used in the four desktop previews and the thumbnail.
    for number in NUMBERS:
        x, y = number.position
        step = DIGIT_SIZE[0]
        left = x + (number.count - len(number.preview)) * step // 2
        for index, digit in enumerate(number.preview):
            canvas.alpha_composite(read_png(directory / DIGITS[int(digit)]), (left + index * step, y))
    canvas.alpha_composite(read_png(directory / WEEKDAYS[WEEKDAY_PREVIEW_INDEX]), WEEKDAY_POSITION)
