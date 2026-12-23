"""Local Esfera Studio art bundles. Never extract ZIP paths to disk."""
import base64
import io
import json
import re
import stat
import struct
import zipfile
import zlib

from PIL import Image

from .assets import CANVAS, CENTER, NATIVE_GEOMETRY, WIDE_GEOMETRY
from .complications import read_modules
from .progress import SOURCE_BY_CODE, read_progress

MAX_TOTAL = 32 * 1024**2
MAX_FONT_BYTES = 2 * 1024**2
MAX_FONTS = 4
MAX_ENTRIES = 80
MAX_PIXELS = 8_000_000
MAX_MANIFEST_BYTES = 32768
HEX_COLOR = re.compile(r"^#[0-9a-f]{6}$", re.ASCII | re.I)

BASE = {
    "background": "background", "fondo": "background",
    "hour_hand": "hour", "horario": "hour",
    "minute_hand": "minute", "minutero": "minute",
    "second_hand": "second", "segundero": "second",
    "pivot_cap": "center", "eje": "center",
}
MARKS = {"marca_gruesa": "major", "marca_fina": "minor", "major": "major", "minor": "minor"}

MODULE_ALIASES = {
    "date": "date", "fecha": "date",
    "day": "day", "dia": "day",
    "month": "month", "mes": "month",
    "monthname": "monthName", "mes_abreviado": "monthName",
    "weekday": "weekday", "semana": "weekday", "dia_semana": "weekday",
    "year": "year", "anio": "year",
    "steps": "steps", "pasos": "steps",
    "calories": "calories", "calorias": "calories", "kcal": "calories",
    "battery": "battery", "bateria": "battery", "bat": "battery",
    "heart": "heart", "pulso": "heart", "lpm": "heart", "bpm": "heart", "corazon": "heart",
    "stress": "stress", "estres": "stress",
    "stepgoal": "stepGoal", "meta_pasos": "stepGoal", "objetivo_pasos": "stepGoal",
    "caloriegoal": "calorieGoal", "meta_calorias": "calorieGoal", "objetivo_calorias": "calorieGoal",
    "standing": "standing", "pie": "standing", "de_pie": "standing",
    "heartzone": "heartZone", "zona": "heartZone", "zona_cardiaca": "heartZone",
    "sleepscore": "sleepScore", "sueno": "sleepScore", "puntuacion_sueno": "sleepScore",
    "bluetooth": "bluetooth", "bt": "bluetooth",
    "lock": "lock", "bloqueo": "lock",
    "sleep": "sleep", "dormir": "sleep",
    "distance": "distance", "distancia": "distance", "km": "distance",
    "temperature": "temperature", "temperatura": "temperature", "temp": "temperature",
}

PROGRESS_SOURCE_ALIASES = {
    "battery": "0841", "bateria": "0841", "bat": "0841",
    "stepgoal": "1021", "meta_pasos": "1021", "objetivo_pasos": "1021",
    "caloriegoal": "1023", "meta_calorias": "1023", "objetivo_calorias": "1023",
    "steps": "0821", "pasos": "0821",
    "calories": "0823", "calorias": "0823", "kcal": "0823",
    "heart": "0822", "pulso": "0822", "lpm": "0822", "bpm": "0822", "corazon": "0822",
    "sleepscore": "0828", "sueno": "0828", "puntuacion_sueno": "0828",
    "stress": "0826", "estres": "0826",
}

_SUFFIX = r"(?:_[a-z0-9]+(?:[-_][a-z0-9]+)*)?"
_ALIASES_PATTERN = "|".join(sorted(MODULE_ALIASES, key=len, reverse=True))
_DEFAULT_PANEL_PATTERN = "module|modulo|default|general"

