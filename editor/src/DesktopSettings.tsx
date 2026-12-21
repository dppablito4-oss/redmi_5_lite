import { Download, FolderOpen, Settings2, X } from 'lucide-react'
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
      install_tools: () => Promise<DesktopInfo>
    } }
  }
}

export function DesktopSettings({ onCompiler }: { onCompiler: (status: Profile['compiler']) => void }) {
  const [info, setInfo] = useState<DesktopInfo>()
  const [error, setError] = useState('')
  const [pending, setPending] = useState<'choose' | 'install'>()
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const load = () => window.pywebview?.api?.info?.().then(setInfo)
    load()
    window.addEventListener('pywebviewready', load)
    return () => window.removeEventListener('pywebviewready', load)
  }, [])
  if (!info) return null

  async function configure(action: 'choose' | 'install') {
    setPending(action)
    setError('')
    try {
      const api = window.pywebview!.api
      const updated = await (action === 'choose' ? api.choose_tools() : api.install_tools())
      if (updated) {
        setInfo(updated)
        onCompiler(updated.compiler)
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudieron verificar las herramientas.')
    } finally {
      setPending(undefined)
    }
  }

  return <>
    <button type="button" className="icon-button" title="Ajustes de escritorio" aria-label="Ajustes de escritorio"
      onClick={() => dialog.current?.showModal()}><Settings2 size={17} /></button>
    <dialog ref={dialog} className="export-dialog desktop-settings" aria-labelledby="desktop-title"
      aria-busy={Boolean(pending)} onCancel={event => { if (pending) event.preventDefault() }}>
      <div className="dialog-heading">
        <h2 id="desktop-title">Esfera Studio · {info.portable ? 'Portable' : 'Instalada'}</h2>
        <button type="button" className="icon-button" aria-label="Cerrar" disabled={Boolean(pending)} onClick={() => dialog.current?.close()}><X size={18} /></button>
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
        {!info.compiler.available && <>
          <p className="property-note">Descarga EasyFace 4.51 y el validador desde GitHub para exportar BIN. Sin conexión puedes editar y exportar PNG y FPRJ.</p>
          <button type="button" className="primary-button" disabled={Boolean(pending)} onClick={() => void configure('install')}>
            <Download size={15} /> {pending === 'install' ? 'Verificando y descargando…' : 'Instalar herramientas'}
          </button>
        </>}
        <p className="property-note">Si ya las tienes, elige la carpeta que contiene easyface-4.51 y xiaomi-watchface-toolkit.</p>
        <button type="button" className="secondary-button" disabled={Boolean(pending)} onClick={() => void configure('choose')}>
          <FolderOpen size={15} /> Vincular herramientas
        </button>
        {error && <p role="alert" className="error-text">{error}</p>}
      </section>
    </dialog>
  </>
}
