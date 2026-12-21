"""Desktop storage and optional, hash-checked local toolchain."""
from dataclasses import dataclass
import json
from pathlib import Path
import shutil
import tempfile

from watchfaces.editor import CompilerConfig, compiler_status
from watchfaces.editor_workspace import valid_project_id


@dataclass(frozen=True)
class Storage:
    root: Path
    portable: bool

    @property
    def projects(self):
        return self.root / "proyectos"

    @property
    def builds(self):
        return self.root / "compilaciones"

    @property
    def settings(self):
        return self.root / "herramientas.json"

    @property
    def components(self):
        return self.root / "componentes"

    def compiler(self, tools: Path) -> CompilerConfig:
        return CompilerConfig(compiler_dir=tools / "easyface-4.51",
                              toolkit_dir=tools / "xiaomi-watchface-toolkit", builds_dir=self.builds)

    def configured_tools(self) -> Path:
        linked = self.root / "external"
        try:
            value = json.loads(self.settings.read_text(encoding="utf-8"))["external"]
            if isinstance(value, str) and Path(value).is_absolute():
                linked = Path(value)
        except (OSError, KeyError, ValueError, TypeError):
            pass
        if self.components.is_dir() and not compiler_status(self.compiler(linked))["available"]:
            return self.components
        return linked

    def link_tools(self, tools: Path) -> CompilerConfig:
        tools = tools.resolve()
        config = self.compiler(tools)
        status = compiler_status(config)
        if not status["available"]:
            raise ValueError(str(status["reason"]))
        self.root.mkdir(parents=True, exist_ok=True)
        temporary = self.settings.with_suffix(".tmp")
        temporary.write_text(json.dumps({"external": str(tools)}, ensure_ascii=False), encoding="utf-8")
        temporary.replace(self.settings)
        return config

    def import_workspace(self, source: Path) -> int:
        """First import only. Never merge or overwrite existing desktop projects."""
        if self.projects.exists():
            raise FileExistsError(f"Ya existe el espacio de trabajo en {self.projects}")
        files = [p for p in source.glob("*.esfera.json")
                 if valid_project_id(p.name.removesuffix(".esfera.json")) and p.is_file() and not p.is_symlink()]
        count = len(files)
        if not count:
            raise ValueError("No se encontraron proyectos para importar.")
        index = source / "workspace.json"
        if index.is_file() and not index.is_symlink():
            files.append(index)
        self.root.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=self.root) as folder:
            staging = Path(folder) / "proyectos"
            staging.mkdir()
            for path in files:
                shutil.copyfile(path, staging / path.name)
            staging.rename(self.projects)
        return count


def storage_for(application: Path, local_app_data: Path | None = None) -> Storage:
    if (application / "portable.ini").is_file():
        return Storage(application / "Datos", True)
    if local_app_data is None:
        raise RuntimeError("Falta la variable LOCALAPPDATA.")
    return Storage(local_app_data / "Esfera Studio", False)
