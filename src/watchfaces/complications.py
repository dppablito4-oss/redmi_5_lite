from dataclasses import dataclass, replace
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


@dataclass(frozen=True)
class Module:
    id: str
    title: str
    panel: tuple[int, int, int, int]
    label: tuple[str, int, int]
    numbers: tuple[Number, ...]
    preview_only: str = ""


def metric(key: str, title: str, label: str, source: str, count: int, sample: str,
           x: int, y: int, reason: str = "") -> Module:
    number = Number("Data" + key[0].upper() + key[1:], source,
                    (x + 44 - count * 7, y + 23), count, count > 1, sample)
    return Module(key, title, (x, y, x + 88, y + 47), (label, x + 44, y + 15), (number,), reason)


# DeviceInfo.db 4.51 / Type 3652. The client never supplies source codes.
MODULES = (
    Module("date", "Fecha y día", PANELS[0], PANEL_LABELS[0], NUMBERS[:2]),
    Module("steps", "Pasos", PANELS[1], PANEL_LABELS[1], (NUMBERS[2],)),
    Module("calories", "Calorías activas", PANELS[2], PANEL_LABELS[2], (NUMBERS[3],)),
    metric("battery", "Batería (%)", "BAT %", "841", 3, "87", 161, 55),
    metric("heart", "Pulso (lpm)", "LPM", "822", 3, "72", 48, 185),
    metric("stress", "Estrés (experimental)", "ESTRÉS", "826", 3, "32", 274, 185),
    metric("year", "Año", "AÑO", "812", 4, "2026", 44, 118),
    metric("stepGoal", "Objetivo de pasos (%)", "PASOS %", "1021", 3, "64", 53, 301),
    metric("calorieGoal", "Objetivo de calorías (%)", "KCAL %", "1023", 3, "53", 269, 301),
    metric("standing", "Registros de pie", "DE PIE", "824", 3, "9", 161, 299),
    metric("heartZone", "Zona cardíaca (1–5)", "ZONA", "1022", 1, "2", 48, 242),
    metric("sleepScore", "Puntuación de sueño", "SUEÑO", "828", 3, "81", 274, 242),
    metric("bluetooth", "Bluetooth (0/1)", "BT", "2041", 1, "1", 278, 118),
    metric("lock", "Bloqueo (0/1)", "BLOQUEO", "3041", 1, "0", 84, 60),
    metric("sleep", "Durmiendo (0/1)", "DORMIR", "1841", 1, "0", 240, 60),
    metric("distance", "Distancia (km)", "KM", "1821", 4, "5", 161, 299, "Escala decimal sin confirmar"),
    metric("temperature", "Temperatura (°C)", "TEMP °C", "2031", 3, "21", 274, 185,
           "Falta validar el signo negativo"),
)
BY_ID = {m.id: m for m in MODULES}


