import { ArrowDownToLine, X } from 'lucide-react'
import { useState, type FormEvent, type RefObject } from 'react'
import { sprite } from './canvas'
import { checkedResponse, formatSize, type Geometry, type Layer, type Profile } from './model'

export function ExportDialog({ profile, layers, dialog, blocked, onSuccess }: {
  profile: Profile; layers: Layer[]; dialog: RefObject<HTMLDialogElement | null>; blocked: boolean
  onSuccess: (message: string) => void
}) {
  const [mode, setMode] = useState<'project' | 'png'>('project')
  const [geometry, setGeometry] = useState<Geometry | undefined>()
  const [title, setTitle] = useState('Orbita')
  const [faceId, setFaceId] = useState(() => String(746000000 + Math.floor(Math.random() * 1000000)))
  const [exporting, setExporting] = useState(false)
  const [error, setError] = useState('')
  const wantsWide = layers.some(layer => profile.geometries.standard[layer.id]?.some((value, index) => layer.size[index] > value))
  const selected = geometry ?? (wantsWide ? 'wide' : 'standard')
  const sizes = profile.geometries[selected]

  async function save(event: FormEvent) {
    event.preventDefault()
    if (blocked || exporting) return
    setExporting(true)
    setError('')
    try {
      const images = Object.fromEntries(layers.map(layer => [
        layer.id, sprite(layer).toDataURL('image/png').split(',')[1],
      ]))
      const response = await checkedResponse(await fetch('/api/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode, geometry: selected, title: title.trim(), faceId, layers: images,
          hidden: layers.filter(layer => !layer.visible).map(layer => layer.id) }),
      }))
      const url = URL.createObjectURL(await response.blob())
      const link = document.createElement('a')
      link.href = url
      link.download = mode === 'project' ? 'esfera-' + faceId + '.zip' : 'capas-esfera.zip'
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      dialog.current?.close()
      onSuccess(mode === 'project' ? 'PROJECT_OK · FPRJ descargado' : 'Capas PNG descargadas')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo preparar la descarga.')
    } finally {
      setExporting(false)
    }
  }

  return <dialog ref={dialog} className="export-dialog" onClose={() => { setError(''); setGeometry(undefined) }}
    onCancel={event => { if (exporting) event.preventDefault() }} aria-labelledby="export-title">
    <form onSubmit={save}>
      <div className="dialog-heading"><h2 id="export-title">Exportar esfera</h2>
        <button className="icon-button" type="button" aria-label="Cerrar" disabled={exporting}
          onClick={() => dialog.current?.close()}><X size={19} /></button>
      </div>
      <fieldset disabled={exporting || blocked}>
        <legend>Formato</legend>
        <label className="export-choice"><input type="radio" name="format" checked={mode === 'project'}
          onChange={() => { setMode('project'); setError('') }} />
          <span><strong>Proyecto FPRJ</strong><small>Proyecto nativo, recursos y vistas previas</small></span>
        </label>
        <label className="export-choice"><input type="radio" name="format" checked={mode === 'png'}
          onChange={() => { setMode('png'); setError('') }} />
          <span><strong>Capas PNG</strong><small>Incluye las capas ocultas y sus tamaños de edición</small></span>
        </label>
        {mode === 'project' && <>
          <label className="wide-field export-profile"><span>Perfil de agujas</span>
            <select value={selected} onChange={event => { setGeometry(event.currentTarget.value as Geometry); setError('') }}>
              <option value="standard">Estándar</option><option value="wide">Ancho</option>
            </select></label>
          <dl className="export-sizes">
            {(['hour', 'minute', 'second', 'center'] as const).map((id, index) => <div key={id}>
              <dt>{['Horario', 'Minutero', 'Segundero', 'Tapa'][index]}</dt><dd>{formatSize(sizes[id]!)}</dd>
            </div>)}
          </dl>
          <p className="export-advice">El FPRJ comprueba que todo el arte cabe en este perfil. Las marcas, números y letras se integran al fondo.</p>
          <div className="export-fields">
            <label>Nombre sin tildes<input value={title} required maxLength={23} pattern="[ -~]{1,23}"
              onChange={event => setTitle(event.currentTarget.value)} /></label>
            <label>ID de la esfera<input required inputMode="numeric" pattern="[0-9]{9}" maxLength={9}
              value={faceId} onChange={event => setFaceId(event.currentTarget.value)} /></label>
          </div>
        </>}
      </fieldset>
      {error && <p role="alert" className="error-text">{error}</p>}
      <button className="primary-button full" type="submit" disabled={exporting || blocked}>
        <ArrowDownToLine size={17} /> {exporting ? 'Preparando descarga…' : 'Descargar ZIP'}
      </button>
    </form>
  </dialog>
}
