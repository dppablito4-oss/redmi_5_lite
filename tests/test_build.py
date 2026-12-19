import json
import subprocess

import pytest

from watchfaces import build


def test_missing_compiler_never_produces_face(project, tmp_path):
    output = tmp_path / "new build"
    with pytest.raises(FileNotFoundError, match="Compiler.exe"):
        build.compile_face(project, tmp_path, output)
    assert not output.exists()


@pytest.fixture
def tool_stubs(tmp_path, monkeypatch):
    compiler_dir = tmp_path / "easy face"
    compiler_dir.mkdir()
    compiler = compiler_dir / "Compiler.exe"
    database = compiler_dir / "DeviceInfo.db"
    wine = tmp_path / "wine runner"
    for path in (compiler, database, wine):
        path.touch()
    monkeypatch.setattr(build, "COMPILER_SHA256", build.sha256(compiler))
    monkeypatch.setattr(build, "DEVICE_DB_SHA256", build.sha256(database))
    return compiler_dir, wine


@pytest.mark.skipif(build.os.name == "nt", reason="Prueba de rutas de Wine")
def test_error_in_compiler_log_overrides_zero_exit(project, tool_stubs, tmp_path, monkeypatch):
    compiler_dir, wine = tool_stubs
    output = tmp_path / "build with spaces"

    def fail(command, **options):
        assert options["cwd"] == compiler_dir
        assert command[3] == build.wine_path(output / "input" / project.name)
        assert command[4] == build.wine_path(output)
        options["stdout"].write(b"Error: compilation rejected")
        return subprocess.CompletedProcess(command, 0)

    monkeypatch.setattr(build.subprocess, "run", fail)
    with pytest.raises(ValueError, match="Falló EasyFace"):
        build.compile_face(project, compiler_dir, output, wine)
    assert not list(output.glob("*.face"))
    report = json.loads((output / "build.json").read_text())
    assert report["returncode"] == 0
    assert "error" in report


def test_existing_build_directory_is_preserved(project, tool_stubs, tmp_path):
    compiler_dir, wine = tool_stubs
    output = tmp_path / "existing"
    output.mkdir()
    artifact = output / "existing.face"
    artifact.write_text("preserve")
    with pytest.raises(FileExistsError):
        build.compile_face(project, compiler_dir, output, wine)
    assert artifact.read_text() == "preserve"


def test_windows_compile_error_log_and_success(project, tool_stubs, tmp_path, monkeypatch):
    compiler_dir, _ = tool_stubs
    monkeypatch.setattr(build.os, "name", "nt")

    out_err = tmp_path / "win_err"

    def run_err(command, **options):
        assert command[0] == str(compiler_dir / "Compiler.exe")
        options["stdout"].write(b"Error: failed")
        return subprocess.CompletedProcess(command, 0)

    monkeypatch.setattr(build.subprocess, "run", run_err)
    with pytest.raises(ValueError, match="Falló EasyFace"):
        build.compile_face(project, compiler_dir, out_err)
    report_err = json.loads((out_err / "build.json").read_text())
    assert report_err["returncode"] == 0
    assert "error" in report_err

    out_ok = tmp_path / "win_ok"

    def run_ok(command, **options):
        face_path = out_ok / command[4]
        face_path.write_bytes(b"fakeface")
        options["stdout"].write(b"No Errors")
        return subprocess.CompletedProcess(command, 0)

    monkeypatch.setattr(build.subprocess, "run", run_ok)
    face = build.compile_face(project, compiler_dir, out_ok)
    assert face.is_file()
    report_ok = json.loads((out_ok / "build.json").read_text())
    assert report_ok["size"] == 8
    assert report_ok["sha256"] == build.sha256(face)
