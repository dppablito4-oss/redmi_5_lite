"""Adapter for the optional headless backend staged with Esfera Studio."""
import io
import json
from pathlib import Path
import re
from xml.parsers.expat import ExpatError

try:
    import mi_create_backend as backend
except ModuleNotFoundError as error:
    if error.name != "mi_create_backend":
        raise
    backend = None


def devices() -> dict:
    if backend is None:
        return {}
    data = Path(backend.__file__).parent / "data"
    profiles = json.loads((data / "devices.json").read_bytes())
    sources = json.loads((data / "sources.json").read_bytes())
    result = {}
    for code, key in backend.FprjProject().deviceIds.items():
        if key not in profiles:
            continue
        profile = profiles[key]
        values = {str(s["id_fprj"]): s["string"] for s in sources.get(key, []) if s.get("id_fprj")}
        result[code] = dict(key=key, name=profile["string"], width=profile["width"],
                            height=profile["height"], radius=profile["radius"], sources=values)
    return result


def inspect(format_: str, source: str, aod: bool) -> dict:
    if backend is None:
        raise ValueError("Esta edición no incluye el motor de Mi Create.")
    if format_ == "fprj":
        if re.search(r"<!DOCTYPE|<!ENTITY", source, re.IGNORECASE):
            raise ValueError("El FPRJ no admite DTD ni entidades.")
        project = backend.FprjProject()
        try:
            parsed = project.processFprj(io.StringIO(source))
            widgets = parsed["FaceProject"]["Screen"]["Widget"]
            if len(widgets) > 256:
                raise ValueError("Máximo 256 widgets por pantalla.")
        except (ExpatError, KeyError, TypeError, AttributeError, RecursionError) as error:
            raise ValueError("El motor de Mi Create no pudo leer el FPRJ.") from error
        return {
            "widgets": len(widgets),
            "types": sorted({w["@Shape"] for w in widgets if w["@Shape"] not in project.widgetIds}),
        }
    if format_ == "gmf":
        try:
            descriptor = json.loads(source)
        except (json.JSONDecodeError, RecursionError) as error:
            raise ValueError("El motor de Mi Create no pudo leer el GMF.") from error
        screen = "elementsAod" if aod else "elementsNormal"
        widgets = descriptor.get(screen) if isinstance(descriptor, dict) else None
        if not isinstance(widgets, list) or len(widgets) > 256 or not all(
            isinstance(w, dict) and isinstance(w.get("type"), str) for w in widgets
        ):
            raise ValueError("Se esperaba una pantalla GMF con hasta 256 elementos.")
        project = backend.GMFProject()
        project.setNameToWidgetList(widgets)
        return {
            "widgets": len({w["id"] for w in widgets}),
            "types": sorted({w["type"] for w in widgets if w["type"] not in project.widgetIds}),
        }
    raise ValueError("Selecciona un proyecto FPRJ o GMF.")
