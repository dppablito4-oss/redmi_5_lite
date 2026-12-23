import hashlib
import json
import os
from pathlib import Path, PureWindowsPath
import shutil
import subprocess

from .validate import validate_project

COMPILER_SHA256 = "b40d179719cfe182488754c7dc96de198ffe7d0fe96da7f59567091b78e4b02d"
DEVICE_DB_SHA256 = "b7fe51382d61dd8ba60dc10920a782c3f9327beb301d9d39d4da9af1e56f3779"


def sha256(path: Path) -> str:
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()


def wine_path(path: Path) -> str:
    # The Wine prefix must have the standard Z: drive mapped to /.
    return str(PureWindowsPath("Z:/", *path.resolve().parts[1:]))


def check_compiler_tools(compiler_dir: Path, wine: Path | None = None,
                         launcher: Path | None = None) -> tuple[Path, Path]:
    compiler = compiler_dir.resolve() / "Compiler.exe"
    database = compiler.parent / "DeviceInfo.db"
    for path, expected in ((compiler, COMPILER_SHA256), (database, DEVICE_DB_SHA256)):
        if not path.is_file():
            raise FileNotFoundError(f"Falta {path}")
        if sha256(path) != expected:
            raise ValueError(f"SHA-256 inesperado para {path}; se requiere EasyFace v4.51")
    if os.name != "nt" and wine is None:
        raise ValueError("Especifica la ruta al ejecutable Wine con --wine en Linux")
    if wine is not None and not wine.is_file():
        raise FileNotFoundError(f"Falta Wine: {wine}")
    if launcher is not None and (wine is None or not launcher.is_file()):
        raise ValueError("--wine-launcher necesita un ejecutable existente y --wine")
    return compiler, database


def compile_face(project: Path, compiler_dir: Path, output: Path,
                 wine: Path | None = None, launcher: Path | None = None,
                 timeout: int = 120) -> Path:
    project = project.resolve()
    face_id = validate_project(project)
    compiler, _ = check_compiler_tools(compiler_dir, wine, launcher)

    output = output.resolve()
    if output.is_relative_to(project.parent / "images"):
        raise ValueError("El directorio de compilación debe estar fuera de images/")
    output.mkdir(parents=True, exist_ok=False)
    staging = output / "input"
    (staging / "output").mkdir(parents=True)
    shutil.copytree(project.parent / "images", staging / "images")
    aod_dir = project.parent / "AOD"
    if (aod_dir / "AOD.fprj").is_file():
        shutil.copytree(aod_dir, staging / "AOD")
    staged_project = staging / project.name
    shutil.copy2(project, staged_project)
    face = output / f"{project.stem}.face"
    if wine is None:
        command = [str(compiler), "-b", str(staged_project), str(output), face.name, face_id]
    else:
        command = [str(wine.resolve()), compiler.name, "-b", wine_path(staged_project),
                   wine_path(output), face.name, face_id]
        if launcher is not None:
            command.insert(1, wine_path(launcher))
    metadata = {
        "compiler_version": "4.51", "command": command, "cwd": str(compiler.parent), "compiler_sha256": COMPILER_SHA256,
        "device_db_sha256": DEVICE_DB_SHA256, "project_sha256": sha256(project),
    }
    metadata["png_sha256"] = {
        path.name: sha256(path) for path in sorted((staging / "images").glob("*.png"))
    }
    if (staging / "AOD" / "AOD.fprj").is_file():
        metadata["aod_project_sha256"] = sha256(staging / "AOD" / "AOD.fprj")
        metadata["aod_png_sha256"] = {
            path.name: sha256(path) for path in sorted((staging / "AOD" / "images").glob("*.png"))
        }
    if launcher is not None:
        metadata["launcher_sha256"] = sha256(launcher)
    log_path = output / "compiler.log"
    try:
        with log_path.open("wb") as log:
            result = subprocess.run(command, cwd=compiler.parent, stdin=subprocess.DEVNULL,
                                    stdout=log, stderr=subprocess.STDOUT, timeout=timeout,
                                    creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        metadata["returncode"] = result.returncode
        log_text = log_path.read_text(encoding="utf-8", errors="replace")
        if result.returncode or "Error:" in log_text or not face.is_file() or not face.stat().st_size:
            raise ValueError(f"Falló EasyFace. Consulta {log_path}")
        metadata.update(size=face.stat().st_size, sha256=sha256(face))
        return face
    except (OSError, ValueError, subprocess.TimeoutExpired) as error:
        metadata["error"] = str(error)
        raise
    finally:
        (output / "build.json").write_text(
            json.dumps(metadata, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
        )
