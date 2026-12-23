import json
from pathlib import Path
import shutil
import struct
from tempfile import TemporaryDirectory
from xml.etree import ElementTree as ET
import zlib

from PIL import Image

from .assets import THUMBNAIL, face_geometry, make_assets, read_png
from .binary import ID_FIELD, TITLE_FIELD, TOOLKIT_SHA256, _check_progress_descriptor, check_index_table, inspect_layout, load_toolkit, verify_pixels
from .build import check_compiler_tools, compile_face, sha256
from .complications import Selection, LISTS, layout_for, data_over_hands, number_angle, number_descriptor_fields, selection_from_xml
from .digital import CLOCK_SOURCES, THUMBNAIL_COLORS, digital_thumbnail, is_digital_project, validate_digital_project
from .preview import PREVIEW_TIMES, render, write_previews
from .progress import ProgressWidget, progress_from_xml
from .project import NATIVE_TITLE, project_xml, uses_wide_hands, write_project
from .validate import validate_previews, validate_project


INDEXED = b"\x10\x00\x00\x00"
COMPRESSED = b"\x28\x0c\x00\x00"
PALETTE_STRIPS = b"\x43\x08\x20\x00"
IMAGE_HEADER = struct.Struct("<4sHHI")


def palette_and_indices(image: Image.Image) -> tuple[bytes, bytes]:
    pixels = image.get_flattened_data()
    colors = dict.fromkeys(pixels)
    if len(colors) > 256:
        raise ValueError("Los recursos de paleta admiten hasta 256 colores RGBA")
    lookup = {pixel: i for i, pixel in enumerate(colors)}
    palette = bytes(channel for r, g, b, a in colors for channel in (b, g, r, a))
    return palette, bytes(lookup[pixel] for pixel in pixels)


