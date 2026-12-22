import base64
import http.client
import io
import json
import stat
import sys
import threading
import zipfile
from pathlib import Path
from unittest.mock import patch

import pytest
from PIL import Image

from watchfaces import exchange
from watchfaces.editor import EditorServer, png_bytes
from watchfaces.editor_assets import example_images


def archive(*files):
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as zipped:
        for name, data in files:
            zipped.writestr(name, data)
    return buffer.getvalue()


def test_exchange_handles_descriptors_png_and_falls_back_for_art():
    png = png_bytes(Image.new("RGBA", (10, 20)))
    assert exchange.read_bundle(archive(("hands.png", png))) is None
    files = exchange.read_bundle(archive(
        ("watch/main.fprj", "\ufeff<FaceProject/>"), ("watch/images/foo.png", png),
        ("watch/AOD/AOD.fprj", "aod"), ("gmf/wfDef.json", "{}"),
    ))
    assert files == {"watch/main.fprj": "<FaceProject/>", "watch/AOD/AOD.fprj": "aod",
                     "watch/images/foo.png": base64.b64encode(png).decode(), "gmf/wfDef.json": "{}"}


@pytest.mark.parametrize("path", [
    "../example.png", "/example.png", "images/../test.png", "C:/test.png", "a\\test.png",
    "images/nul.png", "example.FPRJ", "images/abc.py", "images/whatwfDef.json", "images//test.png",
])
def test_exchange_rejects_special_paths(path):
    with pytest.raises(ValueError):
        exchange.read_bundle(archive(("example.fprj", ""), (path, png_bytes(Image.new("RGB", (1, 1))))))


def test_exchange_rejects_links_bad_images_and_oversized_inputs():
    link = zipfile.ZipInfo("linked.fprj")
    link.external_attr = (stat.S_IFLNK | 0o777) << 16
    for name, contents in [(link, "path"), ("error.png", b"not an image"),
                           ("large.png", png_bytes(Image.new("RGBA", (2049, 1)))),
                           ("large.fprj", "a" * (1024**2 + 1))]:
        with pytest.raises(ValueError):
            exchange.read_bundle(archive(("main.fprj", ""), (name, contents)))
    with pytest.raises(ValueError, match="512"):
        exchange.read_bundle(archive(*[(f"{i}.fprj", "") for i in range(513)]))


def test_catalog_is_optional_and_reads_metadata_without_executing_mi_create(tmp_path):
    base = exchange.catalog(None)
    assert not base["linked"]
    assert base["devices"]["3652"]["width"] == 410
    src = tmp_path / "src"
    (src / "utils").mkdir(parents=True)
    (src / "data").mkdir()
    (src / "utils/project.py").write_text("raise RuntimeError()\nself.deviceIds = {'22':'star'}")
    (src / "data/devices.json").write_text('{"star":{"string":"Star","width":101,"height":102,"radius":4}}')
    (src / "data/sources.json").write_text('{"star":[{"id_fprj":"0022","string":"Steps"}]}')
    result = exchange.catalog(tmp_path)
    assert result["linked"]
    assert result["devices"]["22"]["sources"] == {"0022": "Steps"}


def test_launch_only_accepts_local_generated_project(tmp_path, monkeypatch):
    monkeypatch.setenv("QT_QPA_PLATFORM", "offscreen")
    payload = {"mode": "project", "title": "Reactor", "faceId": "746000010",
               "layers": {k: base64.b64encode(png_bytes(v)).decode() for k, v in example_images().items()}}
    with EditorServer(0, tmp_path, projects_dir=tmp_path, mi_create=Path(sys.executable)) as server:
        worker = threading.Thread(target=server.serve_forever, daemon=True)
        worker.start()

        def send(body, origin=None):
            conn = http.client.HTTPConnection(server.host, timeout=10)
            headers = {"Content-Type": "application/json"}
            if origin:
                headers["Origin"] = origin
            conn.request("POST", "/api/mi-create", json.dumps(body), headers)
            res = conn.getresponse()
            result = res.status, json.loads(res.read())
            conn.close()
            return result

        try:
            local = f"http://{server.host}"
            with patch("watchfaces.exchange.subprocess.Popen") as launch:
                assert send(payload)[0] == 403
                assert send(payload, "https://example.org")[0] == 403
                assert send({"mode": "bin"}, local)[0] == 422
                launch.assert_not_called()
                status, result = send(payload, local)
                assert status == 200 and result["launched"]
                path = tmp_path / "mi-create" / result["folder"]
                assert {p.name for p in path.iterdir()} == {"analog-smoke.fprj", "images"}
                assert (path / "images/hour.png").is_file()
                assert launch.call_args.args[0] == [str(Path(sys.executable).resolve()), str(path / "analog-smoke.fprj")]
        finally:
            server.shutdown()
            worker.join()

def test_headless_session_writes_a_copy_without_launching_qt(tmp_path):
    generated = archive(("clock.fprj", "project"), ("images/test.png", b"png"), ("capas/extra.png", b"data"))
    with patch.object(exchange, "graphical_session", return_value=False), patch.object(exchange.subprocess, "Popen") as run:
        result = exchange.send_project(Path(sys.executable), tmp_path, generated)
        run.assert_not_called()
    target = tmp_path / "mi-create" / result["folder"]
    assert not result["launched"]
    assert (target / "images/test.png").read_bytes() == b"png"
    assert not (target / "capas").exists()
