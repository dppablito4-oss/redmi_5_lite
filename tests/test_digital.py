import base64
from dataclasses import asdict
import io
from xml.etree import ElementTree as ET
import zipfile

import pytest
from PIL import Image

from watchfaces.assets import CANVAS, read_png
from watchfaces.binary import fix_binary
from watchfaces.complications import LISTS, SOURCES
from watchfaces.digital import DigitalGeometry, validate_digital_project
from watchfaces.editor import CompilerConfig, export_artifact, png_bytes
from watchfaces.validate import validate_project


def encoded(image):
    return base64.b64encode(png_bytes(image)).decode("ascii")


def glyph(size, marker):
    image = Image.new("RGBA", size)
    image.putpixel((1, 1), (marker, 255, 255, 255))
    return encoded(image)


@pytest.fixture
def payload():
    clock = DigitalGeometry(65, 190, 64, 110)
    return {
        "faceType": "digital", "title": "Nucleo", "faceId": "746000004", "mode": "project",
        "clock": asdict(clock), "clockVisible": True,
        "background": encoded(Image.new("RGBA", CANVAS, "black")),
        "clockGlyphs": {name: glyph(size, index + 1)
                        for index, (name, size) in enumerate(clock.glyph_sizes().items())},
    }


@pytest.mark.parametrize("with_data", [False, True])
def test_digital_native_sources_and_previews(tmp_path, payload, with_data):
    if with_data:
        payload.update(complications=True, glyphs={name: glyph(size, 99) for size, names in LISTS for name in names})
    body, mime, headers = export_artifact(payload)
    assert mime == "application/zip" and not headers
    with zipfile.ZipFile(io.BytesIO(body)) as archive:
        archive.extractall(tmp_path)
    project = tmp_path / "digital.fprj"
    assert validate_project(project) == "746000004"
    with pytest.raises(ValueError, match="comando digital"):
        fix_binary(tmp_path / "raw.face", project, tmp_path, tmp_path / "legacy")
    root = ET.parse(project).getroot()
    widgets = root.findall("Screen/Widget")
    assert [w.get("Shape") for w in widgets[:4]] == ["30", "32", "32", "30"]
    assert [w.get("Value_Src") for w in widgets[1:3]] == ["0811", "1011"]
    assert [w.get("Value_Src") or w.get("Index_Src") for w in widgets[4:]] == (list(SOURCES) if with_data else [])
    assert all(w.get("Digits") == "2" and len(w.get("BitmapList").split("|")) == 11 for w in widgets[1:3])
    for at, expected in (("000000", [1, 1, 21, 11, 11]), ("031530", [1, 4, 21, 12, 16]),
                         ("063045", [1, 7, 21, 14, 11]), ("100835", [2, 1, 21, 11, 19])):
        preview = read_png(tmp_path / "previews" / f"{at}.png")
        assert [preview.getpixel((x, 191))[0] for x in (66, 130, 194, 218, 282)] == expected
    preview.save(tmp_path / "previews/000000.png")
    with pytest.raises(ValueError, match="vista previa"):
        validate_digital_project(project, root, previews=True)
    widgets[1].set("Value_Src", "1811")
    ET.ElementTree(root).write(project)
    with pytest.raises(ValueError, match="perfil digital"):
        validate_project(project)


def test_hidden_clock_allows_png_only(payload):
    payload["clockVisible"] = False
    with pytest.raises(ValueError, match="Hora digital"):
        export_artifact(payload)
    body, _, _ = export_artifact({**payload, "mode": "png"})
    with zipfile.ZipFile(io.BytesIO(body)) as archive:
        assert set(archive.namelist()) == {"capas/background.png", *("capas/" + name for name in payload["clockGlyphs"])}


