import base64
import io
import stat
import zipfile

import pytest
from PIL import Image

from watchfaces import exchange
from watchfaces.editor import png_bytes


def archive(*files):
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as zipped:
        for name, data in files:
            if isinstance(name, str) and "\\" in name:
                info = zipfile.ZipInfo(name)
                info.filename = name
                zipped.writestr(info, data)
            else:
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


def test_exchange_rejects_forged_file_size(monkeypatch):
    data = archive(("main.fprj", "x" * 100))
    orig_open = zipfile.ZipFile.open

    def forged_open(self, name, mode="r", pwd=None, *, force_zip64=False):
        stream = orig_open(self, name, mode, pwd, force_zip64=force_zip64)
        name.file_size = 50
        return stream

    monkeypatch.setattr(zipfile.ZipFile, "open", forged_open)
    with pytest.raises(ValueError, match="Tamaño de entrada incorrecto"):
        exchange.read_bundle(data)
