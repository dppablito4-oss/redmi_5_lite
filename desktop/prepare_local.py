"""Opt-in developer handoff to the installed app. Never called by the installer."""
import argparse
import os
from pathlib import Path

from .storage import Storage


def main():
    parser = argparse.ArgumentParser(description="Preparar Esfera Studio en este PC")
    parser.add_argument("--tools", type=Path)
    parser.add_argument("--projects", type=Path)
    args = parser.parse_args()
    data = Storage(Path(os.environ["LOCALAPPDATA"]) / "Esfera Studio", False)
    if args.tools:
        data.link_tools(args.tools)
        print("Herramientas verificadas y vinculadas.")
    if args.projects:
        print(f"{data.import_workspace(args.projects)} proyectos copiados en {data.projects}")


if __name__ == "__main__":
    main()