def test_digital_project_uses_a_shared_palette_for_effects(payload):
    for digit in range(10):
        image = Image.new("RGBA", (64, 110))
        for value in range(32):
            image.putpixel((value, 10), (value * 7, digit * 24, 230, 120 + value * 4))
        payload["clockGlyphs"][f"hour-{digit}.png"] = encoded(image)

    for mode, prefix, expected in (("project", "images", 256), ("png", "capas", 321)):
        body, _, _ = export_artifact({**payload, "mode": mode})
        colors = set()
        with zipfile.ZipFile(io.BytesIO(body)) as archive:
            for digit in range(10):
                with Image.open(archive.open(f"{prefix}/hour-{digit}.png")) as image:
                    assert image.getpixel((0, 0)) == (0, 0, 0, 0)
                    assert image.getchannel("A").getextrema()[1] > 0
                    colors.update(image.get_flattened_data())
        if mode == "png":
            assert len(colors) == expected
        else:
            assert len(colors) <= expected


@pytest.mark.parametrize("update", [{"x": 131}, {"y": -1}, {"height": 133}, {"width": True}, {"width": 23}])
def test_reject_invalid_geometry(payload, update):
    payload["clock"].update(update)
    with pytest.raises(ValueError, match="hora digital"):
        export_artifact(payload)


def test_missing_or_invalid_glyph(payload):
    payload["clockGlyphs"]["hour-0.png"] = glyph((40, 42), 1)
    with pytest.raises(ValueError, match="hour-0.png"):
        export_artifact(payload)
    del payload["clockGlyphs"]["hour-0.png"]
    with pytest.raises(ValueError, match="hour-0.png"):
        export_artifact(payload)


def test_no_digital_bin_without_compiler(tmp_path, payload):
    compiler = CompilerConfig(compiler_dir=tmp_path / "missing", builds_dir=tmp_path / "builds")
    with pytest.raises(FileNotFoundError):
        export_artifact({**payload, "mode": "bin"}, compiler)
    assert not compiler.builds_dir.exists()


def _make_fake_toolkit():
    import struct
    import zlib
    from types import SimpleNamespace

    from watchfaces.assets import THUMBNAIL
    from watchfaces.native import COMPRESSED, IMAGE_HEADER

    def encode_4c18_block(image):
        payload = zlib.compress(image.tobytes())
        return struct.pack("<HH", *image.size) + payload

    def decode_4c18_block(block):
        width, height = struct.unpack_from("<HH", block, 0)
        return width, height, zlib.decompress(block[4:])

    def _pad4_block(data):
        return data + bytes(-len(data) % 4)

    def _rgba_to_argb8565le(image):
        return image.tobytes()

    def _parse_bin_descriptors(data: bytes):
        count, table, data_start, _old_preview_off, _old_preview_sz = struct.unpack_from("<IIIII", data, 0x80)
        preview_off = struct.unpack_from("<I", data, 0x20)[0]
        _, _, _, preview_body_sz = IMAGE_HEADER.unpack_from(data, preview_off)
        preview_sz = IMAGE_HEADER.size + preview_body_sz
        records = []
        spans = []
        for i in range(count):
            rec_off = table + i * 16
            section_idx, rid, flg, doff, dsz = struct.unpack_from("<BBH4xII", data, rec_off)
            records.append(SimpleNamespace(
                screen_idx=0, section_idx=section_idx, rid=rid, flg=flg,
                rec_off=rec_off, doff=doff, dsz=dsz,
            ))
            if dsz:
                spans.append(SimpleNamespace(start=doff, end=doff + dsz))
        spans.append(SimpleNamespace(start=preview_off, end=preview_off + preview_sz))
        spans.sort(key=lambda s: s.start)
        return SimpleNamespace(
            screen_count=1,
            preview_dims=THUMBNAIL,
            preview_off=preview_off,
            preview_span=(preview_off, preview_off + preview_sz),
            screen_preview_ptrs=[(0x20, preview_off)],
            data_start=data_start,
            spans=spans,
            records=records,
        )

    return SimpleNamespace(
        encode_4c18_block=encode_4c18_block,
        decode_4c18_block=decode_4c18_block,
        _pad4_block=_pad4_block,
        _rgba_to_argb8565le=_rgba_to_argb8565le,
        _parse_bin_descriptors=_parse_bin_descriptors,
        verify_bin=lambda _path: None,
        _HEADER=IMAGE_HEADER,
        _COMPRESSED=COMPRESSED,
    )


