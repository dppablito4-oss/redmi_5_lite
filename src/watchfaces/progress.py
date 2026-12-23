"""Native Redmi Watch 5 Lite (3652) arc and linear progress bar widgets (Shape 42)."""

from dataclasses import dataclass
from pathlib import Path
import re
from xml.etree import ElementTree as ET

from PIL import Image, ImageDraw

from .assets import CANVAS, read_png

MAX_PROGRESS_WIDGETS = 8
PROGRESS_ID_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{0,23}$")


@dataclass(frozen=True)
class ProgressSource:
    code: str
    title: str
    default_min: int
    default_max: int
    sample: int
    experimental: bool = False


PROGRESS_SOURCES = (
    ProgressSource("0841", "Batería (%)", 0, 100, 72),
    ProgressSource("1021", "Objetivo de pasos (%)", 0, 100, 64),
    ProgressSource("1023", "Objetivo de calorías (%)", 0, 100, 53),
    ProgressSource("0821", "Pasos", 0, 10000, 6421),
    ProgressSource("0823", "Calorías activas", 0, 500, 318),
    ProgressSource("0822", "Pulso (lpm)", 40, 200, 72),
    ProgressSource("0828", "Puntuación de sueño", 0, 100, 81),
    ProgressSource("0826", "Estrés (experimental)", 0, 100, 32, experimental=True),
)
SOURCE_BY_CODE = {s.code: s for s in PROGRESS_SOURCES}


@dataclass(frozen=True)
class ProgressWidget:
    id: str
    kind: str  # "arc" or "bar"
    source: str
    x: int
    y: int
    width: int
    height: int
    range_min: int
    range_max: int
    radius: int
    line_width: int
    start_angle: int
    end_angle: int
    round_caps: bool = True
    above_hands: bool = False

    def __post_init__(self) -> None:
        if not PROGRESS_ID_RE.fullmatch(self.id):
            raise ValueError(f"ID de progreso inválido: {self.id!r}")
        if self.kind not in ("arc", "bar"):
            raise ValueError("El tipo de progreso debe ser 'arc' o 'bar'.")
        if self.source not in SOURCE_BY_CODE:
            raise ValueError(f"Fuente de progreso no admitida: {self.source}")
        ints = (
            self.x, self.y, self.width, self.height,
            self.range_min, self.range_max, self.radius,
            self.line_width, self.start_angle, self.end_angle,
        )
        if any(type(v) is not int for v in ints):
            raise ValueError(f"Parámetros numéricos inválidos en progreso {self.id}.")
        if not (4 <= self.width <= CANVAS[0] and 4 <= self.height <= CANVAS[1]):
            raise ValueError(f"Dimensiones fuera de rango en progreso {self.id}.")
        if not (0 <= self.x and 0 <= self.y and self.x + self.width <= CANVAS[0] and self.y + self.height <= CANVAS[1]):
            raise ValueError(f"El widget de progreso {self.id} sale del lienzo de 410 × 502.")
        if self.range_min < 0 or self.range_max <= self.range_min or self.range_max > 1_000_000:
            raise ValueError(f"Rango inválido en progreso {self.id}.")
        if not 1 <= self.line_width <= 64:
            raise ValueError(f"Grosor fuera de rango en progreso {self.id}.")
        if not 4 <= self.radius <= 250:
            raise ValueError(f"Radio fuera de rango en progreso {self.id}.")
        if not (-360 <= self.start_angle <= 360 and -360 <= self.end_angle <= 360):
            raise ValueError(f"Ángulos fuera de rango en progreso {self.id}.")
        if self.kind == "arc" and self.start_angle == self.end_angle:
            raise ValueError(f"Los ángulos de inicio y fin no pueden ser iguales en progreso {self.id}.")
        if type(self.round_caps) is not bool or type(self.above_hands) is not bool:
            raise ValueError(f"Opciones booleanas inválidas en progreso {self.id}.")

    @property
    def xml_name(self) -> str:
        prefix = "LineProgress_" if self.kind == "bar" else "Arc_"
        return f"{prefix}{self.id}"

    @property
    def image_name(self) -> str:
        return f"progress-{self.id}.png"

    @property
    def rotate_pivot(self) -> tuple[int, int]:
        if self.kind == "bar":
            return 0, self.height // 2
        return self.width // 2, self.height // 2

    @property
    def xml_start(self) -> int:
        return self.width if self.kind == "bar" else self.start_angle

    @property
    def xml_end(self) -> int:
        return self.height // 2 if self.kind == "bar" else self.end_angle

    @property
    def mode_flag(self) -> bytes:
        # Verified in EasyFace 4.51 section 7 (40 bytes): +2..4 is 0x0050 for LineProgress_, 0x0040 for Arc_.
        return b"\x00\x50" if self.kind == "bar" else b"\x00\x40"


