import { ImagePlus } from 'lucide-react'
import { useRef } from 'react'
import { activeArt, type DialStyle, type HourOverride, type Layer, type NumberAppearance, type NumberMode } from './model'
import { applyHourAppearance, numberAppearance, numberLabel } from './numbering'
import { ColorField, NumberField } from './PropertyFields'

const fields = [
  ['weight', 'Grosor tipográfico', 100, 900, ''],
  ['opacity', 'Opacidad', 0, 100, '%'],
  ['rotation', 'Rotación del glifo', -360, 360, '°'],
  ['spacing', 'Espaciado de caracteres', -8, 30, 'px'],
] as const

export function HourShortcuts({ layer, hour, onSelect }: {
  layer: Layer; hour?: number; onSelect: (hour: number) => void
}) {
  const imported = Array.from({ length: 12 }, (_, index) => index)
    .filter(index => activeArt(layer, 'hour-' + index))
  const shown = imported.length ? imported : [0, 3, 6, 9]
  return <div className="dial-hour-shortcuts" role="group" aria-label="Ajustar cifras del dial">
    {shown.map(index => <button key={index} type="button" className="secondary-button"
      aria-label={'Ajustar número ' + (index || 12)} aria-pressed={index === hour}
      onClick={() => onSelect(index)}>{index || 12}</button>)}
  </div>
}

function AppearanceFields({ value, onChange }: {
  value: NumberAppearance; onChange: (change: Partial<NumberAppearance>) => void
}) {
  return <div className="field-grid">
      {fields.map(([key, label, min, max, unit]) =>
        <NumberField key={key} label={label} value={value[key]} min={min} max={max} unit={unit}
          onChange={number => onChange({ [key]: number })} />)}
    </div>
}

export function NumberEffectFields({ value, colors, onChange }: {
  value: NumberAppearance; colors: { outlineColor?: string; shadowColor?: string }
  onChange: (change: Partial<NumberAppearance>) => void
}) {
  const outlineColor = colors.outlineColor ?? (value.outline ? value.outlineColor : '#f2bc6b')
  const shadowColor = colors.shadowColor ?? (value.shadow ? value.shadowColor : '#f2bc6b')
  return <>
    <div className="field-grid">
      <NumberField label="Contorno" value={value.outline} min={0} max={12}
        onChange={outline => onChange(outline && !value.outline && !colors.outlineColor ? { outline, outlineColor } : { outline })} />
      <NumberField label="Resplandor" value={value.shadow} min={0} max={24}
        onChange={shadow => onChange(shadow && !value.shadow && !colors.shadowColor ? { shadow, shadowColor } : { shadow })} />
    </div>
    <ColorField label="Color del contorno" color={outlineColor} onChange={outlineColor => onChange({ outlineColor })} />
    <ColorField label="Color del resplandor" color={shadowColor} onChange={shadowColor => onChange({ shadowColor })} />
  </>
}

