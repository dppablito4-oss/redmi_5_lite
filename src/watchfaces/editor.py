"""Loopback-only server for the visual editor and the existing FPRJ pipeline."""

import argparse
import base64
import binascii
import io
import json
import mimetypes
import tempfile
import zipfile
from functools import lru_cache
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

from PIL import Image, ImageOps, UnidentifiedImageError

from .assets import BLACK, CANVAS, CENTER, NATIVE_GEOMETRY, WIDE_GEOMETRY, face_geometry, quantize_rgba
from .editor_assets import LAYERS, example_images
from .preview import write_previews
from .project import write_project
from .validate import validate_previews, validate_project

MAX_UPLOAD = 32 * 1024 * 1024
MAX_PIXELS = 64_000_000
IMPORT_SIZE = (2048, 2048)
FORMATS = ("PNG", "JPEG", "WEBP")


def png_bytes(image: Image.Image) -> bytes:
    data = io.BytesIO()
    image.save(data, format="PNG", optimize=True)
    return data.getvalue()


@lru_cache(maxsize=1)
def bootstrap() -> bytes:
    images = example_images()
    return json.dumps({
        "canvas": CANVAS,
        "center": CENTER,
        "maxUpload": MAX_UPLOAD,
        "geometries": {
            name: {filename.removesuffix(".png"): size for filename, size in geometry.images}
            for name, geometry in (("standard", NATIVE_GEOMETRY), ("wide", WIDE_GEOMETRY))
        },
        "layers": [
            {"id": layer.key, "label": layer.label, "size": layer.size, "origin": layer.origin,
             "png": base64.b64encode(png_bytes(images[layer.key])).decode("ascii")}
            for layer in LAYERS
        ],
    }).encode()


def prepare_import(data: bytes) -> Image.Image:
    try:
        with Image.open(io.BytesIO(data), formats=FORMATS) as source:
            if source.width * source.height > MAX_PIXELS:
                raise ValueError("La imagen supera el límite de 64 megapíxeles.")
            # JPEG decoders can reduce the intermediate raster before orientation and resampling.
            source.draft("RGB", IMPORT_SIZE)
            ImageOps.exif_transpose(source, in_place=True)
            image = source.convert("RGBA")
    except (UnidentifiedImageError, OSError) as error:
        raise ValueError("Selecciona una imagen PNG, JPEG o WebP válida.") from error
    except Image.DecompressionBombError as error:
        raise ValueError("La imagen supera el límite de 64 megapíxeles.") from error
    image.thumbnail(IMPORT_SIZE, Image.Resampling.LANCZOS)
    image.info.clear()
    return image


def read_layers(payload: dict) -> dict[str, Image.Image]:
    try:
        encoded = payload["layers"]
        images = {}
        for layer in LAYERS:
            # Exports from the original editor did not include an independent tick layer.
            if layer.key == "ticks" and layer.key not in encoded:
                continue
            raw = base64.b64decode(encoded[layer.key], validate=True)
            with Image.open(io.BytesIO(raw), formats=("PNG",)) as image:
                if layer.key in ("background", "ticks", "numbers", "letters") and image.size != layer.size:
                    raise ValueError(f"{layer.label}: se esperaban {layer.size[0]} × {layer.size[1]} px.")
                if image.width > CANVAS[0] or image.height > CANVAS[1]:
                    raise ValueError(f"{layer.label}: el recurso supera el lienzo de 410 × 502 px.")
                images[layer.key] = image.convert("RGBA")
            images[layer.key].info.clear()
    except (KeyError, TypeError, binascii.Error, OSError, Image.DecompressionBombError) as error:
        raise ValueError("Faltan capas PNG válidas del editor.") from error
    return images


def fit_sprite(image: Image.Image, size: tuple[int, int], label: str) -> Image.Image:
    # Same centered pivot as the authoring sprite, even for odd dimensions.
    left = image.width // 2 - size[0] // 2
    top = image.height // 2 - size[1] // 2
    right, bottom = left + size[0], top + size[1]
    bounds = image.getchannel("A").getbbox()
    if bounds and not (left <= bounds[0] and top <= bounds[1]
                       and bounds[2] <= right and bounds[3] <= bottom):
        raise ValueError(
            f"{label}: hay arte fuera del recurso nativo de {size[0]} × {size[1]} px. "
            "Usa el perfil ancho, ajusta el arte o exporta las capas PNG."
        )
    return image.crop((left, top, right, bottom))


