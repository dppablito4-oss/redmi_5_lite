import argparse
import json
import struct
from pathlib import Path
import subprocess
import sys
from xml.etree import ElementTree as ET

from .assets import make_assets
from .build import compile_face, sha256
from .binary import LEGACY_REFERENCE_OK, LEGACY_WARNING, fix_binary, load_toolkit, verify_binary
from .complications import data_over_hands, selection_from_xml
from .digital import is_digital_project, validate_digital_project
from .preview import write_previews
from .native import build_native, verify_digital, verify_native
from .project import DEFAULT_ID, NATIVE_ID, project_xml, uses_native_geometry, uses_wide_hands, write_project
from .validate import validate_previews, validate_project


def main() -> None:
    parser = argparse.ArgumentParser(description="Esferas para Redmi Watch 5 Lite")
    commands = parser.add_subparsers(dest="command", required=True)
    generate = commands.add_parser("generate", help="Flujo heredado de referencia (agujas comprimidas; no instalar en el reloj)")
    generate.add_argument("directory", type=Path)
    generate.add_argument("--id", default=DEFAULT_ID)
    check = commands.add_parser("check", help="Valida los PNG, vistas previas y FPRJ")
    check.add_argument("project", type=Path)
    build = commands.add_parser("build", help="Compila el FPRJ con EasyFace 4.51")
    build.add_argument("project", type=Path)
    build.add_argument("--compiler-dir", type=Path, required=True)
    build.add_argument("--out", type=Path, required=True)
    build.add_argument("--wine", type=Path)
    build.add_argument("--wine-launcher", type=Path)

    fix = commands.add_parser("fix", help="Flujo heredado de referencia: corrige el códec con agujas comprimidas (no instalar)")
    fix.add_argument("raw", type=Path)
    fix.add_argument("project", type=Path)
    fix.add_argument("--toolkit", type=Path, required=True)
    fix.add_argument("--out", type=Path, required=True)
    verify = commands.add_parser("verify", help="Valida el BIN contra los recursos fuente")
    verify.add_argument("binary", type=Path)
    verify.add_argument("project", type=Path)
    verify.add_argument("--toolkit", type=Path, required=True)
    native = commands.add_parser("native", help="Compila la esfera con agujas de paleta sin compresión")
    native.add_argument("--compiler-dir", type=Path, required=True)
    native.add_argument("--toolkit", type=Path, required=True)
    native.add_argument("--out", type=Path, required=True)
    native.add_argument("--id", default=NATIVE_ID)
    native.add_argument("--title", help="Título ASCII de la esfera que verá Gadgetbridge")
    native.add_argument("--images", type=Path, help="Directorio de los cinco PNG de geometría nativa")
    native.add_argument("--complications", action="store_true", help="Añade fecha, día, pasos y kcal activos")
    native.add_argument("--data-above-hands", action="store_true", help="Dibuja los valores por encima de las agujas")
    native.add_argument("--wide-hands", action="store_true", help="Usa agujas de 64/80/44 px y tapa de 56 px")
    native.add_argument("--thumbnail-colors", type=int, default=None, help="Tamaño de la paleta de la miniatura (auto si se omite)")
    native.add_argument("--wine", type=Path)
    native.add_argument("--wine-launcher", type=Path)
    digital = commands.add_parser("digital", help="Compila un FPRJ digital experimental exportado por Esfera Studio")
    digital.add_argument("project", type=Path)
    digital.add_argument("--compiler-dir", type=Path, required=True)
    digital.add_argument("--toolkit", type=Path, required=True)
    digital.add_argument("--out", type=Path, required=True)
    digital.add_argument("--wine", type=Path)
    digital.add_argument("--wine-launcher", type=Path)

    args = parser.parse_args()
    try:
        if args.command == "generate":
            project_xml(args.id)
            args.directory.mkdir(parents=True, exist_ok=False)
            images = args.directory / "images"
            make_assets(images)
            write_previews(images, args.directory / "previews")
            project = write_project(args.directory, args.id)
        elif args.command == "check":
            project = args.project
        elif args.command == "build":
            face = compile_face(args.project, args.compiler_dir, args.out, args.wine, args.wine_launcher)
            print(f"BUILD_OK {face}")
            return
        elif args.command == "fix":
            candidate = fix_binary(args.raw, args.project, args.toolkit, args.out)
            print(f"{LEGACY_REFERENCE_OK} {candidate}")
            print(LEGACY_WARNING, file=sys.stderr)
            return
        elif args.command == "verify":
            toolkit = load_toolkit(args.toolkit)
            root = ET.parse(args.project).getroot()
            if is_digital_project(root):
                verify_digital(args.binary, args.project, toolkit)
                report = {"status": "VALIDATION_OK", "id": root.get("Id"), "sha256": sha256(args.binary),
                          "size": args.binary.stat().st_size, "device_tested": False}
            elif uses_native_geometry(root):
                face_id = validate_project(args.project)
                data = args.binary.read_bytes()
                verify_native(data, args.project, face_id, toolkit)
                report = {"status": "VALIDATION_OK", "id": face_id, "sha256": sha256(args.binary), "size": len(data), "device_tested": False}
            else:
                report = verify_binary(args.binary, args.project, toolkit)
            print(json.dumps(report, indent=2, ensure_ascii=False))
            return
        elif args.command == "native":
            candidate = build_native(args.compiler_dir, args.toolkit, args.out, args.id, args.wine, args.wine_launcher,
                                     source_images=args.images, title=args.title,
                                     thumbnail_colors=args.thumbnail_colors, complications=args.complications,
                                     data_above_hands=args.data_above_hands, wide_hands=args.wide_hands)
            print(f"VALIDATION_OK {candidate}")
            return
        elif args.command == "digital":
            face_id = validate_project(args.project)
            candidate = build_native(args.compiler_dir, args.toolkit, args.out, face_id, args.wine, args.wine_launcher,
                                     digital_project=args.project)
            print(f"VALIDATION_OK {candidate}")
            return
        root = ET.parse(project).getroot()
        if is_digital_project(root):
            validate_project(project)
            validate_digital_project(project, root, previews=True)
            print("PREVIEW_OK")
            print(f"PROJECT_OK {project}")
            return
        native = uses_native_geometry(root)
        validate_previews(project.parent, native=native, complications=selection_from_xml(root),
                          data_above_hands=data_over_hands(root), wide_hands=uses_wide_hands(root))
        print("PREVIEW_OK")
        validate_project(project)
        print(f"PROJECT_OK {project}")
    except (OSError, ValueError, ET.ParseError, AssertionError, IndexError, struct.error,
            subprocess.TimeoutExpired) as error:
        parser.exit(1, f"BLOQUEADO: {error}\n")
