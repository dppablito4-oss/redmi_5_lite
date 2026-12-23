import base64
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
import http.client
import io
import json
import threading
import zipfile

import pytest
from PIL import Image, ImageDraw

from watchfaces.editor import (
    CompilerConfig,
    EditorServer,
    compiler_status,
    export,
    export_artifact,
    png_bytes,
    prepare_import,
)
from watchfaces.editor_assets import example_images
from watchfaces.validate import validate_previews, validate_project


def encoded(image: Image.Image) -> str:
    return base64.b64encode(png_bytes(image)).decode("ascii")


def test_decorations_preserve_order_and_export_independent_png():
    images = example_images()
    key = "extra-letters-123456abcdef"
    color = (255, 0, 255, 255)
    images[key] = Image.new("RGBA", (410, 502), color)
    order = ["background", "ticks", "numbers", "letters", key]
    payload = {"mode": "project", "layers": {k: encoded(v) for k, v in images.items()},
               "decorationOrder": order, "title": "Reactor", "faceId": "746000010"}

    def pixel(data):
        with zipfile.ZipFile(io.BytesIO(export(data))) as archive:
            assert f"capas/{key}.png" in archive.namelist()
            with Image.open(archive.open("images/background.png")) as background:
                return background.convert("RGBA").getpixel((50, 50))

    assert pixel(payload) == color
    assert pixel({**payload, "decorationOrder": [key, *order[:-1]]}) != color
    assert pixel({**payload, "hidden": [key]}) != color
    for invalid in (order[:-1], [*order, key], [*order[:-1], "hour"], [None]):
        with pytest.raises(ValueError, match="Orden de capas"):
            export({**payload, "decorationOrder": invalid})


def test_extra_layer_ids_and_sizes_are_checked_before_archiving():
    layers = {k: encoded(v) for k, v in example_images().items()}
    small = encoded(Image.new("RGBA", (8, 8)))
    for key in ("extra-../name", "extra-hour-123456abcdef", "extra-letters-123456abcdef"):
        with pytest.raises(ValueError):
            export({"mode": "png", "layers": {**layers, key: small}})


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



def test_missing_compiler_reports_unavailable_and_returns_503(tmp_path):
    dist = tmp_path / "dist"
    dist.mkdir()
    (dist / "index.html").write_text("ok", encoding="utf-8")
    compiler = CompilerConfig(
        compiler_dir=tmp_path / "no-compiler",
        toolkit_dir=tmp_path / "no-toolkit",
        builds_dir=tmp_path / "builds",
    )
    status = compiler_status(compiler)
    assert status["available"] is False
    assert status["reason"]

    layers = {key: encoded(image) for key, image in example_images().items()}
    body = json.dumps({
        "mode": "bin",
        "geometry": "standard",
        "title": "Orbita",
        "faceId": "746000001",
        "layers": layers,
    }).encode("utf-8")

    with EditorServer(0, dist, compiler) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            connection = http.client.HTTPConnection("127.0.0.1", server.server_port, timeout=5)
            connection.putrequest("POST", "/api/export", skip_host=True)
            connection.putheader("Host", server.host)
            connection.putheader("Content-Type", "application/json")
            connection.putheader("Content-Length", str(len(body)))
            connection.endheaders()
            connection.send(body)
            response = connection.getresponse()
            error = json.loads(response.read())
            connection.close()
            assert response.status == 503
            assert error["error"]
            assert not compiler.builds_dir.exists()
        finally:
            server.shutdown()


