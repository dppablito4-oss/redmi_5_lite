"""Loopback-only server for the visual editor and the existing FPRJ pipeline."""

import argparse
import base64
import binascii
from collections.abc import Iterator
from dataclasses import dataclass
from datetime import datetime
import io
import json
import mimetypes
import os
import re
import struct
import subprocess
import tempfile
import threading
import zipfile
from functools import lru_cache
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

from PIL import Image, ImageOps, UnidentifiedImageError

from . import exchange
from .asset_pack import import_pack
from .assets import BLACK, CANVAS, CENTER, NATIVE_GEOMETRY, WIDE_GEOMETRY, face_geometry, quantize_rgba
from .binary import TOOLKIT_SHA256, load_toolkit
from .build import check_compiler_tools, sha256
from .complications import (
    Selection, layout_for, module_catalog, read_modules,
    DIGIT_SIZE,
    MONTH_LABELS,
    MONTH_PREVIEW_INDEX,
    MONTH_SIZE,
    NUMBERS,
    PANEL_LABELS,
    PANELS,
    WEEKDAY_LABELS,
    WEEKDAY_POSITION,
    WEEKDAY_PREVIEW_INDEX,
    WEEKDAY_SIZE,
)
from .digital import CLOCK_DIGITS, DigitalGeometry, validate_aod_dates, write_digital_project
from .editor_assets import LAYERS, example_images
from .editor_workspace import (
    MAX_PROJECT_SAVE,
    RevisionConflict,
    list_workspace,
    read_saved_project,
    save_workspace,
    valid_project_id,
    write_saved_project,
)
from .native import build_native, select_thumbnail_colors
from .preview import write_previews
from .progress import ProgressWidget, progress_catalog, read_progress
from .project import project_xml, write_project
from .validate import validate_previews, validate_project

MAX_UPLOAD = 32 * 1024 * 1024
MAX_PIXELS = 64_000_000
IMPORT_SIZE = (2048, 2048)
FORMATS = ("PNG", "JPEG", "WEBP")
_COMPILE_LOCK = threading.Lock()


@dataclass(frozen=True)
class CompilerConfig:
    compiler_dir: Path = Path("external/easyface-4.51")
    toolkit_dir: Path = Path("external/xiaomi-watchface-toolkit")
    builds_dir: Path = Path("out/editor-builds")
    wine: Path | None = None
    wine_launcher: Path | None = None


def compiler_status(config: CompilerConfig) -> dict[str, object]:
    try:
        check_compiler_tools(config.compiler_dir, config.wine, config.wine_launcher)
        if not __debug__:
            raise ValueError("El toolkit necesita las aserciones de Python activadas")
        fixer = config.toolkit_dir / "xiaomi_bin_fixer.py"
        if not fixer.is_file():
            raise FileNotFoundError(f"Falta {fixer}")
        if sha256(fixer) != TOOLKIT_SHA256:
            raise ValueError("SHA-256 inesperado para xiaomi_bin_fixer.py")
    except (FileNotFoundError, ValueError, OSError) as error:
        return {"available": False, "reason": str(error)}
    return {"available": True}


def png_bytes(image: Image.Image) -> bytes:
    data = io.BytesIO()
    image.save(data, format="PNG", optimize=True)
    return data.getvalue()


@lru_cache(maxsize=1)
def _bootstrap_data() -> dict:
    images = example_images()
    return {
        "canvas": CANVAS,
        "center": CENTER,
        "maxUpload": MAX_UPLOAD,
        "maxProjectBytes": MAX_PROJECT_SAVE,
        "geometries": {
            name: {filename.removesuffix(".png"): size for filename, size in geometry.images}
            for name, geometry in (("standard", NATIVE_GEOMETRY), ("wide", WIDE_GEOMETRY))
        },
        "complications": {
            "modules": module_catalog(),
            "digitSize": DIGIT_SIZE,
            "weekdaySize": WEEKDAY_SIZE,
            "weekdayPosition": WEEKDAY_POSITION,
            "weekdayPreview": WEEKDAY_LABELS[WEEKDAY_PREVIEW_INDEX],
            "weekdays": list(WEEKDAY_LABELS),
            "monthSize": MONTH_SIZE,
            "monthPreview": MONTH_LABELS[MONTH_PREVIEW_INDEX],
            "months": list(MONTH_LABELS),
            "panels": [list(rect) for rect in PANELS],
            "labels": [{"text": text, "x": x, "y": y} for text, x, y in PANEL_LABELS],
            "numbers": [
                {"name": number.name, "position": list(number.position), "count": number.count,
                 "preview": number.preview}
                for number in NUMBERS
            ],
        },
        "progress": {
            "sources": progress_catalog(),
        },
        "layers": [
            {"id": layer.key, "label": layer.label, "size": layer.size, "origin": layer.origin,
             "png": base64.b64encode(png_bytes(images[layer.key])).decode("ascii")}
            for layer in LAYERS
        ],
    }


