import { FolderOpen, Settings2, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { Profile } from './model'

type DesktopInfo = { portable: boolean; folder: string; compiler: Profile['compiler'] }

declare global {
  interface Window {
    esferaClose?: () => Promise<'ready' | 'blocked' | 'busy'>
    pywebview?: { api: {
      info: () => Promise<DesktopInfo>
      open_data: () => Promise<void>
      choose_tools: () => Promise<DesktopInfo | null>
    } }
  }
}

export function DesktopSettings({ onCompiler }: { onCompiler: (status: Profile['compiler']) => void }) {
  const [info, setInfo] = useState<DesktopInfo>()
  const [error, setError] = useState('')
  const [picking, setPicking] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const load = () => window.pywebview?.api?.info?.().then(setInfo)
    load()
    window.addEventListener('pywebviewready', load)
    return () => window.removeEventListener('pywebviewready', load)
  }, [])
  if (!info) return null

  async function chooseTools() {
    setPicking(true)
    setError('')
    try {
      const updated = await window.pywebview!.api.choose_tools()
      if (updated) {
        setInfo(updated)
        onCompiler(updated.compiler)
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudieron verificar las herramientas.')
    } finally {
      setPicking(false)
    }
  }

  return <>
    <button type="button" className="icon-button" title="Ajustes de escritorio" aria-label="Ajustes de escritorio"
      onClick={() => dialog.current?.showModal()}><Settings2 size={17} /></button>
    <dialog ref={dialog} className="export-dialog desktop-settings" aria-labelledby="desktop-title">
      <div className="dialog-heading">
        <h2 id="desktop-title">Esfera Studio · {info.portable ? 'Portable' : 'Instalada'}</h2>
        <button type="button" className="icon-button" aria-label="Cerrar" onClick={() => dialog.current?.close()}><X size={18} /></button>
      </div>
      <section className="property-section">
        <h3>Proyectos y compilaciones</h3>
        <p className="property-note">Los cambios se guardan automáticamente en esta carpeta.</p>
        <code>{info.folder}</code>
        <button type="button" className="secondary-button" onClick={() => void window.pywebview!.api.open_data()}>
          <FolderOpen size={15} /> Abrir carpeta de datos
        </button>
      </section>
      <section className="property-section">
        <h3>Compilación BIN</h3>
        <strong role="status">{info.compiler.available ? 'Herramientas verificadas' : 'Pendiente de configurar'}</strong>
        <p className="property-note">Elige la carpeta que contiene easyface-4.51 y xiaomi-watchface-toolkit. Puedes editar y exportar PNG y FPRJ sin ellas.</p>
        <button type="button" className="secondary-button" disabled={picking} onClick={() => void chooseTools()}>
          <FolderOpen size={15} /> Vincular herramientas
        </button>
        {error && <p role="alert" className="error-text">{error}</p>}
      </section>
    </dialog>
  </>
}