def _build_synthetic_digital_face(project_path, toolkit) -> bytes:
    import struct

    from watchfaces.assets import read_png
    from watchfaces.binary import ID_FIELD, TITLE_FIELD
    from watchfaces.native import COMPRESSED, IMAGE_HEADER, digital_resources, encode_image_list

    root = ET.parse(project_path).getroot()
    screen = root.find("Screen")
    images = project_path.parent / "images"
    singles, lists = digital_resources(screen, images)
    single_names = list(singles)
    list_names = list(lists)
    widgets = screen.findall("Widget")

    # Build raw blocks: preview, singles, lists, pointers, layers.
    thumb = read_png(images / "thumbnail.png")
    preview_payload = toolkit._pad4_block(toolkit.encode_4c18_block(thumb))
    preview_block = IMAGE_HEADER.pack(COMPRESSED, *thumb.size, len(preview_payload)) + preview_payload

    single_blocks = []
    for image in singles.values():
        encoded_img = toolkit._pad4_block(toolkit.encode_4c18_block(image))
        single_blocks.append(IMAGE_HEADER.pack(COMPRESSED, *image.size, len(encoded_img)) + encoded_img)

    list_blocks = [encode_image_list(images, size, names, toolkit) for size, names in lists.values()]

    next_rid = 1
    single_rids = []
    for _ in single_blocks:
        single_rids.append(next_rid)
        next_rid += 1
    list_rids = []
    for _ in list_blocks:
        list_rids.append(next_rid)
        next_rid += 1

    pointer_blocks = []
    pointer_rids = []
    layer_blocks = []
    for widget in widgets:
        x, y = int(widget.get("X")), int(widget.get("Y"))
        bitmap = widget.get("Bitmap")
        if bitmap is not None:
            ref = single_rids[single_names.index(bitmap)]
        else:
            source = widget.get("Value_Src") or widget.get("Index_Src")
            list_rid = list_rids[list_names.index(widget.get("BitmapList"))]
            if widget.get("Shape") == "32":
                ptr = bytearray(20)
                ptr[0:2] = bytes.fromhex(source.zfill(4))
                ptr[2] = int(widget.get("Digits"))
                struct.pack_into("<I", ptr, 8, list_rid)
                alignment = int(widget.get("Alignment"))
                ptr[3] = 0x10 | (1, 2, 0)[alignment] | (4 if widget.get("Blanking") == "0" else 0)
                ptr[13] = int(widget.get("Spacing"))
                x += int(widget.get("Width")) * alignment // 2
            else:
                indexes = tuple(int(part.split("):", 1)[0][1:]) for part in widget.get("BitmapList").split("|"))
                ptr = bytearray(16 + 4 * len(indexes))
                ptr[0:2] = bytes.fromhex(source.zfill(4))
                struct.pack_into("<I", ptr, 8, list_rid)
                struct.pack_into(f"<{len(indexes)}I", ptr, 16, *indexes)
            ref = next_rid
            next_rid += 1
            pointer_rids.append(ref)
            pointer_blocks.append(bytes(ptr))
        layer_blocks.append(struct.pack("<IHH8x", ref, x, y))

    table_off = 0x100
    entries = (
        [(0, i + 1, b) for i, b in enumerate(layer_blocks)]
        + [(2, r, b) for r, b in zip(single_rids, single_blocks, strict=True)]
        + [(3, r, b) for r, b in zip(list_rids, list_blocks, strict=True)]
        + [(7, r, b) for r, b in zip(pointer_rids, pointer_blocks, strict=True)]
    )
    data_start = table_off + len(entries) * 16
    body = bytearray()
    header = bytearray(data_start)
    header[ID_FIELD] = root.get("Id").encode().ljust(ID_FIELD.stop - ID_FIELD.start, b"\0")
    header[TITLE_FIELD] = screen.get("Title").encode().ljust(TITLE_FIELD.stop - TITLE_FIELD.start, b"\0")

    preview_off = data_start
    body.extend(preview_block)
    preview_sz = len(preview_block)

    for idx, (sec, rid, block) in enumerate(entries):
        off = data_start + len(body)
        body.extend(block)
        struct.pack_into("<BBH4xII", header, table_off + idx * 16, sec, rid, 0, off, len(block))

    struct.pack_into("<IIIII", header, 0x80, len(entries), table_off, data_start, preview_off, preview_sz)
    struct.pack_into("<I", header, 0x20, preview_off)
    return bytes(header) + bytes(body)


