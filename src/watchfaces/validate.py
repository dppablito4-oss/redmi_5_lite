from math import hypot
from pathlib import Path
from xml.etree import ElementTree as ET

from PIL import Image, ImageChops

from .assets import CANVAS, CENTER, THUMBNAIL, face_geometry, read_png
from .complications import Selection, layout_for, data_over_hands, selection_from_xml
from .digital import is_digital_project, validate_digital_project
from .preview import PREVIEW_TIMES, render
from .progress import ProgressWidget, progress_from_xml
from .project import project_xml, uses_native_geometry, uses_wide_hands


def check_png(path: Path, size: tuple[int, int], transparent: bool = False) -> Image.Image:
    image = read_png(path)
    if image.size != size:
        raise ValueError(f"{path}: se esperaban dimensiones {size}, se obtuvo {image.size}")
    if image.getchannel("A").getextrema() != ((0, 255) if transparent else (255, 255)):
        raise ValueError(f"{path}: canal alfa incorrecto")
    return image


def validate_assets(directory: Path, *, native: bool = False, complications: Selection = False,
                    data_above_hands: bool = False, wide_hands: bool = False,
                    progress: tuple[ProgressWidget, ...] = (), include_second: bool = True) -> None:
    geometry = face_geometry(native, wide_hands)
    background = check_png(directory / "background.png", CANVAS)
    if native and background.getcolors(maxcolors=256) is None:
        raise ValueError("background.png: los recursos nativos admiten hasta 256 colores RGBA")
    center_path = directory / "center.png"
    center = read_png(center_path)
    if center.size != geometry.cap_size:
        raise ValueError(f"{center_path}: se esperaban dimensiones {geometry.cap_size}, se obtuvo {center.size}")
    if center.getchannel("A").getextrema()[1] != 255:
        raise ValueError(f"{center_path}: canal alfa incorrecto")
    if native and center.getcolors(maxcolors=256) is None:
        raise ValueError("center.png: los recursos nativos admiten hasta 256 colores RGBA")
    if complications:
        for size, names in layout_for(complications).lists_for(data_above_hands):
            for name in dict.fromkeys(names):
                image = read_png(directory / name)
                low, high = image.getchannel("A").getextrema()
                if image.size != size or low != 0 or high == 0:
                    raise ValueError(f"{name}: dimensiones o transparencia incorrectas.")
                if image.getcolors(maxcolors=256) is None:
                    raise ValueError(f"{name}: los recursos nativos admiten hasta 256 colores RGBA")
    for widget in progress:
        p_img = read_png(directory / widget.image_name)
        if p_img.size != (widget.width, widget.height):
            raise ValueError(f"{widget.image_name}: se esperaban dimensiones {(widget.width, widget.height)}, se obtuvo {p_img.size}")
        if p_img.getchannel("A").getextrema()[1] == 0:
            raise ValueError(f"{widget.image_name}: canal alfa incorrecto")
        if native and p_img.getcolors(maxcolors=256) is None:
            raise ValueError(f"{widget.image_name}: los recursos nativos admiten hasta 256 colores RGBA")
    max_radius = min(*CENTER, CANVAS[0] - CENTER[0], CANVAS[1] - CENTER[1])
    for hand in geometry.hands:
        if hand.name == "second" and not include_second:
            continue
        image = check_png(directory / hand.filename, hand.size, transparent=True)
        if native and image.getcolors(maxcolors=256) is None:
            raise ValueError(f"{hand.filename}: los recursos nativos admiten hasta 256 colores RGBA")
        alpha = image.getchannel("A")
        bbox = alpha.getbbox()
        left, top, right, bottom = bbox
        x, y = hand.pivot
        # El pivote es una coordenada lógica, no un elemento gráfico.
        if not (0 <= x < image.width and 0 <= y < image.height):
            raise ValueError(f"{hand.filename}: pivote fuera del lienzo")
        if hypot(max(x - left, right - x), max(y - top, bottom - y)) >= max_radius:
            farthest = max(
                (
                    hypot(px - x, py - y)
                    for py in range(top, bottom)
                    for px in range(left, right)
                    if alpha.getpixel((px, py)) > 16
                ),
                default=0.0,
            )
            if farthest >= max_radius:
                raise ValueError(f"{hand.filename}: posible recorte al girar")


def validate_previews(directory: Path, *, native: bool = False, complications: Selection = False,
                      data_above_hands: bool = False, wide_hands: bool = False,
                      progress: tuple[ProgressWidget, ...] = (), include_second: bool = True) -> None:
    images = directory / "images"
    validate_assets(images, native=native, complications=complications,
                    data_above_hands=data_above_hands, wide_hands=wide_hands,
                    progress=progress, include_second=include_second)
    for at in PREVIEW_TIMES:
        preview = check_png(directory / "previews" / f"{at:%H%M%S}.png", CANVAS)
        expected = render(images, at, native=native, complications=complications,
                          data_above_hands=data_above_hands, wide_hands=wide_hands,
                          progress=progress, include_second=include_second)
        if ImageChops.difference(preview, expected).getbbox(alpha_only=False):
            raise ValueError(f"Vista previa {at} no coincide con la composición")


def _validate_analog_screen(path: Path, root: ET.Element, *, include_second: bool = True) -> str:
    face_id = root.get("Id", "")
    native = uses_native_geometry(root)
    wide_hands = uses_wide_hands(root)
    complications = selection_from_xml(root)
    progress = progress_from_xml(root)
    title = root.find("Screen").get("Title") if native else None
    above = data_over_hands(root)
    expected = project_xml(face_id, native=native, title=title, complications=complications,
                           data_above_hands=above, wide_hands=wide_hands,
                           progress=progress, include_second=include_second)
    actual_elements = [(element.tag, element.attrib, len(element)) for element in root.iter()]
    expected_elements = [(element.tag, element.attrib, len(element)) for element in expected.iter()]
    if actual_elements != expected_elements:
        raise ValueError("El FPRJ no coincide con la esfera analógica de prueba")
    images = path.parent / "images"
    validate_assets(images, native=native, complications=complications,
                    data_above_hands=above, wide_hands=wide_hands,
                    progress=progress, include_second=include_second)
    thumbnail = check_png(images / "thumbnail.png", THUMBNAIL)
    if thumbnail.getcolors(maxcolors=256) is None:
        raise ValueError("EasyFace admite hasta 256 colores en la miniatura")
    return face_id


def validate_project(path: Path) -> str:
    if (path.parent / "AOD" / path.name).exists() and path.name != "AOD.fprj":
        raise ValueError("Usa AOD/AOD.fprj para la pantalla siempre encendida")
    root = ET.parse(path).getroot()
    if is_digital_project(root):
        return validate_digital_project(path, root)
    face_id = _validate_analog_screen(path, root, include_second=True)
    aod_path = path.parent / "AOD" / "AOD.fprj"
    if aod_path.is_file():
        aod_root = ET.parse(aod_path).getroot()
        if not uses_native_geometry(aod_root):
            raise ValueError("La pantalla AOD requiere geometría nativa")
        _validate_analog_screen(aod_path, aod_root, include_second=False)
    return face_id
