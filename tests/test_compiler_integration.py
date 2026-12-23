"""End-to-end integration tests against the real local EasyFace 4.51 compiler and toolkit."""

import base64
from dataclasses import asdict
import json
import os
from pathlib import Path
import struct

import pytest
from PIL import Image, ImageDraw

from watchfaces.assets import CANVAS, WIDE_CAP_SIZE, WIDE_HANDS
from watchfaces.binary import load_toolkit
from watchfaces.complications import MODULES, SPLIT_DATE_IDS, DIGIT_SIZE, DIGITS, MONTH_SIZE, MONTHS, WEEKDAY_SIZE, WEEKDAYS
from watchfaces.digital import DigitalGeometry
from watchfaces.editor import CompilerConfig, export_artifact, png_bytes
from watchfaces.editor_assets import example_images
from watchfaces.native import PALETTE_STRIPS, build_native, verify_digital, verify_native

COMPILER_DIR = Path("external/easyface-4.51")
TOOLKIT_DIR = Path("external/xiaomi-watchface-toolkit")
WINE = Path(os.environ["WATCHFACES_WINE"]) if os.getenv("WATCHFACES_WINE") else None
LAUNCHER = Path(os.environ["WATCHFACES_LAUNCHER"]) if os.getenv("WATCHFACES_LAUNCHER") else None
TOOLS_AVAILABLE = (
    (os.name == "nt" or (WINE is not None and LAUNCHER is not None))
    and (COMPILER_DIR / "Compiler.exe").is_file()
    and (COMPILER_DIR / "DeviceInfo.db").is_file()
    and (TOOLKIT_DIR / "xiaomi_bin_fixer.py").is_file()
)

pytestmark = pytest.mark.skipif(
    not TOOLS_AVAILABLE,
    reason="Se necesitan EasyFace 4.51, toolkit y, en Linux, WATCHFACES_WINE y WATCHFACES_LAUNCHER.",
)


def _encoded(image: Image.Image) -> str:
    return base64.b64encode(png_bytes(image)).decode("ascii")


def _sample_glyphs() -> dict[str, str]:
    glyphs: dict[str, str] = {}
    for name in DIGITS:
        img = Image.new("RGBA", DIGIT_SIZE, (0, 0, 0, 0))
        ImageDraw.Draw(img).rectangle((4, 4, DIGIT_SIZE[0] - 5, DIGIT_SIZE[1] - 5), fill=(240, 240, 240, 255))
        glyphs[name] = _encoded(img)
    for name in WEEKDAYS:
        img = Image.new("RGBA", WEEKDAY_SIZE, (0, 0, 0, 0))
        ImageDraw.Draw(img).rectangle((10, 5, WEEKDAY_SIZE[0] - 11, WEEKDAY_SIZE[1] - 6), fill=(240, 240, 240, 255))
        glyphs[name] = _encoded(img)
    return glyphs


def _assert_palette_strip_headers(data: bytes) -> None:
    idx = 0
    count = 0
    while True:
        pos = data.find(PALETTE_STRIPS, idx)
        if pos == -1:
            break
        pad0, colors, pad1 = struct.unpack_from("<BHB", data, pos + 8)
        assert pad0 == 0 and pad1 == 0, f"Padding inválido en cabecera 43082000 @ {hex(pos)}"
        assert 1 <= colors <= 256, f"Cantidad de colores inválida en 43082000 @ {hex(pos)}: {colors}"
        count += 1
        idx = pos + 4
    assert count >= 1


def test_real_compiler_standard_native_analog_auto_thumb(tmp_path):
    toolkit = load_toolkit(TOOLKIT_DIR)
    out = tmp_path / "std"
    bin_path = build_native(
        COMPILER_DIR, TOOLKIT_DIR, out, "746990001", WINE, LAUNCHER, title="SmokeAuto", thumbnail_colors=None
    )
    data = bin_path.read_bytes()
    assert len(data) <= toolkit.MAX_WATCHFACE_BIN_BYTES
    _assert_palette_strip_headers(data)
    desc = verify_native(data, out / "project" / "analog-smoke.fprj", "746990001", toolkit)
    assert desc.preview_span[1] - desc.preview_span[0] <= 65536
    validation = json.loads((out / "validation.json").read_text(encoding="utf-8"))
    assert validation["status"] == "VALIDATION_OK"
    assert validation["device_tested"] is False


