"""Install a separate, pinned Mi Create checkout for local project exchange."""
import argparse
import json
import os
from pathlib import Path
import subprocess
import tempfile
import venv

UPSTREAM = "https://github.com/ooflet/Mi-Create.git"
REVISION = "d7aa9e682d43a2454363dbaaba809125901f7b06"


def prepare(target: Path) -> None:
    if target.exists():
        raise SystemExit(f"Ya existe {target}. Usa otra ruta para mantener tu instalación.")
    target.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=target.parent) as temp:
        repo = Path(temp) / "Mi-Create"
        subprocess.run(["git", "clone", "--no-checkout", "--filter=blob:none", UPSTREAM, str(repo)], check=True)
        subprocess.run(["git", "-C", str(repo), "sparse-checkout", "set",
                        *(f"src/{d}" for d in ("data", "locales", "plugins", "resources", "themes",
                                               "utils", "widgets", "window"))], check=True)
        subprocess.run(["git", "-C", str(repo), "checkout", "--detach", REVISION], check=True)
        if (repo / "src/compiler").exists():
            raise SystemExit("Revisa la selección de archivos antes de continuar.")
        # Change only this local checkout's default. Existing Qt user settings take precedence.
        settings = repo / "src/data/setting_items.json"
        data = json.loads(settings.read_bytes())
        data["General"]["CheckUpdate"]["value"] = False
        settings.write_text(json.dumps(data, indent=4), encoding="utf-8")
        repo.rename(target)

    env = target / ".venv"
    venv.create(env, with_pip=True)
    python = env / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
    packages = ["PyQt6==6.12.2", "PyQt6-QScintilla==2.14.1", "xmltodict==1.1.1",
                "pillow==13.0.0", "requests==2.34.2", "beautifulsoup4==4.15.0", "lxml==6.2.1"]
    if os.name == "nt":
        packages.append("pywin32")
    subprocess.run([str(python), "-m", "pip", "install", *packages], check=True)
    print(f"Mi Create · ooflet · GPL-3.0 · {REVISION}\npython -m watchfaces.editor --mi-create \"{target}\"")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--target", type=Path, default=Path("external/mi-create"))
    prepare(parser.parse_args().target.resolve())