def progress_catalog() -> list[dict]:
    return [
        {
            "code": s.code,
            "title": s.title,
            "min": s.default_min,
            "max": s.default_max,
            "sample": s.sample,
            "experimental": s.experimental,
        }
        for s in PROGRESS_SOURCES
    ]


def _normalize_source(code: str) -> str:
    if isinstance(code, str) and code.isdecimal() and code.isascii():
        return code.zfill(4)
    return code


def read_progress(items: object) -> tuple[ProgressWidget, ...]:
    if not isinstance(items, list) or len(items) > MAX_PROGRESS_WIDGETS:
        raise ValueError(f"Se admiten hasta {MAX_PROGRESS_WIDGETS} widgets de progreso.")
    seen: set[str] = set()
    widgets: list[ProgressWidget] = []
    allowed = {
        "id", "kind", "source", "x", "y", "width", "height",
        "rangeMin", "rangeMax", "radius", "lineWidth",
        "startAngle", "endAngle", "roundCaps", "aboveHands",
    }
    for raw in items:
        if not isinstance(raw, dict) or set(raw) - allowed:
            raise ValueError("Widget de progreso inválido.")
        wid = raw.get("id")
        if not isinstance(wid, str) or wid in seen:
            raise ValueError("ID de progreso ausente o repetido.")
        seen.add(wid)
        source = _normalize_source(raw.get("source", ""))
        widgets.append(ProgressWidget(
            id=wid,
            kind=raw.get("kind", "arc"),
            source=source,
            x=raw.get("x"),
            y=raw.get("y"),
            width=raw.get("width"),
            height=raw.get("height"),
            range_min=raw.get("rangeMin", 0),
            range_max=raw.get("rangeMax", 100),
            radius=raw.get("radius", 80),
            line_width=raw.get("lineWidth", 8),
            start_angle=raw.get("startAngle", -135),
            end_angle=raw.get("endAngle", 135),
            round_caps=raw.get("roundCaps", True),
            above_hands=raw.get("aboveHands", False),
        ))
    return tuple(widgets)


def write_progress_widgets(
    screen: ET.Element,
    widgets: tuple[ProgressWidget, ...],
    *,
    phase: str | None = None,
) -> None:
    for w in widgets:
        if phase == "below" and w.above_hands:
            continue
        if phase == "above" and not w.above_hands:
            continue
        px, py = w.rotate_pivot
        ET.SubElement(
            screen, "Widget",
            Shape="42",
            Name=w.xml_name,
            X=str(w.x),
            Y=str(w.y),
            Width=str(w.width),
            Height=str(w.height),
            Alpha="255",
            Visible_Src="0",
            Background_ImageName="",
            Foreground_ImageName=w.image_name,
            Range_Min=str(w.range_min),
            Range_Max=str(w.range_max),
            Range_MinStep="0",
            Range_Step="0",
            Range_Max_Src="0",
            Range_Val_Src=w.source,
            Rotate_xc=str(px),
            Rotate_yc=str(py),
            Radius=str(w.radius),
            Line_Width=str(w.line_width),
            Butt_cap_ending_style_En="0" if w.round_caps else "1",
            StartAngle=str(w.xml_start),
            EndAngle=str(w.xml_end),
        )


