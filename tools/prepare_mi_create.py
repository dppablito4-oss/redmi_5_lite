"""Prepare a pinned subset of Mi Create for use without its Qt interface."""
import argparse
import ast
from pathlib import Path
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
UPSTREAM = "https://github.com/ooflet/Mi-Create.git"
REVISION = "d7aa9e682d43a2454363dbaaba809125901f7b06"
MODULE = "mi_create_backend"


def git(repo, *arguments):
    return subprocess.check_output(["git", "-C", str(repo), *arguments])


def extract(source: str) -> str:
    tree = ast.parse(source)
    parts = [f"""# SPDX-License-Identifier: GPL-3.0-only
# Mi Create · ooflet and contributors · {REVISION}
# Adapted by Esfera Studio, 2026-12-22. Extracted headless subset of src/utils/project.py.
import xmltodict
"""]
    for name, method, attrs in (
        ("FprjProject", "processFprj", {"deviceIds", "widgetIds"}),
        ("GMFProject", "setNameToWidgetList", {"widgetIds"}),
    ):
        cls = next(node for node in tree.body if isinstance(node, ast.ClassDef) and node.name == name)
        methods = {node.name: node for node in cls.body if isinstance(node, ast.FunctionDef)}
        parts.append(f"class {name}:\n    def __init__(self):")
        for node in methods["__init__"].body:
            if (isinstance(node, ast.Assign) and isinstance(node.targets[0], ast.Attribute)
                    and node.targets[0].attr in attrs):
                ast.literal_eval(node.value)
                parts.append("        " + ast.get_source_segment(source, node))
        parts.append("    " + ast.get_source_segment(source, methods[method]) + "\n")
    return "\n".join(parts)


def prepare(target: Path) -> Path:
    """Read only the specified files from the upstream Git revision."""
    local = ROOT / "external/mi-create"
    with tempfile.TemporaryDirectory() as tmp:
        repo = Path(tmp)
        if (local / ".git").exists() and subprocess.run(
            ["git", "-C", str(local), "cat-file", "-e", f"{REVISION}^{{commit}}"],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        ).returncode == 0:
            repo = local
        else:
            git(repo, "init", "-q")
            git(repo, "remote", "add", "origin", UPSTREAM)
            git(repo, "fetch", "--depth=1", "--filter=blob:none", "origin", REVISION)

        package = target / MODULE
        data = package / "data"
        data.mkdir(parents=True, exist_ok=True)
        project = git(repo, "show", REVISION + ":src/utils/project.py")
        (package / "__init__.py").write_text(extract(project.decode("utf-8")), encoding="utf-8")
        (package / "LICENSE").write_bytes(git(repo, "show", REVISION + ":LICENSE"))
        for file in ("devices.json", "sources.json"):
            (data / file).write_bytes(git(repo, "show", f"{REVISION}:src/data/{file}"))
    return package


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--target", type=Path, default=ROOT / "external/mi-create-backend")
    print(prepare(parser.parse_args().target))