def palette_image(size: tuple[int, int], palette: bytes, indices: bytes) -> Image.Image:
    width, height = size
    if (not 0 < len(palette) <= 1024 or len(palette) % 4 or len(indices) != width * height
            or not indices or max(indices) >= len(palette) // 4):
        raise ValueError("Paleta o índices fuera de los límites del recurso")
    image = Image.frombytes("P", size, indices)
    image.putpalette(palette, "BGRA")
    return image.convert("RGBA")


def encode_indexed(image: Image.Image) -> bytes:
    palette, indices = palette_and_indices(image)
    body = struct.pack("<III", len(indices), 0, len(palette) // 4) + palette + indices
    return IMAGE_HEADER.pack(INDEXED, *image.size, len(body)) + body


def decode_indexed(resource: bytes) -> Image.Image:
    kind, width, height, size = IMAGE_HEADER.unpack_from(resource)
    length, flags, colors = struct.unpack_from("<III", resource, IMAGE_HEADER.size)
    start = 24 + colors * 4
    if (kind != INDEXED or flags or size != len(resource) - IMAGE_HEADER.size
            or not 1 <= colors <= 256 or len(resource) - start != length):
        raise ValueError("Cabecera de imagen indexada incorrecta")
    return palette_image((width, height), resource[24:start], resource[start:])


def encode_palette_strips(image: Image.Image, toolkit) -> bytes:
    palette, indices = palette_and_indices(image)
    width, height = image.size
    strip_height = min(height, 128)
    filtered = [
        toolkit._png_filter_rows(indices[y * width:(y + strip_height) * width],
                                 width, min(strip_height, height - y), bpp=1)
        for y in range(0, height, strip_height)
    ]
    tree, strips = toolkit._encode_dyn_deflate_chunks(filtered, 10, 8, ensure_hdr_pad=True)
    position = 20 + len(palette) + 4 * len(strips) + len(tree)
    offsets = bytearray()
    for strip in strips:
        offsets.extend(struct.pack(">I", position))
        position += len(strip)
    body = (struct.pack("<II", len(indices), 0)
            + struct.pack(">I4sHH", position, PALETTE_STRIPS, width, height)
            + struct.pack("<BHB", 0, len(palette) // 4, 0)
            + palette + struct.pack(">HH", strip_height, len(strips))
            + offsets + tree + b"".join(strips))
    body += bytes(-len(body) % 4)
    return IMAGE_HEADER.pack(COMPRESSED, width, height, len(body)) + body


def decode_palette_strips(resource: bytes, toolkit) -> Image.Image:
    kind, width, height, size = IMAGE_HEADER.unpack_from(resource)
    body = resource[IMAGE_HEADER.size:]
    length, reserved = struct.unpack_from("<II", body)
    end, codec, w, h = struct.unpack_from(">I4sHH", body, 8)
    pad0, colors, pad1 = struct.unpack_from("<BHB", body, 20)
    if (kind != COMPRESSED or size != len(body) or codec != PALETTE_STRIPS or reserved or pad0 or pad1
            or width == 0 or height == 0 or (w, h) != (width, height) or length != width * height
            or not 1 <= colors <= 256 or not 0 <= len(body) - (8 + end) <= 3):
        raise ValueError("Cabecera de imagen comprimida indexada incorrecta")
    palette_end = 24 + colors * 4
    strip_height, count = struct.unpack_from(">HH", body, palette_end)
    if strip_height != min(height, 128) or count != (height + strip_height - 1) // strip_height:
        raise ValueError("Franjas de imagen inconsistentes con su altura")
    table = palette_end + 4
    offsets = struct.unpack_from(f">{count}I", body, table)
    limits = (*offsets, end)
    tree_start = table + 4 * count
    if not (tree_start < 8 + offsets[0] and all(a < b for a, b in zip(limits, limits[1:]))
            and all(off % 4 == 0 for off in offsets)):
        raise ValueError("Offsets de compresión fuera del recurso")
    tree_bits = toolkit._bytes_to_bits(body[tree_start:8 + offsets[0]])
    tree_length, literal, distance = toolkit._parse_dyn_hdr_trees(tree_bits)
    if any(tree_bits[tree_length:]) or max(literal) > 10 or max(distance) > 8:
        raise ValueError("Árbol Huffman fuera del perfil de paleta")
    lm, ll = toolkit._canonical_decode_map(literal)
    dm, dl = toolkit._canonical_decode_map(distance)
    pixels = bytearray()
    checksum = 1
    for i, (start, stop) in enumerate(zip(limits, limits[1:])):
        final = i == count - 1
        strip = body[8 + start:8 + stop]
        raw, end_bit, window = toolkit._decode_strip_with_trees(strip, lm, ll, dm, dl, int(final))
        rows = min(strip_height, height - i * strip_height)
        if window > 8192 or len(raw) != rows * (width + 1):
            raise ValueError("La franja indexada excede el perfil esperado")
        checksum = zlib.adler32(raw, checksum)
        tail = (end_bit + 7) // 8 if final else len(strip)
        if any(toolkit._bytes_to_bits(strip[:tail])[end_bit:]):
            raise ValueError("Relleno inválido en la franja indexada")
        if final and strip[tail:] != struct.pack(">I", checksum):
            raise ValueError("Adler-32 de imagen indexada incorrecto")
        pixels.extend(toolkit._unfilter_png_rows(raw, width, rows, 1))
    return palette_image((width, height), body[24:palette_end], pixels)


def replace_blocks(data: bytes, layout, replacements: dict[int, bytes]) -> bytes:
    header = bytearray(data[:layout.data_start])
    body = bytearray()
    positions = {}
    end = layout.data_start
    for span in layout.spans:
        body.extend(data[end:span.start])
        block = replacements.get(span.start, data[span.start:span.end])
        positions[span.start] = (len(header) + len(body), len(block))
        body.extend(block)
        end = span.end
    body.extend(data[end:])
    preview, _ = positions[layout.preview_off]
    struct.pack_into("<I", header, 0x20, preview)
    for position, old in layout.screen_preview_ptrs:
        if old == layout.preview_off:
            struct.pack_into("<I", header, position, preview)
    for record in layout.records:
        if record.dsz:
            struct.pack_into("<II", header, record.rec_off + 8, *positions[record.doff])
    return bytes(header) + bytes(body)


def _analog_sec2_plan(wide_hands: bool, progress: tuple[ProgressWidget, ...]):
    geometry = face_geometry(True, wide_hands)
    below_prog = [w for w in progress if not w.above_hands]
    above_prog = [w for w in progress if w.above_hands]
    plan: list[tuple[str, bool]] = [(geometry.images[0][0], False)]
    plan.extend((w.image_name, False) for w in below_prog)
    plan.extend((name, True) for name, _ in geometry.images[1:4])
    plan.extend((w.image_name, False) for w in above_prog)
    plan.append((geometry.images[4][0], False))
    return plan


def inspect_native_layout(data: bytes, toolkit, *, complications: Selection = False, data_above_hands: bool = False,
                          wide_hands: bool = False, progress: tuple[ProgressWidget, ...] = (),
                          aod: bool = False):
    # The toolkit understands this container but recognizes only compressed image
    # wrappers. Normalize the compatible-size indexed hand wrapper tags in a
    # temporary copy for its bounds checks. The actual bytes are decoded separately.
    expected_screens = 2 if aod else 1
    if len(data) < 0x100 or struct.unpack_from("<H", data, 0x1C)[0] != expected_screens:
        raise ValueError(f"Se esperaba(n) {expected_screens} pantalla(s)")
    plan = _analog_sec2_plan(wide_hands, progress)
    count, table = struct.unpack_from("<II", data, 0xA8 + 8 + 2 * 8)
    if count != len(plan) or not 0x100 <= table <= len(data) - count * 16:
        raise ValueError("Tabla de imágenes del prototipo fuera de los límites")
    normalized = bytearray(data)
    for i, (_, is_hand) in enumerate(plan):
        if not is_hand:
            continue
        offset, size = struct.unpack_from("<II", data, table + i * 16 + 8)
        if not table + count * 16 <= offset <= len(data) - size or data[offset:offset + 4] != INDEXED:
            raise ValueError("Una aguja no usa el recurso indexado sin compresión")
        normalized[offset:offset + 4] = COMPRESSED
    if aod:
        word0 = struct.unpack_from("<I", data, 0xA8)[0]
        hdr1 = 0xA8 + (0xA0 if word0 & 0x80000000 else 0x58)
        if len(data) < hdr1 + 0x58:
            raise ValueError("Cabecera AOD fuera de los límites")
        aod_count, aod_table = struct.unpack_from("<II", data, hdr1 + 8 + 2 * 8)
        if aod_count != 4 or not 0x100 <= aod_table <= len(data) - aod_count * 16:
            raise ValueError("Tabla de imágenes AOD fuera de los límites")
        for i in (1, 2):
            offset, size = struct.unpack_from("<II", data, aod_table + i * 16 + 8)
            if not aod_table + aod_count * 16 <= offset <= len(data) - size or data[offset:offset + 4] != INDEXED:
                raise ValueError("Una aguja AOD no usa el recurso indexado sin compresión")
            normalized[offset:offset + 4] = COMPRESSED
    return inspect_layout(bytes(normalized), toolkit, native=True, complications=complications,
                          data_above_hands=data_above_hands, wide_hands=wide_hands,
                          progress=progress, aod=aod)


def encode_image_list(images: Path, size, names, toolkit) -> bytes:
    blocks = [toolkit._pad4_block(toolkit.encode_4c18_block(read_png(images / name))) for name in names]
    sizes = [len(block) for block in blocks]
    header = struct.pack("<BBBBHHI", 0x28, len(blocks), 0x0C, 0, *size, sum(sizes))
    return header + struct.pack(f"<{len(blocks)}I", *sizes) + b"".join(blocks)


def verify_image_lists(data: bytes, desc, images: Path, toolkit, lists=LISTS) -> None:
    records = [record for record in desc.records if record.section_idx == 3]
    for record, (size, names) in zip(records, lists, strict=True):
        at = record.doff
        if data[at + 1] != len(names) or struct.unpack_from("<HH", data, at + 4) != size:
            raise ValueError("Dimensiones o cantidad de imágenes incorrectas en el indicador")
        sizes = struct.unpack_from(f"<{len(names)}I", data, at + IMAGE_HEADER.size)
        start = at + IMAGE_HEADER.size + 4 * len(names)
        if start + sum(sizes) != at + record.dsz:
            raise ValueError("La lista de imágenes del indicador tiene límites incorrectos")
        for name, length in zip(names, sizes, strict=True):
            verify_pixels(data[start:start + length], read_png(images / name), toolkit)
            start += length


def verify_native(data: bytes, project: Path, face_id: str, toolkit):
    if len(data) > toolkit.MAX_WATCHFACE_BIN_BYTES:
        raise ValueError("El BIN supera el tamaño de ranura del perfil")
    root = ET.parse(project).getroot()
    title = root.find("Screen").get("Title", "")
    complications = selection_from_xml(root)
    progress = progress_from_xml(root)
    wide_hands = uses_wide_hands(root)
    aod_project = project.parent / "AOD" / "AOD.fprj"
    has_aod = aod_project.is_file()
    if (data[ID_FIELD].split(b"\0", 1)[0] != face_id.encode()
            or data[TITLE_FIELD].split(b"\0", 1)[0] != title.encode()):
        raise ValueError("El ID o el título del BIN no coincide con el proyecto")
    desc = inspect_native_layout(data, toolkit, complications=complications,
                                 data_above_hands=data_over_hands(root), wide_hands=wide_hands,
                                 progress=progress, aod=has_aod)
    images = project.parent / "images"
    plan = _analog_sec2_plan(wide_hands, progress)
    records = [record for record in desc.records if record.screen_idx == 0 and record.section_idx == 2]
    for record, (name, is_hand) in zip(records, plan, strict=True):
        block = data[record.doff:record.doff + record.dsz]
        image = decode_indexed(block) if is_hand else decode_palette_strips(block, toolkit)
        source_img = read_png(images / name)
        if image.size != source_img.size or image.tobytes() != source_img.tobytes():
            raise ValueError(f"El recurso decodificado no coincide con {name}")
    start, end = desc.preview_span
    verify_pixels(data[start + IMAGE_HEADER.size:end], read_png(images / "thumbnail.png"), toolkit)
    if complications:
        verify_image_lists(data, desc, images, toolkit, layout_for(complications).lists_for(data_over_hands(root)))
    if has_aod:
        aod_images = aod_project.parent / "images"
        geometry = face_geometry(True, wide_hands)
        aod_plan = [
            (geometry.images[0][0], False),
            (geometry.images[1][0], True),
            (geometry.images[2][0], True),
            (geometry.images[4][0], False),
        ]
        aod_records = [r for r in desc.records if r.screen_idx == 1 and r.section_idx == 2]
        for record, (name, is_hand) in zip(aod_records, aod_plan, strict=True):
            block = data[record.doff:record.doff + record.dsz]
            image = decode_indexed(block) if is_hand else decode_palette_strips(block, toolkit)
            source_img = read_png(aod_images / name)
            if image.size != source_img.size or image.tobytes() != source_img.tobytes():
                raise ValueError(f"El recurso AOD decodificado no coincide con {name}")
    return desc


def select_thumbnail_colors(
    source_dir: Path,
    toolkit,
    *,
    wide_hands: bool = False,
    complications: Selection = False,
    data_above_hands: bool = False,
    progress: tuple[ProgressWidget, ...] = (),
    candidates: tuple[int, ...] = (256, 128, 64, 32, 16, 8, 4, 2),
) -> int:
    """Pick the largest thumbnail palette size that fits EasyFace's 65,536-byte selector limit."""
    base = render(
        source_dir, PREVIEW_TIMES[-1], native=True,
        complications=complications, data_above_hands=data_above_hands,
        wide_hands=wide_hands, progress=progress,
    ).resize(THUMBNAIL, Image.Resampling.LANCZOS).convert("RGB")
    for colors in candidates:
        quantized = base.quantize(colors=colors).convert("RGBA")
        encoded = toolkit._pad4_block(toolkit.encode_4c18_block(quantized))
        if IMAGE_HEADER.size + len(encoded) <= 65536:
            return colors
    raise ValueError("La miniatura no cabe en el límite del selector.")


def build_native(compiler: Path, toolkit_dir: Path, output: Path, face_id: str,
                 wine: Path | None = None, launcher: Path | None = None, *,
                 source_images: Path | None = None, title: str | None = None,
                 thumbnail_colors: int | None = None, complications: Selection = False,
                 data_above_hands: bool = False, wide_hands: bool = False,
                 progress: tuple[ProgressWidget, ...] = (),
                 aod_images: Path | None = None,
                 digital_project: Path | None = None) -> Path:
    if digital_project is not None:
        return build_digital(compiler, toolkit_dir, output, face_id, digital_project, wine, launcher)
    if thumbnail_colors is not None and not 1 <= thumbnail_colors <= 256:
        raise ValueError("La miniatura admite entre 1 y 256 colores")
    project_xml(face_id, native=True, title=title, complications=complications,
                data_above_hands=data_above_hands, wide_hands=wide_hands, progress=progress)
    check_compiler_tools(compiler, wine, launcher)
    image_layout = face_geometry(True, wide_hands).images
    names = [name for name, _ in image_layout]
    if wide_hands and source_images is None:
        raise ValueError("Las agujas anchas requieren --images con sus sprites")
    if (complications or progress) and source_images is None:
        raise ValueError("Los indicadores y barras/arcos requieren --images con sus recursos")
    if complications:
        names.extend(dict.fromkeys(name for _, glyphs in layout_for(complications).lists_for(data_above_hands) for name in glyphs))
    names.extend(w.image_name for w in progress)
    if source_images is not None:
        for name in names:
            if not (source_images / name).is_file():
                raise FileNotFoundError(f"Falta {source_images / name}")
    aod_names = (image_layout[0][0], image_layout[1][0], image_layout[2][0], image_layout[4][0])
    if aod_images is not None:
        for name in aod_names:
            if not (aod_images / name).is_file():
                raise FileNotFoundError(f"Falta {aod_images / name}")
    toolkit = load_toolkit(toolkit_dir)
    output.mkdir(parents=True, exist_ok=False)
    project_dir = output / "project"
    images = project_dir / "images"
    if source_images is None:
        make_assets(images, native=True)
    else:
        images.mkdir(parents=True)
        for name in names:
            shutil.copyfile(source_images / name, images / name)
    write_previews(images, project_dir / "previews", native=True, complications=complications,
                   data_above_hands=data_above_hands, wide_hands=wide_hands, progress=progress)
    resolved_colors = (
        select_thumbnail_colors(
            images, toolkit, wide_hands=wide_hands,
            complications=complications, data_above_hands=data_above_hands, progress=progress,
        )
        if thumbnail_colors is None
        else thumbnail_colors
    )
    project = write_project(project_dir, face_id, native=True, title=title,
                            thumbnail_colors=resolved_colors, complications=complications,
                            data_above_hands=data_above_hands, wide_hands=wide_hands,
                            progress=progress)
    if aod_images is not None:
        aod_dir = project_dir / "AOD"
        (aod_dir / "images").mkdir(parents=True)
        for name in aod_names:
            shutil.copyfile(aod_images / name, aod_dir / "images" / name)
        write_project(aod_dir, face_id, native=True, title=title, thumbnail_colors=min(resolved_colors, 64),
                      wide_hands=wide_hands, include_second=False, filename="AOD.fprj")
    validate_previews(project_dir, native=True, complications=complications,
                      data_above_hands=data_above_hands, wide_hands=wide_hands, progress=progress)
    raw_path = compile_face(project, compiler, output / "compiled", wine, launcher)
    raw = raw_path.read_bytes()
    has_aod = aod_images is not None
    # The compiled thumbnail is discarded. Enforce the selector limit on the
    # re-encoded thumbnail when verifying the final artifact.
    before = inspect_layout(raw, toolkit, native=True, check_preview_size=False, complications=complications,
                            data_above_hands=data_above_hands, wide_hands=wide_hands,
                            progress=progress, aod=has_aod)

    replacements = {}
    plan = _analog_sec2_plan(wide_hands, progress)
    records = [record for record in before.records if record.screen_idx == 0 and record.section_idx == 2]
    for record, (name, is_hand) in zip(records, plan, strict=True):
        image = read_png(images / name)
        replacements[record.doff] = (encode_indexed(image) if is_hand
                                     else encode_palette_strips(image, toolkit))
    if complications:
        records = [record for record in before.records if record.screen_idx == 0 and record.section_idx == 3]
        for record, (size, glyphs) in zip(records, layout_for(complications).lists_for(data_above_hands), strict=True):
            replacements[record.doff] = encode_image_list(images, size, glyphs, toolkit)
    if has_aod:
        aod_dir_imgs = project_dir / "AOD" / "images"
        aod_plan = [
            (image_layout[0][0], False),
            (image_layout[1][0], True),
            (image_layout[2][0], True),
            (image_layout[4][0], False),
        ]
        aod_records = [r for r in before.records if r.screen_idx == 1 and r.section_idx == 2]
        for record, (name, is_hand) in zip(aod_records, aod_plan, strict=True):
            image = read_png(aod_dir_imgs / name)
            replacements[record.doff] = (encode_indexed(image) if is_hand
                                         else encode_palette_strips(image, toolkit))
    thumb = read_png(images / "thumbnail.png")
    preview = toolkit._pad4_block(toolkit.encode_4c18_block(thumb))
    replacements[before.preview_off] = IMAGE_HEADER.pack(COMPRESSED, *thumb.size, len(preview)) + preview
    normalized = bytearray(raw)
    normalized[ID_FIELD] = face_id.encode().ljust(ID_FIELD.stop - ID_FIELD.start, b"\0")
    candidate = replace_blocks(bytes(normalized), before, replacements)
    after = verify_native(candidate, project, face_id, toolkit)
    for old, new in zip(before.records, after.records, strict=True):
        if (old.rid, old.flg) != (new.rid, new.flg):
            raise ValueError("Cambió la identidad de un recurso compilado")
        if old.section_idx in (0, 7) and raw[old.doff:old.doff + old.dsz] != candidate[new.doff:new.doff + new.dsz]:
            raise ValueError("Cambió un descriptor compilado de dibujo o rotación")

    path = output / "analog-smoke-native.bin"
    path.write_bytes(candidate)
    validation = {
        "status": "VALIDATION_OK", "profile": "Redmi Watch 5 Lite / 3652 / FW 5.2.154",
        "id": face_id, "title": NATIVE_TITLE if title is None else title,
        "sha256": sha256(path), "size": len(candidate),
        "raw_palette_hands": 3 + (2 if has_aod else 0),
        "compressed_palette_images": 2 + len(progress) + (2 if has_aod else 0),
        "preview_codec": "4c182000",
        "has_aod": has_aod,
        "device_tested": False,
    }
    if complications:
        below, above = layout_for(complications).ordered_widgets(data_above_hands)
        validation["complication_sources"] = [widget.source for widget in (*below, *above)]
        validation["data_above_hands"] = bool(above) and not below
    if progress:
        validation["progress_sources"] = [w.source for w in progress]
    if progress or has_aod:
        validation["experimental_features"] = [
            *(["progress"] if progress else []),
            *(["aod"] if has_aod else []),
        ]
    (output / "validation.json").write_text(json.dumps(validation, indent=2) + "\n", encoding="utf-8")
    return path


def digital_resources(screen: ET.Element, images: Path):
    singles = {}
    lists = {}
    for widget in screen.findall("Widget"):
        if "Bitmap" in widget.attrib:
            name = widget.attrib["Bitmap"]
            singles[name] = read_png(images / name)
        elif widget.attrib.get("Shape") == "42":
            name = widget.attrib["Foreground_ImageName"]
            singles[name] = read_png(images / name)
        elif widget.attrib["BitmapList"] not in lists:
            names = widget.attrib["BitmapList"]
            files = tuple(name.rsplit(":", 1)[-1] for name in names.split("|"))
            lists[names] = (read_png(images / files[0]).size, files)
    return singles, lists


def _verify_digital_screen(data: bytes, desc, screen_idx: int, screen: ET.Element, images: Path, toolkit) -> None:
    widgets = screen.findall("Widget")
    s_records = [r for r in desc.records if r.screen_idx == screen_idx]
    layers = [r for r in s_records if r.section_idx == 0]
    singles = [r for r in s_records if r.section_idx == 2]
    lists = [r for r in s_records if r.section_idx == 3]
    pointers = [r for r in s_records if r.section_idx == 7]
    single_images, image_lists = digital_resources(screen, images)
    single_names, list_names = list(single_images), list(image_lists)
    expected_pointers = sum(1 for w in widgets if "Bitmap" not in w.attrib)
    if (len(s_records) != len(layers) + len(singles) + len(lists) + len(pointers)
            or len(layers) != len(widgets) or len(singles) != len(single_names)
            or len(lists) != len(list_names) or len(pointers) != expected_pointers):
        raise ValueError("La estructura compilada no coincide con el FPRJ digital.")
    for record, image in zip(singles, single_images.values(), strict=True):
        if IMAGE_HEADER.unpack_from(data, record.doff) != (COMPRESSED, *image.size, record.dsz - IMAGE_HEADER.size):
            raise ValueError("Cabecera de imagen digital incorrecta.")
        verify_pixels(data[record.doff + IMAGE_HEADER.size:record.doff + record.dsz], image, toolkit)
    for record, (size, names) in zip(lists, image_lists.values(), strict=True):
        at = record.doff
        if data[at + 1] != len(names) or struct.unpack_from("<HH", data, at + 4) != size:
            raise ValueError("Dimensiones o cantidad de imágenes incorrectas en el indicador")
        sizes = struct.unpack_from(f"<{len(names)}I", data, at + IMAGE_HEADER.size)
        start = at + IMAGE_HEADER.size + 4 * len(names)
        if start + sum(sizes) != at + record.dsz:
            raise ValueError("La lista de imágenes del indicador tiene límites incorrectos")
        for name, length in zip(names, sizes, strict=True):
            verify_pixels(data[start:start + length], read_png(images / name), toolkit)
            start += length
    dynamic = iter(pointers)
    for widget, layer in zip(widgets, layers, strict=True):
        x, y = int(widget.get("X")), int(widget.get("Y"))
        bitmap = widget.get("Bitmap")
        if bitmap is not None:
            ref = singles[single_names.index(bitmap)].rid
            if layer.dsz != 16 or struct.unpack_from("<IHH", data, layer.doff) != (ref, x, y):
                raise ValueError(f"Posición o referencia incorrecta para {widget.get('Name')}.")
        elif widget.get("Shape") == "42":
            pointer = next(dynamic)
            img = singles[single_names.index(widget.get("Foreground_ImageName"))]
            is_bar = widget.get("Name", "").lower().startswith("lineprogress_")
            expected_w = ProgressWidget(
                id=widget.get("Name", "").removeprefix("LineProgress_").removeprefix("Arc_"),
                kind="bar" if is_bar else "arc",
                source=widget.get("Range_Val_Src", "").zfill(4),
                x=x, y=y, width=int(widget.get("Width")), height=int(widget.get("Height")),
                range_min=int(widget.get("Range_Min", "0")), range_max=int(widget.get("Range_Max", "100")),
                radius=int(widget.get("Radius")), line_width=int(widget.get("Line_Width")),
                start_angle=0 if is_bar else int(widget.get("StartAngle")),
                end_angle=100 if is_bar else int(widget.get("EndAngle")),
                round_caps=widget.get("Butt_cap_ending_style_En", "0") != "1",
            )
            _check_progress_descriptor(data, pointer, layer, img, expected_w)
        else:
            pointer = next(dynamic)
            ref = pointer.rid
            source = widget.get("Value_Src") or widget.get("Index_Src")
            image_list = lists[list_names.index(widget.get("BitmapList"))]
            is_number = widget.get("Shape") == "32"
            if not is_number:
                first = int(widget.get("DefaultIndex"))
                count = len(widget.get("BitmapList").split("|"))
                check_index_table(data, pointer, range(first, first + count), widget.get("Name"))
            if ((is_number and pointer.dsz != 20)
                    or data[pointer.doff:pointer.doff + 2] != bytes.fromhex(source.zfill(4))
                    or struct.unpack_from("<I", data, pointer.doff + 8)[0] != image_list.rid):
                raise ValueError(f"Fuente o lista incorrecta para {widget.get('Name')}.")
            if is_number:
                alignment = int(widget.get("Alignment"))
                if (data[pointer.doff + 2], data[pointer.doff + 3], data[pointer.doff + 13]) != number_descriptor_fields(
                    int(widget.get("Digits")), alignment, widget.get("Blanking") == "1", int(widget.get("Spacing"))
                ):
                    raise ValueError("Formato incorrecto de cifras digitales.")
                if struct.unpack_from("<H", data, pointer.doff + 14)[0] != number_angle(widget.get("Name"))[1] % 3600:
                    raise ValueError("Ángulo incorrecto de cifras digitales.")
                x += int(widget.get("Width")) * alignment // 2
            if layer.dsz != 16 or struct.unpack_from("<IHH", data, layer.doff) != (ref, x, y):
                raise ValueError(f"Posición o referencia incorrecta para {widget.get('Name')}.")


def verify_digital(path: Path, project: Path, toolkit) -> None:
    root = ET.parse(project).getroot()
    if not is_digital_project(root):
        raise ValueError("El FPRJ no coincide con el perfil digital experimental.")
    face_id = validate_project(project)
    toolkit.verify_bin(path)
    data = path.read_bytes()
    desc = toolkit._parse_bin_descriptors(data)
    if any(not 0 <= span.start < span.end <= len(data) for span in desc.spans):
        raise ValueError("Bloque fuera de los límites del BIN digital.")
    aod_project = project.parent / "AOD" / "AOD.fprj"
    has_aod = aod_project.is_file()
    screen = root.find("Screen")
    if (desc.screen_count != (2 if has_aod else 1) or desc.preview_dims != THUMBNAIL
            or desc.preview_span[1] - desc.preview_span[0] > 65536
            or data[ID_FIELD].split(b"\0", 1)[0] != face_id.encode()
            or data[TITLE_FIELD].split(b"\0", 1)[0] != screen.get("Title").encode()):
        raise ValueError("Cabecera o miniatura incorrecta para el BIN digital.")
    images = project.parent / "images"
    preview_start, preview_end = desc.preview_span
    verify_pixels(data[preview_start + IMAGE_HEADER.size:preview_end], read_png(images / "thumbnail.png"), toolkit)
    _verify_digital_screen(data, desc, 0, screen, images, toolkit)
    if has_aod:
        aod_root = ET.parse(aod_project).getroot()
        _verify_digital_screen(data, desc, 1, aod_root.find("Screen"), aod_project.parent / "images", toolkit)


def build_digital(compiler: Path, toolkit_dir: Path, output: Path, face_id: str, source: Path,
                  wine: Path | None, launcher: Path | None) -> Path:
    root = ET.parse(source).getroot()
    if not is_digital_project(root) or validate_project(source) != face_id:
        raise ValueError("El ID no coincide con el proyecto digital.")
    validate_digital_project(source, root, previews=True)
    if any(output.resolve().is_relative_to((source.parent / folder).resolve()) for folder in ("images", "previews")):
        raise ValueError("El directorio de salida debe estar fuera de images/ y previews/.")
    check_compiler_tools(compiler, wine, launcher)
    toolkit = load_toolkit(toolkit_dir)
    output.mkdir(parents=True, exist_ok=False)
    project = output / "project" / source.name
    project.parent.mkdir()
    shutil.copy2(source, project)
    shutil.copytree(source.parent / "images", project.parent / "images")
    shutil.copytree(source.parent / "previews", project.parent / "previews")
    source_aod = source.parent / "AOD"
    has_aod = (source_aod / "AOD.fprj").is_file()
    if has_aod:
        shutil.copytree(source_aod, project.parent / "AOD")
    frame = read_png(project.parent / "previews" / f"{PREVIEW_TIMES[-1]:%H%M%S}.png")
    for colors in (THUMBNAIL_COLORS, 16, 8, 4, 2):
        thumbnail = digital_thumbnail(frame, colors)
        block = toolkit._pad4_block(toolkit.encode_4c18_block(thumbnail))
        if len(block) + IMAGE_HEADER.size <= 65536:
            thumbnail.save(project.parent / "images" / "thumbnail.png")
            break
    else:
        raise ValueError("La miniatura digital no cabe en el límite del selector.")
    raw_path = compile_face(project, compiler, output / "compiled", wine, launcher)
    raw = raw_path.read_bytes()
    before = toolkit._parse_bin_descriptors(raw)
    # EasyFace may mix indexed and true-color blocks. Re-encode each from its
    # original PNG, just like the native data widgets, for exact pixel checks.
    replacements = {before.preview_off: IMAGE_HEADER.pack(COMPRESSED, *THUMBNAIL, len(block)) + block}
    for s_idx, s_root, s_images in (
        (0, root, project.parent / "images"),
        *(([(1, ET.parse(project.parent / "AOD" / "AOD.fprj").getroot(), project.parent / "AOD" / "images")]
           if has_aod else [])),
    ):
        singles, lists = digital_resources(s_root.find("Screen"), s_images)
        single_records = [r for r in before.records if r.screen_idx == s_idx and r.section_idx == 2]
        list_records = [r for r in before.records if r.screen_idx == s_idx and r.section_idx == 3]
        for record, image in zip(single_records, singles.values(), strict=True):
            encoded = toolkit._pad4_block(toolkit.encode_4c18_block(image))
            replacements[record.doff] = IMAGE_HEADER.pack(COMPRESSED, *image.size, len(encoded)) + encoded
        for record, (size, names) in zip(list_records, lists.values(), strict=True):
            replacements[record.doff] = encode_image_list(s_images, size, names, toolkit)
    normalized = bytearray(raw)
    normalized[ID_FIELD] = face_id.encode().ljust(ID_FIELD.stop - ID_FIELD.start, b"\0")
    path = output / "digital.bin"
    with TemporaryDirectory(dir=output) as temp:
        temporary = Path(temp)
        candidate = temporary / path.name
        candidate.write_bytes(replace_blocks(bytes(normalized), before, replacements))
        verify_digital(candidate, project, toolkit)
        final = candidate.read_bytes()
        after = toolkit._parse_bin_descriptors(final)
        for old, new in zip(before.records, after.records, strict=True):
            if (old.rid, old.flg) != (new.rid, new.flg):
                raise ValueError("Cambió la identidad de un recurso digital compilado.")
            if old.section_idx in (0, 7) and raw[old.doff:old.doff + old.dsz] != final[new.doff:new.doff + new.dsz]:
                raise ValueError("Cambió un descriptor de datos digitales.")
        candidate.replace(path)
        progress = progress_from_xml(root)
        validation = {
            "status": "VALIDATION_OK", "profile": "Redmi Watch 5 Lite / 3652 / digital experimental",
            "id": face_id, "size": len(final), "sha256": sha256(path), "raw_sha256": sha256(raw_path),
            "toolkit_sha256": TOOLKIT_SHA256, "clock_sources": list(CLOCK_SOURCES), "thumbnail_colors": colors,
            "has_aod": has_aod, "device_tested": False, "codec": "4c182000", "title": root.find("Screen").get("Title"),
            "complication_sources": list(layout_for(selection).sources) if (selection := selection_from_xml(root)) else [],
        }
        if progress:
            validation["progress_sources"] = [w.source for w in progress]
        if progress or has_aod:
            validation["experimental_features"] = [
                *(["progress"] if progress else []),
                *(["aod"] if has_aod else []),
            ]
        (output / "validation.json").write_text(json.dumps(validation, indent=2) + "\n", encoding="utf-8")
    return path