def bootstrap(compiler: CompilerConfig | None = None) -> bytes:
    return json.dumps({
        **_bootstrap_data(),
        "compiler": compiler_status(compiler or CompilerConfig()),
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


def _iter_layers(payload: dict, *, separate_texts: bool = False) -> Iterator[tuple[str, Image.Image]]:
    try:
        encoded = payload["layers"]
        if not isinstance(encoded, dict):
            raise ValueError("La lista de imágenes no es válida.")
        extra = [key for key in encoded if isinstance(key, str) and key.startswith("extra-")]
        limited = [key for key in extra if not (separate_texts and key.startswith("extra-letters-"))]
        if len(limited) > 32:
            raise ValueError("El proyecto supera las 32 capas adicionales.")
        for key in extra:
            if not re.fullmatch(r"extra-(letters|background|ticks|numbers)-[0-9a-f]{12}", key):
                raise ValueError("Identificador de capa decorativa inválido.")
            raw = base64.b64decode(encoded[key], validate=True)
            with Image.open(io.BytesIO(raw), formats=("PNG",)) as image:
                if image.size != CANVAS:
                    raise ValueError("La decoración debe medir 410 × 502 px.")
                decoded = image.convert("RGBA")
            decoded.info.clear()
            yield key, decoded
        for layer in LAYERS:
            # Flattened native exports and older projects can omit decorative layers.
            if layer.key in ("ticks", "numbers", "letters") and layer.key not in encoded:
                continue
            raw = base64.b64decode(encoded[layer.key], validate=True)
            with Image.open(io.BytesIO(raw), formats=("PNG",)) as image:
                if layer.key in ("background", "ticks", "numbers", "letters") and image.size != layer.size:
                    raise ValueError(f"{layer.label}: se esperaban {layer.size[0]} × {layer.size[1]} px.")
                if image.width > CANVAS[0] or image.height > CANVAS[1]:
                    raise ValueError(f"{layer.label}: el recurso supera el lienzo de 410 × 502 px.")
                decoded = image.convert("RGBA")
            decoded.info.clear()
            yield layer.key, decoded
    except (KeyError, TypeError, binascii.Error, OSError, Image.DecompressionBombError) as error:
        raise ValueError("Faltan capas PNG válidas del editor.") from error


def read_layers(payload: dict) -> dict[str, Image.Image]:
    return dict(_iter_layers(payload))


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


def _stretch_alpha_peak(image: Image.Image) -> Image.Image:
    """Scale quantized anti-aliased peak alpha up to 255 while keeping fully transparent pixels at 0."""
    alpha = image.getchannel("A")
    _, max_a = alpha.getextrema()
    if 0 < max_a < 255:
        scale = 255 / max_a
        image.putalpha(alpha.point([0 if v == 0 else min(255, round(v * scale)) for v in range(256)]))
    return image


def selection_for(payload: dict) -> Selection:
    enabled = payload.get("complications", False)
    if not isinstance(enabled, bool):
        raise ValueError("Las opciones de indicadores no son válidas.")
    if "dataModules" not in payload:
        return enabled
    default_above = payload.get("dataAboveHands", False)
    if not isinstance(default_above, bool):
        raise ValueError("Las opciones de indicadores no son válidas.")
    selected = read_modules(
        payload["dataModules"],
        preview=payload.get("mode") == "png",
        default_above=default_above,
    )
    if (selected and "826" in layout_for(selected).sources and payload.get("mode") != "png"
            and payload.get("experimentalStress") is not True):
        raise ValueError("El estrés requiere confirmar el formato experimental de EasyFace.")
    if "complications" in payload and enabled != bool(selected):
        raise ValueError("La selección de indicadores es incoherente.")
    return selected


def read_glyphs(payload: dict, selection: Selection = True, *, default_above: bool = False) -> dict[str, Image.Image]:
    encoded = payload.get("glyphs")
    if not isinstance(encoded, dict):
        raise ValueError("Faltan los glifos PNG de fecha, pasos y calorías.")
    expected = [
        (name, size)
        for size, names in layout_for(selection).lists_for(default_above)
        for name in dict.fromkeys(names)
    ]
    opacity = payload.get("glyphOpacity", {})
    valid_keys = {name.rsplit("-", 1)[0] for name, _ in expected}
    if (not isinstance(opacity, dict) or set(opacity) - valid_keys
            or any(type(value) is not int or not 10 <= value <= 100 for value in opacity.values())):
        raise ValueError("La opacidad de los glifos no es válida.")
    glyphs: dict[str, Image.Image] = {}
    try:
        for name, size in expected:
            raw = base64.b64decode(encoded[name], validate=True)
            with Image.open(io.BytesIO(raw), formats=("PNG",)) as image:
                if image.size != size:
                    raise ValueError(f"{name}: se esperaban {size[0]} × {size[1]} px.")
                rgba = image.convert("RGBA")
            rgba.info.clear()
            quantized = quantize_rgba(rgba, 32)
            min_a, max_a = quantized.getchannel("A").getextrema()
            if min_a != 0 or max_a == 0:
                raise ValueError(f"{name}: el glifo debe tener fondo transparente.")
            # FASTOCTREE can round anti-aliased glyph peak alpha to ~246-247; stretch it to 255 for validate_assets.
            image = _stretch_alpha_peak(quantized)
            strength = opacity.get(name.rsplit("-", 1)[0], 100)
            if strength != 100:
                image.putalpha(image.getchannel("A").point([round(value * strength / 100) for value in range(256)]))
            glyphs[name] = image
    except (KeyError, TypeError, binascii.Error, OSError, Image.DecompressionBombError) as error:
        raise ValueError("Faltan glifos PNG válidos para los indicadores.") from error
    return glyphs


def read_panels(payload: dict) -> Image.Image | None:
    encoded = payload.get("dataPanels")
    if not encoded:
        return None
    try:
        raw = base64.b64decode(encoded, validate=True)
        with Image.open(io.BytesIO(raw), formats=("PNG",)) as image:
            if image.size != CANVAS:
                raise ValueError(f"Recuadros de datos: se esperaban {CANVAS[0]} × {CANVAS[1]} px.")
            rgba = image.convert("RGBA")
    except (TypeError, binascii.Error, OSError, Image.DecompressionBombError) as error:
        raise ValueError("La capa PNG de recuadros de datos no es válida.") from error
    rgba.info.clear()
    return rgba


def _decode_png(encoded: str, size: tuple[int, int] | None, label: str) -> Image.Image:
    try:
        raw = base64.b64decode(encoded, validate=True)
        with Image.open(io.BytesIO(raw), formats=("PNG",)) as image:
            if size is not None and image.size != size:
                raise ValueError(f"{label}: se esperaban {size[0]} × {size[1]} px.")
            if image.width > CANVAS[0] or image.height > CANVAS[1]:
                raise ValueError(f"{label}: el recurso supera el lienzo de 410 × 502 px.")
            rgba = image.convert("RGBA")
    except (TypeError, binascii.Error, OSError, Image.DecompressionBombError) as error:
        raise ValueError(f"La imagen PNG de {label} no es válida.") from error
    rgba.info.clear()
    return rgba


def read_progress_payload(payload: dict) -> tuple[tuple[ProgressWidget, ...], dict[str, Image.Image], Image.Image | None]:
    raw_items = payload.get("progressWidgets")
    if not raw_items:
        return (), {}, None
    widgets = read_progress(raw_items)
    if (any(w.source == "0826" for w in widgets) and payload.get("mode") != "png"
            and payload.get("experimentalStress") is not True):
        raise ValueError("El estrés requiere confirmar el formato experimental de EasyFace.")
    encoded_imgs = payload.get("progressImages")
    if not isinstance(encoded_imgs, dict):
        raise ValueError("Faltan las imágenes PNG de barras o arcos.")
    images: dict[str, Image.Image] = {}
    for widget in widgets:
        img = _decode_png(encoded_imgs.get(widget.image_name), (widget.width, widget.height), widget.image_name)
        if img.getchannel("A").getextrema()[1] == 0:
            raise ValueError(f"{widget.image_name}: la imagen no contiene píxeles visibles.")
        images[widget.image_name] = quantize_rgba(img, 256)
    tracks = _decode_png(payload["progressTracks"], CANVAS, "pistas de progreso") if payload.get("progressTracks") else None
    return widgets, images, tracks


def read_aod_analog(payload: dict, wide: bool) -> dict[str, Image.Image] | None:
    raw_aod = payload.get("aod")
    if not raw_aod:
        return None
    if not isinstance(raw_aod, dict):
        raise ValueError("La configuración AOD no es válida.")
    geometry = face_geometry(native=True, wide_hands=wide)
    sizes = dict(geometry.images)
    bg = _decode_png(raw_aod.get("background"), CANVAS, "fondo AOD")
    background = Image.new("RGBA", CANVAS, BLACK)
    background.alpha_composite(bg)
    aod_images: dict[str, Image.Image] = {"background.png": quantize_rgba(background, 255)}
    for hand_key, label in (("hour", "Horario AOD"), ("minute", "Minutero AOD"), ("center", "Tapa AOD")):
        filename = f"{hand_key}.png"
        sprite = _decode_png(raw_aod.get(hand_key), None, label)
        fitted = fit_sprite(sprite, sizes[filename], label)
        aod_images[filename] = _stretch_alpha_peak(
            quantize_rgba(fitted, 255 if hand_key == "center" else 256)
        )
    return aod_images


def prepare_native_project(
    layers: dict[str, Image.Image], payload: dict
) -> tuple[str, str, bool, Selection, bool, tuple[ProgressWidget, ...], dict[str, Image.Image], dict[str, Image.Image] | None]:
    hidden = payload.get("hidden", [])
    profile = payload.get("geometry", "standard")
    if profile not in ("standard", "wide"):
        raise ValueError("Selecciona el perfil estándar o ancho.")
    wide = profile == "wide"
    complications = selection_for(payload)
    progress, progress_images, progress_tracks = read_progress_payload(payload)
    data_above_hands = payload.get("dataAboveHands", False)
    if not isinstance(data_above_hands, bool):
        raise ValueError("Las opciones de indicadores no son válidas.")
    if data_above_hands and not complications:
        raise ValueError("Los datos sobre las agujas requieren activar los indicadores.")
    geometry = face_geometry(native=True, wide_hands=wide)
    required = {hand.name for hand in geometry.hands} | {"center"}
    if not isinstance(hidden, list) or any(not isinstance(name, str) for name in hidden):
        raise ValueError("La lista de capas ocultas no es válida.")
    if required.intersection(hidden):
        raise ValueError("Activa el horario, minutero, segundero y la tapa del eje para exportar el FPRJ.")
    face_id, title = payload.get("faceId"), payload.get("title")
    if not isinstance(face_id, str) or not isinstance(title, str):
        raise ValueError("Indica un nombre y un ID para el proyecto.")
    project_xml(
        face_id, native=True, title=title,
        complications=complications, data_above_hands=data_above_hands,
        wide_hands=wide, progress=progress,
    )

    background = Image.new("RGBA", CANVAS, BLACK)
    decorations = [name for name in ("background", "ticks", "numbers", "letters") if name in layers]
    decorations.extend(key for key in layers if key.startswith("extra-"))
    order = payload.get("decorationOrder", decorations)
    if not isinstance(order, list) or not all(isinstance(key, str) for key in order) or sorted(order) != sorted(decorations):
        raise ValueError("Orden de capas decorativas inválido.")
    for name in order:
        if name not in hidden:
            background.alpha_composite(layers[name])
    glyphs: dict[str, Image.Image] = {}
    if complications:
        panels = read_panels(payload)
        if panels is not None:
            background.alpha_composite(panels)
        glyphs = read_glyphs(payload, complications, default_above=data_above_hands)
    if progress_tracks is not None:
        background.alpha_composite(progress_tracks)
    background = quantize_rgba(background, 255)

    native_images: dict[str, Image.Image] = {"background.png": background}
    sizes = dict(geometry.images)
    for layer in LAYERS:
        if layer.key in required:
            filename = f"{layer.key}.png"
            image = fit_sprite(layers[layer.key], sizes[filename], layer.label)
            native_images[filename] = _stretch_alpha_peak(
                quantize_rgba(image, 255 if layer.key == "center" else 256)
            )
    native_images.update(glyphs)
    native_images.update(progress_images)
    aod_images = read_aod_analog(payload, wide)
    return face_id, title, wide, complications, data_above_hands, progress, native_images, aod_images


def project_archive(archive: zipfile.ZipFile, layers: dict[str, Image.Image], payload: dict) -> None:
    face_id, title, wide, complications, data_above_hands, progress, native_images, aod_images = prepare_native_project(layers, payload)
    with tempfile.TemporaryDirectory(prefix="esfera-studio-") as temp:
        directory = Path(temp)
        images = directory / "images"
        images.mkdir()
        for filename, image in native_images.items():
            image.save(images / filename, optimize=True)
        project = write_project(
            directory, face_id, title=title, native=True, wide_hands=wide,
            complications=complications, data_above_hands=data_above_hands, progress=progress,
        )
        write_previews(
            images, directory / "previews", native=True, wide_hands=wide,
            complications=complications, data_above_hands=data_above_hands, progress=progress,
        )
        if aod_images is not None:
            aod_dir = directory / "AOD"
            (aod_dir / "images").mkdir(parents=True)
            for filename, image in aod_images.items():
                image.save(aod_dir / "images" / filename, optimize=True)
            write_project(
                aod_dir, face_id, title=title, native=True, wide_hands=wide,
                thumbnail_colors=64, include_second=False, filename="AOD.fprj",
            )
        validate_project(project)
        validate_previews(
            directory, native=True, wide_hands=wide,
            complications=complications, data_above_hands=data_above_hands, progress=progress,
        )
        for path in sorted(directory.rglob("*")):
            if path.is_file():
                archive.write(path, path.relative_to(directory).as_posix())


def choose_thumbnail_colors(
    source_dir: Path,
    toolkit_dir: Path,
    *,
    wide_hands: bool = False,
    complications: Selection = False,
    data_above_hands: bool = False,
    progress: tuple[ProgressWidget, ...] = (),
) -> int:
    """Pick the largest thumbnail palette size that fits EasyFace's 65,536-byte selector limit."""
    toolkit = load_toolkit(toolkit_dir)
    return select_thumbnail_colors(
        source_dir,
        toolkit,
        wide_hands=wide_hands,
        complications=complications,
        data_above_hands=data_above_hands,
        progress=progress,
    )


def compile_binary(
    layers: dict[str, Image.Image], payload: dict, compiler: CompilerConfig
) -> tuple[bytes, dict[str, str]]:
    face_id, title, wide, complications, data_above_hands, progress, native_images, aod_images = prepare_native_project(layers, payload)
    status = compiler_status(compiler)
    if not status["available"]:
        raise FileNotFoundError(str(status["reason"]))
    slug = re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-") or "esfera"
    compiler.builds_dir.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    with tempfile.TemporaryDirectory(prefix="esfera-studio-src-") as temp:
        source_dir = Path(temp) / "active"
        source_dir.mkdir()
        for filename, image in native_images.items():
            image.save(source_dir / filename, optimize=True)
        aod_dir: Path | None = None
        if aod_images is not None:
            aod_dir = Path(temp) / "aod"
            aod_dir.mkdir()
            for filename, image in aod_images.items():
                image.save(aod_dir / filename, optimize=True)
        thumb_colors = (
            choose_thumbnail_colors(
                source_dir, compiler.toolkit_dir,
                wide_hands=wide, complications=complications,
                data_above_hands=data_above_hands, progress=progress,
            )
            if (compiler.toolkit_dir / "xiaomi_bin_fixer.py").is_file()
            else 256
        )
        build_root = Path(tempfile.mkdtemp(prefix=f"{slug}-{face_id}-{stamp}-", dir=compiler.builds_dir))
        with _COMPILE_LOCK:
            bin_path = build_native(
                compiler.compiler_dir,
                compiler.toolkit_dir,
                build_root / "build",
                face_id,
                compiler.wine,
                compiler.wine_launcher,
                source_images=source_dir,
                title=title,
                thumbnail_colors=thumb_colors,
                wide_hands=wide,
                complications=complications,
                data_above_hands=data_above_hands,
                progress=progress,
                aod_images=aod_dir,
            )
    bin_bytes = bin_path.read_bytes()
    return bin_bytes, {
        "X-Watchface-Status": "VALIDATION_OK",
        "X-Watchface-Sha256": sha256(bin_path),
        "X-Watchface-Id": face_id,
        "X-Watchface-Thumb-Colors": str(thumb_colors),
    }


def export(payload: dict) -> bytes:
    if not isinstance(payload, dict):
        raise ValueError("La solicitud de exportación debe ser un objeto JSON.")
    mode = payload.get("mode")
    if mode not in ("png", "project"):
        raise ValueError("Selecciona PNG o FPRJ.")
    data = io.BytesIO()
    with zipfile.ZipFile(data, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        if mode == "project":
            layers = read_layers(payload)
            project_archive(archive, layers, payload)
            sources = layers.items()
        else:
            sources = _iter_layers(payload, separate_texts=True)
        for name, image in sources:
            archive.writestr(f"capas/{name}.png", png_bytes(image))
        if mode == "png" and (complications := selection_for(payload)):
            panels = read_panels(payload)
            if panels is not None:
                archive.writestr("capas/data-panels.png", png_bytes(panels))
            for name, glyph in read_glyphs(payload, complications, default_above=payload.get("dataAboveHands", False)).items():
                archive.writestr(f"capas/glyphs/{name}", png_bytes(glyph))
        if mode == "png":
            _, progress_images, progress_tracks = read_progress_payload(payload)
            if progress_tracks is not None:
                archive.writestr("capas/progress-tracks.png", png_bytes(progress_tracks))
            for name, img in progress_images.items():
                archive.writestr(f"capas/{name}", png_bytes(img))
    return data.getvalue()


def export_artifact(
    payload: dict, compiler: CompilerConfig | None = None
) -> tuple[bytes, str, dict[str, str]]:
    if not isinstance(payload, dict):
        raise ValueError("La solicitud de exportación debe ser un objeto JSON.")
    mode = payload.get("mode")
    if mode not in ("bin", "project", "png"):
        raise ValueError("Selecciona BIN, FPRJ o PNG.")
    if payload.get("faceType") == "digital":
        return export_digital_artifact(payload, compiler or CompilerConfig())
    if mode == "bin":
        data, headers = compile_binary(read_layers(payload), payload, compiler or CompilerConfig())
        return data, "application/octet-stream", headers
    return export(payload), "application/zip", {}


def export_digital_artifact(payload: dict, compiler: CompilerConfig) -> tuple[bytes, str, dict[str, str]]:
    def read_image(encoded: str, size: tuple[int, int], name: str) -> Image.Image:
        try:
            decoded = base64.b64decode(encoded, validate=True)
            with Image.open(io.BytesIO(decoded), formats=("PNG",)) as image:
                if image.size != size:
                    raise ValueError(f"{name}: se esperaban {size[0]} × {size[1]} px.")
                return image.convert("RGBA")
        except (TypeError, binascii.Error, OSError, Image.DecompressionBombError) as error:
            raise ValueError(f"El recurso PNG {name} no es válido.") from error

    mode = payload["mode"]
    requested = payload.get("clock")
    if not isinstance(requested, dict):
        raise ValueError("Faltan los ajustes de la hora digital.")
    geometry = DigitalGeometry(*(requested.get(key) for key in ("x", "y", "width", "height")))
    if mode != "png" and payload.get("clockVisible") is not True:
        raise ValueError("Activa la capa Hora digital para exportar este perfil.")
    assets = payload.get("clockGlyphs")
    if not isinstance(assets, dict):
        raise ValueError("Faltan los glifos de la hora digital.")
    images = {name: read_image(assets.get(name), size, name) for name, size in geometry.glyph_sizes().items()}
    if mode != "png":
        # EasyFace shares one palette across all the digits of each list.
        for names in (*CLOCK_DIGITS, ("colon.png",)):
            width, height = images[names[0]].size
            strip = Image.new("RGBA", (width * len(names), height))
            for index, name in enumerate(names):
                strip.paste(images[name], (width * index, 0))
            if strip.getcolors(256) is None:
                indexed = quantize_rgba(strip, 255)
                transparent = strip.getchannel("A").point([255] + [0] * 255)
                indexed.paste((0, 0, 0, 0), mask=transparent)
                for index, name in enumerate(names):
                    images[name] = indexed.crop((width * index, 0, width * (index + 1), height))
    background = Image.new("RGBA", CANVAS, BLACK)
    background.alpha_composite(read_image(payload.get("background"), CANVAS, "background.png"))
    complications = selection_for(payload)
    if complications:
        panels = read_panels(payload)
        if panels is not None:
            if mode == "png":
                images["data-panels.png"] = panels
            else:
                background.alpha_composite(panels)
        images.update(read_glyphs(payload, complications))
    progress, progress_images, progress_tracks = read_progress_payload(payload)
    if progress_tracks is not None:
        if mode == "png":
            images["progress-tracks.png"] = progress_tracks
        else:
            background.alpha_composite(progress_tracks)
    images.update(progress_images)
    images["background.png"] = background
    if mode == "png":
        data = io.BytesIO()
        with zipfile.ZipFile(data, "w", compression=zipfile.ZIP_DEFLATED) as archive:
            for name, image in images.items():
                archive.writestr(f"capas/{name}", png_bytes(image))
        return data.getvalue(), "application/zip", {}
    face_id, title = payload.get("faceId"), payload.get("title")
    with tempfile.TemporaryDirectory(prefix="esfera-digital-src-") as temp:
        directory = Path(temp)
        (directory / "images").mkdir()
        for name, image in images.items():
            image.save(directory / "images" / name)
        project = write_digital_project(directory, face_id, title, geometry, complications, progress)
        raw_aod = payload.get("aod")
        if raw_aod:
            if not isinstance(raw_aod, dict):
                raise ValueError("La configuración AOD digital no es válida.")
            aod_req = raw_aod.get("clock") or requested
            aod_geom = DigitalGeometry(*(aod_req.get(key) for key in ("x", "y", "width", "height")))
            aod_glyphs = raw_aod.get("clockGlyphs") or assets
            aod_imgs = {name: read_image(aod_glyphs.get(name), size, f"AOD {name}") for name, size in aod_geom.glyph_sizes().items()}
            aod_bg = Image.new("RGBA", CANVAS, BLACK)
            aod_bg.alpha_composite(read_image(raw_aod.get("background"), CANVAS, "AOD background.png"))
            aod_dates = selection_for(raw_aod)
            validate_aod_dates(aod_dates)
            if aod_dates:
                panels = read_panels(raw_aod)
                if panels is not None:
                    aod_bg.alpha_composite(panels)
                aod_imgs.update(read_glyphs(raw_aod, aod_dates))
            aod_imgs["background.png"] = aod_bg
            aod_dir = directory / "AOD"
            (aod_dir / "images").mkdir(parents=True)
            for name, image in aod_imgs.items():
                image.save(aod_dir / "images" / name)
            write_digital_project(aod_dir, face_id, title, aod_geom, aod_dates, filename="AOD.fprj", is_aod=True)
        if mode == "project":
            data = io.BytesIO()
            with zipfile.ZipFile(data, "w", compression=zipfile.ZIP_DEFLATED) as archive:
                for path in sorted(directory.rglob("*")):
                    if path.is_file():
                        archive.write(path, path.relative_to(directory))
            return data.getvalue(), "application/zip", {}
        status = compiler_status(compiler)
        if not status["available"]:
            raise FileNotFoundError(str(status["reason"]))
        compiler.builds_dir.mkdir(parents=True, exist_ok=True)
        build_root = Path(tempfile.mkdtemp(prefix=f"digital-{face_id}-", dir=compiler.builds_dir))
        with _COMPILE_LOCK:
            path = build_native(compiler.compiler_dir, compiler.toolkit_dir, build_root / "build",
                                face_id, compiler.wine, compiler.wine_launcher, digital_project=project)
        return path.read_bytes(), "application/octet-stream", {
            "X-Watchface-Status": "VALIDATION_OK",
            "X-Watchface-Sha256": sha256(path),
            "X-Watchface-Id": face_id,
        }


class EditorServer(ThreadingHTTPServer):
    allow_reuse_address = os.name != "nt"
    daemon_threads = True
    block_on_close = False

    def __init__(
        self,
        port: int,
        dist: Path,
        compiler: CompilerConfig | None = None,
        projects_dir: Path | None = None,
    ):
        super().__init__(("127.0.0.1", port), EditorHandler)
        self.dist = dist.resolve()
        self.host = f"127.0.0.1:{self.server_port}"
        self.compiler = compiler or CompilerConfig()
        self.projects_dir = (projects_dir or Path("out/editor-projects")).resolve()


class EditorHandler(BaseHTTPRequestHandler):
    server: EditorServer

    def setup(self):
        super().setup()
        self.connection.settimeout(150)
        self._body_read = False

    def respond(
        self,
        data: bytes,
        content_type: str,
        *,
        status: int = 200,
        headers: dict[str, str] | None = None,
    ):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        for key, value in (headers or {}).items():
            self.send_header(key, value)
        self.end_headers()
        self.wfile.write(data)

    def error(self, status: int, message: str):
        if self.command == "POST" and not getattr(self, "_body_read", False):
            try:
                length = int(self.headers.get("Content-Length", "0"))
                if 0 < length <= 65536:
                    self.rfile.read(length)
            except (ValueError, OSError):
                pass
            self._body_read = True
        self.respond(json.dumps({"error": message}).encode(), "application/json", status=status)

    def from_local_editor(self) -> bool:
        return (self.headers.get("Host") == self.server.host
                and self.headers.get("Origin") in (None, f"http://{self.server.host}")
                and self.headers.get("Sec-Fetch-Site") in (None, "same-origin", "none"))

    def do_GET(self):
        if not self.from_local_editor():
            return self.error(403, "Abre el editor desde la dirección local que indica Python.")
        url = urlsplit(self.path).path
        if url == "/api/editor":
            return self.respond(bootstrap(self.server.compiler), "application/json")
        if url == "/api/projects":
            try:
                listing, revision = list_workspace(self.server.projects_dir)
            except OSError:
                return self.error(500, "No se pudo leer el espacio de trabajo local.")
            return self.respond(json.dumps(listing).encode("utf-8"), "application/json",
                                headers={"ETag": revision})
        if url.startswith("/api/projects/"):
            project_id = url.removeprefix("/api/projects/")
            try:
                data, revision = read_saved_project(self.server.projects_dir, project_id)
            except ValueError as error:
                return self.error(400, str(error))
            except FileNotFoundError as error:
                return self.error(404, str(error))
            except OSError:
                return self.error(500, "No se pudo leer el proyecto local.")
            return self.respond(data, "application/json", headers={"ETag": revision})
        relative = "index.html" if url == "/" else url.lstrip("/")
        path = (self.server.dist / relative).resolve()
        if (relative != "index.html" and not relative.startswith("assets/")) or (
            not path.is_relative_to(self.server.dist) or not path.is_file()
        ):
            return self.error(404, "Archivo no encontrado.")
        mime = mimetypes.guess_type(path.name)[0] or "application/octet-stream"
        self.respond(path.read_bytes(), mime)

    def _read_body(self, content_type: str, limit: int) -> bytes | None:
        if self.headers.get_content_type() != content_type:
            self.error(415, "El tipo de archivo de la solicitud no es válido.")
            return None
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            self.error(400, "Tamaño de solicitud inválido.")
            return None
        if length <= 0 or length > limit:
            limit_label = f"{limit // (1024 * 1024)} MiB" if limit >= 1024 * 1024 else f"{limit // 1024} KiB"
            self.error(413, f"La solicitud supera el límite de {limit_label} o está vacía.")
            return None
        self._body_read = True
        return self.rfile.read(length)

    def do_POST(self):
        if not self.from_local_editor():
            return self.error(403, "Abre el editor desde la dirección local que indica Python.")
        url = urlsplit(self.path).path
        if url == "/api/projects/workspace":
            data = self._read_body("application/json", 256 * 1024)
            if data is None:
                return
            expected = self.headers.get("If-Match")
            if expected is None:
                return self.error(428, "Envía la revisión del espacio de trabajo antes de guardarlo.")
            try:
                result, revision = save_workspace(self.server.projects_dir, json.loads(data), expected)
            except (UnicodeError, json.JSONDecodeError):
                return self.error(422, "El índice no contiene un JSON válido.")
            except RevisionConflict as error:
                return self.error(409, str(error))
            except ValueError as error:
                return self.error(422, str(error))
            except OSError:
                return self.error(500, "No se pudo guardar el espacio de trabajo local.")
            return self.respond(json.dumps(result).encode("utf-8"), "application/json",
                                headers={"ETag": revision})
        if url.startswith("/api/projects/"):
            project_id = url.removeprefix("/api/projects/")
            if not valid_project_id(project_id):
                return self.error(400, "ID de proyecto inválido.")
            data = self._read_body("application/json", MAX_PROJECT_SAVE)
            if data is None:
                return
            expected = self.headers.get("If-Match")
            create = self.headers.get("If-None-Match")
            if expected is None and create != "*":
                return self.error(428, "Envía la revisión del proyecto o indica que es nuevo.")
            if expected is not None and create is not None:
                return self.error(400, "Solo se admite una condición de guardado por proyecto.")
            try:
                result, revision = write_saved_project(self.server.projects_dir, project_id, data, expected)
            except RevisionConflict as error:
                return self.error(409, str(error))
            except ValueError as error:
                return self.error(422, str(error))
            except OSError:
                return self.error(500, "No se pudo guardar el proyecto local.")
            return self.respond(json.dumps(result).encode("utf-8"), "application/json",
                                headers={"ETag": revision})
        routes = {
            "/api/import-pack": ("application/octet-stream", MAX_UPLOAD),
            "/api/import": ("application/octet-stream", MAX_UPLOAD),
            "/api/export": ("application/json", MAX_PROJECT_SAVE),
        }
        if url not in routes:
            return self.error(404, "Operación no encontrada.")
        content_type, limit = routes[url]
        data = self._read_body(content_type, limit)
        if data is None:
            return
        try:
            if url == "/api/import-pack":
                bundle = exchange.read_bundle(data)
                pack = {"bundle": bundle} if bundle is not None else import_pack(data)
                return self.respond(json.dumps(pack).encode(), "application/json")
            if url == "/api/import":
                return self.respond(png_bytes(prepare_import(data)), "image/png")
            result, media_type, headers = export_artifact(json.loads(data), self.server.compiler)
        except (UnicodeError, json.JSONDecodeError):
            return self.error(422, "La exportación no contiene un JSON válido.")
        except FileNotFoundError as error:
            return self.error(503, str(error))
        except OSError:
            return self.error(500, "No se pudo completar la operación local.")
        except subprocess.TimeoutExpired:
            return self.error(504, "EasyFace excedió el tiempo límite de compilación.")
        except (ValueError, AssertionError, struct.error) as error:
            return self.error(422, str(error) or "El verificador rechazó la estructura del BIN.")
        self.respond(result, media_type, headers=headers)


def main():
    parser = argparse.ArgumentParser(description="Editor visual local para Redmi Watch 5 Lite")
    parser.add_argument("--dist", type=Path, default=Path("editor/dist"))
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--compiler-dir", type=Path, default=Path("external/easyface-4.51"))
    parser.add_argument("--toolkit", type=Path, default=Path("external/xiaomi-watchface-toolkit"))
    parser.add_argument("--builds-dir", type=Path, default=Path("out/editor-builds"))
    parser.add_argument("--projects-dir", type=Path, default=Path("out/editor-projects"))
    parser.add_argument("--wine", type=Path)
    parser.add_argument("--wine-launcher", type=Path)
    args = parser.parse_args()
    if not (args.dist / "index.html").is_file():
        parser.error("Compila la interfaz con npm --prefix editor run build.")
    compiler = CompilerConfig(
        compiler_dir=args.compiler_dir,
        toolkit_dir=args.toolkit,
        builds_dir=args.builds_dir,
        wine=args.wine,
        wine_launcher=args.wine_launcher,
    )
    with EditorServer(args.port, args.dist, compiler, args.projects_dir) as server:
        print(f"Esfera Studio: http://{server.host}/", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