def project_archive(archive: zipfile.ZipFile, layers: dict[str, Image.Image], payload: dict) -> None:
    hidden = payload.get("hidden", [])
    profile = payload.get("geometry", "standard")
    if profile not in ("standard", "wide"):
        raise ValueError("Selecciona el perfil estándar o ancho.")
    wide = profile == "wide"
    geometry = face_geometry(native=True, wide_hands=wide)
    required = {hand.name for hand in geometry.hands} | {"center"}
    if not isinstance(hidden, list) or any(not isinstance(name, str) for name in hidden):
        raise ValueError("La lista de capas ocultas no es válida.")
    if required.intersection(hidden):
        raise ValueError("Activa el horario, minutero, segundero y la tapa del eje para exportar el FPRJ.")
    face_id, title = payload.get("faceId"), payload.get("title")
    if not isinstance(face_id, str) or not isinstance(title, str):
        raise ValueError("Indica un nombre y un ID para el proyecto.")

    background = Image.new("RGBA", CANVAS, BLACK)
    for name in ("background", "ticks", "numbers", "letters"):
        if name not in hidden and name in layers:
            background.alpha_composite(layers[name])
    background = quantize_rgba(background, 255)
    width, height = CANVAS
    for point in ((0, 0), (width - 1, 0), (0, height - 1), (width - 1, height - 1), CENTER):
        background.putpixel(point, BLACK)

    with tempfile.TemporaryDirectory(prefix="esfera-studio-") as temp:
        directory = Path(temp)
        images = directory / "images"
        images.mkdir()
        background.save(images / "background.png", optimize=True)
        sizes = dict(geometry.images)
        for layer in LAYERS:
            if layer.key in required:
                filename = f"{layer.key}.png"
                image = fit_sprite(layers[layer.key], sizes[filename], layer.label)
                quantize_rgba(image, 256).save(images / filename, optimize=True)
        project = write_project(directory, face_id, title=title, native=True, wide_hands=wide)
        write_previews(images, directory / "previews", native=True, wide_hands=wide)
        validate_project(project)
        validate_previews(directory, native=True, wide_hands=wide)
        for path in sorted(directory.rglob("*")):
            if path.is_file():
                archive.write(path, path.relative_to(directory).as_posix())


def export(payload: dict) -> bytes:
    if not isinstance(payload, dict):
        raise ValueError("La solicitud de exportación debe ser un objeto JSON.")
    mode = payload.get("mode")
    if mode not in ("png", "project"):
        raise ValueError("Selecciona PNG o FPRJ.")
    layers = read_layers(payload)
    data = io.BytesIO()
    with zipfile.ZipFile(data, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        if mode == "project":
            project_archive(archive, layers, payload)
        for name, image in layers.items():
            archive.writestr(f"capas/{name}.png", png_bytes(image))
    return data.getvalue()


class EditorServer(ThreadingHTTPServer):
    def __init__(self, port: int, dist: Path):
        super().__init__(("127.0.0.1", port), EditorHandler)
        self.dist = dist.resolve()
        self.host = f"127.0.0.1:{self.server_port}"


class EditorHandler(BaseHTTPRequestHandler):
    server: EditorServer

    def setup(self):
        super().setup()
        self.connection.settimeout(45)

    def respond(self, data: bytes, content_type: str, *, status: int = 200):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(data)

    def error(self, status: int, message: str):
        self.respond(json.dumps({"error": message}).encode(), "application/json", status=status)

    def from_local_editor(self) -> bool:
        return (self.headers.get("Host") == self.server.host
                and self.headers.get("Origin") in (None, f"http://{self.server.host}"))

    def do_GET(self):
        if not self.from_local_editor():
            return self.error(403, "Abre el editor desde la dirección local que indica Python.")
        url = urlsplit(self.path).path
        if url == "/api/editor":
            return self.respond(bootstrap(), "application/json")
        relative = "index.html" if url == "/" else url.lstrip("/")
        path = (self.server.dist / relative).resolve()
        if (relative != "index.html" and not relative.startswith("assets/")) or (
            not path.is_relative_to(self.server.dist) or not path.is_file()
        ):
            return self.error(404, "Archivo no encontrado.")
        mime = mimetypes.guess_type(path.name)[0] or "application/octet-stream"
        self.respond(path.read_bytes(), mime)

    def do_POST(self):
        if not self.from_local_editor():
            return self.error(403, "Abre el editor desde la dirección local que indica Python.")
        routes = {
            "/api/import": ("application/octet-stream", MAX_UPLOAD),
            "/api/export": ("application/json", 12 * 1024 * 1024),
        }
        if self.path not in routes:
            return self.error(404, "Operación no encontrada.")
        content_type, limit = routes[self.path]
        if self.headers.get_content_type() != content_type:
            return self.error(415, "El tipo de archivo de la solicitud no es válido.")
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            return self.error(400, "Tamaño de solicitud inválido.")
        if length <= 0 or length > limit:
            return self.error(413, f"La solicitud supera el límite de {limit // 1024 // 1024} MB o está vacía.")
        try:
            data = self.rfile.read(length)
            if self.path == "/api/import":
                return self.respond(png_bytes(prepare_import(data)), "image/png")
            result = export(json.loads(data))
        except json.JSONDecodeError:
            return self.error(422, "La exportación no contiene un JSON válido.")
        except ValueError as error:
            return self.error(422, str(error))
        self.respond(result, "application/zip")


def main():
    parser = argparse.ArgumentParser(description="Editor visual local para Redmi Watch 5 Lite")
    parser.add_argument("--dist", type=Path, default=Path("editor/dist"))
    parser.add_argument("--port", type=int, default=8765)
    args = parser.parse_args()
    if not (args.dist / "index.html").is_file():
        parser.error("Compila la interfaz con npm --prefix editor run build.")
    with EditorServer(args.port, args.dist) as server:
        print(f"Esfera Studio: http://{server.host}/", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
