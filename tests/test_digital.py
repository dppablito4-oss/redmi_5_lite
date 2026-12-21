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
