import { Aperture, ChevronDown, Link2, Maximize2, RotateCcw, SlidersHorizontal } from 'lucide-react'
import { useState } from 'react'
import { clamp, fitSize, formatSize, isHand, type Fit, type Layer, type Transform } from './model'

function NumberField({ label, value, min, max, onChange }: {
  label: string; value: number; min: number; max: number; onChange: (value: number) => void;
}) {
  const [draft, setDraft] = useState<string>()
  return <label className="number-field">
    <span>{label}</span>
    <span className="number-value">
      <input type="number" min={min} max={max} value={draft ?? value}
        onChange={event => {
          const input = event.currentTarget
          setDraft(input.value)
          if (input.validity.valid && input.value !== '') onChange(input.valueAsNumber)
        }}
        onBlur={() => {
          if (draft && Number.isFinite(Number(draft))) onChange(clamp(Math.round(Number(draft)), min, max))
          setDraft(undefined)
        }}
        onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }} />
      <span aria-hidden="true">px</span>
    </span>
  </label>
}

export function Inspector({ layer, onEdit, onReset }: {
  layer: Layer; onEdit: (update: Partial<Transform>) => void; onReset: () => void;
}) {
  const { transform, source, size } = layer
  return <aside className="inspector panel" aria-label="Propiedades de capa">
    <div className="panel-heading"><h2>Propiedades</h2>
      <button type="button" className="icon-button" onClick={onReset}
        aria-label="Restablecer ajustes" title="Restablecer ajustes"><RotateCcw size={16} /></button>
    </div>
    <div className="inspector-body">
      <div className="source-card">
        <span className="source-preview"><img src={source.src} alt="" /></span>
        <div><h3>{layer.label}</h3><span className="source-name" title={layer.sourceName}>{layer.sourceName}</span></div>
      </div>
      <dl className="dimensions">
        <div><dt>Imagen importada</dt><dd>{formatSize([source.width, source.height])}</dd></div>
        <div><dt>Salida para el reloj</dt><dd className="native-size">{formatSize(size)}</dd></div>
      </dl>
      <section className="property-section">
        <h3><Maximize2 size={15} /> Transformación</h3>
        <div className="field-grid" key={layer.id}>
          <NumberField label="Posición X" value={transform.x} min={-4096} max={4096} onChange={x => onEdit({ x })} />
          <NumberField label="Posición Y" value={transform.y} min={-4096} max={4096} onChange={y => onEdit({ y })} />
          <NumberField label="Ancho" value={transform.width} min={1} max={8192} onChange={width => onEdit({ width })} />
          <NumberField label="Alto" value={transform.height} min={1} max={8192} onChange={height => onEdit({ height })} />
        </div>
        <label className="fit-field"><span>Ajuste de imagen</span>
          <span className="select-wrap"><Link2 size={15} />
            <select value={transform.fit} onChange={event => {
              const fit = event.currentTarget.value as Fit
              const [width, height] = fitSize(size, source, fit)
              onEdit({ fit, width, height, x: 0, y: 0 })
            }}>
              <option value="cover">Rellenar</option>
              <option value="contain">Encajar</option>
              <option value="stretch">Estirar</option>
            </select>
            <ChevronDown size={14} />
          </span>
        </label>
        {isHand(layer.id) && <p className="pivot-hint"><Aperture size={15} />
          Usa el arte apuntando a las 12 y alinea la base con la cruz del eje.
        </p>}
      </section>
      <section className="property-section color-section">
        <h3><SlidersHorizontal size={16} /> Color</h3>
        {(['contrast', 'saturation'] as const).map(key =>
          <label className="slider" key={key}>
            <span>{key === 'contrast' ? 'Contraste' : 'Saturación'}</span>
            <span className="slider-value" aria-hidden="true">{transform[key]} %</span>
            <input type="range" min="0" max="200" value={transform[key]}
              onChange={event => onEdit({ [key]: event.currentTarget.valueAsNumber })} />
          </label>,
        )}
      </section>
    </div>
  </aside>
}
