import json
from pathlib import Path

import pytest

from desktop.launcher import CloseGuard
from desktop.storage import Storage, storage_for


def test_installed_and_portable_paths_do_not_depend_on_working_directory(tmp_path, monkeypatch):
    application = tmp_path / "Esfera Studio"
    application.mkdir()
    local = tmp_path / "AppData Local"
    monkeypatch.chdir(tmp_path)
    installed = storage_for(application, local)
    assert installed.projects == local / "Esfera Studio/proyectos"
    assert not installed.portable
    (application / "portable.ini").touch()
    portable = storage_for(application, local)
    assert portable.portable
    assert portable.projects == application / "Datos/proyectos"
    assert portable.compiler(portable.configured_tools()).builds_dir == application / "Datos/compilaciones"
    assert portable.settings != installed.settings


def test_first_copy_keeps_original_and_never_replaces_user_data(tmp_path):
    source = tmp_path / "original"
    source.mkdir()
    (source / "workspace.json").write_text('{"activeId": "a"}')
    (source / "a.esfera.json").write_text('{"version":1}')
    (source / "compiler.log").write_text("local")
    data = Storage(tmp_path / "datos", False)
    assert data.import_workspace(source) == 1
    assert sorted(p.name for p in data.projects.iterdir()) == ["a.esfera.json", "workspace.json"]
    (data.projects / "a.esfera.json").write_text("edición", encoding="utf-8")
    with pytest.raises(FileExistsError):
        data.import_workspace(source)
    assert (source / "a.esfera.json").read_text() == '{"version":1}'
    assert (data.projects / "a.esfera.json").read_text(encoding="utf-8") == "edición"


def test_invalid_toolchain_does_not_replace_previous_selection(tmp_path, monkeypatch):
    data = Storage(tmp_path / "datos", False)
    with pytest.raises(ValueError, match="Compiler.exe"):
        data.link_tools(tmp_path)
    assert not data.settings.exists()
    tools = tmp_path / "herramientas válidas"
    monkeypatch.setattr("desktop.storage.compiler_status", lambda config: {
        "available": config.compiler_dir.parent == tools, "reason": "no autorizado",
    })
    config = data.link_tools(tools)
    assert config.compiler_dir == tools / "easyface-4.51"
    assert config.toolkit_dir == tools / "xiaomi-watchface-toolkit"
    with pytest.raises(ValueError):
        data.link_tools(tmp_path)
    assert data.configured_tools() == tools
    assert Path(json.loads(data.settings.read_text(encoding="utf-8"))["external"]) == tools


@pytest.mark.parametrize("result,confirm,closed", [
    ("ready", False, True), ("busy", False, False), ("blocked", False, False), ("blocked", True, True),
])
def test_native_close_waits_for_autosave_and_respects_cancel(result, confirm, closed):
    class Window:
        destroyed = False

        def evaluate_js(self, script, callback):
            assert "esferaClose" in script
            callback(result)

        def create_confirmation_dialog(self, title, detail):
            assert result == "blocked"
            return confirm

        def destroy(self):
            self.destroyed = True

    window = Window()
    guard = CloseGuard(window)
    guard.pending.set()
    guard._flush()
    assert not guard.pending.is_set()
    assert guard.approved == window.destroyed == closed


def test_close_guard_falls_back_when_evaluate_js_or_dialog_raises():
    class BrokenEvalWindow:
        destroyed = False
        prompted = False

        def evaluate_js(self, script, callback):
            raise RuntimeError("WebView2 crashed")

        def create_confirmation_dialog(self, title, detail):
            self.prompted = True
            return False

        def destroy(self):
            self.destroyed = True

    window = BrokenEvalWindow()
    guard = CloseGuard(window)
    guard.pending.set()
    guard._flush()
    assert window.prompted and not window.destroyed and not guard.approved

    class BrokenDialogWindow(BrokenEvalWindow):
        def create_confirmation_dialog(self, title, detail):
            raise RuntimeError("dialog failed")

    window2 = BrokenDialogWindow()
    guard2 = CloseGuard(window2)
    guard2.pending.set()
    guard2._flush()
    assert guard2.approved and window2.destroyed


def test_smoke_execute_approves_guard_on_error(tmp_path):
    from types import SimpleNamespace
    from desktop.smoke import Smoke

    data = Storage(tmp_path, True)
    smoke = Smoke(data)
    guard = SimpleNamespace(approved=False)

    class FailingWindow:
        destroyed = False

        class events:
            class loaded:
                @staticmethod
                def wait(_timeout):
                    return False

        def destroy(self):
            self.destroyed = True

    window = FailingWindow()
    smoke.execute(window, guard)
    assert guard.approved is True
    assert window.destroyed is True
    assert smoke.error


def test_configured_tools_fallback_and_storage_edge_cases(tmp_path, monkeypatch):
    from desktop.build import verify_bundle

    # Portable works without LOCALAPPDATA; installed raises clearly.
    portable_app = tmp_path / "portable"
    portable_app.mkdir()
    (portable_app / "portable.ini").touch()
    assert storage_for(portable_app, None).portable is True
    installed_app = tmp_path / "installed"
    installed_app.mkdir()
    with pytest.raises(RuntimeError, match="LOCALAPPDATA"):
        storage_for(installed_app, None)

    # configured_tools tolerates unreadable herramientas.json (e.g. directory) and falls back to componentes.
    data = Storage(tmp_path / "datos", False)
    data.settings.mkdir(parents=True)
    data.components.mkdir(parents=True)
    monkeypatch.setattr("desktop.storage.compiler_status", lambda _cfg: {"available": False})
    assert data.configured_tools() == data.components

    # import_workspace rejects empty or invalid-ID directory.
    empty_src = tmp_path / "empty_src"
    empty_src.mkdir()
    (empty_src / "BAD_ID.esfera.json").write_text("{}", encoding="utf-8")
    with pytest.raises(ValueError, match="No se encontraron"):
        data.import_workspace(empty_src)

    # verify_bundle allows main exe + Python.Runtime.deps.json and rejects forbidden files.
    bundle = tmp_path / "bundle"
    bundle.mkdir()
    (bundle / "Esfera Studio.exe").write_bytes(b"ok")
    (bundle / "Python.Runtime.deps.json").write_text("{}", encoding="utf-8")
    verify_bundle(bundle)

    for bad_name in ("other.exe", "face.bin", "DeviceInfo.db", "debug.log", "lib.jar", "extra.json", "xiaomi_bin_fixer.py"):
        bad = bundle / bad_name
        bad.write_bytes(b"x")
        with pytest.raises(RuntimeError, match="inesperado"):
            verify_bundle(bundle)
        bad.unlink()
