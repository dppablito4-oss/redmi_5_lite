import { ImagePlus, Trash2 } from 'lucide-react'
import { useRef, useState } from 'react'
import { inside, positions, rectFor, replaceModule, resolvedStyle } from './modules'
import { ColorField, EffectFields, NumberField } from './PropertyFields'
import { activeArt, type ComplicationsSpec, type DataStyle, type DateFormat, type FontOption, type IconPosition, type Layer, type ModulePosition, type ModuleStyleOverride, type NumberFormat } from './model'

export function ModuleControls({ data, spec, edit, focus: id, onRemove, fonts, digitalFace, layer, working, onImport, onChoose }: {
  focus: string
  onRemove: () => void
  data: DataStyle
  spec: ComplicationsSpec
  edit: (change: Partial<DataStyle>) => void
  fonts: FontOption[]
  digitalFace: boolean
  layer: Layer
  working: boolean
  onImport: (slot: string, files: File[]) => void
  onChoose: (slot: string, id: string | null) => void
}) {
  const items = positions(data, spec)
  const index = items.findIndex(m => m.id === id)
  const selected = items[index]
  const entry = spec.modules[index]
  const [l, t, r, b] = rectFor(selected, entry)
  const conflict = items.find((m, i) => {
    const [x, y, right, bottom] = rectFor(m, spec.modules[i])
    return m.visible && m.id !== id && l < right && r > x && t < bottom && b > y
  })
  const [error, setError] = useState('')
  const iconInput = useRef<HTMLInputElement>(null)
  const panelInput = useRef<HTMLInputElement>(null)
  const digitInput = useRef<HTMLInputElement>(null)
  const effective = resolvedStyle(data, selected)
  const hasStyle = Boolean(selected.style && Object.keys(selected.style).length > 0)
  const iconSlot = 'icon-' + id
  const panelSlot = 'panel-' + id
  const iconArt = activeArt(layer, iconSlot)
  const panelArt = activeArt(layer, panelSlot)
  const defaultPanelArt = activeArt(layer, 'panel-default')
  const hasAnyPanel = Boolean(panelArt || defaultPanelArt)
  const hasDigitSet = Array.from({ length: 10 }, (_, digit) => activeArt(layer, `digit-${id}-${digit}`)).every(Boolean)
  const calendar = [
    { kind: 'weekday', flag: 'imageWeekdays', label: 'Días de la semana', first: 0, length: 7,
      visible: id === 'weekday' || (id === 'date' && (!selected.style?.dateFormat || selected.style.dateWeekday)) },
    { kind: 'month', flag: 'imageMonths', label: 'Meses abreviados', first: 1, length: 12,
      visible: id === 'monthName' || ['month-name-day', 'day-month-name'].includes(selected.style?.dateFormat ?? '') },
  ] as const

  function change(patch: Partial<ModulePosition>) {
    const next = { ...selected, ...patch }
    if (!inside(rectFor(next, entry))) return setError('El recuadro sale del borde redondeado.')
    setError('')
    edit({ modules: replaceModule(items, next) })
  }

  function changeStyle(patch: Partial<ModuleStyleOverride>) {
    const merged: ModuleStyleOverride = { ...selected.style, ...patch }
    for (const [k, v] of Object.entries(merged)) {
      if (v === undefined) delete merged[k as keyof ModuleStyleOverride]
    }
    change({ style: Object.keys(merged).length ? merged : undefined })
  }

  function changeFormat(patch: NumberFormat) {
    changeStyle({ number: { ...selected.style?.number, ...patch } })
  }

  return <>
    {entry.previewOnly && <p className="property-note">{entry.previewOnly}. Desactiva este indicador para FPRJ o BIN.</p>}
    {id === 'date' && <section className="property-section">
      <label className="wide-field"><span>Formato de fecha</span>
        <select name="date-format" value={selected.style?.dateFormat ?? ''}
          onChange={event => changeStyle({ dateFormat: (event.currentTarget.value || undefined) as DateFormat | undefined })}>
          <option value="">Fecha y semana clásica</option>
          <option value="day-month">DD/MM</option>
          <option value="month-day">MM/DD</option>
          <option value="day-month-year">DD/MM/AAAA</option>
          <option value="month-name-day">MES DD (DIC 18)</option>
          <option value="day-month-name">DD MES (18 DIC)</option>
        </select>
      </label>
      {selected.style?.dateFormat && <label className="checkbox-field">
        <input type="checkbox" checked={selected.style.dateWeekday ?? false}
          onChange={event => changeStyle({ dateWeekday: event.currentTarget.checked })} />
        <span>Mostrar día de la semana</span>
      </label>}
    </section>}
    <NumberField label="Opacidad del valor" unit="%" value={effective.valueOpacity} min={10} max={100}
      onChange={valueOpacity => changeStyle({ valueOpacity: Math.round(valueOpacity) })} />
    {calendar.filter(group => group.visible).map(({ kind, flag, label, first, length }) => {
      const ready = Array.from({ length }, (_, i) => activeArt(layer, `${kind}-${id}-${i + first}`)).every(Boolean)
      return <section key={kind} className="property-section">
        <h3>{label}</h3>
        <label className="wide-field"><span>Origen de {label.toLowerCase()}</span>
          <select value={selected.style?.[flag] && ready ? 'images' : 'font'}
            onChange={event => changeStyle({ [flag]: event.currentTarget.value === 'images' || undefined })}>
            <option value="font">Tipografía</option>
            <option value="images" disabled={!ready}>PNG personalizados</option>
          </select>
        </label>
        <label className="secondary-button"><ImagePlus size={14} />
          {ready ? 'Cambiar PNG' : `Cargar PNG de ${first} a ${first + length - 1}`}
          <input type="file" hidden multiple accept=".png" aria-label={'PNG de ' + label.toLowerCase()}
            disabled={working} onChange={event => {
              const files = Array.from(event.currentTarget.files ?? [])
              event.currentTarget.value = ''
              if (files.length) onImport(`${kind}-set:${id}`, files)
            }} />
        </label>
      </section>
    })}
    {entry.numbers.length > 0 && <section className="property-section">
      <h3>Cifras del indicador</h3>
      {entry.numbers.length === 1 && <>
        <div className="field-grid">
          <NumberField label="Cantidad de cifras" unit="" value={selected.style?.number?.count ?? entry.numbers[0].count}
            min={1} max={6} onChange={count => changeFormat({ count: Math.round(count) })} />
          <NumberField label="Separación de cifras" unit="px" value={selected.style?.number?.spacing ?? 0}
            min={0} max={12} onChange={spacing => changeFormat({ spacing: Math.round(spacing) })} />
          <NumberField label="Giro de cifras" unit="°" value={selected.style?.number?.angle ?? 0}
            min={-180} max={180} onChange={angle => changeFormat({ angle: Math.round(angle) })} />
        </div>
        <label className="wide-field"><span>Alineación de cifras</span>
          <select value={selected.style?.number?.alignment ?? 1}
            onChange={event => changeFormat({ alignment: Number(event.currentTarget.value) as 0 | 1 | 2 })}>
            <option value={0}>Izquierda</option>
            <option value={1}>Centro</option>
            <option value={2}>Derecha</option>
          </select>
        </label>
        <label className="checkbox-field">
          <input type="checkbox" checked={selected.style?.number?.blanking ?? entry.numbers[0].blanking ?? true}
            onChange={event => changeFormat({ blanking: event.currentTarget.checked })} />
          <span>Ocultar ceros iniciales</span>
        </label>
      </>}
      <label className="wide-field"><span>Origen de las cifras</span>
        <select value={selected.style?.imageDigits && hasDigitSet ? 'images' : 'font'}
          onChange={event => changeStyle({ imageDigits: event.currentTarget.value === 'images' || undefined })}>
          <option value="font">Tipografía</option>
          <option value="images" disabled={!hasDigitSet}>Imágenes 0–9</option>
        </select>
      </label>
      <button type="button" className="secondary-button" disabled={working} onClick={() => digitInput.current?.click()}>
        {hasDigitSet ? 'Cambiar PNG de cifras' : 'Cargar PNG de 0 a 9'}
      </button>
      <input ref={digitInput} type="file" hidden multiple accept=".png" aria-label="PNG de 0 a 9"
        onChange={event => {
          const files = Array.from(event.currentTarget.files ?? [])
          event.currentTarget.value = ''
          if (files.length) onImport('digit-set:' + id, files)
        }} />
      {id !== 'date' && <>
        <label className="checkbox-field">
          <input type="checkbox" checked={selected.style?.valueRow ?? false} onChange={event =>
            changeStyle({ valueRow: event.currentTarget.checked, unit: selected.style?.unit ?? (id === 'battery' ? '%' : undefined) })} />
          <span>Icono, valor y unidad en una fila</span>
        </label>
        {selected.style?.valueRow && <label className="wide-field"><span>Unidad fija</span>
          <input type="text" maxLength={8} value={selected.style.unit ?? ''}
            onChange={event => changeStyle({ unit: event.currentTarget.value })} />
        </label>}
      </>}
    </section>}
    <div className="field-grid">
      <NumberField label="X" value={l} min={0} max={410 - r + l} onChange={x => change({ x: Math.round(x) })} />
      <NumberField label="Y" value={t} min={0} max={502 - b + t} onChange={y => change({ y: Math.round(y) })} />
    </div>
    {error && <p role="alert">{error}</p>}
    {selected.visible && conflict && <p className="property-note">Se superpone con {spec.modules.find(m => m.id === conflict.id)?.title}.</p>}
    <button className="secondary-button" type="button" onClick={() => change({ x: entry.panel[0], y: entry.panel[1] })}>Restablecer posición</button>
    <button className="secondary-button" type="button" onClick={() => {
      setError('')
      edit({ modules: items.map(m => ({ ...m, visible: m.id === id })) })
    }}>Mostrar solo este</button>
    <button className="secondary-button" type="button" onClick={() => {
      edit({ modules: replaceModule(items, { ...selected, visible: false }) })
      onRemove()
    }}>Quitar indicador</button>
    <section className="property-section">
      <h3>Icono (PNG)</h3>
      <div className="button-row">
        <button className="secondary-button" type="button" disabled={working} onClick={() => iconInput.current?.click()}>
          <ImagePlus size={14} /> Cargar icono
        </button>
        {iconArt && (
          <button className="secondary-button" type="button" disabled={working} onClick={() => onChoose(iconSlot, null)}>
            <Trash2 size={14} /> Quitar icono
          </button>
        )}
      </div>
      <input ref={iconInput} name="module-icon-file" type="file" hidden accept=".png,.webp,.jpg,.jpeg"
        onChange={e => {
          const files = Array.from(e.currentTarget.files ?? [])
          e.currentTarget.value = ''
          if (files.length) onImport(iconSlot, files)
        }} />
      {iconArt && <>
        <label className="wide-field"><span>Posición</span>
          <select name="module-icon-position" value={effective.iconPosition}
            onChange={e => changeStyle({ iconPosition: e.currentTarget.value as IconPosition })}>
            <option value="top-left">Junto a etiqueta</option>
            <option value="top">Arriba</option>
            <option value="left">Izquierda</option>
            <option value="right">Derecha</option>
          </select>
        </label>
        <div className="field-grid">
          <NumberField label="Tamaño icono" value={effective.iconSize} min={10} max={44}
            onChange={iconSize => changeStyle({ iconSize: Math.round(iconSize) })} />
          <NumberField label="Despl. X" value={effective.iconDx} min={-40} max={40}
            onChange={iconDx => changeStyle({ iconDx: Math.round(iconDx) })} />
          <NumberField label="Despl. Y" value={effective.iconDy} min={-40} max={40}
            onChange={iconDy => changeStyle({ iconDy: Math.round(iconDy) })} />
        </div>
      </>}
    </section>
    <section className="property-section">
      <h3>Estilo de este indicador</h3>
      {!selected.style?.valueRow && !selected.style?.dateFormat?.includes('name') &&
        <label className="wide-field"><span>{id === 'date' ? 'Separador de fecha' : 'Etiqueta'}</span>
        <input name="module-label" type="text" maxLength={16} placeholder={entry.label[0]}
          value={selected.style?.label ?? ''}
          onChange={e => {
            const val = e.currentTarget.value
            changeStyle({ label: val.length === 0 ? undefined : val })
          }} />
      </label>}
      <label className="wide-field"><span>Fuente propia</span>
        <select name="module-font" value={selected.style?.font ?? ''}
          onChange={e => changeStyle({ font: e.currentTarget.value || undefined })}>
          <option value="">Heredar ({fonts.find(f => f.family === data.font)?.label ?? data.font})</option>
          {fonts.map(font => <option value={font.family} key={font.family}>{font.label}</option>)}
        </select>
      </label>
      <NumberField label="Tamaño" value={effective.fontSize} min={12} max={32}
        onChange={fontSize => changeStyle({ fontSize: Math.round(fontSize) })} />
      <EffectFields value={{ ...effective, effectColor: selected.style?.effectColor ?? data.effectColor }}
        maxStroke={4} maxGlow={6} onChange={changeStyle} />
      <ColorField label="Valor" color={effective.valueColor} onChange={valueColor => changeStyle({ valueColor })} />
      <ColorField label="Etiqueta" color={effective.labelColor} onChange={labelColor => changeStyle({ labelColor })} />
      <label className="checkbox-field">
        <input name="module-show-panel" type="checkbox" checked={effective.showPanels}
          onChange={e => changeStyle({ showPanels: e.currentTarget.checked })} />
        <span>Mostrar recuadro propio</span>
      </label>
      {effective.showPanels && <>
        <div className="button-row">
          <button className="secondary-button" type="button" disabled={working} onClick={() => panelInput.current?.click()}>
            <ImagePlus size={14} /> Cargar marco
          </button>
          {panelArt && (
            <button className="secondary-button" type="button" disabled={working} onClick={() => onChoose(panelSlot, null)}>
              <Trash2 size={14} /> Quitar marco
            </button>
          )}
        </div>
        <input ref={panelInput} name="module-panel-file" type="file" hidden accept=".png,.webp,.jpg,.jpeg"
          onChange={e => {
            const files = Array.from(e.currentTarget.files ?? [])
            e.currentTarget.value = ''
            if (files.length) onImport(panelSlot, files)
          }} />
        {!panelArt && defaultPanelArt && (
          <p className="property-note">Usa el marco general cargado en Datos.</p>
        )}
        {hasAnyPanel ? (
          <div className="field-grid">
            <NumberField label="Escala marco" unit="%" value={Math.round(effective.panelScale * 100)} min={50} max={200}
              onChange={pct => changeStyle({ panelScale: Math.max(0.5, Math.min(2.0, pct / 100)) })} />
            <NumberField label="Marco X" value={effective.panelDx} min={-40} max={40}
              onChange={panelDx => changeStyle({ panelDx: Math.round(panelDx) })} />
            <NumberField label="Marco Y" value={effective.panelDy} min={-40} max={40}
              onChange={panelDy => changeStyle({ panelDy: Math.round(panelDy) })} />
          </div>
        ) : <>
          <ColorField label="Fondo" color={effective.panelFill} onChange={panelFill => changeStyle({ panelFill })} />
          <ColorField label="Borde" color={effective.panelBorder} onChange={panelBorder => changeStyle({ panelBorder })} />
        </>}
      </>}
      {!digitalFace && <label className="checkbox-field">
        <input name="module-above-hands" type="checkbox" checked={effective.aboveHands}
          onChange={e => changeStyle({ aboveHands: e.currentTarget.checked })} />
        <span>Mostrar sobre las agujas</span>
      </label>}
      {hasStyle && (
        <button className="secondary-button" type="button" onClick={() => change({ style: undefined })}>
          Restablecer estilo (heredar)
        </button>
      )}
    </section>
  </>
}
