"""Local storage for editable Esfera Studio documents and tab metadata."""

import json
from pathlib import Path
import re
import threading

MAX_PROJECT_SAVE = 32 * 1024 * 1024
PROJECT_VERSION = 1
PROJECT_ID_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{0,63}$")
_WORKSPACE_LOCK = threading.Lock()


def valid_project_id(project_id: str) -> bool:
    return bool(PROJECT_ID_RE.fullmatch(project_id))


def _write_atomic(path: Path, data: bytes) -> None:
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_bytes(data)
    tmp.replace(path)


def list_workspace(projects_dir: Path) -> dict:
    with _WORKSPACE_LOCK:
        if not projects_dir.exists():
            return {"activeId": None, "tabs": []}
        tabs: list[dict[str, str | bool]] = []
        seen: set[str] = set()
        active_id: str | None = None
        index_path = projects_dir / "workspace.json"
        if index_path.is_file():
            try:
                index = json.loads(index_path.read_text(encoding="utf-8"))
            except (OSError, json.JSONDecodeError):
                index = {}
            if isinstance(index, dict):
                raw_active = index.get("activeId")
                if isinstance(raw_active, str) and valid_project_id(raw_active):
                    active_id = raw_active
                raw_tabs = index.get("tabs")
                if isinstance(raw_tabs, list):
                    for item in raw_tabs:
                        if not isinstance(item, dict):
                            continue
                        tab_id, tab_name = item.get("id"), item.get("name")
                        if not (isinstance(tab_id, str) and valid_project_id(tab_id)):
                            continue
                        if tab_id in seen or not (projects_dir / f"{tab_id}.esfera.json").is_file():
                            continue
                        name = tab_name.strip()[:60] if isinstance(tab_name, str) and tab_name.strip() else tab_id
                        tabs.append({"id": tab_id, "name": name, **({"closed": True} if item.get("closed") is True else {})})
                        seen.add(tab_id)
        for path in sorted(projects_dir.glob("*.esfera.json")):
            tab_id = path.name.removesuffix(".esfera.json")
            if not valid_project_id(tab_id) or tab_id in seen:
                continue
            name = tab_id
            try:
                doc = json.loads(path.read_text(encoding="utf-8"))
                raw_name = doc.get("name") if isinstance(doc, dict) else None
                if isinstance(raw_name, str) and raw_name.strip():
                    name = raw_name.strip()[:60]
            except (OSError, json.JSONDecodeError):
                continue
            tabs.append({"id": tab_id, "name": name})
            seen.add(tab_id)
        open_ids = [tab["id"] for tab in tabs if not tab.get("closed")]
        if active_id not in open_ids:
            active_id = next(iter(open_ids), None)
        return {"activeId": active_id, "tabs": tabs}


def save_workspace(projects_dir: Path, payload: dict) -> dict:
    if not isinstance(payload, dict):
        raise ValueError("El índice del espacio de trabajo debe ser un objeto JSON.")
    raw_tabs = payload.get("tabs")
    if not isinstance(raw_tabs, list):
        raise ValueError("La lista de pestañas no es válida.")
    tabs: list[dict[str, str | bool]] = []
    seen: set[str] = set()
    for item in raw_tabs:
        if not isinstance(item, dict):
            raise ValueError("Pestaña inválida.")
        tab_id, tab_name = item.get("id"), item.get("name")
        if not (isinstance(tab_id, str) and valid_project_id(tab_id)):
            raise ValueError("ID de pestaña inválido.")
        if not (isinstance(tab_name, str) and 1 <= len(tab_name.strip()) <= 60):
            raise ValueError("Nombre de pestaña inválido.")
        if tab_id not in seen:
            tabs.append({"id": tab_id, "name": tab_name.strip(), **({"closed": True} if item.get("closed") is True else {})})
            seen.add(tab_id)
    raw_active = payload.get("activeId")
    if raw_active is not None and not (isinstance(raw_active, str) and valid_project_id(raw_active)):
        raise ValueError("ID de pestaña activa inválido.")
    open_ids = [tab["id"] for tab in tabs if not tab.get("closed")]
    active_id = raw_active if raw_active in open_ids else next(iter(open_ids), None)
    data = {"activeId": active_id, "tabs": tabs}
    with _WORKSPACE_LOCK:
        projects_dir.mkdir(parents=True, exist_ok=True)
        _write_atomic(projects_dir / "workspace.json", json.dumps(data, ensure_ascii=False).encode("utf-8"))
    return data


def read_saved_project(projects_dir: Path, project_id: str) -> bytes:
    if not valid_project_id(project_id):
        raise ValueError("ID de proyecto inválido.")
    base = projects_dir.resolve()
    path = (base / f"{project_id}.esfera.json").resolve()
    if not path.is_relative_to(base) or not path.is_file():
        raise FileNotFoundError("Proyecto no encontrado.")
    return path.read_bytes()


def write_saved_project(projects_dir: Path, project_id: str, raw: bytes) -> dict:
    if not valid_project_id(project_id):
        raise ValueError("ID de proyecto inválido.")
    try:
        doc = json.loads(raw)
    except json.JSONDecodeError as error:
        raise ValueError("El proyecto no contiene un JSON válido.") from error
    if not (isinstance(doc, dict) and type(doc.get("version")) is int and doc["version"] == PROJECT_VERSION and isinstance(doc.get("layers"), list)):
        raise ValueError("Formato de proyecto no compatible.")
    with _WORKSPACE_LOCK:
        projects_dir.mkdir(parents=True, exist_ok=True)
        base = projects_dir.resolve()
        path = (base / f"{project_id}.esfera.json").resolve()
        if not path.is_relative_to(base):
            raise ValueError("ID de proyecto inválido.")
        _write_atomic(path, raw)
    return {"ok": True, "id": project_id}


def delete_saved_project(projects_dir: Path, project_id: str) -> dict:
    if not valid_project_id(project_id):
        raise ValueError("ID de proyecto inválido.")
    with _WORKSPACE_LOCK:
        base = projects_dir.resolve()
        path = (base / f"{project_id}.esfera.json").resolve()
        if not path.is_relative_to(base):
            raise ValueError("ID de proyecto inválido.")
        path.unlink(missing_ok=True)
        index_path = base / "workspace.json"
        if index_path.is_file():
            try:
                index = json.loads(index_path.read_text(encoding="utf-8"))
            except (OSError, json.JSONDecodeError):
                index = None
            if isinstance(index, dict) and isinstance(index.get("tabs"), list):
                tabs = [item for item in index["tabs"] if isinstance(item, dict) and item.get("id") != project_id]
                active_id = index.get("activeId")
                if active_id == project_id:
                    active_id = next((tab.get("id") for tab in tabs if not tab.get("closed")), None)
                _write_atomic(
                    index_path,
                    json.dumps({"activeId": active_id, "tabs": tabs}, ensure_ascii=False).encode("utf-8"),
                )
    return {"ok": True, "id": project_id}
