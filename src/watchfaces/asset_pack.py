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


def _manifest(raw: bytes) -> dict:
    try:
        data = json.loads(raw.decode("utf-8-sig"), object_pairs_hook=_unique)
    except (UnicodeError, json.JSONDecodeError, RecursionError) as error:
        raise ValueError("esfera.json no es JSON válido.") from error
    if (not isinstance(data, dict) or set(data) - {"version", "name", "modules", "numbers", "insetPx"}
            or type(data.get("version")) is not int or data["version"] != 1
            or not isinstance(data.get("name", ""), str) or len(data.get("name", "")) > 60
            or data.get("numbers", "none") not in ("none", "arabic", "roman", "clock-roman")
            or type(data.get("insetPx", 18)) is not int or not 8 <= data.get("insetPx", 18) <= 80):
        raise ValueError("Manifiesto esfera.json incompatible. Revisa versión, campos y margen.")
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
    assets, warnings, manifest = [], [], None
    seen = {}
    total = pixels = 0
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            entries = archive.infolist()
            if len(entries) > 20:
                raise ValueError("Máximo 19 PNG y un esfera.json.")
            for entry in entries:
                name = entry.orig_filename
                if (len(name) > 128 or name != entry.filename or "/" in name or "\\" in name or
                        stat.S_IFMT(entry.external_attr >> 16) not in (0, stat.S_IFREG)
                        or entry.flag_bits & 1 or entry.compress_type not in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED)):
                    raise ValueError("Usa archivos normales sin carpetas, enlaces ni cifrado.")
                limit = min(MAX_TOTAL - total, 16384 if name == "esfera.json" else 5 * 1024**2)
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
    missing = [k for k in dict.fromkeys(BASE.values()) if (k, "main") not in seen]
    if missing:
        warnings.append("Paquete parcial. Faltan " + ", ".join(missing) + ".")
    return dict(assets=assets, manifest=manifest or {}, warnings=warnings)
