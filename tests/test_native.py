import struct
from types import SimpleNamespace
from xml.etree import ElementTree as ET

import pytest
from PIL import Image

from watchfaces import binary, cli
from watchfaces.assets import CENTER, NATIVE_HANDS, make_assets, read_png
from watchfaces.complications import LISTS
from watchfaces.native import (
    COMPRESSED,
    IMAGE_HEADER,
    PALETTE_STRIPS,
    build_native,
    decode_indexed,
    decode_palette_strips,
    encode_indexed,
    replace_blocks,
)
from watchfaces.preview import write_previews
from watchfaces.project import DEFAULT_ID, HAND_FIELDS, NATIVE_ID, NATIVE_TITLE, write_project
from watchfaces.validate import validate_previews, validate_project


@pytest.mark.parametrize(("title", "thumbnail_colors"), [(None, 256), ("Royal Flush", 96)])
def test_native_project_uses_full_height_indexed_hands(tmp_path, title, thumbnail_colors):
    images = tmp_path / "images"
    make_assets(images, native=True)
    write_previews(images, tmp_path / "previews", native=True)
    project = write_project(tmp_path, NATIVE_ID, native=True, title=title, thumbnail_colors=thumbnail_colors)
    assert validate_project(project) == NATIVE_ID
    validate_previews(tmp_path, native=True)
    assert read_png(images / "thumbnail.png").getcolors(maxcolors=thumbnail_colors) is not None

    screen = ET.parse(project).find("Screen")
    assert screen.get("Title") == (NATIVE_TITLE if title is None else title)
    analog = screen.find("Widget[@Shape='27']")
    for hand, (image_field, pivot_field), width in zip(NATIVE_HANDS, HAND_FIELDS, (20, 20, 44), strict=True):
        assert analog.get(image_field) == hand.filename
        assert int(analog.get(f"{pivot_field}_rotate_xc")) == width // 2
        assert int(analog.get(f"{pivot_field}_rotate_yc")) == CENTER[1]
        source = read_png(images / hand.filename)
        assert source.size == (width, 502)
        encoded = encode_indexed(source)
        assert encoded[:4] == b"\x10\x00\x00\x00"
        assert decode_indexed(encoded).tobytes() == source.tobytes()


