"""Fetch only explicitly selected, version-pinned BIN tools for the current user."""
import hashlib
from http.client import HTTPException
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
import time
from urllib.request import HTTPRedirectHandler, build_opener
from zipfile import ZipFile, BadZipFile

from desktop.storage import Storage
from watchfaces.binary import TOOLKIT_SHA256
from watchfaces.build import COMPILER_SHA256, DEVICE_DB_SHA256, sha256
from watchfaces.editor import compiler_status

EASYFACE_URL = ("https://github.com/m0tral/EasyFace/releases/download/v4.51/"
                "EasyFace_Gen2_CompilerV451.zip")
EASYFACE_ZIP_SHA256 = "70d4ee7a6f3595ac6c9a436b55798e5aa229c50542c89d49689a87a74a534d1e"
TOOLKIT_URL = ("https://raw.githubusercontent.com/small2cats/xiaomi-watchface-toolkit/"
               "305ef1dee1a98cd84f2471b4b378aff318636d15/xiaomi_bin_fixer.py")
FILES = {
    "easyface": ("easyface-4.51", {"Compiler.exe": COMPILER_SHA256, "DeviceInfo.db": DEVICE_DB_SHA256}),
    "validador": ("xiaomi-watchface-toolkit", {"xiaomi_bin_fixer.py": TOOLKIT_SHA256}),
}


class _HttpsRedirectHandler(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if not newurl.startswith("https://"):
            raise ValueError("La descarga requiere HTTPS.")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


urlopen = build_opener(_HttpsRedirectHandler).open


def download(url: str, expected: str, limit: int, deadline_seconds: float = 60.0) -> bytes:
    if not url.startswith("https://"):
        raise ValueError("La descarga requiere HTTPS.")
    deadline = time.monotonic() + deadline_seconds
    chunks = bytearray()
    with urlopen(url, timeout=25) as response:
        if not response.geturl().startswith("https://"):
            raise ValueError("La descarga requiere HTTPS.")
        while True:
            if time.monotonic() > deadline:
                raise TimeoutError("Tiempo de espera agotado en la descarga.")
            chunk = response.read(min(65536, limit + 1 - len(chunks)))
            if not chunk:
                break
            chunks.extend(chunk)
            if len(chunks) > limit:
                raise ValueError("El archivo descargado no coincide con la versión verificada.")
    content = bytes(chunks)
    if hashlib.sha256(content).hexdigest() != expected:
        raise ValueError("El archivo descargado no coincide con la versión verificada.")
    return content


def install_one(root: Path, name: str):
    folder, files = FILES[name]
    target = root / folder
    if all((target / file).is_file() and sha256(target / file) == digest for file, digest in files.items()):
        return
    root.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=root) as temp:
        stage = Path(temp)
        if name == "easyface":
            archive = download(EASYFACE_URL, EASYFACE_ZIP_SHA256, 20 * 1024 * 1024)
            with ZipFile(BytesIO(archive)) as zipped:
                for file in files:
                    (stage / file).write_bytes(zipped.read(file))
        else:
            (stage / "xiaomi_bin_fixer.py").write_bytes(download(TOOLKIT_URL, TOOLKIT_SHA256, 128 * 1024))
        for file, digest in files.items():
            if sha256(stage / file) != digest:
                raise ValueError(f"SHA-256 incorrecto para {file}.")
        target.mkdir(exist_ok=True)
        for file in files:
            (stage / file).replace(target / file)


def install_components(data: Storage, selected):
    requested = set(selected)
    if not requested or not requested.issubset(FILES):
        raise ValueError("Selección de componentes desconocida.")
    existing = data.compiler(data.configured_tools())
    if compiler_status(existing)["available"]:
        return existing
    errors = []
    for name in FILES:
        if name in requested:
            try:
                install_one(data.components, name)
            except (OSError, HTTPException, ValueError, BadZipFile, KeyError) as error:
                errors.append(f"{name}: {error}")
    if errors:
        raise ValueError("No se completó la instalación. " + " · ".join(errors))
    config = data.compiler(data.components)
    if requested == FILES.keys() and not compiler_status(config)["available"]:
        raise ValueError("No se pudo validar el conjunto de herramientas BIN.")
    return config