@pytest.mark.parametrize("with_data", [False, True])
def test_build_and_verify_digital_round_trip(tmp_path, payload, monkeypatch, with_data):
    import json
    from watchfaces import native as native_module

    if with_data:
        payload.update(complications=True, glyphs={name: glyph(size, 99) for size, names in LISTS for name in names})
    body, _, _ = export_artifact(payload)
    source_dir = tmp_path / "source"
    with zipfile.ZipFile(io.BytesIO(body)) as archive:
        archive.extractall(source_dir)
    source_project = source_dir / "digital.fprj"
    toolkit = _make_fake_toolkit()

    monkeypatch.setattr(native_module, "check_compiler_tools", lambda *_a, **_kw: None)
    monkeypatch.setattr(native_module, "load_toolkit", lambda _dir: toolkit)

    def fake_compile(project, _compiler, out_dir, *_args):
        out_dir.mkdir(parents=True, exist_ok=True)
        face = out_dir / "digital.face"
        face.write_bytes(_build_synthetic_digital_face(project, toolkit))
        return face

    monkeypatch.setattr(native_module, "compile_face", fake_compile)

    out_dir = tmp_path / "build"
    bin_path = native_module.build_digital(
        tmp_path, tmp_path, out_dir, payload["faceId"], source_project, None, None
    )
    assert bin_path == out_dir / "digital.bin"
    assert bin_path.is_file()
    report = json.loads((out_dir / "validation.json").read_text(encoding="utf-8"))
    assert report["status"] == "VALIDATION_OK"
    assert report["device_tested"] is False
    assert report["id"] == payload["faceId"]
    native_module.verify_digital(bin_path, out_dir / "project" / "digital.fprj", toolkit)


