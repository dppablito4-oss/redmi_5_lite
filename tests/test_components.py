from hashlib import sha256
from io import BytesIO
from zipfile import ZipFile

import pytest

from desktop import components
from desktop.storage import Storage


def test_download_requires_https_size_and_hash(monkeypatch):
    class Response(BytesIO):
        url = "https://example.test/assets"

        def geturl(self):
            return self.url

    monkeypatch.setattr(components, "urlopen", lambda url, timeout: Response(b"content"))
    expected = sha256(b"content").hexdigest()
    assert components.download("https://example.test", expected, 7) == b"content"
    with pytest.raises(ValueError, match="versión"):
        components.download("https://example.test", expected, 6)
    with pytest.raises(ValueError, match="versión"):
        components.download("https://example.test", "invalid", 7)
    Response.url = "http://example.test"
    with pytest.raises(ValueError, match="HTTPS"):
        components.download("https://example.test", expected, 7)


def test_extracts_only_allowed_files_and_skips_cached_component(tmp_path, monkeypatch):
    buffer = BytesIO()
    files = {"Compiler.exe": b"test-compiler", "DeviceInfo.db": b"database"}
    with ZipFile(buffer, "w") as zip_file:
        for name, content in files.items():
            zip_file.writestr(name, content)
        zip_file.writestr("adb.exe", b"unused")
        zip_file.writestr("../unexpected", b"unused")
    digests = {name: sha256(content).hexdigest() for name, content in files.items()}
    monkeypatch.setitem(components.FILES, "easyface", ("easyface-4.51", digests))
    downloads = []

    def get(url, expected, limit):
        downloads.append(url)
        return buffer.getvalue()

    monkeypatch.setattr(components, "download", get)
    data = Storage(tmp_path, True)
    for _ in range(2):
        components.install_components(data, ["easyface"])
    assert downloads == [components.EASYFACE_URL]
    assert {p.name for p in tmp_path.rglob("*") if p.is_file()} == set(files)
    assert not data.settings.exists()
    target = data.components / "easyface-4.51"
    digests["DeviceInfo.db"] = "invalid"
    (target / "Compiler.exe").write_bytes(b"previous")
    with pytest.raises(ValueError, match="SHA-256"):
        components.install_components(data, ["easyface"])
    assert (target / "Compiler.exe").read_bytes() == b"previous"


def test_selected_components_are_independent_and_failures_allow_retry(tmp_path, monkeypatch):
    data = Storage(tmp_path, False)
    calls = []

    def provision(root, name):
        calls.append(name)
        if name == "easyface":
            raise OSError("sin red")

    monkeypatch.setattr(components, "install_one", provision)
    with pytest.raises(ValueError, match="sin red"):
        components.install_components(data, ["easyface", "validador"])
    assert calls == ["easyface", "validador"]
    calls.clear()
    components.install_components(data, ["validador"])
    assert calls == ["validador"]
    assert not data.settings.exists()
    with pytest.raises(ValueError, match="desconocida"):
        components.install_components(data, ["otro"])


def test_valid_link_never_downloads_or_changes_settings(tmp_path, monkeypatch):
    data = Storage(tmp_path, False)
    data.settings.write_text('{"external": "unchanged"}', encoding="utf-8")
    monkeypatch.setattr(components, "compiler_status", lambda config: {"available": True})
    monkeypatch.setattr(components, "download", lambda *args: pytest.fail("unexpected network access"))
    components.install_components(data, components.FILES)
    assert data.settings.read_text() == '{"external": "unchanged"}'
    assert not data.components.exists()


def test_download_rejects_non_https_initial_and_redirect_and_deadline(monkeypatch):
    with pytest.raises(ValueError, match="HTTPS"):
        components.download("http://example.test/file", "0" * 64, 10)
    with pytest.raises(ValueError, match="HTTPS"):
        components.download("file:///etc/passwd", "0" * 64, 10)

    handler = components._HttpsRedirectHandler()
    with pytest.raises(ValueError, match="HTTPS"):
        handler.redirect_request(None, None, 302, "Found", {}, "http://example.test/insecure")

    class SlowResponse(BytesIO):
        url = "https://example.test/assets"

        def geturl(self):
            return self.url

    monkeypatch.setattr(components, "urlopen", lambda url, timeout: SlowResponse(b"content"))
    with pytest.raises(TimeoutError, match="Tiempo de espera"):
        components.download("https://example.test/assets", sha256(b"content").hexdigest(), 100, deadline_seconds=-1)


def test_install_validator_and_cache_and_incomplete_read(tmp_path, monkeypatch):
    from http.client import IncompleteRead
    from zipfile import BadZipFile

    data = Storage(tmp_path, True)
    script = b"print('validator')"
    digest = sha256(script).hexdigest()
    monkeypatch.setitem(components.FILES, "validador", ("xiaomi-watchface-toolkit", {"xiaomi_bin_fixer.py": digest}))
    calls = []

    def get(url, expected, limit):
        calls.append(url)
        return script

    monkeypatch.setattr(components, "download", get)
    for _ in range(2):
        components.install_components(data, ["validador"])
    assert calls == [components.TOOLKIT_URL]
    assert (data.components / "xiaomi-watchface-toolkit" / "xiaomi_bin_fixer.py").read_bytes() == script

    # IncompleteRead on easyface must not abort installing validador.
    def flaky_install_one(root, name):
        if name == "easyface":
            raise IncompleteRead(b"partial")

    monkeypatch.setattr(components, "install_one", flaky_install_one)
    with pytest.raises(ValueError, match="easyface"):
        components.install_components(data, ["easyface", "validador"])

    # Empty selection and BadZipFile / missing entry in ZIP.
    with pytest.raises(ValueError, match="desconocida"):
        components.install_components(data, [])

    monkeypatch.setattr(components, "install_one", components.install_one)
    monkeypatch.setattr(components, "download", lambda *args: b"not-a-zip")
    with pytest.raises(ValueError, match="easyface"):
        components.install_components(Storage(tmp_path / "badzip", True), ["easyface"])

    empty_zip = BytesIO()
    with ZipFile(empty_zip, "w"):
        pass
    monkeypatch.setattr(components, "download", lambda *args: empty_zip.getvalue())
    with pytest.raises(ValueError, match="easyface"):
        components.install_components(Storage(tmp_path / "emptyzip", True), ["easyface"])
