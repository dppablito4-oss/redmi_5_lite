import base64
import io
import zipfile

import pytest
from PIL import Image

from watchfaces.editor import export, png_bytes, prepare_import
from watchfaces.editor_assets import example_images
from watchfaces.validate import validate_previews, validate_project


def encoded(image: Image.Image) -> str:
    return base64.b64encode(png_bytes(image)).decode("ascii")


def test_import_reduces_large_image_and_preserves_transparency():
    source = Image.new("RGBA", (4080, 2040), (46, 84, 160, 115))
    result = prepare_import(png_bytes(source))
    assert result.size == (2048, 1024)
    assert result.mode == "RGBA"
    assert result.getchannel("A").getextrema() == (115, 115)


def test_export_produces_a_valid_native_project_and_independent_layers(tmp_path):
    images = example_images()
    marker = (255, 0, 255, 255)
    images["numbers"].putpixel((1, 1), marker)
    layers = {key: encoded(image) for key, image in images.items()}
    payload = {"mode": "project", "layers": layers, "hidden": ["numbers"],
               "title": "Orbita", "faceId": "746000001"}
    with zipfile.ZipFile(io.BytesIO(export(payload))) as archive:
        archive.extractall(tmp_path)
    assert validate_project(tmp_path / "analog-smoke.fprj") == "746000001"
    validate_previews(tmp_path, native=True)
    assert len(list((tmp_path / "capas").glob("*.png"))) == 7
    with Image.open(tmp_path / "capas/numbers.png") as numbers, Image.open(tmp_path / "images/background.png") as bg:
        assert numbers.getpixel((1, 1)) == marker
        assert bg.getpixel((1, 1)) != marker


def test_hidden_hand_blocks_project_but_can_be_exported_as_png():
    layers = {key: encoded(image) for key, image in example_images().items()}
    payload = {"mode": "project", "layers": layers, "hidden": ["minute"],
               "title": "Orbita", "faceId": "746000001"}
    with pytest.raises(ValueError, match="Activa el horario"):
        export(payload)
    with zipfile.ZipFile(io.BytesIO(export({**payload, "mode": "png"}))) as archive:
        assert len(archive.namelist()) == 7
        assert "capas/minute.png" in archive.namelist()