def test_real_compiler_editor_analog_edge_cases(tmp_path):
    toolkit = load_toolkit(TOOLKIT_DIR)
    compiler = CompilerConfig(
        compiler_dir=COMPILER_DIR,
        toolkit_dir=TOOLKIT_DIR,
        wine=WINE, wine_launcher=LAUNCHER,
        builds_dir=tmp_path / "builds",
    )

    # 255-color colorful gradient background (verifies commit 43f1459 43082000 header fix).
    bg = Image.new("RGBA", CANVAS, (0, 0, 0, 255))
    for i in range(255):
        bg.putpixel((i % CANVAS[0], i // CANVAS[0]), (i, (i * 5) % 256, (i * 11) % 256, 255))

    # Wide hands with a thin antialiased second hand (peak alpha 240) and solid opaque square cap.
    hour = Image.new("RGBA", WIDE_HANDS[0].size, (0, 0, 0, 0))
    ImageDraw.Draw(hour).rectangle((26, 150, 38, 260), fill=(245, 240, 220, 255))
    minute = Image.new("RGBA", WIDE_HANDS[1].size, (0, 0, 0, 0))
    ImageDraw.Draw(minute).rectangle((36, 120, 44, 265), fill=(120, 220, 230, 255))
    second = Image.new("RGBA", WIDE_HANDS[2].size, (0, 0, 0, 0))
    for y in range(100, 265):
        second.putpixel((22, y), (255, 95, 80, 240))
        second.putpixel((21, y), (255, 95, 80, 120))
        second.putpixel((23, y), (255, 95, 80, 120))
    cap = Image.new("RGBA", WIDE_CAP_SIZE, (40, 80, 120, 255))

    # Flattened payload (only background + hands + center, no ticks/numbers/letters).
    payload = {
        "mode": "bin",
        "geometry": "wide",
        "decorationOrder": ["background"],
        "title": "EditorEdge",
        "faceId": "746990002",
        "complications": True,
        "dataAboveHands": True,
        "glyphs": _sample_glyphs(),
        "layers": {
            "background": _encoded(bg),
            "hour": _encoded(hour),
            "minute": _encoded(minute),
            "second": _encoded(second),
            "center": _encoded(cap),
        },
        "hidden": [],
    }
    data, media_type, headers = export_artifact(payload, compiler)
    assert media_type == "application/octet-stream"
    assert headers["X-Watchface-Status"] == "VALIDATION_OK"
    assert len(data) <= toolkit.MAX_WATCHFACE_BIN_BYTES
    _assert_palette_strip_headers(data)

    build_dir = next(compiler.builds_dir.iterdir()) / "build"
    desc = verify_native(data, build_dir / "project" / "analog-smoke.fprj", "746990002", toolkit)
    assert desc.preview_span[1] - desc.preview_span[0] <= 65536


@pytest.mark.parametrize("with_data", [False, True])
def test_real_compiler_editor_digital(tmp_path, with_data):
    toolkit = load_toolkit(TOOLKIT_DIR)
    compiler = CompilerConfig(
        compiler_dir=COMPILER_DIR,
        toolkit_dir=TOOLKIT_DIR,
        wine=WINE, wine_launcher=LAUNCHER,
        builds_dir=tmp_path / "builds",
    )
    clock = DigitalGeometry(65, 190, 64, 110)
    clock_glyphs = {}
    for name, size in clock.glyph_sizes().items():
        img = Image.new("RGBA", size, (0, 0, 0, 0))
        ImageDraw.Draw(img).rectangle((4, 8, size[0] - 5, size[1] - 9), fill=(255, 220, 120, 255))
        clock_glyphs[name] = _encoded(img)
    bg = example_images()["background"]
    payload = {
        "faceType": "digital",
        "mode": "bin",
        "title": "DigitalReal",
        "faceId": "746990004" if with_data else "746990003",
        "clock": asdict(clock),
        "clockVisible": True,
        "background": _encoded(bg),
        "clockGlyphs": clock_glyphs,
    }
    if with_data:
        payload["complications"] = True
        payload["glyphs"] = _sample_glyphs()

    data, media_type, headers = export_artifact(payload, compiler)
    assert media_type == "application/octet-stream"
    assert headers["X-Watchface-Status"] == "VALIDATION_OK"
    assert len(data) <= toolkit.MAX_WATCHFACE_BIN_BYTES
    build_dir = next(compiler.builds_dir.iterdir()) / "build"
    bin_path = build_dir / "digital.bin"
    verify_digital(bin_path, build_dir / "project" / "digital.fprj", toolkit)


@pytest.mark.parametrize("keys", [("steps",), ("stress",), tuple(m.id for m in MODULES if not m.preview_only and m.id not in SPLIT_DATE_IDS)])
def test_real_module_layout(tmp_path, keys):
    compiler = CompilerConfig(COMPILER_DIR, TOOLKIT_DIR, tmp_path, WINE, LAUNCHER)
    chosen = [m for m in MODULES if m.id in keys]
    modules = [dict(id=m.id, x=m.panel[0], y=m.panel[1]) for m in chosen]
    if keys == ("steps",):
        modules[0].update(x=128, y=319)
    data, _, headers = export_artifact({
        "mode": "bin", "faceId": "746990112", "title": "Test3652",
        "layers": {key: _encoded(image) for key, image in example_images().items()},
        "complications": True, "dataModules": modules, "experimentalStress": True,
        "glyphs": _sample_glyphs(), "dataAboveHands": len(chosen) > 1,
    }, compiler)
    assert headers["X-Watchface-Status"] == "VALIDATION_OK"
    build = next(tmp_path.iterdir()) / "build"
    report = json.loads((build / "validation.json").read_text())
    assert not report["device_tested"]
    assert report["complication_sources"] == [
        n.source for m in chosen for n in m.numbers
    ] + (["2012"] if "date" in keys else [])
    verify_native(data, build / "project" / "analog-smoke.fprj", "746990112", load_toolkit(TOOLKIT_DIR))


def test_real_compiler_stress_vs_battery_single_byte_diff(tmp_path):
    compiler = CompilerConfig(COMPILER_DIR, TOOLKIT_DIR, tmp_path, WINE, LAUNCHER)
    base_layers = {key: _encoded(image) for key, image in example_images().items()}
    glyphs = _sample_glyphs()
    bat_data, _, _ = export_artifact({
        "mode": "bin", "faceId": "746990211", "title": "DiffBat",
        "layers": base_layers, "complications": True,
        "dataModules": [dict(id="battery", x=161, y=55)], "glyphs": glyphs,
    }, compiler)
    str_data, _, _ = export_artifact({
        "mode": "bin", "faceId": "746990211", "title": "DiffBat",
        "layers": base_layers, "complications": True, "experimentalStress": True,
        "dataModules": [dict(id="stress", x=161, y=55)], "glyphs": glyphs,
    }, compiler)
    assert len(bat_data) == len(str_data)
    diffs = [(i, bat_data[i], str_data[i]) for i in range(len(bat_data)) if bat_data[i] != str_data[i]]
    # Only the source ID byte inside section 7 differs between 0841 (battery) and 0826 (stress).
    assert len(diffs) == 1 and diffs[0][1] == 0x41 and diffs[0][2] == 0x26


def test_real_compiler_month_name_and_weekday(tmp_path):
    compiler = CompilerConfig(COMPILER_DIR, TOOLKIT_DIR, tmp_path, WINE, LAUNCHER)
    glyphs = _sample_glyphs()
    for index, name in enumerate(MONTHS, 1):
        image = Image.new("RGBA", MONTH_SIZE)
        ImageDraw.Draw(image).rectangle((4, 4, 43, 19), fill=(240, index * 19, 137, 255))
        glyphs[name] = _encoded(image)
    _, _, headers = export_artifact({
        "mode": "bin", "faceId": "746990214", "title": "MonthNames",
        "layers": {key: _encoded(image) for key, image in example_images().items()},
        "dataModules": [dict(id="date", x=149, y=111, dateParts=dict(
            monthName=[163, 118], day=[215, 118], weekday=[170, 146],
        ))],
        "glyphs": glyphs,
    }, compiler)
    assert headers["X-Watchface-Status"] == "VALIDATION_OK"
    build = next(tmp_path.iterdir()) / "build"
    report = json.loads((build / "validation.json").read_text(encoding="utf-8"))
    assert report["complication_sources"] == ["1812", "2012", "1012"]
    assert not report["device_tested"]


def test_real_compiler_weekday_only_and_multi_style_mixed_z(tmp_path):
    toolkit = load_toolkit(TOOLKIT_DIR)
    compiler = CompilerConfig(COMPILER_DIR, TOOLKIT_DIR, tmp_path, WINE, LAUNCHER)
    base_layers = {key: _encoded(image) for key, image in example_images().items()}

    # Weekday only (zero numeric widgets)
    week_glyphs = {k: v for k, v in _sample_glyphs().items() if k.startswith("weekday-")}
    wd_data, _, wd_headers = export_artifact({
        "mode": "bin", "faceId": "746990212", "title": "WeekOnly",
        "layers": base_layers, "complications": True,
        "dataModules": [dict(id="weekday", x=161, y=164)], "glyphs": week_glyphs,
    }, compiler)
    assert wd_headers["X-Watchface-Status"] == "VALIDATION_OK"
    wd_build = next(p for p in tmp_path.iterdir() if p.name.startswith("weekonly")) / "build"
    verify_native(wd_data, wd_build / "project" / "analog-smoke.fprj", "746990212", toolkit)

    # Two independent digit lists with different sizes and mixed z-order
    multi_glyphs = _sample_glyphs()
    for i in range(10):
        img = Image.new("RGBA", (18, 30), (0, 0, 0, 0))
        ImageDraw.Draw(img).rectangle((2, 3, 15, 26), fill=(120, 240, 140, 255))
        multi_glyphs[f"s1-data-{i}.png"] = _encoded(img)
    ms_data, _, ms_headers = export_artifact({
        "mode": "bin", "faceId": "746990213", "title": "MultiStyle",
        "layers": base_layers, "complications": True, "dataAboveHands": False,
        "dataModules": [
            dict(id="battery", x=161, y=55, digitSize=[14, 24], listKey="", aboveHands=False),
            dict(id="steps", x=108, y=359, digitSize=[18, 30], listKey="s1", aboveHands=True),
        ],
        "glyphs": multi_glyphs,
    }, compiler)
    assert ms_headers["X-Watchface-Status"] == "VALIDATION_OK"
    ms_build = next(p for p in tmp_path.iterdir() if p.name.startswith("multistyle")) / "build"
    verify_native(ms_data, ms_build / "project" / "analog-smoke.fprj", "746990213", toolkit)


@pytest.mark.parametrize("face_id,modules", [
    ("746990214", [dict(id="battery", x=161, y=55)]),
    ("746990215", [
        dict(id="battery", x=140, y=60, number=dict(count=4, alignment=2, spacing=3, blanking=False, angle=-15)),
        dict(id="steps", x=128, y=340, number=dict(count=6, alignment=0, spacing=2, blanking=True)),
    ]),
])
def test_real_compiler_digital_custom_modules(tmp_path, face_id, modules):
    toolkit = load_toolkit(TOOLKIT_DIR)
    compiler = CompilerConfig(COMPILER_DIR, TOOLKIT_DIR, tmp_path, WINE, LAUNCHER)
    clock = DigitalGeometry(65, 190, 64, 110)
    clock_glyphs = {}
    for name, size in clock.glyph_sizes().items():
        img = Image.new("RGBA", size, (0, 0, 0, 0))
        ImageDraw.Draw(img).rectangle((4, 8, size[0] - 5, size[1] - 9), fill=(255, 220, 120, 255))
        clock_glyphs[name] = _encoded(img)
    export_artifact({
        "faceType": "digital", "mode": "bin", "title": "DigCustom", "faceId": face_id,
        "clock": asdict(clock), "clockVisible": True,
        "background": _encoded(example_images()["background"]),
        "clockGlyphs": clock_glyphs,
        "complications": True, "dataModules": modules, "glyphs": _sample_glyphs(), "glyphOpacity": {"data": 70},
        "aod": {
            "background": _encoded(example_images()["background"]),
            "complications": True,
            "dataModules": [dict(id="day", x=141, y=335), dict(id="weekday", x=210, y=335)],
            "glyphs": _sample_glyphs(),
        },
    }, compiler)
    build_dir = next(tmp_path.iterdir()) / "build"
    verify_digital(build_dir / "digital.bin", build_dir / "project" / "digital.fprj", toolkit)
    aod_xml = (build_dir / "project" / "AOD" / "AOD.fprj").read_text(encoding="utf-8")
    assert 'Name="DataDay"' in aod_xml and 'Name="DataWeekday"' in aod_xml
    with Image.open(build_dir / "project" / "images" / "data-0.png") as glyph:
        assert glyph.getchannel("A").getextrema() == (0, 178)

