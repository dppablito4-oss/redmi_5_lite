"""End-to-end integration tests against the real local EasyFace 4.51 compiler and toolkit."""

import base64
from dataclasses import asdict
import json
from pathlib import Path
import struct

import pytest
from PIL import Image, ImageDraw

from watchfaces.assets import CANVAS, WIDE_CAP_SIZE, WIDE_HANDS
from watchfaces.binary import load_toolkit
from watchfaces.complications import DIGIT_SIZE, DIGITS, WEEKDAY_SIZE, WEEKDAYS
from watchfaces.digital import DigitalGeometry
from watchfaces.editor import CompilerConfig, export_artifact, png_bytes
from watchfaces.editor_assets import example_images
from watchfaces.native import PALETTE_STRIPS, build_native, verify_digital, verify_native

COMPILER_DIR = Path("external/easyface-4.51")
TOOLKIT_DIR = Path("external/xiaomi-watchface-toolkit")
TOOLS_AVAILABLE = (
    (COMPILER_DIR / "Compiler.exe").is_file()
    and (COMPILER_DIR / "DeviceInfo.db").is_file()
    and (TOOLKIT_DIR / "xiaomi_bin_fixer.py").is_file()
)

pytestmark = pytest.mark.skipif(
    not TOOLS_AVAILABLE,
    reason="EasyFace 4.51 Compiler.exe o xiaomi_bin_fixer.py no están instalados localmente.",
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
        COMPILER_DIR, TOOLKIT_DIR, out, "746990001", title="SmokeAuto", thumbnail_colors=None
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
