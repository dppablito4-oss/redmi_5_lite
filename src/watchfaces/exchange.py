"""Bounded ZIP reader for project exchange."""
import base64
import io
import re
import stat
import struct
import zipfile
import zlib

from PIL import Image

from .asset_pack import MAX_TOTAL
from .complications import MODULES
from . import mi_create


def _path(name: str) -> str:
    parts = name.split("/")
    if (len(name) > 240 or len(parts) > 8 or any(
        not part or part in (".", "..") or part.endswith((" ", "."))
        or re.search(r'[\\:\x00-\x1f<>"?*|]', part)
        or re.match(r"(?i)^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)", part)
        for part in parts
    )):
        raise ValueError("Ruta inválida en el proyecto.")
    return name


def _descriptor(name: str) -> bool:
    return name.lower().endswith(".fprj") or name.split("/")[-1].lower() == "wfdef.json"


def read_bundle(data: bytes) -> dict | None:
    """Return descriptors and PNGs only, or None for a conventional art pack."""
    if len(data) > MAX_TOTAL:
        raise ValueError("El archivo supera 32 MiB.")
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as bundle:
            entries = bundle.infolist()
            if not any(_descriptor(i.filename) for i in entries):
                return None
            if len(entries) > 512 or sum(i.file_size for i in entries) > MAX_TOTAL:
                raise ValueError("Máximo 512 entradas y 32 MiB descomprimidos.")
            files = {}
            seen = set()
            pixels = 0
            total = 0
            for item in entries:
                if item.is_dir():
                    continue
                name = _path(item.orig_filename)
                if (name != item.filename or name.casefold() in seen or item.flag_bits & 1
                        or stat.S_IFMT(item.external_attr >> 16) not in (0, stat.S_IFREG)
                        or item.compress_type not in (zipfile.ZIP_DEFLATED, zipfile.ZIP_STORED)):
                    raise ValueError("No se admiten duplicados, enlaces o entradas especiales.")
                seen.add(name.casefold())
                is_png = name.lower().endswith(".png")
                if not is_png and not _descriptor(name):
                    raise ValueError("Incluye únicamente FPRJ, wfDef.json y recursos PNG en el ZIP.")
                entry_limit = (5 if is_png else 1) * 1024**2
                limit = min(MAX_TOTAL - total, entry_limit)
                if item.file_size > limit:
                    raise ValueError("Recurso o descriptor demasiado grande.")
                with bundle.open(item) as stream:
                    raw = stream.read(limit + 1)
                if len(raw) > limit or len(raw) != item.file_size:
                    raise ValueError("Tamaño de entrada incorrecto en el ZIP.")
                total += len(raw)
                if is_png:
                    with Image.open(io.BytesIO(raw), formats=("PNG",)) as png:
                        pixels += png.width * png.height
                        if max(png.size) > 2048 or pixels > 16_000_000 or png.is_animated:
                            raise ValueError("Usa PNG estáticos de hasta 2048 px y 16 megapíxeles en total.")
                        png.verify()
                    files[name] = base64.b64encode(raw).decode("ascii")
                else:
                    files[name] = raw.decode("utf-8-sig")
            return files
    except (zipfile.BadZipFile, zlib.error, OSError, EOFError, struct.error, SyntaxError,
            UnicodeError, Image.DecompressionBombError, OverflowError, NotImplementedError) as error:
        raise ValueError("ZIP, descriptor UTF-8 o PNG dañado.") from error


def catalog() -> dict:
    sources = {n.source: n.name.removeprefix("Data") for m in MODULES for n in m.numbers}
    sources.update({"0811": "Hora", "1011": "Minuto", "1811": "Segundo", "2012": "Día semanal"})
    base = {"key": "redmi_watch_5_lite", "name": "Redmi Watch 5 Lite",
            "width": 410, "height": 502, "radius": 110, "sources": sources}
    devices = {"3652": base, **mi_create.devices()}
    return {"devices": devices, "embedded": mi_create.backend is not None}