@pytest.mark.parametrize("data_above_hands", [False, True])
def test_native_project_binds_date_and_activity(tmp_path, data_above_hands):
    images = tmp_path / "images"
    make_assets(images, native=True)
    for size, names in LISTS:
        glyph = Image.new("RGBA", size)
        glyph.putpixel((size[0] // 2, 3), (17, 99, 231, 255))
        for name in dict.fromkeys(names):
            glyph.save(images / name)

    project = write_project(tmp_path, NATIVE_ID, native=True, complications=True, data_above_hands=data_above_hands)
    write_previews(images, tmp_path / "previews", native=True, complications=True, data_above_hands=data_above_hands)
    assert validate_project(project) == NATIVE_ID
    validate_previews(tmp_path, native=True, complications=True, data_above_hands=data_above_hands)
    midnight = read_png(tmp_path / "previews/000000.png")
    assert (midnight.getpixel((CENTER[0], 150)) == (17, 99, 231, 255)) == data_above_hands

    screen = ET.parse(project).find("Screen")
    widgets = screen.findall("Widget")
    first_data = 2 if data_above_hands else 1
    assert [widget.get("Value_Src") for widget in widgets[first_data:first_data + 4]] == ["1812", "1012", "821", "823"]
    weekday = widgets[first_data + 4]
    assert weekday.get("Index_Src") == "2012"
    assert weekday.get("BitmapList").endswith("(6):weekday-6.png")
    assert widgets[1 if data_above_hands else 6].get("Shape") == "27"

    tree = ET.parse(project)
    tree.find("Screen/Widget[@Name='DataSteps']").set("Value_Src", "823")
    tree.write(project, encoding="utf-8")
    with pytest.raises(ValueError, match="FPRJ"):
        validate_project(project)


def test_decode_palette_strips_rejects_zero_dimensions():
    body = (
        struct.pack("<II", 0, 0)
        + struct.pack(">I4sHH", 24, PALETTE_STRIPS, 0, 0)
        + struct.pack("<BHB", 0, 1, 0)
        + b"\x00\x00\x00\xff"
        + struct.pack(">HH", 0, 0)
    )
    resource = IMAGE_HEADER.pack(COMPRESSED, 0, 0, len(body)) + body
    with pytest.raises(ValueError, match="Cabecera"):
        decode_palette_strips(resource, None)


def test_palette_strips_256_colors_header_matches_easyface_and_rejects_corrupt_be():
    from watchfaces.native import encode_palette_strips

    image = Image.new("RGBA", (16, 16))
    for i in range(256):
        image.putpixel((i % 16, i // 16), (i, (i * 3) % 256, (i * 7) % 256, 255))

    fake_toolkit = SimpleNamespace(
        _png_filter_rows=lambda rows, _w, _h, bpp=1: rows,
        _encode_dyn_deflate_chunks=lambda chunks, _lm, _dm, ensure_hdr_pad=True: (b"\x00\x00\x00\x00", [b"\x00\x00\x00\x00" for _ in chunks]),
    )
    encoded = encode_palette_strips(image, fake_toolkit)
    # EasyFace 4.51 writes 256 palette colors at body[20:24] (resource[32:36]) as <BHB: 00 00 01 00.
    assert encoded[32:36] == b"\x00\x00\x01\x00"

    corrupt = bytearray(encoded)
    corrupt[32:36] = b"\x01\x00\x00\x00"
    with pytest.raises(ValueError, match="Cabecera"):
        decode_palette_strips(bytes(corrupt), fake_toolkit)


def test_replace_blocks_updates_offsets_and_sizes():
    header = bytearray(0x60)
    data_start = len(header)
    block0 = b"AAAA"  # preview at 0x60, len 4
    block1 = b"BBBBBB"  # record at 0x64, len 6
    struct.pack_into("<I", header, 0x20, 0x60)
    struct.pack_into("<I", header, 0x28, 0x60)  # screen preview ptr
    struct.pack_into("<II", header, 0x30, 0x60, 4)  # record 0
    struct.pack_into("<II", header, 0x40, 0x64, 6)  # record 1
    data = bytes(header) + block0 + block1
    layout = SimpleNamespace(
        data_start=data_start,
        spans=[
            SimpleNamespace(start=0x60, end=0x64),
            SimpleNamespace(start=0x64, end=0x6A),
        ],
        preview_off=0x60,
        screen_preview_ptrs=[(0x28, 0x60)],
        records=[
            SimpleNamespace(rec_off=0x30 - 8, doff=0x60, dsz=4),
            SimpleNamespace(rec_off=0x40 - 8, doff=0x64, dsz=6),
        ],
    )
    new_preview = b"XXXXXXXX"  # grows from 4 to 8 bytes
    rebuilt = replace_blocks(data, layout, {0x60: new_preview})
    assert struct.unpack_from("<I", rebuilt, 0x20)[0] == 0x60
    assert struct.unpack_from("<I", rebuilt, 0x28)[0] == 0x60
    assert struct.unpack_from("<II", rebuilt, 0x30) == (0x60, 8)
    assert struct.unpack_from("<II", rebuilt, 0x40) == (0x68, 6)
    assert rebuilt[0x60:0x68] == new_preview
    assert rebuilt[0x68:0x6E] == block1


@pytest.mark.parametrize(("kwargs", "match"), [
    ({"title": "Abismo Carmesí"}, "título"),
    ({"thumbnail_colors": 0}, "miniatura"),
    ({}, "Compiler.exe"),
])
def test_build_native_validates_before_creating_output(tmp_path, kwargs, match):
    output = tmp_path / "out_dir"
    with pytest.raises((ValueError, FileNotFoundError), match=match):
        build_native(tmp_path, tmp_path, output, NATIVE_ID, **kwargs)
    assert not output.exists()


def test_verify_binary_labels_legacy_flow(project, tmp_path, monkeypatch):
    fake_bin = tmp_path / "legacy.bin"
    raw = bytearray(0x100)
    raw[binary.ID_FIELD] = DEFAULT_ID.encode().ljust(binary.ID_FIELD.stop - binary.ID_FIELD.start, b"\0")
    raw[binary.TITLE_FIELD] = b"Analog Smoke".ljust(binary.TITLE_FIELD.stop - binary.TITLE_FIELD.start, b"\0")
    fake_bin.write_bytes(bytes(raw))

    fake_desc = SimpleNamespace(
        records=[SimpleNamespace(doff=0, dsz=12) for _ in range(10)],
        preview_span=(0, 12),
    )
    fake_toolkit = SimpleNamespace(verify_bin=lambda _p: None)
    monkeypatch.setattr(binary, "inspect_layout", lambda _d, _t: fake_desc)
    monkeypatch.setattr(binary, "verify_pixels", lambda _b, _i, _t: None)

    report = binary.verify_binary(fake_bin, project, fake_toolkit)
    assert report["status"] == "LEGACY_REFERENCE_OK"
    assert report["legacy_compressed_hands"] is True
    assert report["compressed_hands_verified"] == 3
    assert "native_hands_verified" not in report
    assert "warning" in report and report["warning"]


def test_fix_command_warns_about_legacy_bin(tmp_path, monkeypatch, capsys):
    candidate = tmp_path / "legacy.bin"
    monkeypatch.setattr(cli, "fix_binary", lambda *_: candidate)
    monkeypatch.setattr("sys.argv", ["watchfaces", "fix", "raw.face", "project.fprj",
                                   "--toolkit", "toolkit", "--out", str(tmp_path)])

    cli.main()

    output = capsys.readouterr()
    assert output.out.strip() == f"LEGACY_REFERENCE_OK {candidate}"
    assert "No instalar" in output.err
    assert "reiniciaron el reloj" in output.err


def test_cli_verify_native_includes_device_tested_false(tmp_path, monkeypatch, capsys):
    import json

    images = tmp_path / "images"
    make_assets(images, native=True)
    write_previews(images, tmp_path / "previews", native=True)
    project = write_project(tmp_path, NATIVE_ID, native=True)
    fake_bin = tmp_path / "native.bin"
    fake_bin.write_bytes(b"NATIVE_BIN")

    monkeypatch.setattr(cli, "load_toolkit", lambda _dir: object())
    monkeypatch.setattr(cli, "verify_native", lambda *_a, **_kw: None)
    monkeypatch.setattr("sys.argv", [
        "watchfaces", "verify", str(fake_bin), str(project), "--toolkit", str(tmp_path),
    ])
    cli.main()
    report = json.loads(capsys.readouterr().out)
    assert report["status"] == "VALIDATION_OK"
    assert report["device_tested"] is False
