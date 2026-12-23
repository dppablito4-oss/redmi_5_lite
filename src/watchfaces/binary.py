import importlib.util
import json
from pathlib import Path
import shutil
import struct
import sys
from tempfile import TemporaryDirectory
from xml.etree import ElementTree as ET

from PIL import Image

from .assets import CENTER, LEGACY_GEOMETRY, THUMBNAIL, face_geometry, read_png
from .build import sha256
from .complications import Number, Selection, _anchor_for, _list_for_widget, layout_for, number_descriptor_fields
from .digital import is_digital_project
from .progress import ProgressWidget
from .project import TITLE
from .validate import validate_project

TOOLKIT_SHA256 = "38f8ffc2f9ea64f2b1decaba0ef99bd0b7b2cdf31f4153ecbd5ec5e86309441c"
IMAGE_LAYOUT = LEGACY_GEOMETRY.images
LEGACY_REFERENCE_OK = "LEGACY_REFERENCE_OK"
LEGACY_WARNING = (
    "Solo para referencia forense. No instalar: las agujas comprimidas reiniciaron el reloj "
    "en FW 5.2.153 y 5.2.154."
)
# Offsets 0x28 and 0x68 come from FORMAT_SPEC.md and Gadgetbridge XiaomiFWHelper.
ID_FIELD = slice(0x28, 0x68)
TITLE_FIELD = slice(0x68, 0x80)


def load_toolkit(directory: Path):
    if not __debug__:
        raise ValueError("El toolkit necesita las aserciones de Python activadas")
    path = directory / "xiaomi_bin_fixer.py"
    if sha256(path) != TOOLKIT_SHA256:
        raise ValueError("SHA-256 inesperado para xiaomi_bin_fixer.py")
    name = "_watchfaces_xiaomi_bin_fixer"
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


def _check_progress_descriptor(data: bytes, pointer, layer, image, widget: ProgressWidget) -> None:
    if pointer.dsz != 40 or layer.dsz != 16:
        raise ValueError(f"Descriptor incompleto de progreso {widget.xml_name}")
    image_ref = struct.unpack_from("<I", data, pointer.doff + 8)[0]
    pivot = struct.unpack_from("<HH", data, pointer.doff + 28)
    line_width = struct.unpack_from("<H", data, pointer.doff + 38)[0]
    layer_ref, x, y = struct.unpack_from("<IHH", data, layer.doff)
    if (data[pointer.doff:pointer.doff + 2] != bytes.fromhex(widget.source)
            or data[pointer.doff + 2:pointer.doff + 4] != widget.mode_flag
            or image_ref != image.rid
            or pivot != widget.rotate_pivot
            or line_width != widget.line_width
            or layer_ref != pointer.rid
            or (x, y) != (widget.x, widget.y)):
        raise ValueError(f"Descriptor incorrecto de progreso {widget.xml_name}")


def check_index_table(data: bytes, pointer, indexes: range, name: str) -> None:
    # The fixed part of Shape 31 is followed by a 32-bit index for each image.
    if pointer.dsz != 16 + 4 * len(indexes) or struct.unpack_from(
        f"<{len(indexes)}I", data, pointer.doff + 16,
    ) != tuple(indexes):
        raise ValueError(f"Tabla de imágenes incorrecta del indicador {name}")


