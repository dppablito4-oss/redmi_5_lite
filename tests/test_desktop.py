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
