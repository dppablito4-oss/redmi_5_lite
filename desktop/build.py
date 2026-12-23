"""Build both Windows x64 distributions from a clean staging directory."""
import hashlib
from importlib import metadata
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import tomllib
import zipfile

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
NAME = "Esfera Studio"
OUTPUT = ROOT / "out" / "windows"


def iscc() -> Path:
    local_app_data = os.getenv("LOCALAPPDATA")
    program_files_x86 = os.getenv("ProgramFiles(x86)")
    candidates = [
        os.getenv("ISCC"),
        shutil.which("ISCC.exe"),
        Path(local_app_data) / "Programs/Inno Setup 6/ISCC.exe" if local_app_data else None,
        Path(program_files_x86) / "Inno Setup 6/ISCC.exe" if program_files_x86 else None,
    ]
    for candidate in candidates:
        if candidate and Path(candidate).is_file():
            return Path(candidate).resolve()
    raise FileNotFoundError("Instala Inno Setup 6 o define ISCC con la ruta a ISCC.exe.")


def verify_bundle(bundle: Path, executable_name: str = f"{NAME}.exe") -> None:
    for file in bundle.rglob("*"):
        if (file.suffix.lower() in {".log", ".bin", ".db", ".jar", ".face"}
                or (file.suffix.lower() == ".json" and file.name != "Python.Runtime.deps.json")
                or file.name == "xiaomi_bin_fixer.py"
                or (file.suffix.lower() == ".exe" and file != bundle / executable_name)):
            raise RuntimeError(f"Archivo inesperado en la distribución: {file.name}")


def make_icon(target: Path):
    # Vector geometry from the editor's amber clock favicon, rendered at Windows icon sizes.
    icon = Image.new("RGBA", (256, 256))
    draw = ImageDraw.Draw(icon)
    draw.rounded_rectangle((0, 0, 255, 255), radius=68, fill="#0B0B0C")
    draw.ellipse((47, 47, 209, 209), outline="#E8BA82", width=16)
    draw.line([(128, 80), (128, 128), (168, 152)], fill="#E8BA82", width=16, joint="curve")
    for x, y in [(128, 80), (128, 128), (168, 152)]:
        draw.ellipse((x - 8, y - 8, x + 8, y + 8), fill="#E8BA82")
    icon.save(target, sizes=[(n, n) for n in (16, 24, 32, 48, 64, 128, 256)])


def notices(bundle: Path):
    dest = bundle / "Licencias"
    dest.mkdir()
    shutil.copyfile(Path(sys.base_prefix) / "LICENSE.txt", dest / "Python.txt")
    for name in ("pywebview", "pythonnet", "Pillow", "bottle", "clr_loader", "cffi", "pycparser",
                 "typing_extensions", "packaging", "pyinstaller"):
        dist = metadata.distribution(name)
        for file in dist.files:
            if file.name.lower().startswith(("license", "copying")):
                shutil.copyfile(file.locate(), dest / f"{name}-{dist.version}-{file.name}.txt")
    for name in ("react", "react-dom", "scheduler", "lucide-react", "fflate", "@fontsource-variable/geist",
                 "@fontsource-variable/inter", "@fontsource-variable/jetbrains-mono"):
        source = ROOT / "editor/node_modules" / name / "LICENSE"
        shutil.copyfile(source, dest / (source.parent.name + ".txt"))
    shutil.copyfile(ROOT / "desktop/LEEME.txt", bundle / "LEEME.txt")


def build():
    if sys.platform != "win32" or sys.maxsize <= 2**32 or sys.version_info[:2] != (3, 12):
        raise RuntimeError("Usa Python 3.12 para Windows x64.")
    compiler = iscc()
    version = tomllib.loads((ROOT / "pyproject.toml").read_text(encoding="utf-8"))["project"]["version"]
    subprocess.run(["npm.cmd", "--prefix", "editor", "run", "build"], cwd=ROOT, check=True)
    OUTPUT.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=OUTPUT, prefix="empaquetado-") as temp:
        stage = Path(temp)
        icon = stage / "esfera.ico"
        make_icon(icon)
        subprocess.run([
            sys.executable, "-m", "PyInstaller", "--noconfirm", "--windowed", "--onedir", "--noupx",
            "--log-level", "WARN", "--name", NAME, "--icon", str(icon),
            "--paths", str(ROOT), "--paths", str(ROOT / "src"),
            "--distpath", str(stage / "dist"), "--specpath", str(stage), "--workpath", str(stage / "work"),
            "--add-data", f"{ROOT / 'editor/dist'}:editor",
            "--hidden-import", "webview.platforms.edgechromium",
            "--hidden-import", "webview.platforms.winforms",
            "--hidden-import", "heapq", str(ROOT / "desktop/launcher.py"),
        ], cwd=ROOT, check=True)
        bundle = stage / "dist" / NAME
        # pywebview's upstream hook also collects its Android library on Windows.
        (bundle / "_internal/webview/lib/pywebview-android.jar").unlink(missing_ok=True)
        notices(bundle)
        verify_bundle(bundle)
        subprocess.run([str(compiler), "/Q", f"/DStudioVersion={version}", f"/DStudioIcon={icon}",
                        f"/DBundle={bundle}", f"/O{stage}", str(ROOT / "desktop/setup.iss")], check=True)
        portable = stage / "Esfera-Studio-Portable.zip"
        with zipfile.ZipFile(portable, "w", compression=zipfile.ZIP_DEFLATED) as archive:
            archive.writestr(f"{NAME}/portable.ini", "[EsferaStudio]\nPortable=1\n")
            for file in sorted(bundle.rglob("*")):
                if file.is_file():
                    archive.write(file, file.relative_to(bundle.parent))
        hashes = []
        for file in (stage / "installer.exe", portable):
            with file.open("rb") as stream:
                hashes.append(hashlib.file_digest(stream, "sha256").hexdigest() + "  " + file.name)
            file.replace(OUTPUT / file.name)
        (OUTPUT / "SHA256SUMS.txt").write_text("\n".join(hashes) + "\n", encoding="ascii")
        print(OUTPUT, *hashes, sep="\n")


if __name__ == "__main__":
    build()
