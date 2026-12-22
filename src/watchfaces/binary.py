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
from .complications import Number, Selection, _anchor_for, _list_for_widget, layout_for
from .digital import is_digital_project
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


def inspect_layout(data: bytes, toolkit, *, native: bool = False, check_preview_size: bool = True,
                   complications: Selection = False, data_above_hands: bool = False,
                   wide_hands: bool = False):
    # Container parsing is delegated to the audited toolkit. Section 0/7 fields
    # below describe only the EasyFace 4.51 output of this specific project.
    desc = toolkit._parse_bin_descriptors(data)
    if desc.screen_count != 1 or desc.preview_dims != THUMBNAIL:
        raise ValueError("Se esperaba una pantalla activa con miniatura de 244 × 298")
    if check_preview_size and desc.preview_span[1] - desc.preview_span[0] > 65536:
        raise ValueError("La miniatura excede el máximo de referencia de 65 536 bytes")
    if any(not 0 <= span.start < span.end <= len(data) for span in desc.spans):
        raise ValueError("Bloque fuera de los límites del BIN")
    layout = layout_for(complications) if complications else None
    below, above = layout.ordered_widgets(data_above_hands) if layout else ([], [])
    lists = layout.lists_for(data_above_hands) if layout else ()
    extra = len(below) + len(above)
    list_count = len(lists)
    expected = [0] * (5 + extra) + [2] * 5 + [3] * list_count + [7] * (3 + extra)
    if [r.section_idx for r in desc.records] != expected:
        raise ValueError("El BIN no tiene la estructura emitida para esta esfera")
    layers = [record for record in desc.records if record.section_idx == 0]
    images = [record for record in desc.records if record.section_idx == 2]
    pointers = [record for record in desc.records if record.section_idx == 7]
    geometry = face_geometry(native, wide_hands)
    for rec, (name, size) in zip(images, geometry.images, strict=True):
        if struct.unpack_from("<HH", data, rec.doff + 4) != size:
            raise ValueError(f"Tamaño inesperado en el recurso compilado {name}")

    # The reference probe changed the pivots and observed the local and layer
    # coordinates below move by the expected amounts. See docs/toolchain-lock.md.
    hand_layout = geometry.hands
    hand_offset = len(below)
    for index, (hand, source) in enumerate(zip(hand_layout, ("0811", "1011", "1811"), strict=True)):
        image, pointer, layer = images[index + 1], pointers[hand_offset + index], layers[hand_offset + index + 1]
        if pointer.dsz != 32 or layer.dsz != 16:
            raise ValueError(f"Descriptor incompleto de {hand.name}")
        image_ref = struct.unpack_from("<I", data, pointer.doff + 8)[0]
        pivot = struct.unpack_from("<HH", data, pointer.doff + 20)
        layer_ref, x, y = struct.unpack_from("<IHH", data, layer.doff)
        if (data[pointer.doff:pointer.doff + 2] != bytes.fromhex(source)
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
        image_lists = [record for record in desc.records if record.section_idx == 3]
        list_index = {spec: idx for idx, spec in enumerate(lists)}
        scheduled = [
            (idx, widget) for idx, widget in enumerate(below)
        ] + [
            (len(hand_layout) + len(below) + idx, widget) for idx, widget in enumerate(above)
        ]
        for slot_index, widget in scheduled:
            pointer, layer = pointers[slot_index], layers[1 + slot_index]
            is_number = isinstance(widget, Number)
            image_list = image_lists[list_index[_list_for_widget(widget)]]
            position = _anchor_for(widget)
            if (pointer.dsz != (20 if is_number else 44) or layer.dsz != 16
                    or data[pointer.doff:pointer.doff + 2] != bytes.fromhex(widget.source.zfill(4))
                    or struct.unpack_from("<I", data, pointer.doff + 8)[0] != image_list.rid
                    or struct.unpack_from("<IHH", data, layer.doff) != (pointer.rid, *position)):
                raise ValueError(f"Fuente, lista o posición incorrecta del indicador {widget.source}")
            if is_number and data[pointer.doff + 2] != widget.count:
                raise ValueError(f"Cantidad de cifras incorrecta del indicador {widget.source}")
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
