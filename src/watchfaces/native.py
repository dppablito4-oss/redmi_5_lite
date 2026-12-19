import json
from pathlib import Path
import shutil
import struct
from xml.etree import ElementTree as ET
import zlib

from PIL import Image

from .assets import face_geometry, make_assets, read_png
from .binary import ID_FIELD, TITLE_FIELD, inspect_layout, load_toolkit, verify_pixels
from .build import check_compiler_tools, compile_face, sha256
from .complications import LISTS, SOURCES, data_over_hands, has_complications
from .preview import write_previews
from .project import NATIVE_TITLE, project_xml, uses_wide_hands, write_project
from .validate import validate_previews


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
    body = (struct.pack("<II", len(indices), 0) + struct.pack(">I4sHHHH", position, PALETTE_STRIPS,
            width, height, len(palette) // 4, 0) + palette + struct.pack(">HH", strip_height, len(strips)) +
            offsets + tree + b"".join(strips))
    body += bytes(-len(body) % 4)
    return IMAGE_HEADER.pack(COMPRESSED, width, height, len(body)) + body


def decode_palette_strips(resource: bytes, toolkit) -> Image.Image:
    kind, width, height, size = IMAGE_HEADER.unpack_from(resource)
    body = resource[IMAGE_HEADER.size:]
    length, reserved = struct.unpack_from("<II", body)
    end, codec, w, h, colors, flags = struct.unpack_from(">I4sHHHH", body, 8)
    if (kind != COMPRESSED or size != len(body) or codec != PALETTE_STRIPS or reserved or flags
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


def inspect_native_layout(data: bytes, toolkit, *, complications: bool = False, data_above_hands: bool = False,
                          wide_hands: bool = False):
    # The toolkit understands this container but recognizes only compressed image
    # wrappers. Normalize the three compatible-size wrapper tags in a temporary
    # copy for its bounds checks. The actual bytes are decoded separately below.
    if len(data) < 0x100 or struct.unpack_from("<H", data, 0x1C)[0] != 1:
        raise ValueError("Se esperaba una sola pantalla activa")
    count, table = struct.unpack_from("<II", data, 0xA8 + 8 + 2 * 8)
    if count != len(face_geometry(True, wide_hands).images) or not 0x100 <= table <= len(data) - count * 16:
        raise ValueError("Tabla de imágenes del prototipo fuera de los límites")
    normalized = bytearray(data)
    for i in range(1, 4):
        offset, size = struct.unpack_from("<II", data, table + i * 16 + 8)
        if not table + count * 16 <= offset <= len(data) - size or data[offset:offset + 4] != INDEXED:
            raise ValueError("Una aguja no usa el recurso indexado sin compresión")
        normalized[offset:offset + 4] = COMPRESSED
    return inspect_layout(bytes(normalized), toolkit, native=True, complications=complications,
                          data_above_hands=data_above_hands, wide_hands=wide_hands)


def encode_image_list(images: Path, size, names, toolkit) -> bytes:
    blocks = [toolkit._pad4_block(toolkit.encode_4c18_block(read_png(images / name))) for name in names]
    sizes = [len(block) for block in blocks]
    header = struct.pack("<BBBBHHI", 0x28, len(blocks), 0x0C, 0, *size, sum(sizes))
    return header + struct.pack(f"<{len(blocks)}I", *sizes) + b"".join(blocks)


def verify_image_lists(data: bytes, desc, images: Path, toolkit) -> None:
    records = [record for record in desc.records if record.section_idx == 3]
    for record, (size, names) in zip(records, LISTS, strict=True):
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
    complications = has_complications(root)
    wide_hands = uses_wide_hands(root)
    if (data[ID_FIELD].split(b"\0", 1)[0] != face_id.encode()
            or data[TITLE_FIELD].split(b"\0", 1)[0] != title.encode()):
        raise ValueError("El ID o el título del BIN no coincide con el proyecto")
    desc = inspect_native_layout(data, toolkit, complications=complications,
                                 data_above_hands=data_over_hands(root), wide_hands=wide_hands)
    images = project.parent / "images"
    records = [record for record in desc.records if record.section_idx == 2]
    for i, (record, (name, size)) in enumerate(zip(records, face_geometry(True, wide_hands).images, strict=True)):
        block = data[record.doff:record.doff + record.dsz]
        image = decode_indexed(block) if 1 <= i <= 3 else decode_palette_strips(block, toolkit)
        if image.size != size or image.tobytes() != read_png(images / name).tobytes():
            raise ValueError(f"El recurso decodificado no coincide con {name}")
    start, end = desc.preview_span
    verify_pixels(data[start + IMAGE_HEADER.size:end], read_png(images / "thumbnail.png"), toolkit)
    if complications:
        verify_image_lists(data, desc, images, toolkit)
    return desc


def build_native(compiler: Path, toolkit_dir: Path, output: Path, face_id: str,
                 wine: Path | None = None, launcher: Path | None = None, *,
                 source_images: Path | None = None, title: str | None = None,
                 thumbnail_colors: int = 256, complications: bool = False,
                 data_above_hands: bool = False, wide_hands: bool = False) -> Path:
    if not 1 <= thumbnail_colors <= 256:
        raise ValueError("La miniatura admite entre 1 y 256 colores")
    project_xml(face_id, native=True, title=title, complications=complications,
                data_above_hands=data_above_hands, wide_hands=wide_hands)
    check_compiler_tools(compiler, wine, launcher)
    image_layout = face_geometry(True, wide_hands).images
    names = [name for name, _ in image_layout]
    if wide_hands and source_images is None:
        raise ValueError("Las agujas anchas requieren --images con sus sprites")
    if complications:
        if source_images is None:
            raise ValueError("Los indicadores requieren --images con sus glifos")
        names.extend(dict.fromkeys(name for _, glyphs in LISTS for name in glyphs))
    if source_images is not None:
        for name in names:
            if not (source_images / name).is_file():
                raise FileNotFoundError(f"Falta {source_images / name}")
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
                   data_above_hands=data_above_hands, wide_hands=wide_hands)
    project = write_project(project_dir, face_id, native=True, title=title,
                            thumbnail_colors=thumbnail_colors, complications=complications,
                            data_above_hands=data_above_hands, wide_hands=wide_hands)
    validate_previews(project_dir, native=True, complications=complications,
                      data_above_hands=data_above_hands, wide_hands=wide_hands)
    raw_path = compile_face(project, compiler, output / "compiled", wine, launcher)
    raw = raw_path.read_bytes()
    # The compiled thumbnail is discarded. Enforce the selector limit on the
    # re-encoded thumbnail when verifying the final artifact.
    before = inspect_layout(raw, toolkit, native=True, check_preview_size=False, complications=complications,
                            data_above_hands=data_above_hands, wide_hands=wide_hands)

    replacements = {}
    records = [record for record in before.records if record.section_idx == 2]
    for i, (record, (name, _)) in enumerate(zip(records, image_layout, strict=True)):
        image = read_png(images / name)
        replacements[record.doff] = (encode_indexed(image) if 1 <= i <= 3
                                     else encode_palette_strips(image, toolkit))
    if complications:
        records = [record for record in before.records if record.section_idx == 3]
        for record, (size, glyphs) in zip(records, LISTS, strict=True):
            replacements[record.doff] = encode_image_list(images, size, glyphs, toolkit)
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
        "raw_palette_hands": 3, "compressed_palette_images": 2, "preview_codec": "4c182000",
        "device_tested": False,
    }
    if complications:
        validation["complication_sources"] = list(SOURCES)
        validation["data_above_hands"] = data_above_hands
    (output / "validation.json").write_text(json.dumps(validation, indent=2) + "\n", encoding="utf-8")
    return path