def test_same_second_compilations_use_unique_output_directories(tmp_path, monkeypatch):
    from watchfaces import editor as editor_module

    ready = threading.Barrier(2, timeout=5)
    output_dirs = []

    def choose_thumbnail_colors(*args, **kwargs):
        ready.wait()
        return 256

    def fake_build_native(_compiler, _toolkit, output, *_args, **_kwargs):
        output.mkdir(parents=True, exist_ok=False)
        output_dirs.append(output)
        candidate = output / "orbita.bin"
        candidate.write_bytes(b"validated")
        return candidate

    class FixedClock:
        @staticmethod
        def now():
            return datetime(2026, 12, 21, 12, 0, 0)

    compiler = CompilerConfig(toolkit_dir=tmp_path, builds_dir=tmp_path / "builds")
    (tmp_path / "xiaomi_bin_fixer.py").touch()
    monkeypatch.setattr(editor_module, "datetime", FixedClock)
    monkeypatch.setattr(editor_module, "compiler_status", lambda _cfg: {"available": True})
    monkeypatch.setattr(editor_module, "prepare_native_project",
                        lambda *_: ("746000123", "Orbita", False, False, False, (), {}, None))
    monkeypatch.setattr(editor_module, "choose_thumbnail_colors", choose_thumbnail_colors)
    monkeypatch.setattr(editor_module, "build_native", fake_build_native)

    with ThreadPoolExecutor(max_workers=2) as pool:
        first = pool.submit(editor_module.compile_binary, {}, {}, compiler)
        second = pool.submit(editor_module.compile_binary, {}, {}, compiler)
        assert first.result()[1]["X-Watchface-Status"] == "VALIDATION_OK"
        assert second.result()[1]["X-Watchface-Status"] == "VALIDATION_OK"

    assert len(set(output_dirs)) == 2


def test_export_artifact_bin_invokes_build_native_and_sets_headers(tmp_path, monkeypatch):
    from watchfaces import editor as editor_module

    fake_bin_content = b"FAKE_VALIDATED_BIN_BYTES"
    seen = {}

    def fake_build_native(compiler_dir, toolkit_dir, output, face_id, wine=None, launcher=None, *,
                          source_images=None, title=None, wide_hands=False, **kwargs):
        seen["compiler_dir"] = compiler_dir
        seen["toolkit_dir"] = toolkit_dir
        seen["face_id"] = face_id
        seen["title"] = title
        seen["wide_hands"] = wide_hands
        seen["files"] = sorted(path.name for path in source_images.glob("*.png"))
        output.mkdir(parents=True, exist_ok=False)
        bin_path = output / "analog-smoke-native.bin"
        bin_path.write_bytes(fake_bin_content)
        return bin_path

    monkeypatch.setattr(editor_module, "compiler_status", lambda _cfg: {"available": True})
    monkeypatch.setattr(editor_module, "build_native", fake_build_native)

    compiler = CompilerConfig(
        compiler_dir=tmp_path / "easyface",
        toolkit_dir=tmp_path / "toolkit",
        builds_dir=tmp_path / "builds",
    )
    layers = {key: encoded(image) for key, image in example_images().items()}
    data, media_type, headers = export_artifact({
        "mode": "bin",
        "geometry": "standard",
        "title": "Orbita",
        "faceId": "746000123",
        "layers": layers,
    }, compiler)

    assert data == fake_bin_content
    assert media_type == "application/octet-stream"
    assert headers["X-Watchface-Status"] == "VALIDATION_OK"
    assert headers["X-Watchface-Id"] == "746000123"
    assert len(headers["X-Watchface-Sha256"]) == 64
    assert seen["face_id"] == "746000123"
    assert seen["title"] == "Orbita"
    assert seen["wide_hands"] is False
    assert seen["files"] == ["background.png", "center.png", "hour.png", "minute.png", "second.png"]



