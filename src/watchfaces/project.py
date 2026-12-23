from pathlib import Path
from xml.etree import ElementTree as ET

from PIL import Image

from .assets import CANVAS, CENTER, THUMBNAIL, WIDE_HANDS, face_geometry
from .complications import Selection, write_widgets
from .preview import PREVIEW_TIMES, render
from .progress import ProgressWidget, write_progress_widgets

DEVICE_TYPE = "3652"
DEFAULT_ID = "745600203"
NATIVE_ID = "745600205"
TITLE = "Analog Smoke"
NATIVE_TITLE = "Analog Smoke Native"
PROJECT_NAME = "analog-smoke.fprj"
HAND_FIELDS = (
    ("HourHand_ImageName", "HourImage"),
    ("MinuteHand_Image", "MinuteImage"),
    ("SecondHand_Image", "SecondImage"),
)


def shape(shape_id: str, name: str, position: tuple[int, int], size: tuple[int, int]) -> dict[str, str]:
    x, y = position
    width, height = size
    return dict(Shape=shape_id, Name=name, X=str(x), Y=str(y), Width=str(width),
                Height=str(height), Alpha="255", Visible_Src="0")


def uses_native_geometry(root: ET.Element) -> bool:
    analog = root.find("Screen/Widget[@Shape='27']")
    return analog is not None and analog.get("HourImage_rotate_yc") == str(CENTER[1])


def uses_wide_hands(root: ET.Element) -> bool:
    analog = root.find("Screen/Widget[@Shape='27']")
    return uses_native_geometry(root) and analog.get("HourImage_rotate_xc") == str(WIDE_HANDS[0].pivot[0])


def project_xml(face_id: str, *, native: bool = False, title: str | None = None,
                complications: Selection = False, data_above_hands: bool = False,
                wide_hands: bool = False, progress: tuple[ProgressWidget, ...] = (),
                include_second: bool = True) -> ET.Element:
    geometry = face_geometry(native, wide_hands)
    if len(face_id) != 9 or not face_id.isascii() or not face_id.isdecimal():
        raise ValueError("El ID de este proyecto debe tener nueve dígitos ASCII")
    if title is None:
        title = NATIVE_TITLE if native else TITLE
    elif not native or not 1 <= len(title) <= 23 or not title.isascii() or not title.isprintable():
        raise ValueError("El título nativo admite entre 1 y 23 caracteres ASCII imprimibles")
    if (complications or progress or not include_second) and not native:
        raise ValueError("Los indicadores, arcos, barras y AOD requieren la geometría nativa")
    if data_above_hands and not complications:
        raise ValueError("Los datos sobre las agujas requieren indicadores")
    root = ET.Element("FaceProject", DeviceType=DEVICE_TYPE, Id=face_id)
    screen = ET.SubElement(root, "Screen", Title=title, Bitmap="thumbnail.png")
    ET.SubElement(screen, "Widget", shape("30", "Background", (0, 0), CANVAS),
                  Bitmap="background.png")
    if complications:
        write_widgets(screen, complications, phase="below", default_above=data_above_hands)
    if progress:
        write_progress_widgets(screen, progress, phase="below")
    # Mi Create places the handset axis at the center of the widget rectangle.
    analog = ET.SubElement(screen, "Widget", shape("27", "Analog", (0, 0), CANVAS),
                           HourHandCorrection_En="1", MinuteHandCorrection_En="1",
                           Background_ImageName="", BgImage_rotate_xc="0", BgImage_rotate_yc="0")
    for hand, (image_field, pivot_prefix) in zip(geometry.hands, HAND_FIELDS, strict=True):
        if hand.name == "second" and not include_second:
            analog.set(image_field, "")
            analog.set(f"{pivot_prefix}_rotate_xc", "0")
            analog.set(f"{pivot_prefix}_rotate_yc", "0")
        else:
            analog.set(image_field, hand.filename)
            analog.set(f"{pivot_prefix}_rotate_xc", str(hand.pivot[0]))
            analog.set(f"{pivot_prefix}_rotate_yc", str(hand.pivot[1]))
    if complications:
        write_widgets(screen, complications, phase="above", default_above=data_above_hands)
    if progress:
        write_progress_widgets(screen, progress, phase="above")
    cap = geometry.cap_size
    cap_position = (CENTER[0] - cap[0] // 2, CENTER[1] - cap[1] // 2)
    ET.SubElement(screen, "Widget", shape("30", "Center", cap_position, cap),
                  Bitmap="center.png")
    return root


def aod_analog_xml(face_id: str, title: str | None = None, *, wide_hands: bool = False) -> ET.Element:
    return project_xml(face_id, native=True, title=title, wide_hands=wide_hands, include_second=False)


def write_project(directory: Path, face_id: str = DEFAULT_ID, *, native: bool = False,
                  title: str | None = None, thumbnail_colors: int = 256, complications: Selection = False,
                  data_above_hands: bool = False, wide_hands: bool = False,
                  progress: tuple[ProgressWidget, ...] = (), include_second: bool = True,
                  filename: str = PROJECT_NAME) -> Path:
    if not 1 <= thumbnail_colors <= 256:
        raise ValueError("La miniatura admite entre 1 y 256 colores")
    root = project_xml(face_id, native=native, title=title, complications=complications,
                       data_above_hands=data_above_hands, wide_hands=wide_hands,
                       progress=progress, include_second=include_second)
    images = directory / "images"
    thumbnail = render(images, PREVIEW_TIMES[-1], native=native, complications=complications,
                       data_above_hands=data_above_hands, wide_hands=wide_hands,
                       progress=progress, include_second=include_second)
    thumbnail = thumbnail.resize(THUMBNAIL, Image.Resampling.LANCZOS)
    # EasyFace rejects thumbnails with more than 256 distinct colors.
    thumbnail.convert("RGB").quantize(colors=thumbnail_colors).convert("RGBA").save(images / "thumbnail.png")
    ET.indent(root)
    project = directory / filename
    ET.ElementTree(root).write(project, encoding="utf-8", xml_declaration=True)
    return project
