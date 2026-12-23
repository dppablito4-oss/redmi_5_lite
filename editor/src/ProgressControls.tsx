import { ImagePlus, Plus, Trash2 } from 'lucide-react'
import { useRef } from 'react'
import { ColorField, NumberField } from './PropertyFields'
import {
  defaultArc,
  defaultBar,
  MAX_PROGRESS_WIDGETS,
  progressSources,
  unassignedProgressTextures,
  type ProgressItem,
  type ProgressKind,
  type ProgressStyle,
} from './progress'
import { activeArt, type Layer, type Profile } from './model'

const textureSources: Record<string, string> = {
  battery: '0841', bateria: '0841', bat: '0841',
  heart: '0822', pulso: '0822', bpm: '0822', lpm: '0822',
  steps: '0821', pasos: '0821', calories: '0823', calorias: '0823',
  stepgoal: '1021', meta_pasos: '1021', caloriegoal: '1023', meta_calorias: '1023',
  sleepscore: '0828', stress: '0826', estres: '0826',
}

export function ProgressControls({
  layer,
  progress,
  profile,
  focusId,
  digitalFace,
  onFocus,
  onChange,
  onToggleVisible,
  visible,
  working,
  onImport,
  onChoose,
}: {
  layer: Layer
  progress: ProgressStyle
  profile: Profile
  focusId?: string
  digitalFace: boolean
  visible: boolean
  working: boolean
  onFocus: (id?: string) => void
  onChange: (next: ProgressStyle, enableLayer?: boolean, texture?: { slot: string; artId: string }) => void
  onToggleVisible: () => void
  onImport: (slot: string, files: File[]) => void
  onChoose: (slot: string, id: string | null) => void
}) {
  const sources = progressSources(profile)
  const items = progress.items
  const selected = focusId ? items.find(item => item.id === focusId) : undefined
  const textureInput = useRef<HTMLInputElement>(null)

  const pendingTextures = unassignedProgressTextures(layer)

  function add(kind: ProgressKind, texture?: (typeof pendingTextures)[number]) {
    if (items.length >= MAX_PROGRESS_WIDGETS) return
    const source = texture && Object.hasOwn(textureSources, texture.id)
      ? textureSources[texture.id] : kind === 'arc' ? '0841' : '0821'
    const sourceSpec = sources.find(s => s.code === source)
    const item = kind === 'arc'
      ? defaultArc(source, sourceSpec)
      : defaultBar(source, sourceSpec)
    if (texture) item.id = texture.id
    onChange({ items: [...items, item] }, true, texture && { slot: texture.slot, artId: texture.art.id })
    onFocus(item.id)
  }

  function patch(id: string, update: Partial<ProgressItem>) {
    onChange({
      items: items.map(item => {
        if (item.id !== id) return item
        const next = { ...item, ...update }
        if (next.x + next.width > profile.canvas[0]) next.x = Math.max(0, profile.canvas[0] - next.width)
        if (next.y + next.height > profile.canvas[1]) next.y = Math.max(0, profile.canvas[1] - next.height)
        if (next.rangeMax <= next.rangeMin) next.rangeMax = next.rangeMin + 1
        if (next.kind === 'arc' && next.startAngle === next.endAngle) {
          next.endAngle = next.startAngle === 180 ? 0 : next.startAngle + 90
        }
        return next
      }),
    })
  }

  function remove(id: string) {
    const next = items.filter(item => item.id !== id)
    onChange({ items: next })
    onFocus(undefined)
  }

  if (selected) {
    const sourceInfo = sources.find(s => s.code === selected.source)
    return <>
      <section className="property-section">
        <div className="field-grid">
          <label className="wide-field"><span>Tipo</span>
            <select name="progress-kind" value={selected.kind}
              onChange={e => patch(selected.id, { kind: e.currentTarget.value as ProgressKind })}>
              <option value="arc">Arco</option>
              <option value="bar">Barra lineal</option>
            </select>
          </label>
          <label className="wide-field"><span>Fuente de datos (3652)</span>
            <select name="progress-source" value={selected.source}
              onChange={e => {
                const code = e.currentTarget.value
                const spec = sources.find(s => s.code === code)
                patch(selected.id, { source: code, rangeMin: spec?.min ?? 0, rangeMax: spec?.max ?? 100 })
              }}>
              {sources.map(s => <option key={s.code} value={s.code}>{s.title}{s.experimental ? ' · exp' : ''}</option>)}
            </select>
          </label>
        </div>
        {sourceInfo?.experimental && (
          <p className="property-note">Fuente experimental: pide confirmación al compilar el BIN.</p>
        )}
      </section>
      <section className="property-section">
        <h3>Posición y tamaño</h3>
        <div className="field-grid">
          <NumberField label="X" value={selected.x} min={0} max={profile.canvas[0] - selected.width}
            onChange={x => patch(selected.id, { x: Math.round(x) })} />
          <NumberField label="Y" value={selected.y} min={0} max={profile.canvas[1] - selected.height}
            onChange={y => patch(selected.id, { y: Math.round(y) })} />
          <NumberField label="Ancho" value={selected.width} min={4} max={profile.canvas[0]}
            onChange={width => patch(selected.id, { width: Math.round(width) })} />
          <NumberField label="Alto" value={selected.height} min={4} max={profile.canvas[1]}
            onChange={height => patch(selected.id, { height: Math.round(height) })} />
          <NumberField label="Grosor" value={selected.lineWidth} min={1} max={64}
            onChange={lineWidth => patch(selected.id, { lineWidth: Math.round(lineWidth) })} />
          {selected.kind === 'arc' && (
            <NumberField label="Radio" value={selected.radius} min={4} max={250}
              onChange={radius => patch(selected.id, { radius: Math.round(radius) })} />
          )}
        </div>
        {selected.kind === 'arc' && (
          <div className="field-grid">
            <NumberField label="Inicio" unit="°" value={selected.startAngle} min={-360} max={360}
              onChange={startAngle => patch(selected.id, { startAngle: Math.round(startAngle) })} />
            <NumberField label="Fin" unit="°" value={selected.endAngle} min={-360} max={360}
              onChange={endAngle => patch(selected.id, { endAngle: Math.round(endAngle) })} />
          </div>
        )}
        <div className="field-grid">
          <NumberField label="Mínimo" unit="" value={selected.rangeMin} min={0} max={999999}
            onChange={rangeMin => patch(selected.id, { rangeMin: Math.round(rangeMin) })} />
          <NumberField label="Máximo" unit="" value={selected.rangeMax} min={selected.rangeMin + 1} max={1000000}
            onChange={rangeMax => patch(selected.id, { rangeMax: Math.round(rangeMax) })} />
        </div>
      </section>
      <section className="property-section">
        <h3>Estilo</h3>
        <ColorField label="Color activo" color={selected.color}
          onChange={color => patch(selected.id, { color })} />
        <div className="button-row">
          <button type="button" className="secondary-button" disabled={working}
            onClick={() => textureInput.current?.click()}>
            <ImagePlus size={14} /> Textura / degradado (PNG)
          </button>
          {activeArt(layer, 'progress-' + selected.id) && (
            <button type="button" className="secondary-button" disabled={working}
              onClick={() => onChoose('progress-' + selected.id, null)}>
              <Trash2 size={14} /> Quitar textura
            </button>
          )}
        </div>
        <input ref={textureInput} name="progress-texture-file" type="file" hidden accept=".png,.webp,.jpg,.jpeg"
          onChange={e => {
            const files = Array.from(e.currentTarget.files ?? [])
            e.currentTarget.value = ''
            if (files.length) onImport('progress-' + selected.id, files)
          }} />
        <label className="checkbox-field">
          <input name="progress-round-caps" type="checkbox" checked={selected.roundCaps}
            onChange={e => patch(selected.id, { roundCaps: e.currentTarget.checked })} />
          <span>Extremos redondeados</span>
        </label>
        <label className="checkbox-field">
          <input name="progress-show-track" type="checkbox" checked={selected.showTrack}
            onChange={e => patch(selected.id, { showTrack: e.currentTarget.checked })} />
          <span>Mostrar pista de fondo</span>
        </label>
        {selected.showTrack && (
          <ColorField label="Color de pista" color={selected.trackColor}
            onChange={trackColor => patch(selected.id, { trackColor })} />
        )}
        {!digitalFace && (
          <label className="checkbox-field">
            <input name="progress-above-hands" type="checkbox" checked={selected.aboveHands}
              onChange={e => patch(selected.id, { aboveHands: e.currentTarget.checked })} />
            <span>Mostrar sobre las agujas</span>
          </label>
        )}
      </section>
      <section className="property-section">
        <button type="button" className="secondary-button" onClick={() => remove(selected.id)}>
          <Trash2 size={14} /> Eliminar {selected.kind === 'arc' ? 'arco' : 'barra'}
        </button>
      </section>
    </>
  }

  return <>
    <section className="property-section">
      <h3>Arcos y barras nativos (Shape 42)</h3>
      <label className="checkbox-field">
        <input name="progress-enabled" type="checkbox" checked={visible} onChange={onToggleVisible} />
        <span>Mostrar capa de progreso</span>
      </label>
      <div className="button-row">
        <button type="button" className="secondary-button" disabled={items.length >= MAX_PROGRESS_WIDGETS}
          onClick={() => add('arc')}><Plus size={14} /> Arco</button>
        <button type="button" className="secondary-button" disabled={items.length >= MAX_PROGRESS_WIDGETS}
          onClick={() => add('bar')}><Plus size={14} /> Barra</button>
      </div>
      <p className="property-note">Compilan de forma nativa en Redmi Watch 5 Lite (perfil 3652). La pista se integra al fondo y el color activo se genera como PNG independiente.</p>
    </section>
    {pendingTextures.length > 0 && <section className="property-section">
      <h3>Texturas sin asignar</h3>
      {pendingTextures.map(texture => <div key={texture.slot} className="texture-row">
        <img src={texture.art.image.src} alt="" />
        <div>
          <span title={texture.art.name}>{texture.art.name}</span>
          <div className="button-row">
            <button type="button" className="secondary-button" aria-label={'Crear arco con ' + texture.art.name}
              disabled={working || items.length >= MAX_PROGRESS_WIDGETS} onClick={() => add('arc', texture)}>+ Arco</button>
            <button type="button" className="secondary-button" aria-label={'Crear barra con ' + texture.art.name}
              disabled={working || items.length >= MAX_PROGRESS_WIDGETS} onClick={() => add('bar', texture)}>+ Barra</button>
          </div>
        </div>
      </div>)}
    </section>}
    {items.length > 0 && (
      <section className="property-section">
        <h3>Elementos ({items.length}/{MAX_PROGRESS_WIDGETS})</h3>
        {items.map(item => {
          const title = sources.find(s => s.code === item.source)?.title ?? item.source
          return (
            <button key={item.id} type="button" className="secondary-button" onClick={() => onFocus(item.id)}>
              {item.kind === 'arc' ? 'Arco' : 'Barra'} · {title}
            </button>
          )
        })}
      </section>
    )}
  </>
}
