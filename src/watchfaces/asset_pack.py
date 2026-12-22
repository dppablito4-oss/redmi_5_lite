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

MAX_TOTAL = 32 * 1024**2
MAX_FONT_BYTES = 2 * 1024**2
MAX_FONTS = 4
MAX_ENTRIES = 24
BASE = {
    "background": "background", "fondo": "background",
    "hour_hand": "hour", "horario": "hour",
    "minute_hand": "minute", "minutero": "minute",
    "second_hand": "second", "segundero": "second",
    "pivot_cap": "center", "eje": "center",
}
MARKS = {"marca_gruesa": "major", "marca_fina": "minor", "major": "major", "minor": "minor"}
NAME = re.compile(r"(" + "|".join((*BASE, *MARKS)) +
                  r"|0?[1-9]|1[0-2])(?:_[a-z0-9]+(?:[-_][a-z0-9]+)*)?\.png", re.ASCII | re.I)
FONT_NAME = re.compile(r"[a-z0-9][a-z0-9_-]*\.(ttf|otf|woff2?)", re.ASCII | re.I)
FONT_MAGIC = {
    "ttf": (b"\x00\x01\x00\x00", b"true", b"ttcf"),
    "otf": (b"OTTO", b"\x00\x01\x00\x00"),
    "woff": (b"wOFF",),
    "woff2": (b"wOF2",),
}


def destination(name: str) -> tuple[str, str]:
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


def _manifest(raw: bytes) -> dict:
    try:
        data = json.loads(raw.decode("utf-8-sig"), object_pairs_hook=_unique)
    except (UnicodeError, json.JSONDecodeError, RecursionError) as error:
        raise ValueError("esfera.json no es JSON válido.") from error
    allowed = {"version", "name", "modules", "numbers", "insetPx", "fonts"}
    if (not isinstance(data, dict) or set(data) - allowed
            or type(data.get("version")) is not int or data["version"] != 1
            or not isinstance(data.get("name", ""), str) or len(data.get("name", "")) > 60
            or data.get("numbers", "none") not in ("none", "arabic", "roman", "clock-roman")
            or type(data.get("insetPx", 18)) is not int or not 8 <= data.get("insetPx", 18) <= 80):
        raise ValueError("Manifiesto esfera.json incompatible. Revisa versión, campos y margen.")
    fonts_map = data.get("fonts")
    if fonts_map is not None:
        if (not isinstance(fonts_map, dict) or set(fonts_map) - {"numbers", "data"}
                or not all(isinstance(v, str) and FONT_NAME.fullmatch(v) for v in fonts_map.values())):
            raise ValueError("Campo fonts inválido en esfera.json. Usa numbers y/o data con nombres de archivo válidos.")
    read_modules(data.get("modules", []), preview=True)
    return data


def _png(raw: bytes, name: str, layer: str, warnings: list[str]) -> str:
    with Image.open(io.BytesIO(raw), formats=("PNG",)) as src:
        if src.width > 1024 or src.height > 1024 or src.is_animated:
            raise ValueError(f"{name}: se requiere un PNG estático de hasta 1024 × 1024.")
        image = src.convert("RGBA")
    alpha = image.getchannel("A")
    if layer == "background":
        if image.size != CANVAS or alpha.getextrema() != (255, 255):
            raise ValueError(f"{name}: el fondo debe ser opaco y de 410 × 502.")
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
                raise ValueError(f"Máximo 19 PNG, {MAX_FONTS} fuentes y un esfera.json.")
            for entry in entries:
                name = entry.orig_filename
                if (len(name) > 128 or name != entry.filename or "/" in name or "\\" in name or
                        stat.S_IFMT(entry.external_attr >> 16) not in (0, stat.S_IFREG)
                        or entry.flag_bits & 1 or entry.compress_type not in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED)):
                    raise ValueError("Usa archivos normales sin carpetas, enlaces ni cifrado.")
                is_font = bool(FONT_NAME.fullmatch(name))
                entry_limit = 16384 if name == "esfera.json" else (MAX_FONT_BYTES if is_font else 5 * 1024**2)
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
                if pixels > 5_000_000:
                    raise ValueError("Las imágenes exceden cinco millones de píxeles en total.")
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
    missing = [k for k in dict.fromkeys(BASE.values()) if (k, "main") not in seen]
    if missing:
        warnings.append("Paquete parcial. Faltan " + ", ".join(missing) + ".")
    return dict(assets=assets, fonts=fonts, manifest=manifest or {}, warnings=warnings)
