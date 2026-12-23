from dataclasses import dataclass, replace
from math import cos, radians, sin
from pathlib import Path
import re
from typing import ClassVar
from xml.etree import ElementTree as ET

from PIL import Image, ImageDraw, ImageFont

from .assets import quantize_rgba, read_png


DIGIT_SIZE = (14, 24)
WEEKDAY_SIZE = (70, 24)
MONTH_SIZE = (48, 24)
DIGITS = tuple(f"data-{i}.png" for i in range(10))
WEEKDAYS = tuple(f"weekday-{i}.png" for i in range(7))
MONTHS = tuple(f"month-{i}.png" for i in range(1, 13))
MONTH_LABELS = ("ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC")
MONTH_PREVIEW_INDEX = 11
LIST_KEY_RE = re.compile(r"^(?:[a-z0-9]{1,8})?$")
AOD_DATE_MODULES = frozenset({"date", "day", "month", "monthName", "weekday", "year"})


@dataclass(frozen=True)
class Number:
    name: str
    source: str
    position: tuple[int, int]
    count: int
    blanking: bool
    preview: str
    digit_size: tuple[int, int] = DIGIT_SIZE
    prefix: str = ""
    above_hands: bool | None = None
    alignment: int = 1
    spacing: int = 0
    angle: int = 0

    @property
    def size(self) -> tuple[int, int]:
        return self.count * self.digit_size[0], self.digit_size[1]

    @property
    def names(self) -> tuple[str, ...]:
        base = (*DIGITS, DIGITS[0])
        return tuple(f"{self.prefix}-{name}" for name in base) if self.prefix else base


@dataclass(frozen=True)
class IndexedSlot:
    position: tuple[int, int]
    size: tuple[int, int]
    prefix: str = ""
    above_hands: bool | None = None
    name: ClassVar[str]
    source: ClassVar[str]
    first_index: ClassVar[int]
    preview_index: ClassVar[int]
    filenames: ClassVar[tuple[str, ...]]

    @property
    def names(self) -> tuple[str, ...]:
        return tuple(f"{self.prefix}-{name}" for name in self.filenames) if self.prefix else self.filenames

    @property
    def indexes(self) -> range:
        return range(self.first_index, self.first_index + len(self.filenames))


@dataclass(frozen=True)
class WeekdaySlot(IndexedSlot):
    size: tuple[int, int] = WEEKDAY_SIZE
    name = "DataWeekday"
    source = "2012"
    first_index = 0
    preview_index = 5
    filenames = WEEKDAYS


@dataclass(frozen=True)
class MonthSlot(IndexedSlot):
    size: tuple[int, int] = MONTH_SIZE
    name = "DataMonthName"
    source = "1012"
    first_index = 1
    preview_index = MONTH_PREVIEW_INDEX
    filenames = MONTHS


WidgetSlot = Number | IndexedSlot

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
WEEKDAY_PREVIEW_INDEX = WeekdaySlot.preview_index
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
    weekday_offset: tuple[int, int] | None = None
    month_offset: tuple[int, int] | None = None


def metric(key: str, title: str, label: str, source: str, count: int, sample: str,
           x: int, y: int, reason: str = "") -> Module:
    number = Number("Data" + key[0].upper() + key[1:], source,
                    (x + 44 - count * 7, y + 23), count, count > 1, sample)
    return Module(key, title, (x, y, x + 88, y + 47), (label, x + 44, y + 15), (number,), reason)


