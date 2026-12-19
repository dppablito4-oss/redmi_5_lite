import { Aperture, ArrowDownToLine, CheckCircle2, ChevronRight, CircleHelp, Eye, EyeOff, Image,
  Layers3, Plus, Timer, Type, Upload, Watch, X } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { sprite } from './canvas'
import { Inspector } from './Inspector'
import { Stage } from './Stage'
import { checkedResponse, decodeImage, defaultTransform, formatSize, type Layer,
  type LayerId, type Profile, type Transform } from './model'

const icons = { background: Image, numbers: Timer, letters: Type, hour: Watch, minute: Watch, second: Watch, center: Aperture }
const advice = 'El FPRJ usa el perfil nativo 3652. Los números y las letras visibles se integran al fondo.'

function ExportDialog({ layers, dialog, onSuccess }: {
  layers: Layer[]; dialog: React.RefObject<HTMLDialogElement | null>; onSuccess: (message: string) => void;
}) {
  const [mode, setMode] = useState<'project' | 'png'>('project')
  const [title, setTitle] = useState('Orbita')
  const [faceId, setFaceId] = useState(() => String(746000000 + Math.floor(Math.random() * 1000000)))
  const [exporting, setExporting] = useState(false)
  const [error, setError] = useState('')

  async function save(event: FormEvent) {
    event.preventDefault()
    setExporting(true)
    setError('')
    try {
      const images = Object.fromEntries(layers.map(layer => [
        layer.id, sprite(layer).toDataURL('image/png').split(',')[1],
      ]))
      const response = await checkedResponse(await fetch('/api/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode, title, faceId, layers: images,
          hidden: layers.filter(layer => !layer.visible).map(layer => layer.id) }),
      }))
      const url = URL.createObjectURL(await response.blob())
      const link = document.createElement('a')
      link.href = url
      link.download = mode === 'project' ? `esfera-${faceId}.zip` : 'capas-esfera.zip'
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      dialog.current?.close()
      onSuccess(mode === 'project' ? 'FPRJ validado y descargado' : 'Capas PNG descargadas')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo preparar la descarga.')
    } finally {
      setExporting(false)
    }
  }

  return <dialog ref={dialog} className="export-dialog" onClose={() => setError('')}
    onCancel={event => { if (exporting) event.preventDefault() }} aria-labelledby="export-title">
    <form onSubmit={save}>
      <div className="dialog-heading"><h2 id="export-title">Exportar esfera</h2>
        <button className="icon-button" type="button" aria-label="Cerrar" disabled={exporting}
          onClick={() => dialog.current?.close()}><X size={19} /></button>
      </div>
      <fieldset disabled={exporting}>
        <legend>Formato</legend>
        <label className="export-choice"><input type="radio" name="format" checked={mode === 'project'}
          onChange={() => { setMode('project'); setError('') }} />
          <span><strong>Proyecto FPRJ</strong><small>Proyecto, recursos y cuatro vistas previas</small></span>
        </label>
        <label className="export-choice"><input type="radio" name="format" checked={mode === 'png'}
          onChange={() => { setMode('png'); setError('') }} />
          <span><strong>Capas PNG</strong><small>Siete imágenes, incluidas las capas ocultas</small></span>
        </label>
        {mode === 'project' && <>
          <div className="export-fields">
            <label>Nombre sin tildes<input value={title} required maxLength={23}
              onChange={event => setTitle(event.currentTarget.value)} /></label>
            <label>ID de la esfera<input required inputMode="numeric" pattern="[0-9]{9}" maxLength={9}
              value={faceId} onChange={event => setFaceId(event.currentTarget.value)} /></label>
          </div>
          <p className="export-advice">{advice}</p>
        </>}
      </fieldset>
      {error && <p role="alert" className="error-text">{error}</p>}
      <button className="primary-button full" type="submit" disabled={exporting}>
        <ArrowDownToLine size={17} /> {exporting ? 'Preparando descarga…' : 'Descargar ZIP'}
      </button>
    </form>
  </dialog>
}