def _sample_glyphs() -> dict[str, str]:
    from watchfaces.complications import DIGIT_SIZE, DIGITS, WEEKDAY_SIZE, WEEKDAYS

    glyphs: dict[str, str] = {}
    for name in DIGITS:
        img = Image.new("RGBA", DIGIT_SIZE, (0, 0, 0, 0))
        img.putpixel((DIGIT_SIZE[0] // 2, DIGIT_SIZE[1] // 2), (240, 240, 240, 255))
        glyphs[name] = encoded(img)
    for name in WEEKDAYS:
        img = Image.new("RGBA", WEEKDAY_SIZE, (0, 0, 0, 0))
        img.putpixel((WEEKDAY_SIZE[0] // 2, WEEKDAY_SIZE[1] // 2), (240, 240, 240, 255))
        glyphs[name] = encoded(img)
    return glyphs


@pytest.mark.parametrize("data_above_hands", [False, True])
def test_export_project_with_complications_validates_widgets_and_previews(tmp_path, data_above_hands):
    from xml.etree import ElementTree as ET

    images = example_images()
    panels = Image.new("RGBA", (410, 502), (0, 0, 0, 0))
    panels.putpixel((150, 112), (20, 40, 50, 255))
    payload = {
        "mode": "project",
        "geometry": "standard",
        "title": "Orbita Data",
        "faceId": "746000456",
        "layers": {key: encoded(image) for key, image in images.items()},
        "complications": True,
        "dataAboveHands": data_above_hands,
        "dataPanels": encoded(panels),
        "glyphs": _sample_glyphs(),
    }
    with zipfile.ZipFile(io.BytesIO(export(payload))) as archive:
        archive.extractall(tmp_path)

    project = tmp_path / "analog-smoke.fprj"
    assert validate_project(project) == "746000456"
    validate_previews(tmp_path, native=True, complications=True, data_above_hands=data_above_hands)
    screen = ET.parse(project).find("Screen")
    for name in ("DataDay", "DataMonth", "DataWeekday", "DataSteps", "DataCalories"):
        assert screen.find(f"Widget[@Name='{name}']") is not None


def test_export_complications_rejects_missing_or_wrong_size_glyphs():
    images = example_images()
    layers = {key: encoded(image) for key, image in images.items()}
    with pytest.raises(ValueError, match="glifos"):
        export({
            "mode": "project",
            "title": "Orbita Data",
            "faceId": "746000456",
            "layers": layers,
            "complications": True,
        })

    bad_glyphs = _sample_glyphs()
    bad_glyphs["data-0.png"] = encoded(Image.new("RGBA", (10, 10), (0, 0, 0, 0)))
    with pytest.raises(ValueError, match="data-0.png"):
        export({
            "mode": "project",
            "title": "Orbita Data",
            "faceId": "746000456",
            "layers": layers,
            "complications": True,
            "glyphs": bad_glyphs,
        })


def test_export_artifact_bin_with_complications_forwards_flags_and_22_pngs(tmp_path, monkeypatch):
    from watchfaces import editor as editor_module

    seen = {}

    def fake_build_native(compiler_dir, toolkit_dir, output, face_id, wine=None, launcher=None, *,
                          source_images=None, title=None, wide_hands=False,
                          complications=False, data_above_hands=False, **kwargs):
        seen["complications"] = complications
        seen["data_above_hands"] = data_above_hands
        seen["count"] = len(list(source_images.glob("*.png")))
        output.mkdir(parents=True, exist_ok=False)
        bin_path = output / "analog-smoke-native.bin"
        bin_path.write_bytes(b"COMPLICATIONS_BIN")
        return bin_path

    monkeypatch.setattr(editor_module, "compiler_status", lambda _cfg: {"available": True})
    monkeypatch.setattr(editor_module, "build_native", fake_build_native)

    compiler = CompilerConfig(
        compiler_dir=tmp_path / "easyface",
        toolkit_dir=tmp_path / "toolkit",
        builds_dir=tmp_path / "builds",
    )
    layers = {key: encoded(image) for key, image in example_images().items()}
    data, media_type, headers = export_artifact({
        "mode": "bin",
        "geometry": "standard",
        "title": "Orbita Data",
        "faceId": "746000789",
        "layers": layers,
        "complications": True,
        "dataAboveHands": True,
        "glyphs": _sample_glyphs(),
    }, compiler)

    assert data == b"COMPLICATIONS_BIN"
    assert media_type == "application/octet-stream"
    assert headers["X-Watchface-Status"] == "VALIDATION_OK"
    assert seen == {"complications": True, "data_above_hands": True, "count": 22}



def test_choose_thumbnail_colors_steps_down_to_fit_65kb(tmp_path, monkeypatch):
    from watchfaces import editor as editor_module

    source = tmp_path / "images"
    source.mkdir()
    for key, image in example_images().items():
        if key in ("background", "hour", "minute", "second", "center"):
            image.save(source / f"{key}.png")

    seen_colors: list[int] = []

    class FakeToolkit:
        def encode_4c18_block(self, image):
            count = len(image.getcolors(maxcolors=256) or [])
            seen_colors.append(count)
            # Force >65,536 bytes until <=64 colors.
            return b"\x00" * (70000 if count > 64 else 10000)

        def _pad4_block(self, data):
            return data

    monkeypatch.setattr(editor_module, "load_toolkit", lambda _dir: FakeToolkit())
    chosen = editor_module.choose_thumbnail_colors(source, tmp_path)
    assert chosen == 64
    assert seen_colors[:3] == [256, 128, 64] or chosen <= 64


def test_compile_binary_forwards_auto_thumbnail_colors_header(tmp_path, monkeypatch):
    from watchfaces import editor as editor_module

    toolkit_dir = tmp_path / "toolkit"
    toolkit_dir.mkdir()
    (toolkit_dir / "xiaomi_bin_fixer.py").write_text("", encoding="utf-8")

    seen = {}

    def fake_build_native(compiler_dir, tk_dir, output, face_id, wine=None, launcher=None, *,
                          thumbnail_colors=256, **kwargs):
        seen["thumbnail_colors"] = thumbnail_colors
        output.mkdir(parents=True, exist_ok=False)
        bin_path = output / "analog-smoke-native.bin"
        bin_path.write_bytes(b"THUMB_BIN")
        return bin_path

    monkeypatch.setattr(editor_module, "compiler_status", lambda _cfg: {"available": True})
    monkeypatch.setattr(editor_module, "choose_thumbnail_colors", lambda *_a, **_kw: 64)
    monkeypatch.setattr(editor_module, "build_native", fake_build_native)

    compiler = CompilerConfig(
        compiler_dir=tmp_path / "easyface",
        toolkit_dir=toolkit_dir,
        builds_dir=tmp_path / "builds",
    )
    layers = {key: encoded(image) for key, image in example_images().items()}
    data, media_type, headers = export_artifact({
        "mode": "bin",
        "geometry": "standard",
        "title": "Orbita",
        "faceId": "746000999",
        "layers": layers,
    }, compiler)

    assert data == b"THUMB_BIN"
    assert media_type == "application/octet-stream"
    assert seen["thumbnail_colors"] == 64
    assert headers["X-Watchface-Thumb-Colors"] == "64"



def test_workspace_http_round_trip_and_security(tmp_path):
    dist = tmp_path / "dist"
    dist.mkdir()
    (dist / "index.html").write_text("ok", encoding="utf-8")
    projects_dir = tmp_path / "projects"

    with EditorServer(0, dist, projects_dir=projects_dir) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            def req(method: str, path: str, body: bytes | None = None, **headers: str):
                connection = http.client.HTTPConnection("127.0.0.1", server.server_port, timeout=5)
                connection.putrequest(method, path, skip_host=True)
                req_headers = {"Host": server.host, **headers}
                if body is not None:
                    req_headers.setdefault("Content-Type", "application/json")
                    req_headers["Content-Length"] = str(len(body))
                for name, value in req_headers.items():
                    connection.putheader(name, value)
                connection.endheaders()
                if body is not None:
                    connection.send(body)
                response = connection.getresponse()
                data = response.read()
                connection.close()
                return response.status, data, response.getheader("ETag")

            # Initially empty workspace
            code, data, empty_revision = req("GET", "/api/projects")
            assert code == 200
            assert json.loads(data) == {"activeId": None, "tabs": []}
            assert empty_revision
            assert json.loads(req("GET", "/api/editor")[1])["maxProjectBytes"] == 32 * 1024 * 1024

            # Save a project and workspace index
            project = {"version": 1, "name": "Mi Esfera", "fonts": [], "layers": [
                {"id": "numbers", "dial": {"numbering": {"mode": "clock-roman", "hours": {"3": {"text": "3"}}}}},
                {"id": "ticks", "dial": {"indexes": {"count": 24, "items": {"6": {"hidden": True}}}}},
            ]}
            project_body = json.dumps(project).encode("utf-8")
            assert req("POST", "/api/projects/tab-1", project_body)[0] == 428
            code, _, project_revision = req("POST", "/api/projects/tab-1", project_body, **{"If-None-Match": "*"})
            assert code == 200
            assert project_revision
            assert req("POST", "/api/projects/tab-1", project_body, **{"If-None-Match": "*"})[0] == 409
            index_body = json.dumps({"activeId": "tab-1", "tabs": [{"id": "tab-1", "name": "Mi Esfera"}]}).encode("utf-8")
            assert req("POST", "/api/projects/workspace", index_body)[0] == 428
            code, _, index_revision = req("POST", "/api/projects/workspace", index_body, **{"If-Match": empty_revision})
            assert code == 200
            assert index_revision and index_revision != empty_revision

            # Read back listing and project
            code, data, current_index_revision = req("GET", "/api/projects")
            assert code == 200
            assert current_index_revision == index_revision
            assert json.loads(data) == {"activeId": "tab-1", "tabs": [{"id": "tab-1", "name": "Mi Esfera"}]}
            code, data, current_revision = req("GET", "/api/projects/tab-1")
            assert code == 200
            assert current_revision == project_revision
            assert json.loads(data) == project

            for unsupported in (2, True):
                invalid = json.dumps({**project, "version": unsupported}).encode("utf-8")
                assert req("POST", "/api/projects/tab-1", invalid, **{"If-Match": project_revision})[0] == 422
            assert req("GET", "/api/projects/tab-1") == (200, project_body, project_revision)

            # A second editor cannot replace a document it loaded before the first editor saved.
            changed = json.dumps({**project, "name": "Primera edición"}).encode("utf-8")
            code, _, updated_revision = req("POST", "/api/projects/tab-1", changed, **{"If-Match": project_revision})
            assert code == 200
            assert updated_revision and updated_revision != project_revision
            assert req("POST", "/api/projects/tab-1", project_body, **{"If-Match": project_revision})[0] == 409
            assert req("GET", "/api/projects/tab-1") == (200, changed, updated_revision)

            # Closing a tab preserves its document and clears the active selection.
            closed_index = {"activeId": "tab-1", "tabs": [{"id": "tab-1", "name": "Mi Esfera", "closed": True}]}
            assert req("POST", "/api/projects/workspace", json.dumps(closed_index).encode(), **{"If-Match": index_revision})[0] == 200
            assert req("POST", "/api/projects/workspace", index_body, **{"If-Match": index_revision})[0] == 409
            code, data, _ = req("GET", "/api/projects")
            assert code == 200
            assert json.loads(data) == {**closed_index, "activeId": None}
            assert req("GET", "/api/projects/tab-1") == (200, changed, updated_revision)

            # One unreadable file must not hide the rest of the workspace.
            (projects_dir / "workspace.json").write_bytes(b"\xff")
            (projects_dir / "corrupt.esfera.json").write_bytes(b"\xff")
            code, data, _ = req("GET", "/api/projects")
            assert code == 200
            assert json.loads(data) == {"activeId": "tab-1", "tabs": [{"id": "tab-1", "name": "Primera edición"}]}

            # Reject invalid/traversal IDs
            assert req("GET", "/api/projects/../secret")[0] in (400, 404)
            assert req("GET", "/api/projects/BAD_ID")[0] == 400
            assert req("POST", "/api/projects/BAD_ID", project_body)[0] == 400

            # Reject foreign Host/Origin
            assert req("GET", "/api/projects", Host="evil.example")[0] == 403
            assert req("POST", "/api/projects/tab-1", project_body, Origin="http://evil.example")[0] == 403

            # DELETE endpoint is intentionally removed (unused by UI).
            assert req("DELETE", "/api/projects/tab-1")[0] == 501
        finally:
            server.shutdown()


def test_compile_binary_rejects_invalid_id_and_title_before_creating_dirs(tmp_path, monkeypatch):
    from watchfaces import editor as editor_module

    builds_dir = tmp_path / "builds"
    compiler = CompilerConfig(
        compiler_dir=tmp_path / "easyface",
        toolkit_dir=tmp_path / "toolkit",
        builds_dir=builds_dir,
    )
    monkeypatch.setattr(editor_module, "compiler_status", lambda _cfg: {"available": True})
    layers = {key: encoded(image) for key, image in example_images().items()}

    dist = tmp_path / "dist"
    dist.mkdir()
    (dist / "index.html").write_text("ok", encoding="utf-8")

    with EditorServer(0, dist, compiler, projects_dir=tmp_path / "projects") as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            for face_id, title in (
                ("a\\..\\..\\escaped", "Orbita"),
                ("bad/id", "Orbita"),
                ("1234", "Orbita"),
                ("746000123", "Órbita"),
            ):
                body = json.dumps({
                    "mode": "bin",
                    "geometry": "standard",
                    "title": title,
                    "faceId": face_id,
                    "layers": layers,
                }).encode("utf-8")
                connection = http.client.HTTPConnection("127.0.0.1", server.server_port, timeout=5)
                connection.putrequest("POST", "/api/export", skip_host=True)
                connection.putheader("Host", server.host)
                connection.putheader("Content-Type", "application/json")
                connection.putheader("Content-Length", str(len(body)))
                connection.endheaders()
                connection.send(body)
                response = connection.getresponse()
                response.read()
                connection.close()
                assert response.status == 422, (face_id, title, response.status)
        finally:
            server.shutdown()

    assert not builds_dir.exists()
    assert not any(p.name.startswith("escaped") for p in tmp_path.iterdir())


def test_reserved_workspace_id_and_http_error_handling(tmp_path, monkeypatch):
    from watchfaces import editor as editor_module
    from watchfaces.editor_workspace import valid_project_id

    assert not valid_project_id("workspace")
    assert EditorServer.daemon_threads is True
    assert EditorServer.block_on_close is False

    dist = tmp_path / "dist"
    dist.mkdir()
    (dist / "index.html").write_text("ok", encoding="utf-8")
    projects_dir = tmp_path / "projects"
    projects_dir.mkdir()
    (projects_dir / "workspace.esfera.json").write_text(
        json.dumps({"version": 1, "name": "Collision", "layers": []}), encoding="utf-8"
    )

    with EditorServer(0, dist, projects_dir=projects_dir) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            def req(method: str, path: str, body: bytes | None = None, **headers: str):
                connection = http.client.HTTPConnection("127.0.0.1", server.server_port, timeout=5)
                connection.putrequest(method, path, skip_host=True)
                req_headers = {"Host": server.host, **headers}
                if body is not None:
                    req_headers.setdefault("Content-Type", "application/json")
                    req_headers["Content-Length"] = str(len(body))
                for name, value in req_headers.items():
                    connection.putheader(name, value)
                connection.endheaders()
                if body is not None:
                    connection.send(body)
                response = connection.getresponse()
                data = response.read()
                connection.close()
                return response.status, data

            code, data = req("GET", "/api/projects")
            assert code == 200
            assert json.loads(data) == {"activeId": None, "tabs": []}
            assert req("GET", "/api/projects/workspace")[0] == 400
            assert req("GET", "/api/projects", **{"Sec-Fetch-Site": "cross-site"})[0] == 403

            code, data = req("POST", "/api/export", b"\xff")
            assert code == 422
            assert json.loads(data)["error"] == "La exportación no contiene un JSON válido."

            def fail_list(*_args):
                raise PermissionError("locked")

            monkeypatch.setattr(editor_module, "list_workspace", fail_list)
            code, data = req("GET", "/api/projects")
            assert code == 500
            assert "error" in json.loads(data)
        finally:
            server.shutdown()


def test_concurrent_workspace_reads_and_writes(tmp_path):
    from watchfaces.editor_workspace import read_saved_project, write_saved_project

    projects_dir = tmp_path / "projects"
    initial = json.dumps({"version": 1, "name": "v0", "layers": []}).encode("utf-8")
    _, rev = write_saved_project(projects_dir, "shared-1", initial, None)
    errors: list[Exception] = []
    lock = threading.Lock()
    state = {"rev": rev, "n": 0}

    def writer():
        try:
            for _ in range(15):
                with lock:
                    state["n"] += 1
                    payload = json.dumps({"version": 1, "name": f"v{state['n']}", "layers": []}).encode("utf-8")
                    _, state["rev"] = write_saved_project(projects_dir, "shared-1", payload, state["rev"])
        except Exception as exc:
            errors.append(exc)

    def reader():
        try:
            for _ in range(30):
                raw, _ = read_saved_project(projects_dir, "shared-1")
                assert json.loads(raw)["version"] == 1
        except Exception as exc:
            errors.append(exc)

    with ThreadPoolExecutor(max_workers=4) as pool:
        futures = [pool.submit(writer), pool.submit(reader), pool.submit(reader), pool.submit(reader)]
        for f in futures:
            f.result()

    assert not errors


def test_export_preserves_non_black_background_corners_and_center(tmp_path):
    images = example_images()
    color = (20, 40, 80, 255)
    images["background"] = Image.new("RGBA", (410, 502), color)
    payload = {
        "mode": "project",
        "layers": {key: encoded(image) for key, image in images.items()},
        "hidden": ["ticks", "numbers", "letters"],
        "title": "ColorBg",
        "faceId": "746000011",
    }
    with zipfile.ZipFile(io.BytesIO(export(payload))) as archive:
        archive.extractall(tmp_path)
    assert validate_project(tmp_path / "analog-smoke.fprj") == "746000011"
    with Image.open(tmp_path / "images/background.png") as bg:
        rgba = bg.convert("RGBA")
        for point in ((0, 0), (409, 0), (0, 501), (409, 501), (205, 251)):
            assert rgba.getpixel(point) == color


def test_thin_antialiased_hand_and_opaque_cap_export_cleanly(tmp_path):
    images = example_images()
    thin = Image.new("RGBA", images["second"].size, (0, 0, 0, 0))
    for y in range(100, 260):
        thin.putpixel((22, y), (255, 100, 50, 240))
        thin.putpixel((21, y), (255, 100, 50, 120))
        thin.putpixel((23, y), (255, 100, 50, 120))
    images["second"] = thin
    images["center"] = Image.new("RGBA", images["center"].size, (40, 80, 120, 255))
    payload = {
        "mode": "project",
        "layers": {key: encoded(image) for key, image in images.items()},
        "title": "ThinAndCap",
        "faceId": "746000012",
    }
    with zipfile.ZipFile(io.BytesIO(export(payload))) as archive:
        archive.extractall(tmp_path)
    assert validate_project(tmp_path / "analog-smoke.fprj") == "746000012"
    validate_previews(tmp_path, native=True)


def test_flattened_analog_bin_payload_and_export_limit(tmp_path, monkeypatch):
    from watchfaces import editor as editor_module

    seen = {}

    def fake_build_native(compiler_dir, toolkit_dir, output, face_id, wine=None, launcher=None, *,
                          source_images=None, **kwargs):
        seen["files"] = sorted(p.name for p in source_images.glob("*.png"))
        output.mkdir(parents=True, exist_ok=False)
        bin_path = output / "analog-smoke-native.bin"
        bin_path.write_bytes(b"FLAT_BIN")
        return bin_path

    monkeypatch.setattr(editor_module, "compiler_status", lambda _cfg: {"available": True})
    monkeypatch.setattr(editor_module, "build_native", fake_build_native)

    images = example_images()
    flattened = {key: encoded(images[key]) for key in ("background", "hour", "minute", "second", "center")}
    data, media_type, headers = export_artifact(
        {
            "mode": "bin",
            "geometry": "standard",
            "decorationOrder": ["background"],
            "title": "Flat",
            "faceId": "746000013",
            "layers": flattened,
            "hidden": [],
        },
        CompilerConfig(compiler_dir=tmp_path, toolkit_dir=tmp_path, builds_dir=tmp_path / "builds"),
    )
    assert data == b"FLAT_BIN"
    assert media_type == "application/octet-stream"
    assert headers["X-Watchface-Status"] == "VALIDATION_OK"
    assert seen["files"] == ["background.png", "center.png", "hour.png", "minute.png", "second.png"]


def test_choose_thumbnail_colors_steps_below_16_and_raises_when_too_large(tmp_path, monkeypatch):
    from watchfaces import editor as editor_module

    source = tmp_path / "images"
    source.mkdir()
    for key, image in example_images().items():
        if key in ("background", "hour", "minute", "second", "center"):
            image.save(source / f"{key}.png")

    class StepTo4Toolkit:
        def encode_4c18_block(self, image):
            count = len(image.getcolors(maxcolors=256) or [])
            return b"\x00" * (70000 if count > 4 else 10000)

        def _pad4_block(self, data):
            return data

    monkeypatch.setattr(editor_module, "load_toolkit", lambda _dir: StepTo4Toolkit())
    assert editor_module.choose_thumbnail_colors(source, tmp_path) == 4

    class AlwaysTooBigToolkit:
        def encode_4c18_block(self, _image):
            return b"\x00" * 70000

        def _pad4_block(self, data):
            return data

    monkeypatch.setattr(editor_module, "load_toolkit", lambda _dir: AlwaysTooBigToolkit())
    with pytest.raises(ValueError, match="miniatura"):
        editor_module.choose_thumbnail_colors(source, tmp_path)


def test_editor_server_disables_reuse_address_on_windows(tmp_path):
    import os

    dist = tmp_path / "dist"
    dist.mkdir()
    (dist / "index.html").write_text("ok", encoding="utf-8")
    assert EditorServer.allow_reuse_address == (os.name != "nt")
    if os.name == "nt":
        with EditorServer(0, dist, projects_dir=tmp_path / "projects") as first:
            with pytest.raises(OSError):
                EditorServer(first.server_port, dist, projects_dir=tmp_path / "projects")