AOD_BG_NAME = re.compile(
    r"(?:background_aod|fondo_aod|aod_background|aod_fondo)" + _SUFFIX + r"\.png",
    re.ASCII | re.I,
)
ICON_NAME = re.compile(
    r"(?:icon|icono)_(" + _ALIASES_PATTERN + r")" + _SUFFIX + r"\.png",
    re.ASCII | re.I,
)
PANEL_NAME = re.compile(
    r"(?:panel|marco|capsula|frame)_(" + _DEFAULT_PANEL_PATTERN + "|" + _ALIASES_PATTERN + r")" + _SUFFIX + r"\.png",
    re.ASCII | re.I,
)
PROGRESS_NAME = re.compile(
    r"(?:progress|progreso)_([a-z0-9][a-z0-9_-]{0,23})\.png",
    re.ASCII | re.I,
)
NAME = re.compile(
    r"(" + "|".join((*BASE, *MARKS)) + r"|0?[1-9]|1[0-2])" + _SUFFIX + r"\.png",
    re.ASCII | re.I,
)
FONT_NAME = re.compile(r"[a-z0-9][a-z0-9_-]*\.(ttf|otf|woff2?)", re.ASCII | re.I)
FONT_MAGIC = {
    "ttf": (b"\x00\x01\x00\x00", b"true", b"ttcf"),
    "otf": (b"OTTO", b"\x00\x01\x00\x00"),
    "woff": (b"wOFF",),
    "woff2": (b"wOF2",),
}
DATA_STYLE_COLORS = {"valueColor", "labelColor", "panelFill", "panelBorder", "effectColor"}
DATA_STYLE_BOOLS = {"showPanels", "bevel", "aboveHands"}
DATA_STYLE_KEYS = DATA_STYLE_COLORS | DATA_STYLE_BOOLS | {"strokePx", "halo"}
MODULE_STYLE_KEYS = DATA_STYLE_KEYS | {
    "fontSize", "label", "iconPosition", "iconSize", "iconDx", "iconDy",
    "panelScale", "panelDx", "panelDy", "dateFormat", "dateWeekday", "valueRow", "unit",
}
ICON_POSITIONS = ("top", "top-left", "left", "right")


def destination(name: str) -> tuple[str, str]:
    if AOD_BG_NAME.fullmatch(name):
        return "aod_background", "main"
    match = ICON_NAME.fullmatch(name)
    if match:
        return "data", f"icon-{MODULE_ALIASES[match[1].lower()]}"
    match = PANEL_NAME.fullmatch(name)
    if match:
        key = match[1].lower()
        if key in ("module", "modulo", "default", "general"):
            return "data", "panel-default"
        return "data", f"panel-{MODULE_ALIASES[key]}"
    match = PROGRESS_NAME.fullmatch(name)
    if match:
        return "progress", f"progress-{match[1].lower()}"
    match = NAME.fullmatch(name)
    if not match:
        raise ValueError(f"Nombre no reconocido en el ZIP: {name[:100]}")
    key = match[1].lower()
    if key in BASE:
        return BASE[key], "main"
    if key in MARKS:
        return "ticks", MARKS[key]
    return "numbers", f"hour-{int(key) % 12}"