# DeviceInfo.db 4.51 / Type 3652. The client never supplies source codes.
MODULES = (
    Module("date", "Fecha y día", PANELS[0], PANEL_LABELS[0], NUMBERS[:2],
           weekday_offset=(WEEKDAY_POSITION[0] - PANELS[0][0], WEEKDAY_POSITION[1] - PANELS[0][1])),
    Module("day", "Día del mes", (108, 111, 196, 158), ("DÍA", 152, 126),
           (Number("DataDay", "1812", (138, 134), 2, False, "18"),)),
    Module("month", "Mes", (214, 111, 302, 158), ("MES", 258, 126),
           (Number("DataMonth", "1012", (244, 134), 2, False, "12"),)),
    Module("monthName", "Mes abreviado", (214, 111, 302, 158), ("MES", 258, 126),
           (), month_offset=(20, 21)),
    Module("weekday", "Día semanal", (161, 164, 249, 211), ("SEMANA", 205, 176),
           (), weekday_offset=(9, 21)),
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
SPLIT_DATE_IDS = ("day", "month", "monthName", "weekday")


def _in_screen_rect(rect: tuple[int, int, int, int]) -> bool:
    left, top, right, bottom = rect
    return all(
        max(0, abs(px - 205) - 95) ** 2 + max(0, abs(py - 251) - 141) ** 2 <= 110 ** 2
        for px in (left, right) for py in (top, bottom)
    )


def _anchor_for(widget: WidgetSlot) -> tuple[int, int]:
    if isinstance(widget, Number):
        return widget.position[0] + widget.size[0] * widget.alignment // 2, widget.position[1]
    return widget.position


def number_descriptor_fields(count: int, alignment: int, blanking: bool, spacing: int) -> tuple[int, int, int]:
    # Section 7 encodes Left/Center/Right as 1/2/0 and uses bit 2 for zero padding.
    return count, 0x10 | (1, 2, 0)[alignment] | (0 if blanking else 4), spacing


def number_angle(name: str) -> tuple[str, int]:
    match = re.fullmatch(r"(.+)_angle\[(\d{1,4})\]", name)
    if not match:
        return name, 0
    angle = int(match[2])
    return match[1], angle - 3600 if 1800 < angle < 3600 else angle


def _list_for_widget(widget: WidgetSlot) -> tuple[tuple[int, int], tuple[str, ...]]:
    return (widget.digit_size if isinstance(widget, Number) else widget.size), widget.names


@dataclass(frozen=True)
class Layout:
    numbers: tuple[Number, ...]
    weekday_slot: WeekdaySlot | tuple[int, int] | None = None
    month_slot: MonthSlot | None = None

    def __post_init__(self) -> None:
        if isinstance(self.weekday_slot, tuple):
            object.__setattr__(self, "weekday_slot", WeekdaySlot(self.weekday_slot))

    @property
    def weekday(self) -> tuple[int, int] | None:
        return self.weekday_slot.position if isinstance(self.weekday_slot, WeekdaySlot) else None

    def ordered_widgets(self, default_above: bool = False) -> tuple[list[WidgetSlot], list[WidgetSlot]]:
        below: list[WidgetSlot] = []
        above: list[WidgetSlot] = []
        items: list[WidgetSlot] = [*self.numbers]
        if isinstance(self.weekday_slot, WeekdaySlot):
            items.append(self.weekday_slot)
        if self.month_slot is not None:
            items.append(self.month_slot)
        for widget in items:
            target = above if (default_above if widget.above_hands is None else widget.above_hands) else below
            target.append(widget)
        return below, above

    def lists_for(self, default_above: bool = False) -> tuple[tuple[tuple[int, int], tuple[str, ...]], ...]:
        below, above = self.ordered_widgets(default_above)
        seen: dict[tuple[tuple[int, int], tuple[str, ...]], None] = {}
        for widget in (*below, *above):
            seen[_list_for_widget(widget)] = None
        return tuple(seen)

    def has_mixed_order(self, default_above: bool = False) -> bool:
        below, above = self.ordered_widgets(default_above)
        return bool(below and above)

    @property
    def sources(self) -> tuple[str, ...]:
        below, above = self.ordered_widgets(False)
        return tuple(widget.source for widget in (*below, *above))

    @property
    def anchors(self) -> tuple[tuple[int, int], ...]:
        below, above = self.ordered_widgets(False)
        return tuple(_anchor_for(widget) for widget in (*below, *above))

    @property
    def lists(self) -> tuple[tuple[tuple[int, int], tuple[str, ...]], ...]:
        return self.lists_for(False)


Selection = bool | Layout
CLASSIC = Layout(NUMBERS, WeekdaySlot(WEEKDAY_POSITION))


def layout_for(selection: Selection) -> Layout:
    if not selection:
        raise ValueError("Faltan indicadores visibles")
    return CLASSIC if selection is True else selection


def module_catalog() -> list[dict]:
    return [
        dict(
            id=m.id,
            title=m.title,
            panel=m.panel,
            label=m.label,
            previewOnly=m.preview_only,
            weekdayOffset=list(m.weekday_offset) if m.weekday_offset is not None else None,
            monthOffset=list(m.month_offset) if m.month_offset is not None else None,
            numbers=[
                dict(name=n.name, position=n.position, count=n.count, preview=n.preview, blanking=n.blanking)
                for n in m.numbers
            ],
        )
        for m in MODULES
    ]


def _read_size(value, label: str, w_bounds: tuple[int, int], h_bounds: tuple[int, int]) -> tuple[int, int]:
    if (not isinstance(value, (list, tuple)) or len(value) != 2
            or any(type(part) is not int for part in value)):
        raise ValueError(f"Tamaño de glifo inválido en {label}.")
    w, h = value
    if not (w_bounds[0] <= w <= w_bounds[1] and h_bounds[0] <= h <= h_bounds[1]):
        raise ValueError(f"Tamaño de glifo fuera de rango en {label}.")
    return w, h


def _integer_setting(settings: dict, key: str, default: int) -> int:
    value = settings.get(key, default)
    return value if type(value) is int else -1


def read_modules(items: list, *, preview: bool = False, default_above: bool = False) -> Selection:
    if not isinstance(items, list) or len(items) > len(MODULES):
        raise ValueError("Lista de indicadores inválida.")
    parsed: dict[str, dict] = {}
    allowed_keys = {"id", "x", "y", "digitSize", "weekdaySize", "monthSize", "listKey", "aboveHands",
                    "dateParts", "number"}
    for item in items:
        if (not isinstance(item, dict) or not {"id", "x", "y"}.issubset(item)
                or set(item) - allowed_keys
                or not isinstance(item["id"], str) or item["id"] not in BY_ID
                or item["id"] in parsed or any(type(item[k]) is not int for k in ("x", "y"))):
            raise ValueError("Indicador desconocido, repetido o con coordenadas inválidas.")
        m = BY_ID[item["id"]]
        if m.preview_only and not preview:
            raise ValueError(f"{m.title} solo admite vista previa. {m.preview_only}.")
        prefix = item.get("listKey", "")
        if not isinstance(prefix, str) or not LIST_KEY_RE.fullmatch(prefix):
            raise ValueError(f"Identificador de lista inválido en {m.title}.")
        above_hands = item.get("aboveHands")
        if above_hands is not None and not isinstance(above_hands, bool):
            raise ValueError(f"Orden inválido en {m.title}.")
        digit_size = (_read_size(item["digitSize"], m.title, (8, 36), (12, 48))
                      if "digitSize" in item else DIGIT_SIZE)
        weekday_size = (_read_size(item["weekdaySize"], m.title, (36, 140), (12, 48))
                        if "weekdaySize" in item else WEEKDAY_SIZE)
        month_size = (_read_size(item["monthSize"], m.title, (24, 90), (12, 48))
                      if "monthSize" in item else MONTH_SIZE)
        left, top, right, bottom = m.panel
        x, y = item["x"], item["y"]
        if not _in_screen_rect((x, y, x + right - left, y + bottom - top)):
            raise ValueError(f"{m.title} sale del borde del reloj.")
        date_parts = item.get("dateParts")
        number = item.get("number", {})
        if ("number" in item and (
            len(m.numbers) != 1 or not isinstance(number, dict)
            or set(number) - {"count", "alignment", "spacing", "blanking", "angle"}
            or not 1 <= _integer_setting(number, "count", m.numbers[0].count) <= 6
            or not 0 <= _integer_setting(number, "alignment", 1) <= 2
            or not 0 <= _integer_setting(number, "spacing", 0) <= 12
            or ("angle" in number and (type(number["angle"]) is not int or not -180 <= number["angle"] <= 180))
            or type(number.get("blanking", True)) is not bool
        )):
            raise ValueError(f"Formato de cifras inválido en {m.title}.")
        if "dateParts" in item and (
            m.id != "date" or not isinstance(date_parts, dict)
            or "day" not in date_parts or ("month" in date_parts) == ("monthName" in date_parts)
            or set(date_parts) - {"day", "month", "monthName", "year", "weekday"}
            or any(not isinstance(point, list) or len(point) != 2 or any(type(n) is not int for n in point)
                   for point in date_parts.values())
        ):
            raise ValueError("Formato de fecha inválido.")
        parsed[m.id] = {
            "dx": x - left,
            "dy": y - top,
            "digit_size": digit_size,
            "weekday_size": weekday_size,
            "month_size": month_size,
            "prefix": prefix,
            "above_hands": above_hands,
            "date_parts": date_parts,
            "number": number,
        }
    if "date" in parsed and any(key in parsed for key in SPLIT_DATE_IDS):
        raise ValueError("No combines Fecha y día con los indicadores separados de día, mes o día semanal.")
    date_meta = parsed.get("date")
    formatted_year = date_meta if date_meta and "year" in (date_meta["date_parts"] or {}) else None
    if "year" in parsed and formatted_year:
        raise ValueError("El año ya está incluido en el formato de fecha.")

    numbers: list[Number] = []
    weekday_slot: WeekdaySlot | None = None
    month_slot: MonthSlot | None = None
    for m in MODULES:
        meta = parsed.get(m.id, formatted_year if m.id == "year" else None)
        if meta is None:
            continue
        dx, dy = meta["dx"], meta["dy"]
        d_size: tuple[int, int] = meta["digit_size"]
        w_size: tuple[int, int] = meta["weekday_size"]
        prefix: str = meta["prefix"]
        above_hands: bool | None = meta["above_hands"]
        date_parts = meta["date_parts"]
        for n in m.numbers:
            style = meta["number"]
            count = style.get("count", n.count)
            alignment = style.get("alignment", n.alignment)
            spacing = style.get("spacing", n.spacing)
            angle = style.get("angle", 0)
            width = count * d_size[0]
            span = width + (count - 1) * spacing
            if date_parts:
                point = date_parts.get(n.name.removeprefix("Data").lower())
                if point is None:
                    continue
                px, py = point
            elif d_size == DIGIT_SIZE and count == n.count and spacing == 0:
                px, py = n.position[0] + dx, n.position[1] + dy
            else:
                cx = n.position[0] + n.size[0] // 2 + dx
                cy = n.position[1] + n.size[1] // 2 + dy
                px = cx - span // 2 + span * alignment // 2 - width * alignment // 2
                py = cy - d_size[1] // 2
            left = px + width * alignment // 2 - span * alignment // 2
            if angle:
                anchor = px + width * alignment // 2
                a = radians(angle)
                corners = [(anchor + dx * cos(a) - dy * sin(a), py + dx * sin(a) + dy * cos(a))
                           for dx in (left - anchor, left + span - anchor) for dy in (0, d_size[1])]
            else:
                corners = [(left, py), (left, py + d_size[1]), (left + span, py), (left + span, py + d_size[1])]
            if any(not _in_screen_rect((x, y, x, y)) for x, y in corners):
                raise ValueError(f"{m.title} sale del borde del reloj.")
            numbers.append(replace(
                n,
                position=(px, py),
                digit_size=d_size,
                prefix=prefix,
                above_hands=above_hands,
                count=count,
                alignment=alignment,
                spacing=spacing,
                angle=angle * 10,
                blanking=style.get("blanking", n.blanking),
            ))
        if m.weekday_offset is not None and (not date_parts or "weekday" in date_parts):
            base_x = m.panel[0] + m.weekday_offset[0] + dx
            base_y = m.panel[1] + m.weekday_offset[1] + dy
            if date_parts:
                wx, wy = date_parts["weekday"]
            elif w_size == WEEKDAY_SIZE:
                wx, wy = base_x, base_y
            else:
                cx = base_x + WEEKDAY_SIZE[0] // 2
                cy = base_y + WEEKDAY_SIZE[1] // 2
                wx = cx - w_size[0] // 2
                wy = cy - w_size[1] // 2
            if not _in_screen_rect((wx, wy, wx + w_size[0], wy + w_size[1])):
                raise ValueError(f"{m.title} sale del borde del reloj.")
            weekday_slot = WeekdaySlot((wx, wy), size=w_size, prefix=prefix, above_hands=above_hands)
        if (date_parts and "monthName" in date_parts) or m.month_offset is not None:
            width, height = meta["month_size"]
            if date_parts:
                mx, my = date_parts["monthName"]
            else:
                offset_x, offset_y = m.month_offset
                mx = m.panel[0] + offset_x + dx + MONTH_SIZE[0] // 2 - width // 2
                my = m.panel[1] + offset_y + dy + MONTH_SIZE[1] // 2 - height // 2
            if not _in_screen_rect((mx, my, mx + width, my + height)):
                raise ValueError(f"{m.title} sale del borde del reloj.")
            month_slot = MonthSlot((mx, my), size=(width, height), prefix=prefix, above_hands=above_hands)
    return Layout(tuple(numbers), weekday_slot, month_slot) if (numbers or weekday_slot or month_slot) else False


def _prefix_from_bitmap_list(bitmap_list: str, base_name: str) -> str:
    first = bitmap_list.split("|", 1)[0].rsplit(":", 1)[-1]
    if first == base_name:
        return ""
    suffix = "-" + base_name
    if first.endswith(suffix):
        prefix = first.removesuffix(suffix)
        if LIST_KEY_RE.fullmatch(prefix):
            return prefix
    raise ValueError(f"Lista de glifos no reconocida: {first}")


def selection_from_xml(root: ET.Element) -> Selection:
    screen = root.find("Screen")
    if screen is None:
        return False
    children = list(screen)
    analog = screen.find("Widget[@Shape='27']")
    analog_index = children.index(analog) if analog is not None else len(children)

    widget_positions: dict[str, tuple[int, ET.Element]] = {}
    for index, widget in enumerate(children):
        if widget.get("Shape") in ("31", "32") and widget.get("Name"):
            name, _ = number_angle(widget.attrib["Name"])
            if name in widget_positions:
                raise ValueError(f"Indicador duplicado en el FPRJ: {name}")
            widget_positions[name] = (index, widget)

    if not widget_positions:
        return False

    numbers: list[Number] = []
    weekday_slot: WeekdaySlot | None = None
    month_slot: MonthSlot | None = None
    grouped_date = (
        "DataDay" in widget_positions
        and "DataMonth" in widget_positions
        and "DataWeekday" in widget_positions
    )
    if grouped_date:
        day_w = widget_positions["DataDay"][1]
        month_w = widget_positions["DataMonth"][1]
        wd_w = widget_positions["DataWeekday"][1]
        day_dx = int(day_w.attrib["X"]) + int(day_w.attrib["Width"]) // 2 - (NUMBERS[0].position[0] + NUMBERS[0].size[0] // 2)
        day_dy = int(day_w.attrib["Y"]) + int(day_w.attrib["Height"]) // 2 - (NUMBERS[0].position[1] + NUMBERS[0].size[1] // 2)
        month_dx = int(month_w.attrib["X"]) + int(month_w.attrib["Width"]) // 2 - (NUMBERS[1].position[0] + NUMBERS[1].size[0] // 2)
        month_dy = int(month_w.attrib["Y"]) + int(month_w.attrib["Height"]) // 2 - (NUMBERS[1].position[1] + NUMBERS[1].size[1] // 2)
        wd_dx = int(wd_w.attrib["X"]) + int(wd_w.attrib["Width"]) // 2 - (WEEKDAY_POSITION[0] + WEEKDAY_SIZE[0] // 2)
        wd_dy = int(wd_w.attrib["Y"]) + int(wd_w.attrib["Height"]) // 2 - (WEEKDAY_POSITION[1] + WEEKDAY_SIZE[1] // 2)
        grouped_date = (day_dx == month_dx == wd_dx and day_dy == month_dy == wd_dy)

    all_above = all(index > analog_index for index, _ in widget_positions.values()) if analog is not None else False
    all_below = all(index < analog_index for index, _ in widget_positions.values()) if analog is not None else True
    mixed_order = analog is not None and not all_above and not all_below

    try:
        for m in MODULES:
            if m.id == "date" and not grouped_date:
                continue
            if m.id in SPLIT_DATE_IDS and grouped_date:
                continue
            for n in m.numbers:
                if n.name not in widget_positions:
                    continue
                index, widget = widget_positions[n.name]
                count = int(widget.attrib["Digits"])
                width, height = int(widget.attrib["Width"]), int(widget.attrib["Height"])
                alignment = int(widget.attrib["Alignment"])
                spacing = int(widget.attrib["Spacing"])
                blanking = int(widget.attrib["Blanking"])
                _, angle = number_angle(widget.attrib["Name"])
                if (not 1 <= count <= 6 or width % count != 0 or alignment not in (0, 1, 2)
                        or not 0 <= spacing <= 12 or blanking not in (0, 1)
                        or not -1800 <= angle <= 1800 or angle % 10):
                    raise ValueError(f"Dimensiones inválidas en {n.name}")
                d_size = (width // count, height)
                prefix = _prefix_from_bitmap_list(widget.attrib["BitmapList"], DIGITS[0])
                above = (index > analog_index) if mixed_order else None
                numbers.append(replace(
                    n,
                    position=(int(widget.attrib["X"]), int(widget.attrib["Y"])),
                    digit_size=d_size,
                    prefix=prefix,
                    above_hands=above,
                    count=count,
                    alignment=alignment,
                    spacing=spacing,
                    blanking=bool(blanking),
                    angle=angle,
                ))
            if m.weekday_offset is not None and "DataWeekday" in widget_positions:
                index, widget = widget_positions["DataWeekday"]
                w_size = (int(widget.attrib["Width"]), int(widget.attrib["Height"]))
                prefix = _prefix_from_bitmap_list(widget.attrib["BitmapList"], WEEKDAYS[0])
                above = (index > analog_index) if mixed_order else None
                weekday_slot = WeekdaySlot(
                    (int(widget.attrib["X"]), int(widget.attrib["Y"])),
                    size=w_size,
                    prefix=prefix,
                    above_hands=above,
                )
        if MonthSlot.name in widget_positions:
            index, widget = widget_positions[MonthSlot.name]
            month_slot = MonthSlot(
                (int(widget.attrib["X"]), int(widget.attrib["Y"])),
                size=(int(widget.attrib["Width"]), int(widget.attrib["Height"])),
                prefix=_prefix_from_bitmap_list(widget.attrib["BitmapList"], MONTHS[0]),
                above_hands=(index > analog_index) if mixed_order else None,
            )
    except (KeyError, ValueError) as error:
        raise ValueError("Posición o configuración de indicador inválida") from error

    return Layout(tuple(numbers), weekday_slot, month_slot) if (numbers or weekday_slot or month_slot) else False


def has_complications(root: ET.Element) -> bool:
    return bool(selection_from_xml(root))


def data_over_hands(root: ET.Element) -> bool:
    screen = root.find("Screen")
    if screen is None:
        return False
    children = list(screen)
    analog = screen.find("Widget[@Shape='27']")
    if analog is None:
        return False
    analog_index = children.index(analog)
    data_indices = [i for i, w in enumerate(children) if w.get("Shape") in ("31", "32")]
    return bool(data_indices) and all(i > analog_index for i in data_indices)


def write_widgets(screen: ET.Element, selection: Selection = True, *,
                  phase: str | None = None, default_above: bool = False) -> None:
    layout = layout_for(selection)
    below, above = layout.ordered_widgets(default_above)
    if phase == "below":
        widgets = below
    elif phase == "above":
        widgets = above
    else:
        widgets = [*below, *above]
    for widget in widgets:
        if isinstance(widget, Number):
            x, y = widget.position
            w, h = widget.size
            ET.SubElement(
                screen, "Widget", Shape="32", Name=widget.name + (f"_angle[{widget.angle % 3600}]" if widget.angle else ""),
                X=str(x), Y=str(y),
                Width=str(w), Height=str(h), Alpha="255", Visible_Src="0",
                Digits=str(widget.count), Alignment=str(widget.alignment), Spacing=str(widget.spacing),
                Blanking=str(int(widget.blanking)), Value_Src=widget.source,
                BitmapList="|".join(widget.names),
            )
        else:
            x, y = widget.position
            w, h = widget.size
            ET.SubElement(
                screen, "Widget", Shape="31", Name=widget.name, X=str(x), Y=str(y),
                Width=str(w), Height=str(h), Alpha="255", Visible_Src="0",
                Index_Src=widget.source, DefaultIndex=str(widget.first_index),
                BitmapList="|".join(f"({i}):{name}" for i, name in zip(widget.indexes, widget.names, strict=True)),
            )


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


def render_data(canvas: Image.Image, directory: Path, selection: Selection = True, *,
                phase: str | None = None, default_above: bool = False) -> None:
    # Example values are only used in the four desktop previews and the thumbnail.
    layout = layout_for(selection)
    below, above = layout.ordered_widgets(default_above)
    if phase == "below":
        widgets = below
    elif phase == "above":
        widgets = above
    else:
        widgets = [*below, *above]
    for widget in widgets:
        if isinstance(widget, Number):
            _, y = widget.position
            digits = widget.preview[-widget.count:]
            if not widget.blanking:
                digits = digits.zfill(widget.count)
            digit_width = widget.digit_size[0]
            step = digit_width + widget.spacing
            span = len(digits) * step - widget.spacing
            anchor, _ = _anchor_for(widget)
            left = anchor - span * widget.alignment // 2
            target = Image.new("RGBA", (span, widget.digit_size[1])) if widget.angle else canvas
            start = (0, 0) if widget.angle else (left, y)
            for index, digit in enumerate(digits):
                target.alpha_composite(
                    read_png(directory / widget.names[int(digit)]),
                    (start[0] + index * step, start[1]),
                )
            if widget.angle:
                # Map screen pixels back into the complete digit strip before clipping to the screen.
                a = radians(widget.angle / 10)
                c, s = cos(a), sin(a)
                rotated = target.transform(
                    canvas.size, Image.Transform.AFFINE,
                    (c, s, anchor - left - c * anchor - s * y, -s, c, s * anchor - c * y),
                    resample=Image.Resampling.BICUBIC,
                )
                canvas.alpha_composite(rotated)
        else:
            canvas.alpha_composite(
                read_png(directory / widget.names[widget.preview_index]),
                widget.position,
            )