def inspect_layout(data: bytes, toolkit, *, native: bool = False, check_preview_size: bool = True,
                   complications: Selection = False, data_above_hands: bool = False,
                   wide_hands: bool = False, progress: tuple[ProgressWidget, ...] = (),
                   aod: bool = False):
    # Container parsing is delegated to the audited toolkit. Section 0/7 fields
    # below describe only the EasyFace 4.51 output of this specific project.
    desc = toolkit._parse_bin_descriptors(data)
    expected_screens = 2 if aod else 1
    if desc.screen_count != expected_screens or desc.preview_dims != THUMBNAIL:
        raise ValueError(f"Se esperaba(n) {expected_screens} pantalla(s) con miniatura de 244 × 298")
    if check_preview_size and desc.preview_span[1] - desc.preview_span[0] > 65536:
        raise ValueError("La miniatura excede el máximo de referencia de 65 536 bytes")
    if any(not 0 <= span.start < span.end <= len(data) for span in desc.spans):
        raise ValueError("Bloque fuera de los límites del BIN")
    layout = layout_for(complications) if complications else None
    below_data, above_data = layout.ordered_widgets(data_above_hands) if layout else ([], [])
    below_prog = [w for w in progress if not w.above_hands]
    above_prog = [w for w in progress if w.above_hands]
    lists = layout.lists_for(data_above_hands) if layout else ()
    extra_dyn = len(below_data) + len(above_data) + len(below_prog) + len(above_prog)
    list_count = len(lists)
    geometry = face_geometry(native, wide_hands)

    s0_records = [r for r in desc.records if r.screen_idx == 0]
    expected_s0 = ([0] * (5 + extra_dyn) + [2] * (5 + len(progress))
                   + [3] * list_count + [7] * (3 + extra_dyn))
    if [r.section_idx for r in s0_records] != expected_s0:
        raise ValueError("El BIN no tiene la estructura emitida para esta esfera")
    layers = [r for r in s0_records if r.section_idx == 0]
    images = [r for r in s0_records if r.section_idx == 2]
    pointers = [r for r in s0_records if r.section_idx == 7]

    # Map section 2 images in exact XML emission order:
    # Background, below_prog..., Hour, Minute, Second, above_prog..., Center
    expected_images: list[tuple[str, tuple[int, int]]] = [geometry.images[0]]
    expected_images.extend((w.image_name, (w.width, w.height)) for w in below_prog)
    expected_images.extend(geometry.images[1:4])
    expected_images.extend((w.image_name, (w.width, w.height)) for w in above_prog)
    expected_images.append(geometry.images[4])
    for rec, (name, size) in zip(images, expected_images, strict=True):
        if struct.unpack_from("<HH", data, rec.doff + 4) != size:
            raise ValueError(f"Tamaño inesperado en el recurso compilado {name}")

    hand_layout = geometry.hands
    hand_sec2_start = 1 + len(below_prog)
    hand_offset = len(below_data) + len(below_prog)
    for index, (hand, src) in enumerate(zip(hand_layout, ("0811", "1011", "1811"), strict=True)):
        image = images[hand_sec2_start + index]
        pointer = pointers[hand_offset + index]
        layer = layers[hand_offset + index + 1]
        if pointer.dsz != 32 or layer.dsz != 16:
            raise ValueError(f"Descriptor incompleto de {hand.name}")
        image_ref = struct.unpack_from("<I", data, pointer.doff + 8)[0]
        pivot = struct.unpack_from("<HH", data, pointer.doff + 20)
        layer_ref, x, y = struct.unpack_from("<IHH", data, layer.doff)
        if (data[pointer.doff:pointer.doff + 2] != bytes.fromhex(src)
                or image_ref != image.rid or pivot != hand.pivot or layer_ref != pointer.rid
                or (x + pivot[0], y + pivot[1]) != CENTER):
            raise ValueError(f"Fuente, referencia o eje incorrecto de {hand.name}")

    cap = geometry.cap_size
    cap_position = (CENTER[0] - cap[0] // 2, CENTER[1] - cap[1] // 2)
    for layer, image, position in ((layers[0], images[0], (0, 0)),
                                   (layers[-1], images[-1], cap_position)):
        if layer.dsz != 16 or struct.unpack_from("<IHH", data, layer.doff) != (image.rid, *position):
            raise ValueError("Capa estática incorrecta")

    if layout:
        image_lists = [r for r in s0_records if r.section_idx == 3]
        list_index = {spec: idx for idx, spec in enumerate(lists)}
        scheduled = [
            (idx, widget) for idx, widget in enumerate(below_data)
        ] + [
            (len(below_data) + len(below_prog) + len(hand_layout) + idx, widget)
            for idx, widget in enumerate(above_data)
        ]
        for slot_index, widget in scheduled:
            pointer, layer = pointers[slot_index], layers[1 + slot_index]
            is_number = isinstance(widget, Number)
            image_list = image_lists[list_index[_list_for_widget(widget)]]
            position = _anchor_for(widget)
            if not is_number:
                check_index_table(data, pointer, widget.indexes, widget.name)
            if ((is_number and pointer.dsz != 20) or layer.dsz != 16
                    or data[pointer.doff:pointer.doff + 2] != bytes.fromhex(widget.source.zfill(4))
                    or struct.unpack_from("<I", data, pointer.doff + 8)[0] != image_list.rid
                    or struct.unpack_from("<IHH", data, layer.doff) != (pointer.rid, *position)):
                raise ValueError(f"Fuente, lista o posición incorrecta del indicador {widget.source}")
            if is_number and (data[pointer.doff + 2], data[pointer.doff + 3], data[pointer.doff + 13]) != (
                number_descriptor_fields(widget.count, widget.alignment, widget.blanking, widget.spacing)
            ):
                raise ValueError(f"Formato de cifras incorrecto del indicador {widget.source}")
            if is_number and struct.unpack_from("<H", data, pointer.doff + 14)[0] != widget.angle % 3600:
                raise ValueError(f"Ángulo incorrecto del indicador {widget.source}")

    for idx, widget in enumerate(below_prog):
        slot = len(below_data) + idx
        _check_progress_descriptor(data, pointers[slot], layers[1 + slot], images[1 + idx], widget)
    for idx, widget in enumerate(above_prog):
        slot = len(below_data) + len(below_prog) + len(hand_layout) + len(above_data) + idx
        img_slot = 1 + len(below_prog) + len(hand_layout) + idx
        _check_progress_descriptor(data, pointers[slot], layers[1 + slot], images[img_slot], widget)

    if aod:
        s1_records = [r for r in desc.records if r.screen_idx == 1]
        expected_s1 = [0] * 4 + [2] * 4 + [7] * 2
        if [r.section_idx for r in s1_records] != expected_s1:
            raise ValueError("La pantalla AOD no tiene la estructura esperada")
        aod_layers = [r for r in s1_records if r.section_idx == 0]
        aod_images = [r for r in s1_records if r.section_idx == 2]
        aod_pointers = [r for r in s1_records if r.section_idx == 7]
        aod_expected_imgs = [geometry.images[0], geometry.images[1], geometry.images[2], geometry.images[4]]
        for rec, (name, size) in zip(aod_images, aod_expected_imgs, strict=True):
            if struct.unpack_from("<HH", data, rec.doff + 4) != size:
                raise ValueError(f"Tamaño inesperado en AOD {name}")
        for index, (hand, src) in enumerate(zip(hand_layout[:2], ("0811", "1011"), strict=True)):
            image, pointer, layer = aod_images[index + 1], aod_pointers[index], aod_layers[index + 1]
            if pointer.dsz != 32 or layer.dsz != 16:
                raise ValueError(f"Descriptor AOD incompleto de {hand.name}")
            image_ref = struct.unpack_from("<I", data, pointer.doff + 8)[0]
            pivot = struct.unpack_from("<HH", data, pointer.doff + 20)
            layer_ref, x, y = struct.unpack_from("<IHH", data, layer.doff)
            if (data[pointer.doff:pointer.doff + 2] != bytes.fromhex(src)
                    or image_ref != image.rid or pivot != hand.pivot or layer_ref != pointer.rid
                    or (x + pivot[0], y + pivot[1]) != CENTER):
                raise ValueError(f"Fuente, referencia o eje incorrecto en AOD {hand.name}")
        for layer, image, position in ((aod_layers[0], aod_images[0], (0, 0)),
                                       (aod_layers[-1], aod_images[-1], cap_position)):
            if layer.dsz != 16 or struct.unpack_from("<IHH", data, layer.doff) != (image.rid, *position):
                raise ValueError("Capa estática AOD incorrecta")
    return desc


def verify_pixels(block: bytes, image: Image.Image, toolkit) -> None:
    width, height, decoded = toolkit.decode_4c18_block(block)
    expected = toolkit._rgba_to_argb8565le(image)
    if (width, height) != image.size or decoded != expected:
        raise ValueError("El recurso decodificado difiere del PNG de origen")


def verify_binary(path: Path, project: Path, toolkit) -> dict:
    face_id = validate_project(project)
    toolkit.verify_bin(path)
    data = path.read_bytes()
    if (data[ID_FIELD].split(b"\0", 1)[0] != face_id.encode()
            or data[TITLE_FIELD].split(b"\0", 1)[0] != TITLE.encode()):
        raise ValueError("El ID o el título que leerá Gadgetbridge no coincide con el FPRJ")
    desc = inspect_layout(data, toolkit)
    images = project.parent / "images"
    for record, (name, _) in zip(desc.records[5:10], IMAGE_LAYOUT, strict=True):
        verify_pixels(data[record.doff + 12:record.doff + record.dsz], read_png(images / name), toolkit)
    start, end = desc.preview_span
    verify_pixels(data[start + 12:end], read_png(images / "thumbnail.png"), toolkit)
    return {
        "status": LEGACY_REFERENCE_OK,
        "profile": "Redmi Watch 5 Lite / 3652 (flujo heredado con agujas comprimidas)",
        "id": face_id, "size": len(data), "sha256": sha256(path),
        "images_verified": 6, "compressed_hands_verified": 3,
        "legacy_compressed_hands": True,
        "warning": LEGACY_WARNING,
    }


def fix_binary(raw: Path, project: Path, toolkit_dir: Path, output: Path) -> Path:
    if is_digital_project(ET.parse(project).getroot()):
        raise ValueError("Usa el comando digital para compilar ese FPRJ.")
    face_id = validate_project(project)
    toolkit = load_toolkit(toolkit_dir)
    data = raw.read_bytes()
    original_desc = inspect_layout(data, toolkit)
    output.mkdir(parents=True, exist_ok=False)
    final = output / f"{project.stem}.bin"
    with TemporaryDirectory(dir=output) as tmp:
        work = Path(tmp)
        # The upstream collector only accepts Bitmap / BitmapList. Give it a
        # temporary XML resource list ordered as the verified SINGLE records.
        # This file is solely an input to the fixer and never goes to EasyFace.
        manifest = work / "resources.xml"
        root = ET.Element("FaceProject")
        screen = ET.SubElement(root, "Screen", Bitmap="thumbnail.png")
        for name, _ in IMAGE_LAYOUT:
            ET.SubElement(screen, "Widget", Bitmap=name)
        ET.ElementTree(root).write(manifest, encoding="utf-8")
        shutil.copytree(project.parent / "images", work / "images")
        # Same ID normalization as compile_and_fix in the pinned toolkit.
        normalized = work / "normalized.face"
        normalized.write_bytes(data[:ID_FIELD.start] + face_id.encode().ljust(ID_FIELD.stop - ID_FIELD.start, b"\0")
                               + data[ID_FIELD.stop:])
        candidate = work / final.name
        correction = toolkit.fix_watchface_bin(normalized, manifest, candidate)
        validation = verify_binary(candidate, project, toolkit)
        fixed = candidate.read_bytes()
        new_desc = inspect_layout(fixed, toolkit)
        for before, after in zip(original_desc.records, new_desc.records, strict=True):
            if before.rid != after.rid or before.flg != after.flg:
                raise ValueError("El corrector cambió un identificador o indicador de recurso")
            if before.section_idx in (0, 7):
                if data[before.doff:before.doff + before.dsz] != fixed[after.doff:after.doff + after.dsz]:
                    raise ValueError("El corrector cambió un descriptor de capa o de manecilla")
        validation.update(raw_sha256=sha256(raw), toolkit_sha256=TOOLKIT_SHA256, correction=correction)
        (output / "validation.json").write_text(
            json.dumps(validation, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
        )
        candidate.replace(final)
    return final
