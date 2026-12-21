import { ImagePlus } from 'lucide-react'
import { useRef, useState } from 'react'
import { activeArt, indexCount, isHourIndex, type DialStyle, type Layer, type MarkOverride, type MarkShape } from './model'
import { ColorField, NumberField } from './PropertyFields'

const shapes: [MarkShape, string][] = [
  ['line', 'Línea redondeada'], ['rectangle', 'Rectángulo'], ['circle', 'Círculo'],
  ['triangle', 'Triángulo'], ['diamond', 'Rombo'],
]

function ShapeField({ value, inherit, onChange }: {
  value: MarkShape | ''; inherit?: boolean; onChange: (value: MarkShape | undefined) => void
}) {
  const label = inherit ? 'Forma individual' : 'Forma global'
  return <label className="wide-field"><span>{label}</span>
    <select aria-label={label} value={value}
      onChange={event => onChange((event.currentTarget.value || undefined) as MarkShape | undefined)}>
      {inherit && <option value="">Heredar</option>}
      {shapes.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
    </select>
  </label>
}

export function MarkControls({ layer, onDial, onChoose, onImport, working }: {
  layer: Layer; onDial: (change: Partial<DialStyle>) => void; onChoose: (slot: string, id: string | null) => void
  onImport: (slot: string, files: File[]) => void; working: boolean
}) {
  const [selected, setSelected] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const dial = layer.dial!
  const indexes = dial.indexes ?? {}
  const count = indexCount(indexes)
  const index = Math.min(selected, count - 1)
  const item = indexes.items?.[index]
  const major = isHourIndex(index, count)
  const slot = 'mark-' + index
  const art = activeArt(layer, slot)

  function updateMark(update: MarkOverride) {
    onDial({ indexes: { ...indexes, items: { ...indexes.items, [index]: { ...item, ...update } } } })
  }

  return <>
    <section className="property-section">
      <h3>Estilo de los índices</h3>
      <label className="wide-field"><span>Grupo visible</span>
        <select name="mark-group" value={indexes.show ?? 'all'}
          onChange={event => onDial({ indexes: { ...indexes, show: event.currentTarget.value as 'all' | 'hours' | 'minutes' } })}>
          <option value="all">Horas y subdivisiones</option><option value="hours">Solo horas</option>
          <option value="minutes">Solo subdivisiones</option>
        </select>
      </label>
      <ShapeField value={indexes.shape ?? 'rectangle'} onChange={shape => onDial({ indexes: { ...indexes, shape } })} />
      <div className="field-grid">
        <NumberField label="Posiciones del dial" unit="" value={count} min={1} max={120}
          onChange={count => onDial({ indexes: { ...indexes, count } })} />
        <NumberField label="Opacidad global" unit="%" value={indexes.opacity ?? 100} min={0} max={100}
          onChange={opacity => onDial({ indexes: { ...indexes, opacity } })} />
        <NumberField label="Giro global" unit="°" value={indexes.rotation ?? 0} min={-360} max={360}
          onChange={rotation => onDial({ indexes: { ...indexes, rotation } })} />
      </div>
    </section>
    <section className="property-section">
      <h3>Ajuste por índice</h3>
      <label className="wide-field"><span>Índice</span>
        <select name="mark-index" value={index} onChange={event => setSelected(Number(event.currentTarget.value))}>
          {Array.from({ length: count }, (_, i) => <option key={i} value={i}>{i + 1}</option>)}
        </select>
      </label>
      <div className="number-item-fields" key={index}>
        <label className="checkbox-field"><input type="checkbox" name="hide-mark" checked={item?.hidden ?? false}
          onChange={event => updateMark({ hidden: event.currentTarget.checked })} /> Ocultar índice</label>
        <ShapeField value={item?.shape ?? ''} inherit onChange={shape => updateMark({ shape })} />
        <div className="field-grid">
          <NumberField label="Desplazamiento X" value={item?.x ?? 0} min={-410} max={410} onChange={x => updateMark({ x })} />
          <NumberField label="Desplazamiento Y" value={item?.y ?? 0} min={-502} max={502} onChange={y => updateMark({ y })} />
          <NumberField label="Ángulo en el dial" unit="°" value={item?.angle ?? Math.round(index * 360 / count)}
            min={-360} max={360} onChange={angle => updateMark({ angle })} />
          <NumberField label="Giro individual" unit="°" value={item?.rotation ?? indexes.rotation ?? 0}
            min={-360} max={360} onChange={rotation => updateMark({ rotation })} />
          <NumberField label="Ancho del índice" value={item?.width ?? (major ? dial.majorWidth : dial.markWidth)}
            min={1} max={70} onChange={width => updateMark({ width })} />
          <NumberField label="Largo del índice" value={item?.length ?? (major ? dial.majorLength : dial.markLength)}
            min={1} max={100} onChange={length => updateMark({ length })} />
          <NumberField label="Opacidad individual" unit="%" value={item?.opacity ?? indexes.opacity ?? 100}
            min={0} max={100} onChange={opacity => updateMark({ opacity })} />
        </div>
        <ColorField label="Color individual" color={item?.color ?? (major ? dial.majorColor : dial.color)}
          onChange={color => updateMark({ color })} />
        <div className="button-row">
          <button type="button" className="secondary-button" disabled={working} onClick={() => input.current?.click()}>
            <ImagePlus size={14} /> {art ? 'Cambiar imagen' : 'Asignar imagen'}
          </button>
          {art && <button type="button" className="secondary-button" onClick={() => onChoose(slot, null)}>Quitar imagen</button>}
        </div>
        {art && <p className="property-note">{art.name}</p>}
        <input ref={input} type="file" hidden aria-label="Imagen de índice" accept=".png,.jpg,.jpeg,.webp"
          onChange={event => {
            const file = event.currentTarget.files?.[0]
            event.currentTarget.value = ''
            if (file) onImport(slot, [file])
          }} />
        <button type="button" className="secondary-button" disabled={!item} onClick={() => {
          const items = { ...indexes.items }
          delete items[index]
          onDial({ indexes: { ...indexes, items } })
        }}>Restaurar ajustes de este índice</button>
      </div>
    </section>
  </>
}