export function NumberingControls({ layer, hour, onDial, fonts, onImport, working }: {
  layer: Layer; hour?: number; onDial: (change: Partial<DialStyle>) => void
  fonts: { family: string; label: string }[]; onImport: (slot: string, files: File[]) => void; working: boolean
}) {
  const input = useRef<HTMLInputElement>(null)
  const dial = layer.dial!
  const numbering = dial.numbering ?? {}
  const hours = numbering.hours ?? {}
  const index = hour ?? 0
  const individual = hours[index]
  const style = numberAppearance(dial, individual)
  const image = activeArt(layer, 'hour-' + index)

  function updateHour(change: HourOverride) {
    const merged = Object.fromEntries(
      Object.entries({ ...individual, ...change }).filter(([, value]) => value !== undefined),
    ) as HourOverride
    const nextHours = { ...hours }
    if (Object.keys(merged).length) nextHours[index] = merged
    else delete nextHours[index]
    onDial({ numbering: { ...numbering, hours: nextHours } })
  }

  function resetHour() {
    const nextHours = { ...hours }
    const angles = { ...dial.angles }
    delete nextHours[index]
    delete angles[index]
    onDial({ angles, numbering: { ...numbering, hours: nextHours } })
  }

  return <>
    {hour === undefined ? <section className="property-section">
      <h3>Estilo de la numeración</h3>
      <label className="wide-field"><span>Sistema de numeración</span>
        <select name="number-system" value={numbering.mode ?? 'arabic'}
          onChange={event => onDial({ numbering: { ...numbering, mode: event.currentTarget.value as NumberMode } })}>
          <option value="arabic">Arábiga</option>
          <option value="roman">Romana</option>
          <option value="clock-roman">Romana relojera (IIII)</option>
          <option value="none">Sin números</option>
        </select>
      </label>
      <details className="number-details">
        <summary>Apariencia global</summary>
        <AppearanceFields value={numberAppearance(dial)} onChange={change => onDial({ numbering: { ...numbering, ...change } })} />
        <NumberEffectFields value={numberAppearance(dial)} colors={numbering}
          onChange={change => onDial({ numbering: { ...numbering, ...change } })} />
      </details>
      <button className="secondary-button" type="button" disabled={working} onClick={() => input.current?.click()}>
        <ImagePlus size={14} /> Importar imágenes del 1 al 12
      </button>
      <input ref={input} name="number-set" aria-label="Imágenes para las 12 horas" type="file" hidden multiple
        accept=".png,.jpg,.jpeg,.webp" onChange={event => {
          const files = Array.from(event.currentTarget.files ?? [])
          event.currentTarget.value = ''
          if (files.length) onImport('number-set', files)
        }} />
    </section> : <section className="property-section">
      <div className="number-item-fields" key={hour}>
        <div className="field-grid">
          <NumberField label="Desplazamiento X" value={individual?.x ?? 0} min={-410} max={410} onChange={x => updateHour({ x })} />
          <NumberField label="Desplazamiento Y" value={individual?.y ?? 0} min={-502} max={502} onChange={y => updateHour({ y })} />
          <NumberField label="Ángulo en el dial" unit="°" value={dial.angles[hour] ?? hour * 30}
            min={-360} max={360} onChange={angle => onDial({ angles: { ...dial.angles, [hour]: angle } })} />
          <NumberField label="Tamaño individual" value={style.fontSize} min={6} max={120} onChange={fontSize => updateHour({ fontSize })} />
        </div>
        <label className="wide-field"><span>Mostrar como</span>
          <select name="hour-number-mode" value={individual?.mode ?? ''}
            onChange={event => updateHour({ mode: (event.currentTarget.value || undefined) as HourOverride['mode'] })}>
            <option value="">Heredar</option><option value="text">Texto</option>
            <option value="image">Imagen</option><option value="hidden">Oculto</option>
          </select>
        </label>
        <button className="secondary-button" type="button" disabled={working} onClick={() => input.current?.click()}>
          <ImagePlus size={14} /> {image ? 'Cambiar imagen' : 'Asignar imagen'}
        </button>
        <input ref={input} name="hour-number-image" aria-label="Imagen de este número" type="file" hidden
          accept=".png,.jpg,.jpeg,.webp" onChange={event => {
            const file = event.currentTarget.files?.[0]
            event.currentTarget.value = ''
            if (file) onImport('hour-' + hour, [file])
          }} />
        <NumberEffectFields value={style} colors={{ ...numbering, ...individual }} onChange={updateHour} />
        <label className="wide-field"><span>Texto personalizado</span>
          <input name="hour-number-text" maxLength={24} value={individual?.text ?? ''}
            placeholder={numberLabel(hour, numbering.mode)}
            onChange={event => updateHour({ text: event.currentTarget.value || undefined })} />
        </label>
        <label className="wide-field"><span>Fuente individual</span>
          <select name="hour-number-font" value={individual?.font ?? ''} style={{ fontFamily: style.font }}
            onChange={event => updateHour({ font: event.currentTarget.value || undefined })}>
            <option value="">Heredar</option>
            {fonts.map(font => <option key={font.family} value={font.family}>{font.label}</option>)}
          </select>
        </label>
        <ColorField label="Color individual" color={style.color} onChange={color => updateHour({ color })} />
        <details className="number-details">
          <summary>Apariencia individual</summary>
          <AppearanceFields value={style} onChange={updateHour} />
        </details>
        <button type="button" className="secondary-button" disabled={!individual && dial.angles[hour] === undefined}
          onClick={resetHour}>Restaurar ajustes de esta hora</button>
        <button type="button" className="secondary-button accented" disabled={working}
          onClick={() => onDial({ numbering: applyHourAppearance(dial, hour) })}>Aplicar apariencia a los 12</button>
        <p className="property-note">Conserva el contenido y la posición de cada número.</p>
      </div>
    </section>}
  </>
}