export function Editor({ profile, initialLayers }: { profile: Profile; initialLayers: Layer[] }) {
  const [layers, setLayers] = useState(initialLayers)
  const [selected, select] = useState<LayerId>('background')
  const [uploading, setUploading] = useState(false)
  const [notice, setNotice] = useState({ text: '', error: false })
  const input = useRef<HTMLInputElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const blobUrls = useRef(new Map<LayerId, string>())
  const active = layers.find(layer => layer.id === selected)!

  useEffect(() => {
    const urls = blobUrls.current
    return () => { for (const url of urls.values()) URL.revokeObjectURL(url) }
  }, [])

  function changeLayer(id: LayerId, update: (layer: Layer) => Layer) {
    setLayers(previous => previous.map(layer => layer.id === id ? update(layer) : layer))
  }

  function edit(id: LayerId, update: Partial<Transform>) {
    changeLayer(id, layer => ({ ...layer, transform: { ...layer.transform, ...update } }))
  }

  async function importImage(file: File) {
    if (uploading) return
    if (file.size > profile.maxUpload) {
      setNotice({ text: 'La imagen supera el límite de 32 MB.', error: true })
      return
    }
    const layer = active
    setUploading(true)
    setNotice({ text: `Preparando imagen para ${layer.label.toLowerCase()}…`, error: false })
    let url: string | undefined
    try {
      const response = await checkedResponse(await fetch('/api/import', {
        method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: file,
      }))
      url = URL.createObjectURL(await response.blob())
      const source = await decodeImage(url)
      const previous = blobUrls.current.get(layer.id)
      if (previous) URL.revokeObjectURL(previous)
      blobUrls.current.set(layer.id, url)
      changeLayer(layer.id, current => ({
        ...current, source, sourceName: file.name, transform: defaultTransform(layer, source), visible: true,
      }))
      setNotice({ text: `Imagen cargada en ${layer.label.toLowerCase()}`, error: false })
    } catch (reason) {
      if (url) URL.revokeObjectURL(url)
      setNotice({ text: reason instanceof Error ? reason.message : 'No se pudo cargar la imagen.', error: true })
    } finally {
      setUploading(false)
    }
  }

  return <div className="studio">
    <header className="app-header">
      <div className="identity">
        <span className="brand-mark"><Watch size={25} strokeWidth={1.8} /></span>
        <span><strong>Esfera Studio</strong><small>Editor de esferas</small></span>
      </div>
      <div className="project-name"><ChevronRight size={14} /><span>Órbita</span></div>
      <div className="header-actions">
        <span className="device-profile"><span /> Redmi Watch 5 Lite</span>
        <button className="primary-button" type="button" onClick={() => dialog.current?.showModal()}>
          <ArrowDownToLine size={17} /><span>Exportar</span>
        </button>
      </div>
    </header>
    <div className="editor-grid">
      <aside className="layers panel" aria-label="Capas de la esfera">
        <div className="panel-heading"><h2><Layers3 size={17} /> Capas</h2>
          <span className="layer-count">{layers.length}</span>
        </div>
        <ul className="layer-list">
          {[...layers].reverse().map(layer => {
            const Icon = icons[layer.id]
            return <li key={layer.id} className={`layer-row${layer.id === selected ? ' selected' : ''}${layer.visible ? '' : ' hidden'}`}>
              <button type="button" className="layer-select" aria-label={layer.label}
                aria-pressed={layer.id === selected} onClick={() => select(layer.id)}>
                <span className={`layer-icon layer-${layer.id}`}><Icon size={17} /></span>
                <span className="layer-label"><strong>{layer.label}</strong><small>{formatSize(layer.size)}</small></span>
              </button>
              <button type="button" className="icon-button visibility"
                aria-label={`${layer.visible ? 'Ocultar' : 'Mostrar'} ${layer.label.toLowerCase()}`}
                title={layer.visible ? 'Ocultar capa' : 'Mostrar capa'}
                onClick={() => changeLayer(layer.id, item => ({ ...item, visible: !item.visible }))}>
                {layer.visible ? <Eye size={17} /> : <EyeOff size={17} />}
              </button>
            </li>
          })}
        </ul>
        <div className="import-area" onDragOver={event => event.preventDefault()} onDrop={event => {
          event.preventDefault()
          const file = event.dataTransfer.files[0]
          if (file) void importImage(file)
        }}>
          <div className="drop-icon"><Upload size={17} /></div>
          <button className="import-button" type="button" disabled={uploading} onClick={() => input.current?.click()}>
            <Plus size={15} /> {uploading ? 'Importando…' : 'Importar imagen'}
          </button>
          <p>Reemplaza la capa seleccionada</p>
          <small>PNG, JPEG o WebP</small>
          <input ref={input} type="file" hidden aria-label="Elegir archivo de imagen" accept=".png,.jpg,.jpeg,.webp"
            onChange={event => {
              const file = event.currentTarget.files?.[0]
              event.currentTarget.value = ''
              if (file) void importImage(file)
            }} />
        </div>
      </aside>
      <Stage profile={profile} layers={layers} selected={active} onSelect={select}
        onMove={(id, x, y) => edit(id, { x, y })} onDrop={file => void importImage(file)} />
      <Inspector layer={active} onEdit={update => edit(selected, update)}
        onReset={() => edit(selected, defaultTransform(active, active.source))} />
    </div>
    <footer className="app-footer">
      <span className={notice.error ? 'error-text' : ''} role="status">
        {notice.text ? notice.error ? <CircleHelp size={14} /> : <CheckCircle2 size={14} /> : <span className="status-dot" />}
        {notice.text || 'Editor local'}
      </span>
      <span>Perfil nativo 3652 <span className="footer-divider" /> Firmware de referencia 5.2.154</span>
    </footer>
    <ExportDialog layers={layers} dialog={dialog} onSuccess={text => setNotice({ text, error: false })} />
  </div>
}
