"""Windows entry point. Run from source with python -m desktop.launcher."""
import ctypes
import logging
import os
from pathlib import Path
import sys
import threading

from desktop.components import FILES, install_components
from desktop.storage import Storage, storage_for
from watchfaces.editor import EditorServer, compiler_status

TITLE = "Esfera Studio"


class DesktopApi:
    """Expose only fixed components, data folder and a user-driven directory picker."""

    def __init__(self, storage, server):
        self._storage = storage
        self._server = server
        self._window = None

    def info(self):
        return {"portable": self._storage.portable, "folder": str(self._storage.root),
                "compiler": compiler_status(self._server.compiler)}

    def open_data(self):
        os.startfile(self._storage.root)

    def install_tools(self):
        self._server.compiler = install_components(self._storage, FILES)
        return self.info()

    def choose_tools(self):
        from webview import FileDialog
        selected = self._window.create_file_dialog(FileDialog.FOLDER)
        if not selected:
            return None
        self._server.compiler = self._storage.link_tools(Path(selected[0]))
        return self.info()


class CloseGuard:
    """Cancel the initial WinForms close, flush React asynchronously, then retry."""
    def __init__(self, window):
        self.window = window
        self.pending = threading.Event()
        self.approved = False

    def request(self):
        if self.approved or not self.window.events.loaded.is_set():
            return True
        if not self.pending.is_set():
            self.pending.set()
            threading.Thread(target=self._flush, daemon=True).start()
        return False

    def _flush(self):
        finished = threading.Event()
        result = []

        def received(value):
            result.append(value)
            finished.set()

        try:
            self.window.evaluate_js("window.esferaClose?.() ?? Promise.resolve('ready')", received)
            completed = finished.wait(20)
        except Exception:
            logging.exception("No se pudo consultar el guardado antes de cerrar")
            completed = False
        try:
            if completed and result and result[0] == "ready":
                self.approved = True
                self.window.destroy()
                return
            if completed and result and result[0] == "busy":
                return
            try:
                confirmed = self.window.create_confirmation_dialog(
                    TITLE, "Quedan cambios sin guardar. ¿Cerrar y perder esos cambios? "
                           "Pulsa Cancelar para volver al editor y guardar una copia."
                )
            except Exception:
                logging.exception("No se pudo mostrar la confirmación de cierre")
                confirmed = True
            if confirmed:
                self.approved = True
                self.window.destroy()
        finally:
            self.pending.clear()


def run(data: Storage, dist: Path, check=False):
    import webview

    webview.settings["ALLOW_DOWNLOADS"] = True
    webview.settings["ALLOW_FILE_URLS"] = False
    webview.settings["OPEN_EXTERNAL_LINKS_IN_BROWSER"] = False
    if not (dist / "index.html").is_file():
        raise FileNotFoundError("Falta la interfaz compilada de Esfera Studio.")
    tools = data.configured_tools()
    if check:
        from desktop.smoke import Smoke
        smoke = Smoke(data)
        data = Storage(smoke.folder, data.portable)
    config = data.compiler(tools)
    companion = os.environ.get("ESFERA_MI_CREATE") if not check else None
    with EditorServer(0, dist, config, data.projects, Path(companion) if companion else None) as server:
        origin = f"http://{server.host}/"
        api = DesktopApi(data, server)
        window = webview.create_window(
            TITLE + (" · Portable" if data.portable else ""), origin, js_api=api,
            width=1360, height=900, min_size=(900, 600), maximized=not check,
            focus=not check, background_color="#0D0E11", text_select=True,
        )
        api._window = window
        guard = CloseGuard(window)
        window.events.closing += guard.request
        runtime_failed = threading.Event()

        def check_runtime(sender, args):
            if not args.IsSuccess:
                runtime_failed.set()
                threading.Thread(target=window.destroy, daemon=True).start()

        def restrict_navigation(sender, args):
            if args.Uri != origin and not args.Uri.startswith("blob:" + origin):
                args.Cancel = True

        def setup_window():
            if check:
                # A hidden WebView2 can suspend timers before React finishes loading.
                window.native.Opacity = 0
            window.native.webview.CoreWebView2InitializationCompleted += check_runtime
            window.native.webview.NavigationStarting += restrict_navigation

        window.events.before_show += setup_window
        window.events.initialized += lambda renderer: renderer == "edgechromium"
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            webview.start(func=smoke.execute if check else None, args=(window, guard) if check else None,
                          gui="edgechromium", private_mode=False, storage_path=str(data.root / "WebView2"),
                          localization={"windows.fileFilter.allFiles": "Todos los archivos"})
            if window.gui.renderer != "edgechromium":
                raise RuntimeError("Instala Microsoft Edge WebView2 Runtime para abrir Esfera Studio.")
            if runtime_failed.is_set():
                raise RuntimeError("WebView2 no pudo iniciarse. Comprueba el runtime y la carpeta de datos.")
            if check:
                smoke.verify()
        finally:
            server.shutdown()
            thread.join(timeout=5)


def main():
    import msvcrt
    frozen = getattr(sys, "frozen", False)
    base = Path(sys.executable).parent if frozen else Path(__file__).resolve().parents[1]
    dist = Path(sys._MEIPASS) / "editor" if frozen else base / "editor" / "dist"
    local_app_data = Path(os.environ["LOCALAPPDATA"]) if "LOCALAPPDATA" in os.environ else None
    check = "--autoprueba" in sys.argv
    installing = sys.argv[1:2] == ["--componentes"]
    data = None
    try:
        data = storage_for(base, local_app_data)
        data.root.mkdir(parents=True, exist_ok=True)
        if sys.stderr is None:
            sys.stderr = open(data.root / "prueba.log" if check else os.devnull, "a", encoding="utf-8", buffering=1)
        if sys.stdout is None:
            sys.stdout = sys.stderr
        logging.basicConfig(filename=data.root / "inicio.log", encoding="utf-8", level=logging.WARNING)
        with (data.root / ("prueba.lock" if check else "sesion.lock")).open("a+b") as lock:
            try:
                msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
            except OSError as error:
                raise RuntimeError("Este espacio de Esfera Studio ya está abierto.") from error
            if installing:
                install_components(data, sys.argv[2:])
            else:
                run(data, dist, check)
    except Exception as error:
        logging.exception("Error al iniciar Esfera Studio")
        if not check and not installing:
            location = str(data.root) if data is not None else str(base)
            ctypes.windll.user32.MessageBoxW(None, f"{error}\n\nDatos: {location}", TITLE, 0x10)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