def progress_from_xml(root: ET.Element) -> tuple[ProgressWidget, ...]:
    screen = root.find("Screen")
    if screen is None:
        return ()
    children = list(screen)
    analog = screen.find("Widget[@Shape='27']")
    analog_index = children.index(analog) if analog is not None else len(children)
    widgets: list[ProgressWidget] = []
    for index, el in enumerate(children):
        if el.get("Shape") not in ("42", "29"):
            continue
        name = el.get("Name", "")
        is_bar = name.lower().startswith("lineprogress_")
        kind = "bar" if is_bar else "arc"
        wid = name.removeprefix("LineProgress_").removeprefix("lineprogress_").removeprefix("Arc_").removeprefix("arc_")
        if not PROGRESS_ID_RE.fullmatch(wid):
            raise ValueError(f"Nombre de progreso no reconocido en FPRJ: {name!r}")
        expected_img = f"progress-{wid}.png"
        if el.get("Foreground_ImageName") != expected_img or el.get("Background_ImageName", "") != "":
            raise ValueError(f"Recurso de progreso inesperado en {name!r}")
        try:
            source = _normalize_source(el.attrib["Range_Val_Src"])
            start_val = int(el.attrib["StartAngle"])
            end_val = int(el.attrib["EndAngle"])
            widgets.append(ProgressWidget(
                id=wid,
                kind=kind,
                source=source,
                x=int(el.attrib["X"]),
                y=int(el.attrib["Y"]),
                width=int(el.attrib["Width"]),
                height=int(el.attrib["Height"]),
                range_min=int(el.attrib.get("Range_Min", "0")),
                range_max=int(el.attrib.get("Range_Max", "100")),
                radius=int(el.attrib["Radius"]),
                line_width=int(el.attrib["Line_Width"]),
                start_angle=0 if is_bar else start_val,
                end_angle=100 if is_bar else end_val,
                round_caps=el.get("Butt_cap_ending_style_En", "0") != "1",
                above_hands=analog is not None and index > analog_index,
            ))
        except (KeyError, ValueError) as error:
            raise ValueError(f"Configuración de progreso inválida en {name!r}: {error}") from error
    return tuple(widgets)


def render_progress(
    canvas: Image.Image,
    directory: Path,
    widgets: tuple[ProgressWidget, ...],
    *,
    phase: str | None = None,
) -> None:
    """Render approximate progress preview using each source's sample value."""
    for w in widgets:
        if phase == "below" and w.above_hands:
            continue
        if phase == "above" and not w.above_hands:
            continue
        fg = read_png(directory / w.image_name)
        sample = SOURCE_BY_CODE[w.source].sample
        t = max(0.0, min(1.0, (sample - w.range_min) / max(1, w.range_max - w.range_min)))
        mask = Image.new("L", (w.width, w.height), 0)
        draw = ImageDraw.Draw(mask)
        if w.kind == "bar":
            cy = w.height // 2
            end_x = max(0, min(w.width - 1, round(t * (w.width - w.line_width)) + w.line_width // 2))
            start_x = min(w.line_width // 2, w.width - 1)
            draw.line((start_x, cy, max(start_x, end_x), cy), fill=255, width=w.line_width)
            if w.round_caps:
                r = w.line_width // 2
                draw.ellipse((start_x - r, cy - r, start_x + r, cy + r), fill=255)
                draw.ellipse((end_x - r, cy - r, end_x + r, cy + r), fill=255)
        else:
            cx, cy = w.width // 2, w.height // 2
            r = max(1, w.radius - w.line_width // 2)
            bbox = (cx - r, cy - r, cx + r, cy + r)
            a0 = w.start_angle - 90
            a1 = w.start_angle + (w.end_angle - w.start_angle) * t - 90
            if a1 < a0:
                draw.arc(bbox, start=a1, end=a0, fill=255, width=w.line_width)
            else:
                draw.arc(bbox, start=a0, end=a1, fill=255, width=w.line_width)
        layer = Image.new("RGBA", (w.width, w.height), (0, 0, 0, 0))
        layer.paste(fg, (0, 0), mask)
        canvas.alpha_composite(layer, (w.x, w.y))
