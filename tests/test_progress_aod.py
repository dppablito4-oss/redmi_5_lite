"""Unit and real EasyFace 4.51 integration tests for native Shape 42 progress widgets and AOD."""

import json
import os
from pathlib import Path
import struct

import pytest
from PIL import Image, ImageDraw

from watchfaces.assets import CANVAS, NATIVE_GEOMETRY, make_assets
from watchfaces.binary import load_toolkit
from watchfaces.complications import DIGIT_SIZE, DIGITS, WEEKDAY_SIZE, WEEKDAYS, read_modules
from watchfaces.digital import DigitalGeometry, write_digital_project
from watchfaces.native import build_native, verify_digital, verify_native
from watchfaces.progress import ProgressWidget, progress_from_xml, read_progress
from watchfaces.project import project_xml
from watchfaces.validate import validate_project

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


def _make_arc_and_bar() -> tuple[ProgressWidget, ProgressWidget]:
    return read_progress([
        {
            "id": "bat1",
            "kind": "arc",
            "source": "0841",
            "x": 115,
            "y": 161,
            "width": 180,
            "height": 180,
            "rangeMin": 0,
            "rangeMax": 100,
            "radius": 86,
            "lineWidth": 10,
            "startAngle": -135,
            "endAngle": 135,
            "roundCaps": True,
            "aboveHands": False,
        },
        {
            "id": "steps1",
            "kind": "bar",
            "source": "0821",
            "x": 115,
            "y": 356,
            "width": 180,
            "height": 20,
            "rangeMin": 0,
            "rangeMax": 10000,
            "radius": 90,
            "lineWidth": 8,
            "startAngle": 0,
            "endAngle": 100,
            "roundCaps": False,
            "aboveHands": True,
        },
    ])


def test_progress_validation_and_xml_round_trip():
    arc, bar = _make_arc_and_bar()
    root = project_xml("746888001", native=True, title="ProgTest", progress=(arc, bar))
    parsed = progress_from_xml(root)
    assert parsed == (arc, bar)

    with pytest.raises(ValueError, match="Rango inválido"):
        ProgressWidget("bad", "arc", "0841", 10, 10, 100, 100, 50, 50, 40, 6, -90, 90)
    with pytest.raises(ValueError, match="sale del lienzo"):
        ProgressWidget("bad", "bar", "0821", 300, 10, 150, 20, 0, 100, 70, 6, 0, 100)
    with pytest.raises(ValueError, match="no admitida"):
        read_progress([{"id": "x", "kind": "arc", "source": "9999", "x": 10, "y": 10, "width": 80, "height": 80}])


@pytest.mark.skipif(not TOOLS_AVAILABLE, reason="Se necesitan EasyFace 4.51 y toolkit")
def test_real_compiler_analog_with_arc_bar_modules_and_aod(tmp_path):
    src = tmp_path / "src"
    aod_src = tmp_path / "aod"
    make_assets(src, native=True)
    make_assets(aod_src, native=True)
    (aod_src / "second.png").unlink()

    arc, bar = _make_arc_and_bar()
    Image.new("RGBA", (arc.width, arc.height), (230, 180, 80, 255)).save(src / arc.image_name)
    Image.new("RGBA", (bar.width, bar.height), (80, 220, 230, 255)).save(src / bar.image_name)

    for name in DIGITS:
        img = Image.new("RGBA", DIGIT_SIZE, (0, 0, 0, 0))
        ImageDraw.Draw(img).rectangle((3, 3, DIGIT_SIZE[0] - 4, DIGIT_SIZE[1] - 4), fill=(240, 240, 240, 255))
        img.save(src / name)
    for name in WEEKDAYS:
        img = Image.new("RGBA", WEEKDAY_SIZE, (0, 0, 0, 0))
        ImageDraw.Draw(img).rectangle((8, 4, WEEKDAY_SIZE[0] - 9, WEEKDAY_SIZE[1] - 5), fill=(240, 240, 240, 255))
        img.save(src / name)

    selection = read_modules([{"id": "battery", "x": 161, "y": 55}])
    out = tmp_path / "build"
    bin_path = build_native(
        COMPILER_DIR, TOOLKIT_DIR, out, "746888002", WINE, LAUNCHER,
        source_images=src, title="ProgAOD", complications=selection,
        progress=(arc, bar), aod_images=aod_src,
    )
    toolkit = load_toolkit(TOOLKIT_DIR)
    desc = verify_native(bin_path.read_bytes(), out / "project" / "analog-smoke.fprj", "746888002", toolkit)
    assert desc.screen_count == 2
    assert validate_project(out / "project" / "analog-smoke.fprj") == "746888002"
    validation = json.loads((out / "validation.json").read_text(encoding="utf-8"))
    assert validation["status"] == "VALIDATION_OK"
    assert validation["has_aod"] is True
    assert validation["progress_sources"] == ["0841", "0821"]
    assert validation["device_tested"] is False


@pytest.mark.skipif(not TOOLS_AVAILABLE, reason="Se necesitan EasyFace 4.51 y toolkit")
def test_real_compiler_digital_with_bar_and_aod(tmp_path):
    proj_dir = tmp_path / "proj"
    (proj_dir / "images").mkdir(parents=True)
    aod_dir = proj_dir / "AOD"
    (aod_dir / "images").mkdir(parents=True)

    geom = DigitalGeometry(90, 180, 48, 80)
    bg = Image.new("RGBA", CANVAS, (0, 0, 0, 255))
    bg.save(proj_dir / "images" / "background.png")
    bg.save(aod_dir / "images" / "background.png")
    for name, size in geom.glyph_sizes().items():
        img = Image.new("RGBA", size, (0, 0, 0, 0))
        ImageDraw.Draw(img).rectangle((8, 12, size[0] - 9, size[1] - 13), fill=(240, 240, 240, 255))
        img.save(proj_dir / "images" / name)
        img.save(aod_dir / "images" / name)

    _, bar = _make_arc_and_bar()
    Image.new("RGBA", (bar.width, bar.height), (56, 189, 248, 255)).save(proj_dir / "images" / bar.image_name)

    project = write_digital_project(proj_dir, "746888003", "DigProgAOD", geom, progress=(bar,))
    write_digital_project(aod_dir, "746888003", "DigProgAOD", geom, filename="AOD.fprj", is_aod=True)
    out = tmp_path / "out"
    bin_path = build_native(
        COMPILER_DIR, TOOLKIT_DIR, out, "746888003", WINE, LAUNCHER, digital_project=project,
    )
    toolkit = load_toolkit(TOOLKIT_DIR)
    verify_digital(bin_path, out / "project" / "digital.fprj", toolkit)
    validation = json.loads((out / "validation.json").read_text(encoding="utf-8"))
    assert validation["status"] == "VALIDATION_OK"
    assert validation["has_aod"] is True
    assert validation["progress_sources"] == ["0821"]
    assert struct.unpack_from("<H", bin_path.read_bytes(), 0x1C)[0] == 2
