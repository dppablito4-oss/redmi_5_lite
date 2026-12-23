"""FPRJ and preview for the experimental one-screen digital profile."""

from dataclasses import dataclass
from datetime import time
from pathlib import Path
from xml.etree import ElementTree as ET

from PIL import Image, ImageChops

from .assets import CANVAS, THUMBNAIL, read_png
from .complications import AOD_DATE_MODULES, BY_ID, Selection, layout_for, selection_from_xml, render_data, write_widgets
from .preview import PREVIEW_TIMES
from .progress import ProgressWidget, progress_from_xml, render_progress, write_progress_widgets
from .project import DEVICE_TYPE, shape

COLON_WIDTH = 24
THUMBNAIL_COLORS = 32
CLOCK_SOURCES = ("0811", "1011")
CLOCK_DIGITS = tuple(tuple(f"{part}-{i}.png" for i in range(10)) for part in ("hour", "minute"))


@dataclass(frozen=True)
class DigitalGeometry:
    x: int
    y: int
    width: int
    height: int

    def __post_init__(self):
        if not all(type(value) is int for value in (self.x, self.y, self.width, self.height)):
            raise ValueError("La posición y el tamaño de la hora digital deben ser enteros.")
        if not (24 <= self.width <= 64 and 40 <= self.height <= 132
                and 0 <= self.x <= CANVAS[0] - 4 * self.width - COLON_WIDTH
                and 0 <= self.y <= CANVAS[1] - self.height):
            raise ValueError("La hora digital no cabe en el perfil experimental de 410 × 502.")

    @property
    def minute_x(self) -> int:
        return self.x + 2 * self.width + COLON_WIDTH

    def glyph_sizes(self) -> dict[str, tuple[int, int]]:
        sizes = {name: (self.width, self.height) for names in CLOCK_DIGITS for name in names}
        sizes["colon.png"] = (COLON_WIDTH, self.height)
        return sizes


def is_digital_project(root: ET.Element) -> bool:
    return root.find("Screen/Widget[@Name='DigitalHours']") is not None


def digital_xml(face_id: str, title: str, geometry: DigitalGeometry, complications: Selection,
                progress: tuple[ProgressWidget, ...] = ()) -> ET.Element:
    if not isinstance(face_id, str) or len(face_id) != 9 or not face_id.isascii() or not face_id.isdecimal():
        raise ValueError("El ID de este proyecto debe tener nueve dígitos ASCII.")
    if not isinstance(title, str) or not 1 <= len(title) <= 23 or not title.isascii() or not title.isprintable():
        raise ValueError("El título nativo admite entre 1 y 23 caracteres ASCII imprimibles.")
    x, y, width, height = geometry.x, geometry.y, geometry.width, geometry.height
    root = ET.Element("FaceProject", DeviceType=DEVICE_TYPE, Id=face_id)
    screen = ET.SubElement(root, "Screen", Title=title, Bitmap="thumbnail.png")
    ET.SubElement(screen, "Widget", shape("30", "Background", (0, 0), CANVAS), Bitmap="background.png")
    for name, left, source, glyphs in zip(("DigitalHours", "DigitalMinutes"), (x, geometry.minute_x),
                                         CLOCK_SOURCES, CLOCK_DIGITS, strict=True):
        ET.SubElement(screen, "Widget", shape("32", name, (left, y), (width, height)),
                      Value_Src=source, Digits="2", Alignment="0", Spacing="0", Blanking="0",
                      BitmapList="|".join((*glyphs, glyphs[0])))
    ET.SubElement(screen, "Widget", shape("30", "DigitalColon", (x + 2 * width, y), (COLON_WIDTH, height)),
                  Bitmap="colon.png")
    if complications:
        write_widgets(screen, complications)
    if progress:
        write_progress_widgets(screen, progress)
    return root


def render_digital(images: Path, geometry: DigitalGeometry, at: time, complications: Selection,
                   progress: tuple[ProgressWidget, ...] = ()) -> Image.Image:
    image = read_png(images / "background.png")
    for number, left, digit_names in zip((at.hour, at.minute), (geometry.x, geometry.minute_x),
                                        CLOCK_DIGITS, strict=True):
        for i, digit in enumerate(f"{number:02d}"):
            image.alpha_composite(read_png(images / digit_names[int(digit)]), (left + i * geometry.width, geometry.y))
    image.alpha_composite(read_png(images / "colon.png"), (geometry.x + 2 * geometry.width, geometry.y))
    if complications:
        render_data(image, images, complications)
    if progress:
        render_progress(image, images, progress)
    return image


