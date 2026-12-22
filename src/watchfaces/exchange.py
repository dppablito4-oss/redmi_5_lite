"""Project file exchange. Mi Create is optional and runs as a separate application."""
import ast
import base64
import io
import json
import os
from pathlib import Path
import re
import stat
import struct
import subprocess
import sys
import tempfile
import zipfile
import zlib

from PIL import Image

from .asset_pack import MAX_TOTAL
from .complications import MODULES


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
                if item.file_size > (5 if is_png else 1) * 1024**2:
                    raise ValueError("Recurso o descriptor demasiado grande.")
                raw = bundle.read(item)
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


def graphical_session() -> bool:
    return not sys.platform.startswith("linux") or any(
        os.environ.get(name) for name in ("DISPLAY", "WAYLAND_DISPLAY", "QT_QPA_PLATFORM")
    )


def catalog(root: Path | None) -> dict:
    sources = {n.source: n.name.removeprefix("Data") for m in MODULES for n in m.numbers}
    sources.update({"0811": "Hora", "1011": "Minuto", "1811": "Segundo", "2012": "Día semanal"})
    base = {"key": "redmi_watch_5_lite", "name": "Redmi Watch 5 Lite",
            "width": 410, "height": 502, "radius": 110, "sources": sources}
    devices = {"3652": base}
    if root and root.is_dir():
        # Read local metadata, never import the Qt application into this server.
        src = root / "src"
        device_data = json.loads((src / "data/devices.json").read_bytes())
        records = json.loads((src / "data/sources.json").read_bytes())
        tree = ast.parse((src / "utils/project.py").read_text(encoding="utf-8"))
        for node in ast.walk(tree):
            if (isinstance(node, ast.Assign) and isinstance(node.targets[0], ast.Attribute)
                    and node.targets[0].attr == "deviceIds" and isinstance(node.value, ast.Dict)):
                for code, key in ast.literal_eval(node.value).items():
                    if key in device_data:
                        d = device_data[key]
                        values = {str(s["id_fprj"]): s["string"] for s in records.get(key, []) if s.get("id_fprj")}
                        devices[code] = dict(key=key, name=d["string"], width=d["width"], height=d["height"],
                                             radius=d["radius"], sources=values)
                break
    return {"devices": devices, "linked": root is not None, "canLaunch": bool(root and graphical_session())}


def command(root: Path) -> list[str]:
    if root.is_file() and os.access(root, os.X_OK):
        return [str(root)]
    python = root / ".venv" / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
    script = root / "src/main.py"
    if not python.is_file() or not script.is_file():
        raise ValueError("Usa el ejecutable de Mi Create o la carpeta preparada con tools/prepare_mi_create.py.")
    return [str(python), str(script)]


def send_project(root: Path, projects: Path, generated: bytes) -> dict:
    """Only called with a fresh FPRJ generated by Esfera, never an uploaded archive."""
    args = command(root)
    target = projects.resolve() / "mi-create"
    target.mkdir(parents=True, exist_ok=True)
    folder = Path(tempfile.mkdtemp(prefix="proyecto-", dir=target))
    (folder / "images").mkdir()
    with zipfile.ZipFile(io.BytesIO(generated)) as bundle:
        project, = [f for f in bundle.namelist() if re.fullmatch(r"[\w-]+\.fprj", f)]
        for name in bundle.namelist():
            if name == project or re.fullmatch(r"images/[\w-]+\.png", name):
                (folder / name).write_bytes(bundle.read(name))
    if not graphical_session():
        return {"folder": folder.name, "launched": False}
    env = os.environ.copy()
    env.pop("PYTHONPATH", None)
    subprocess.Popen([*args, str(folder / project)], cwd=root if root.is_dir() else root.parent,
                     env=env, stdin=subprocess.DEVNULL)
    return {"folder": folder.name, "launched": True}