def _unique(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError("Clave duplicada en esfera.json.")
        result[key] = value
    return result


def _validate_font(raw: bytes, name: str) -> dict:
    ext = name.rsplit(".", 1)[1].lower()
    if len(raw) < 12 or not any(raw.startswith(sig) for sig in FONT_MAGIC[ext]):
        raise ValueError(f"{name}: archivo de fuente inválido o dañado.")
    slug = re.sub(r"[^a-z0-9]+", "-", name.rsplit(".", 1)[0].lower()).strip("-") or "font"
    return {
        "name": name,
        "family": f"esfera-pack-{slug}",
        "label": name,
        "data": base64.b64encode(raw).decode("ascii"),
    }


def _is_number(value: object) -> bool:
    return type(value) in (int, float) and value == value


def _validate_data_style(style: object, *, label: str = "dataStyle") -> dict:
    if not isinstance(style, dict) or set(style) - DATA_STYLE_KEYS:
        raise ValueError(f"Campo {label} inválido en esfera.json.")
    for key, value in style.items():
        if key in DATA_STYLE_COLORS:
            if not isinstance(value, str) or not HEX_COLOR.fullmatch(value):
                raise ValueError(f"Color inválido en {label}.{key}. Usa formato #rrggbb.")
        elif key in DATA_STYLE_BOOLS:
            if type(value) is not bool:
                raise ValueError(f"Valor booleano inválido en {label}.{key}.")
        elif key == "strokePx":
            if not _is_number(value) or not 0 <= value <= 4:
                raise ValueError(f"{label}.strokePx debe estar entre 0 y 4.")
        elif key == "halo":
            if not _is_number(value) or not 0 <= value <= 6:
                raise ValueError(f"{label}.halo debe estar entre 0 y 6.")
    return style


def _validate_module_style(style: object, module_id: object) -> dict:
    label = f"modules[{module_id}].style"
    if not isinstance(style, dict) or set(style) - MODULE_STYLE_KEYS:
        raise ValueError(f"Campo {label} inválido en esfera.json.")
    if "dateFormat" in style and (module_id != "date" or style["dateFormat"] not in (
        "day-month", "month-day", "day-month-year", "month-name-day", "day-month-name",
    )):
        raise ValueError(f"{label}.dateFormat inválido para este módulo.")
    if "dateWeekday" in style and (module_id != "date" or type(style["dateWeekday"]) is not bool):
        raise ValueError(f"{label}.dateWeekday inválido para este módulo.")
    if "valueRow" in style and type(style["valueRow"]) is not bool:
        raise ValueError(f"{label}.valueRow debe ser booleano.")
    if "unit" in style and (not isinstance(style["unit"], str) or len(style["unit"]) > 8):
        raise ValueError(f"{label}.unit debe ser texto de hasta 8 caracteres.")
    base_part = {k: v for k, v in style.items() if k in DATA_STYLE_KEYS}
    if base_part:
        _validate_data_style(base_part, label=label)
    if "fontSize" in style and (type(style["fontSize"]) is not int or not 12 <= style["fontSize"] <= 32):
        raise ValueError(f"{label}.fontSize debe ser un entero entre 12 y 32.")
    if "label" in style and (not isinstance(style["label"], str) or len(style["label"]) > 16):
        raise ValueError(f"{label}.label debe ser texto de hasta 16 caracteres.")
    if "iconPosition" in style and style["iconPosition"] not in ICON_POSITIONS:
        raise ValueError(f"{label}.iconPosition inválido. Usa top, top-left, left o right.")
    if "iconSize" in style and (type(style["iconSize"]) is not int or not 10 <= style["iconSize"] <= 44):
        raise ValueError(f"{label}.iconSize debe ser un entero entre 10 y 44.")
    for offset_key in ("iconDx", "iconDy", "panelDx", "panelDy"):
        if offset_key in style and (type(style[offset_key]) is not int or not -40 <= style[offset_key] <= 40):
            raise ValueError(f"{label}.{offset_key} debe ser un entero entre -40 y 40.")
    if "panelScale" in style and (not _is_number(style["panelScale"]) or not 0.5 <= style["panelScale"] <= 2.0):
        raise ValueError(f"{label}.panelScale debe estar entre 0.5 y 2.0.")
    return style


def _normalize_progress_source(value: object) -> str:
    if not isinstance(value, str):
        raise ValueError("Fuente de progreso inválida en esfera.json.")
    low = value.strip().lower()
    if low in PROGRESS_SOURCE_ALIASES:
        return PROGRESS_SOURCE_ALIASES[low]
    if low.isdecimal() and low.isascii():
        return low.zfill(4)
    return low


def _validate_progress_list(items: object) -> list[dict]:
    if not isinstance(items, list):
        raise ValueError("Campo progress inválido en esfera.json.")
    allowed = {
        "id", "kind", "source", "x", "y", "width", "height",
        "rangeMin", "rangeMax", "radius", "lineWidth",
        "startAngle", "endAngle", "roundCaps", "aboveHands",
        "color", "showTrack", "trackColor",
    }
    geometry_keys = {
        "id", "kind", "source", "x", "y", "width", "height",
        "rangeMin", "rangeMax", "radius", "lineWidth",
        "startAngle", "endAngle", "roundCaps", "aboveHands",
    }
    normalized: list[dict] = []
    geometry_items: list[dict] = []
    for raw in items:
        if not isinstance(raw, dict) or set(raw) - allowed:
            raise ValueError("Elemento progress inválido en esfera.json.")
        code = _normalize_progress_source(raw.get("source"))
        spec = SOURCE_BY_CODE.get(code)
        if spec is None:
            raise ValueError(f"Fuente de progreso no admitida: {raw.get('source')!r}.")
        kind = raw.get("kind", "arc")
        if kind not in ("arc", "bar"):
            raise ValueError("El tipo de progreso debe ser 'arc' o 'bar'.")
        width = raw.get("width")
        height = raw.get("height")
        default_radius = min(width, height) // 2 if type(width) is int and type(height) is int else 80
        default_radius = max(4, min(250, default_radius))
        entry = {
            "id": raw.get("id"),
            "kind": kind,
            "source": code,
            "x": raw.get("x"),
            "y": raw.get("y"),
            "width": width,
            "height": height,
            "rangeMin": raw.get("rangeMin", spec.default_min),
            "rangeMax": raw.get("rangeMax", spec.default_max),
            "radius": raw.get("radius", default_radius),
            "lineWidth": raw.get("lineWidth", 8),
            "startAngle": raw.get("startAngle", 0 if kind == "bar" else -135),
            "endAngle": raw.get("endAngle", 100 if kind == "bar" else 135),
            "roundCaps": raw.get("roundCaps", True),
            "aboveHands": raw.get("aboveHands", False),
            "color": raw.get("color", "#e5a64b"),
            "showTrack": raw.get("showTrack", True),
            "trackColor": raw.get("trackColor", "#252932"),
        }
        if not isinstance(entry["color"], str) or not HEX_COLOR.fullmatch(entry["color"]):
            raise ValueError("Color inválido en progress.color. Usa formato #rrggbb.")
        if not isinstance(entry["trackColor"], str) or not HEX_COLOR.fullmatch(entry["trackColor"]):
            raise ValueError("Color inválido en progress.trackColor. Usa formato #rrggbb.")
        if type(entry["showTrack"]) is not bool:
            raise ValueError("progress.showTrack debe ser booleano.")
        normalized.append(entry)
        geometry_items.append({k: entry[k] for k in geometry_keys})
    read_progress(geometry_items)
    return normalized


def _manifest(raw: bytes) -> dict:
    try:
        data = json.loads(raw.decode("utf-8-sig"), object_pairs_hook=_unique)
    except (UnicodeError, json.JSONDecodeError, RecursionError) as error:
        raise ValueError("esfera.json no es JSON válido.") from error
    allowed = {"version", "name", "modules", "numbers", "insetPx", "fonts", "dataStyle", "progress", "aod"}
    if (not isinstance(data, dict) or set(data) - allowed
            or type(data.get("version")) is not int or data["version"] != 1
            or not isinstance(data.get("name", ""), str) or len(data.get("name", "")) > 60
            or data.get("numbers", "none") not in ("none", "arabic", "roman", "clock-roman")
            or type(data.get("insetPx", 18)) is not int or not 8 <= data.get("insetPx", 18) <= 80):
        raise ValueError("Manifiesto esfera.json incompatible. Revisa versión, campos y margen.")
    if "aod" in data and type(data["aod"]) is not bool:
        raise ValueError("Campo aod inválido en esfera.json. Usa true o false.")
    fonts_map = data.get("fonts")
    if fonts_map is not None:
        if (not isinstance(fonts_map, dict) or set(fonts_map) - {"numbers", "data"}
                or not all(isinstance(v, str) and FONT_NAME.fullmatch(v) for v in fonts_map.values())):
            raise ValueError("Campo fonts inválido en esfera.json. Usa numbers y/o data con nombres de archivo válidos.")
    if "dataStyle" in data:
        _validate_data_style(data["dataStyle"])
    modules = data.get("modules", [])
    if not isinstance(modules, list):
        raise ValueError("Lista de indicadores inválida.")
    clean_modules = []
    for item in modules:
        if not isinstance(item, dict):
            raise ValueError("Indicador inválido en esfera.json.")
        if "style" in item:
            _validate_module_style(item["style"], item.get("id"))
        clean_modules.append({k: v for k, v in item.items() if k != "style"})
    read_modules(clean_modules, preview=True)
    if any(item.get("id") == "year" for item in modules) and any(
        item.get("id") == "date" and item.get("style", {}).get("dateFormat") == "day-month-year" for item in modules
    ):
        raise ValueError("El año ya está incluido en el formato de fecha.")
    if "progress" in data:
        data["progress"] = _validate_progress_list(data["progress"])
    return data


def _png(raw: bytes, name: str, layer: str, warnings: list[str]) -> str:
    with Image.open(io.BytesIO(raw), formats=("PNG",)) as src:
        if src.width > 1024 or src.height > 1024 or src.is_animated:
            raise ValueError(f"{name}: se requiere un PNG estático de hasta 1024 × 1024.")
        image = src.convert("RGBA")
    alpha = image.getchannel("A")
    if layer in ("background", "aod_background"):
        if image.size != CANVAS or alpha.getextrema() != (255, 255):
            raise ValueError(f"{name}: el fondo debe ser opaco y de 410 × 502.")
    elif layer == "progress":
        if not alpha.getbbox():
            raise ValueError(f"{name}: se necesita arte visible.")
    else:
        if alpha.getextrema()[0] != 0 or not alpha.getbbox():
            raise ValueError(f"{name}: se necesita arte visible con fondo transparente.")
        if layer in ("hour", "minute", "second", "center"):
            sizes = [dict(g.images)[layer + ".png"] for g in (NATIVE_GEOMETRY, WIDE_GEOMETRY)]
            if image.size not in (CANVAS, *sizes):
                raise ValueError(f"{name}: usa 410 × 502 con el eje centrado o el tamaño nativo.")
            # Preserve the virtual pivot. Only trim fully transparent symmetric margins.
            for w, h in sizes:
                x, y = (image.width - w) // 2, (image.height - h) // 2
                l, t, r, b = alpha.getbbox()
                if x <= l and y <= t and r <= x + w and b <= y + h:
                    image = image.crop((x, y, x + w, y + h))
                    break
            else:
                warnings.append(f"{name} excede el perfil ancho. Ajusta el arte antes de compilar.")
            if layer != "center":
                cx, cy = image.width // 2, image.height // 2
                if any(a > 16 and (i % image.width - cx)**2 + (i // image.width - cy)**2 >= CENTER[0]**2
                       for i, a in enumerate(image.getchannel("A").get_flattened_data())):
                    warnings.append(f"{name} puede quedar recortado durante el giro.")
        elif image.size == CANVAS:
            image = image.crop(alpha.getbbox())
    image.info.clear()
    buf = io.BytesIO()
    image.save(buf, format="PNG")
    return base64.b64encode(buf.getvalue()).decode("ascii")


def import_pack(data: bytes) -> dict:
    if len(data) > MAX_TOTAL:
        raise ValueError("El paquete excede 32 MiB.")
    assets, fonts, warnings, manifest = [], [], [], None
    seen = {}
    seen_fonts: set[str] = set()
    total = pixels = 0
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            entries = archive.infolist()
            if len(entries) > MAX_ENTRIES:
                raise ValueError(f"Máximo {MAX_ENTRIES} archivos por paquete (incluido esfera.json y hasta {MAX_FONTS} fuentes).")
            for entry in entries:
                name = entry.orig_filename
                if (len(name) > 128 or name != entry.filename or "/" in name or "\\" in name or
                        stat.S_IFMT(entry.external_attr >> 16) not in (0, stat.S_IFREG)
                        or entry.flag_bits & 1 or entry.compress_type not in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED)):
                    raise ValueError("Usa archivos normales sin carpetas, enlaces ni cifrado.")
                is_font = bool(FONT_NAME.fullmatch(name))
                entry_limit = MAX_MANIFEST_BYTES if name == "esfera.json" else (MAX_FONT_BYTES if is_font else 5 * 1024**2)
                limit = min(MAX_TOTAL - total, entry_limit)
                if entry.file_size > limit:
                    raise ValueError("Contenido descomprimido excesivo.")
                with archive.open(entry) as stream:
                    raw = stream.read(limit + 1)
                if len(raw) != entry.file_size:
                    raise ValueError("Tamaño de entrada incorrecto.")
                total += len(raw)
                if name == "esfera.json":
                    if manifest is not None:
                        raise ValueError("Manifiesto repetido.")
                    manifest = _manifest(raw)
                    continue
                if is_font:
                    folded = name.lower()
                    if folded in seen_fonts:
                        raise ValueError(f"Fuente duplicada en el ZIP: {name}.")
                    if len(fonts) >= MAX_FONTS:
                        raise ValueError(f"Máximo {MAX_FONTS} tipografías por paquete.")
                    seen_fonts.add(folded)
                    fonts.append(_validate_font(raw, name))
                    continue
                key = destination(name)
                if key in seen:
                    raise ValueError(f"Destino duplicado: {seen[key]} y {name}.")
                seen[key] = name
                with Image.open(io.BytesIO(raw), formats=("PNG",)) as probe:
                    pixels += probe.width * probe.height
                if pixels > MAX_PIXELS:
                    raise ValueError("Las imágenes exceden ocho millones de píxeles en total.")
                layer, slot = key
                assets.append(dict(layer=layer, slot=slot, name=name, png=_png(raw, name, layer, warnings)))
    except (zipfile.BadZipFile, zlib.error, OSError, EOFError, struct.error, NotImplementedError,
            Image.DecompressionBombError, SyntaxError, OverflowError) as error:
        raise ValueError("ZIP o PNG dañado o incompatible.") from error
    if not assets:
        raise ValueError("El paquete no contiene recursos PNG.")
    if manifest and manifest.get("fonts"):
        for target, font_file in manifest["fonts"].items():
            if font_file.lower() not in seen_fonts:
                raise ValueError(f"esfera.json referencia la fuente ausente {font_file} ({target}).")
    progress_ids = {item["id"] for item in (manifest or {}).get("progress", [])}
    for (layer, slot), filename in seen.items():
        if layer == "progress" and slot.removeprefix("progress-") not in progress_ids:
            warnings.append(f"Textura de progreso sin widget en esfera.json: {filename}.")
    missing = [k for k in dict.fromkeys(BASE.values()) if (k, "main") not in seen]
    if missing:
        warnings.append("Paquete parcial. Faltan " + ", ".join(missing) + ".")
    return dict(assets=assets, fonts=fonts, manifest=manifest or {}, warnings=warnings)