def digital_thumbnail(frame: Image.Image, colors: int = THUMBNAIL_COLORS) -> Image.Image:
    return frame.resize(THUMBNAIL, Image.Resampling.LANCZOS).convert("RGB").quantize(colors).convert("RGBA")


def write_digital_project(directory: Path, face_id: str, title: str, geometry: DigitalGeometry,
                          complications: Selection = False,
                          progress: tuple[ProgressWidget, ...] = (),
                          *, filename: str = "digital.fprj", is_aod: bool = False) -> Path:
    root = digital_xml(face_id, title, geometry, complications, progress)
    images = directory / "images"
    previews = directory / "previews"
    previews.mkdir(exist_ok=True)
    for at in PREVIEW_TIMES:
        render_digital(images, geometry, at, complications, progress).save(previews / f"{at:%H%M%S}.png")
    digital_thumbnail(render_digital(images, geometry, PREVIEW_TIMES[-1], complications, progress)).save(images / "thumbnail.png")
    path = directory / filename
    ET.indent(root)
    ET.ElementTree(root).write(path, encoding="utf-8", xml_declaration=True)
    validate_digital_project(path, root, previews=not is_aod, check_aod=not is_aod)
    return path


def validate_aod_dates(complications: Selection) -> None:
    names = {number.name for key in AOD_DATE_MODULES for number in BY_ID[key].numbers}
    if complications and any(number.name not in names for number in layout_for(complications).numbers):
        raise ValueError("La pantalla AOD digital admite la hora y las fuentes de calendario.")


def validate_digital_project(path: Path, root: ET.Element, *, previews: bool = False,
                             check_aod: bool = True) -> str:
    hours = root.find("Screen/Widget[@Name='DigitalHours']")
    if hours is None:
        raise ValueError("Falta el descriptor de horas digitales.")
    try:
        geometry = DigitalGeometry(*(int(hours.attrib[key]) for key in ("X", "Y", "Width", "Height")))
    except (KeyError, ValueError) as error:
        raise ValueError("Geometría de hora digital inválida.") from error
    title, face_id = root.find("Screen").get("Title"), root.get("Id", "")
    complications = selection_from_xml(root)
    progress = progress_from_xml(root)
    expected = digital_xml(face_id, title, geometry, complications, progress)
    if [(el.tag, el.attrib, len(el)) for el in root.iter()] != [
            (el.tag, el.attrib, len(el)) for el in expected.iter()]:
        raise ValueError("El FPRJ no coincide con el perfil digital experimental.")
    images = path.parent / "images"
    glyphs = geometry.glyph_sizes()
    if complications:
        glyphs.update((name, size) for size, names in layout_for(complications).lists_for(False) for name in names)
    for name, size in glyphs.items():
        image = read_png(images / name)
        alpha = image.getchannel("A").getextrema()
        if image.size != size or alpha[0] != 0 or alpha[1] == 0:
            raise ValueError(f"{name}: dimensiones o transparencia incorrectas.")
    for widget in progress:
        p_img = read_png(images / widget.image_name)
        if p_img.size != (widget.width, widget.height) or p_img.getchannel("A").getextrema()[1] == 0:
            raise ValueError(f"{widget.image_name}: dimensiones o transparencia incorrectas.")
    background = read_png(images / "background.png")
    thumbnail = read_png(images / "thumbnail.png")
    if (background.size != CANVAS or thumbnail.size != THUMBNAIL
            or background.getchannel("A").getextrema() != (255, 255)
            or thumbnail.getchannel("A").getextrema() != (255, 255) or thumbnail.getcolors(256) is None):
        raise ValueError("Fondo o miniatura incorrectos para el perfil digital.")
    if previews:
        for at in PREVIEW_TIMES:
            actual = read_png(path.parent / "previews" / f"{at:%H%M%S}.png")
            expected = render_digital(images, geometry, at, complications, progress)
            if actual.size != CANVAS or ImageChops.difference(actual, expected).getbbox(alpha_only=False):
                raise ValueError(f"La vista previa digital {at} difiere de los glifos del proyecto.")
    if check_aod:
        aod_path = path.parent / "AOD" / "AOD.fprj"
        if aod_path.is_file():
            aod_root = ET.parse(aod_path).getroot()
            if not is_digital_project(aod_root) or progress_from_xml(aod_root):
                raise ValueError("La pantalla AOD digital admite fondo, hora y calendario.")
            validate_aod_dates(selection_from_xml(aod_root))
            validate_digital_project(aod_path, aod_root, previews=False, check_aod=False)
    return face_id
