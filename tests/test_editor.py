import base64
import http.client
import io
import threading
import zipfile

import pytest
from PIL import Image, ImageDraw

from watchfaces.editor import EditorServer, export, png_bytes, prepare_import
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
    assert len(list((tmp_path / "capas").glob("*.png"))) == 8
    assert (tmp_path / "capas/ticks.png").is_file()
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
        assert len(archive.namelist()) == 8
        assert "capas/minute.png" in archive.namelist()


def test_editing_width_is_preserved_in_png_and_recentered_for_wide_project(tmp_path):
    images = example_images()
    hand = Image.new("RGBA", (101, 430))
    ImageDraw.Draw(hand).line(((25, 128), (50, 215), (70, 202)), fill="cyan", width=3)
    images["hour"] = hand
    payload = {"mode": "project", "geometry": "wide",
               "layers": {key: encoded(image) for key, image in images.items()},
               "title": "Orbita", "faceId": "746000001"}
    with zipfile.ZipFile(io.BytesIO(export(payload))) as archive:
        archive.extractall(tmp_path)
    assert validate_project(tmp_path / "analog-smoke.fprj") == "746000001"
    validate_previews(tmp_path, native=True, wide_hands=True)
    with Image.open(tmp_path / "capas/hour.png") as raw, Image.open(tmp_path / "images/hour.png") as native:
        assert raw.size == (101, 430)
        assert native.size == (64, 502)
        assert native.getpixel((32, 251)) == raw.getpixel((50, 215))
        assert native.getpixel((7, 164)) == raw.getpixel((25, 128))


def test_visible_art_outside_native_profile_is_rejected_instead_of_cropped():
    images = example_images()
    hand = Image.new("RGBA", (130, 502))
    ImageDraw.Draw(hand).line(((65, 251), (30, 180)), fill="lime", width=3)
    images["hour"] = hand
    payload = {"mode": "project", "geometry": "wide",
               "layers": {key: encoded(image) for key, image in images.items()},
               "title": "Orbita", "faceId": "746000001"}
    with pytest.raises(ValueError, match="Horario: hay arte fuera del recurso nativo"):
        export(payload)
    with zipfile.ZipFile(io.BytesIO(export({**payload, "mode": "png"}))) as archive:
        assert archive.read("capas/hour.png") == png_bytes(hand)



def test_server_only_answers_the_local_editor_and_stays_inside_dist(tmp_path):
    dist = tmp_path / "dist"
    (dist / "assets").mkdir(parents=True)
    (dist / "index.html").write_text("ok", encoding="utf-8")
    (tmp_path / "secret.txt").write_text("secret", encoding="utf-8")
    with EditorServer(0, dist) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            def status(method: str, path: str, **headers: str) -> int:
                connection = http.client.HTTPConnection("127.0.0.1", server.server_port, timeout=5)
                connection.putrequest(method, path, skip_host=True)
                for name, value in {"Host": server.host, **headers}.items():
                    connection.putheader(name, value)
                connection.putheader("Content-Length", "0")
                connection.endheaders()
                code = connection.getresponse().status
                connection.close()
                return code

            assert status("GET", "/") == 200
            assert status("GET", "/", Host="evil.example") == 403
            assert status("GET", "/", Origin="http://evil.example") == 403
            assert status("POST", "/api/export", Origin="http://evil.example") == 403
            assert status("GET", "/assets/../../secret.txt") == 404
            assert status("GET", "/assets/..%2f..%2fsecret.txt") == 404
        finally:
            server.shutdown()