@dataclass(frozen=True)
class Layout:
    numbers: tuple[Number, ...]
    weekday: tuple[int, int] | None

    @property
    def sources(self):
        return tuple(n.source for n in self.numbers) + (("2012",) if self.weekday else ())

    @property
    def anchors(self):
        return tuple((n.position[0] + n.size[0] // 2, n.position[1]) for n in self.numbers) + (
            (self.weekday,) if self.weekday else ())

    @property
    def lists(self):
        return LISTS if self.weekday else LISTS[:1]


Selection = bool | Layout
CLASSIC = Layout(NUMBERS, WEEKDAY_POSITION)


def layout_for(selection: Selection) -> Layout:
    if not selection:
        raise ValueError("Faltan indicadores visibles")
    return CLASSIC if selection is True else selection


def module_catalog() -> list[dict]:
    return [dict(id=m.id, title=m.title, panel=m.panel, label=m.label, previewOnly=m.preview_only,
                 numbers=[dict(name=n.name, position=n.position, count=n.count, preview=n.preview)
                          for n in m.numbers]) for m in MODULES]


def read_modules(items: list, *, preview: bool = False) -> Selection:
    if not isinstance(items, list) or len(items) > len(MODULES):
        raise ValueError("Lista de indicadores inválida.")
    offsets = {}
    for item in items:
        if (not isinstance(item, dict) or set(item) != {"id", "x", "y"}
                or not isinstance(item["id"], str) or item["id"] not in BY_ID
                or item["id"] in offsets or any(type(item[k]) is not int for k in ("x", "y"))):
            raise ValueError("Indicador desconocido, repetido o con coordenadas inválidas.")
        m = BY_ID[item["id"]]
        if m.preview_only and not preview:
            raise ValueError(f"{m.title} solo admite vista previa. {m.preview_only}.")
        left, top, right, bottom = m.panel
        x, y = item["x"], item["y"]
        # Test all four corners against the 410 x 502 rounded rectangle (radius 110).
        if any(max(0, abs(px - 205) - 95)**2 + max(0, abs(py - 251) - 141)**2 > 110**2
               for px in (x, x + right - left) for py in (y, y + bottom - top)):
            raise ValueError(f"{m.title} sale del borde del reloj.")
        offsets[m.id] = x - left, y - top
    numbers = []
    weekday = None
    for m in MODULES:
        if m.id in offsets:
            dx, dy = offsets[m.id]
            for n in m.numbers:
                numbers.append(replace(n, position=(n.position[0] + dx, n.position[1] + dy)))
            if m.id == "date":
                weekday = WEEKDAY_POSITION[0] + dx, WEEKDAY_POSITION[1] + dy
    return Layout(tuple(numbers), weekday) if numbers else False


def selection_from_xml(root: ET.Element) -> Selection:
    # Rebuild only known shapes from their first anchor. validate_project compares
    # the full canonical XML afterwards, including all dependent positions.
    items = []
    for m in MODULES:
        n = m.numbers[0]
        widget = root.find(f"Screen/Widget[@Name='{n.name}']")
        if widget is not None:
            try:
                items.append(dict(id=m.id, x=int(widget.attrib["X"]) - n.position[0] + m.panel[0],
                                  y=int(widget.attrib["Y"]) - n.position[1] + m.panel[1]))
            except (KeyError, ValueError) as error:
                raise ValueError("Posición de indicador inválida") from error
    return read_modules(items)


def has_complications(root: ET.Element) -> bool:
    return bool(selection_from_xml(root))


def data_over_hands(root: ET.Element) -> bool:
    return has_complications(root) and root.find("Screen/Widget[2][@Shape='27']") is not None


def write_widgets(screen: ET.Element, selection: Selection = True) -> None:
    layout = layout_for(selection)
    for number in layout.numbers:
        x, y = number.position
        w, h = number.size
        ET.SubElement(screen, "Widget", Shape="32", Name=number.name, X=str(x), Y=str(y),
                      Width=str(w), Height=str(h), Alpha="255", Visible_Src="0",
                      Digits=str(number.count), Alignment="1", Spacing="0",
                      Blanking=str(int(number.blanking)), Value_Src=number.source,
                      BitmapList="|".join(LISTS[0][1]))
    if not layout.weekday:
        return
    x, y = layout.weekday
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


def render_data(canvas: Image.Image, directory: Path, selection: Selection = True) -> None:
    # Example values are only used in the four desktop previews and the thumbnail.
    layout = layout_for(selection)
    for number in layout.numbers:
        x, y = number.position
        step = DIGIT_SIZE[0]
        left = x + (number.count - len(number.preview)) * step // 2
        for index, digit in enumerate(number.preview):
            canvas.alpha_composite(read_png(directory / DIGITS[int(digit)]), (left + index * step, y))
    if layout.weekday:
        canvas.alpha_composite(read_png(directory / WEEKDAYS[WEEKDAY_PREVIEW_INDEX]), layout.weekday)
