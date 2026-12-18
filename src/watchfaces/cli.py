import argparse
import json
import struct
from pathlib import Path
import subprocess
from xml.etree.ElementTree import ParseError

from .assets import make_assets
from .build import compile_face
from .binary import fix_binary, load_toolkit, verify_binary
from .preview import write_previews
from .project import DEFAULT_ID, write_project
from .validate import validate_previews, validate_project


def main() -> None:
    parser = argparse.ArgumentParser(description="Esfera analógica para Redmi Watch 5 Lite")
    commands = parser.add_subparsers(dest="command", required=True)
    generate = commands.add_parser("generate", help="Genera PNG, FPRJ y vistas previas")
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

    fix = commands.add_parser("fix", help="Corrige el códec y valida el BIN antes de guardarlo")
    fix.add_argument("raw", type=Path)
    fix.add_argument("project", type=Path)
    fix.add_argument("--toolkit", type=Path, required=True)
    fix.add_argument("--out", type=Path, required=True)
    verify = commands.add_parser("verify", help="Valida el BIN contra los recursos fuente")
    verify.add_argument("binary", type=Path)
    verify.add_argument("project", type=Path)
    verify.add_argument("--toolkit", type=Path, required=True)

    args = parser.parse_args()
    try:
        if args.command == "generate":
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
            print(f"VALIDATION_OK {candidate}")
            return
        elif args.command == "verify":
            report = verify_binary(args.binary, args.project, load_toolkit(args.toolkit))
            print(json.dumps(report, indent=2, ensure_ascii=False))
            return
        validate_previews(project.parent)
        print("PREVIEW_OK")
        validate_project(project)
        print(f"PROJECT_OK {project}")
    except (OSError, ValueError, ParseError, AssertionError, IndexError, struct.error,
            subprocess.TimeoutExpired) as error:
        parser.exit(1, f"BLOQUEADO: {error}\n")