def test_verify_digital_rejects_invalid_inputs(tmp_path, payload, monkeypatch):
    import struct
    from watchfaces import native as native_module
    from watchfaces.project import write_project
    from watchfaces.assets import make_assets

    # Reject analog FPRJ directly without KeyError.
    analog_dir = tmp_path / "analog"
    make_assets(analog_dir / "images", native=True)
    analog_project = write_project(analog_dir, "746000005", native=True)
    toolkit = _make_fake_toolkit()
    with pytest.raises(ValueError, match="perfil digital"):
        native_module.verify_digital(tmp_path / "missing.bin", analog_project, toolkit)

    # Prepare valid digital BIN with complications to test Alignment="1" and other checks.
    payload.update(complications=True, glyphs={name: glyph(size, 99) for size, names in LISTS for name in names})
    body, _, _ = export_artifact(payload)
    source_dir = tmp_path / "digital"
    with zipfile.ZipFile(io.BytesIO(body)) as archive:
        archive.extractall(source_dir)
    project = source_dir / "digital.fprj"
    valid = bytearray(_build_synthetic_digital_face(project, toolkit))
    bin_path = tmp_path / "digital.bin"
    bin_path.write_bytes(bytes(valid))
    native_module.verify_digital(bin_path, project, toolkit)

    # Altered ID.
    bad_id = bytearray(valid)
    bad_id[0x28:0x31] = b"999999999"
    bin_path.write_bytes(bytes(bad_id))
    with pytest.raises(ValueError, match="Cabecera"):
        native_module.verify_digital(bin_path, project, toolkit)

    # Altered Value_Src in section 7 pointer.
    desc = toolkit._parse_bin_descriptors(bytes(valid))
    ptr_rec = next(r for r in desc.records if r.section_idx == 7)
    bad_src = bytearray(valid)
    bad_src[ptr_rec.doff:ptr_rec.doff + 2] = b"\x99\x99"
    bin_path.write_bytes(bytes(bad_src))
    with pytest.raises(ValueError, match="Fuente"):
        native_module.verify_digital(bin_path, project, toolkit)

    # Altered Alignment="1" midpoint X coordinate (DataDay is widget index 4).
    layer_records = [r for r in desc.records if r.section_idx == 0]
    bad_pos = bytearray(valid)
    ref, x, y = struct.unpack_from("<IHH", bad_pos, layer_records[4].doff)
    struct.pack_into("<IHH", bad_pos, layer_records[4].doff, ref, x - 14, y)
    bin_path.write_bytes(bytes(bad_pos))
    with pytest.raises(ValueError, match="Posición"):
        native_module.verify_digital(bin_path, project, toolkit)

    # Span out of bounds.
    bad_span = bytearray(valid)
    preview_off = struct.unpack_from("<I", bad_span, 0x20)[0]
    kind, w, h, _ = struct.unpack_from("<4sHHI", bad_span, preview_off)
    struct.pack_into("<4sHHI", bad_span, preview_off, kind, w, h, len(bad_span) + 16)
    bin_path.write_bytes(bytes(bad_span))
    with pytest.raises(ValueError, match="límites"):
        native_module.verify_digital(bin_path, project, toolkit)


def test_cli_digital_and_verify_and_editor_bin_export(tmp_path, payload, monkeypatch, capsys):
    import json
    from watchfaces import cli
    from watchfaces import editor as editor_module

    body, _, _ = export_artifact(payload)
    source_dir = tmp_path / "src"
    with zipfile.ZipFile(io.BytesIO(body)) as archive:
        archive.extractall(source_dir)
    project = source_dir / "digital.fprj"
    fake_bin = tmp_path / "digital.bin"
    fake_bin.write_bytes(b"DIGITAL_BIN")

    monkeypatch.setattr(cli, "build_native", lambda *_a, **_kw: fake_bin)
    monkeypatch.setattr("sys.argv", [
        "watchfaces", "digital", str(project),
        "--compiler-dir", str(tmp_path), "--toolkit", str(tmp_path), "--out", str(tmp_path / "out"),
    ])
    cli.main()
    assert f"VALIDATION_OK {fake_bin}" in capsys.readouterr().out

    monkeypatch.setattr(cli, "load_toolkit", lambda _dir: object())
    monkeypatch.setattr(cli, "verify_digital", lambda *_a: None)
    monkeypatch.setattr("sys.argv", [
        "watchfaces", "verify", str(fake_bin), str(project), "--toolkit", str(tmp_path),
    ])
    cli.main()
    report = json.loads(capsys.readouterr().out)
    assert report["status"] == "VALIDATION_OK"
    assert report["device_tested"] is False

    compiler = CompilerConfig(compiler_dir=tmp_path, toolkit_dir=tmp_path, builds_dir=tmp_path / "builds")
    monkeypatch.setattr(editor_module, "compiler_status", lambda _cfg: {"available": True})
    monkeypatch.setattr(editor_module, "build_native", lambda *_a, **_kw: fake_bin)
    data, media_type, headers = export_artifact({**payload, "mode": "bin"}, compiler)
    assert data == b"DIGITAL_BIN"
    assert media_type == "application/octet-stream"
    assert headers["X-Watchface-Status"] == "VALIDATION_OK"
    assert headers["X-Watchface-Id"] == payload["faceId"]
    assert len(headers["X-Watchface-Sha256"]) == 64
