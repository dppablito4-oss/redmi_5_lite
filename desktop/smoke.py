"""Optional packaged WebView2 check. Uses a fresh workspace, never user documents."""
import json
from pathlib import Path
import shutil
from tempfile import mkdtemp
import threading


class Smoke:
    def __init__(self, storage):
        self.folder = Path(mkdtemp(prefix="prueba-", dir=storage.root))
        self.portable = storage.portable
        self.error = "WebView2 no inició"
        self.result = None

    def execute(self, window, guard=None):
        done = threading.Event()

        def receive(result):
            self.result = result
            done.set()

        try:
            if not window.events.loaded.wait(30):
                raise TimeoutError("WebView2 no cargó la interfaz")
            window.evaluate_js(CHECK, receive)
            if not done.wait(12):
                status = window.evaluate_js("document.body.innerText.slice(0, 150)")
                if not (self.folder / "proyectos/workspace.json").is_file():
                    raise RuntimeError(f"El editor no inició. {status}")
                if not done.wait(168):
                    raise TimeoutError("La interfaz no completó la prueba")
            if not isinstance(self.result, dict) or not self.result.get("ok"):
                raise RuntimeError(str(self.result))
            self.error = None
        except Exception as error:
            self.error = str(error)
            if guard is not None:
                guard.approved = True
        finally:
            window.destroy()

    def verify(self):
        if self.error:
            raise RuntimeError(self.error)
        workspace = json.loads((self.folder / "proyectos/workspace.json").read_text(encoding="utf-8"))
        project = self.folder / "proyectos" / (workspace["activeId"] + ".esfera.json")
        layers = json.loads(project.read_text(encoding="utf-8"))["layers"]
        clock = next(layer["digital"] for layer in layers if layer["id"] == "digital")
        if clock["x"] != 72 or len(workspace["tabs"]) != 2 or self.result["portable"] != self.portable:
            raise RuntimeError("Fallo al guardar antes del cierre o al elegir el modo de almacenamiento")
        (self.folder / "resultado.json").write_text(json.dumps(self.result, indent=2), encoding="utf-8")
        shutil.rmtree(self.folder / "WebView2", ignore_errors=True)


CHECK = """
(async () => {
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
  const find = async query => {
    for (let i = 0; i < 150; i++) {
      const el = query()
      if (el) return el
      await wait(100)
    }
    throw Error('Control ausente ' + query.toString() + ' ' + document.body.innerText.slice(0, 120))
  }
  const button = label => find(() => [...document.querySelectorAll('button')].find(
    el => (el.textContent.trim() === label || el.getAttribute('aria-label') === label) && !el.disabled))
  const info = await window.pywebview.api.info()
  ;(await button('Ajustes de escritorio')).click()
  document.querySelector('dialog.desktop-settings[open]').close()
  await button('Horario')
  ;(await button('Números · subelementos')).click()
  ;(await button('Número 3')).click()
  await button('Aplicar apariencia a los 12')
  ;(await find(() => document.querySelector('.new-menu > summary'))).click()
  await find(() => document.querySelector('.new-menu[open]'))
  ;(await button('Digital')).click()
  await find(() => document.querySelector('input[name=posicion-x]'))
  await wait(350)
  const canvas = document.querySelector('canvas[aria-label="Composición de la esfera"]')
  if (!canvas || canvas.toDataURL().length < 10000) throw Error('Lienzo vacío')
  const formats = []
  // Inspect the real HTTP responses in this isolated window without opening a Save As dialog.
  HTMLAnchorElement.prototype.click = () => {}
  const fetchLocal = window.fetch.bind(window)
  window.fetch = async (...args) => {
    const response = await fetchLocal(...args)
    if (args[0] === '/api/export') {
      if (!response.ok) throw Error(await response.text())
      formats.push(response.headers.get('X-Watchface-Status') || response.headers.get('Content-Type'))
    }
    return response
  }
  for (const index of info.compiler.available ? [1, 0] : [1]) {
    ;(await button('Exportar')).click()
    const radios = document.querySelectorAll('input[name=format]')
    radios[index].click()
    await wait(50)
    document.querySelector('.export-dialog[open] .primary-button[type=submit]').click()
    for (let i = 0; i < 1200; i++) {
      await wait(100)
      const error = document.querySelector('dialog[open] [role=alert]')
      if (error) throw Error(error.textContent)
      if (!document.querySelector('dialog[open]')) break
    }
  }
  if (formats[0] !== 'application/zip' || (info.compiler.available && formats[1] !== 'VALIDATION_OK'))
    throw Error('Falló la exportación ' + formats)
  const catalog = await (await fetch('/api/mi-create')).json()
  if (catalog.embedded) {
    ;(await button('Exportar')).click()
    document.querySelectorAll('input[name=format]')[1].click()
    ;(await button('Editar widgets y AOD')).click()
    ;(await button('Revisar con Mi Create')).click()
    await find(() => document.querySelector('dialog.exchange [role=status]'))
    ;(await button('Cerrar intercambio')).click()
  }
  const input = document.querySelector('input[name=posicion-x]')
  input.focus()
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, '72')
  input.dispatchEvent(new Event('input', { bubbles: true }))
  return {ok: true, portable: info.portable, layerGroups: true, formats, miCreate: catalog.embedded, engine: navigator.userAgent}
})().catch(error => ({ok: false, reason: String(error)}))
"""
