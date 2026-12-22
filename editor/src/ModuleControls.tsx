import { useState } from 'react'
import { SPLIT_DATE_IDS, inside, positions, rectFor, resolvedStyle } from './modules'
import { ColorField, NumberField } from './PropertyFields'
import type { ComplicationsSpec, DataStyle, FontOption, ModulePosition, ModuleStyleOverride } from './model'

export function ModuleControls({ data, spec, edit, focus, setId, fonts, digitalFace }: {
  focus?: string
  setId: (id: string) => void
  data: DataStyle
  spec: ComplicationsSpec
  edit: (change: Partial<DataStyle>) => void
  fonts: FontOption[]
  digitalFace: boolean
}) {
  const id = focus ?? data.modules?.find(m => m.visible)?.id ?? 'date'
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
  const activeCount = items.filter(m => m.visible).length
  const effective = resolvedStyle(data, selected)
  const hasStyle = Boolean(selected.style && Object.keys(selected.style).length > 0)

  function change(patch: Partial<ModulePosition>) {
    const next = { ...selected, ...patch }
    if (!inside(rectFor(next, entry))) return setError('El recuadro sale del borde redondeado.')
    setError('')
    setId(id)
    edit({
      modules: items.map(m => {
        if (m.id === id) return next
        if (next.visible) {
          if (id === 'date' && (SPLIT_DATE_IDS as readonly string[]).includes(m.id)) {
            return { ...m, visible: false }
          }
          if ((SPLIT_DATE_IDS as readonly string[]).includes(id) && m.id === 'date') {
            return { ...m, visible: false }
          }
        }
        return m
      }),
    })
  }

  function changeStyle(patch: Partial<ModuleStyleOverride>) {
    const merged: ModuleStyleOverride = { ...selected.style, ...patch }
    for (const [k, v] of Object.entries(merged)) {
      if (v === undefined) delete merged[k as keyof ModuleStyleOverride]
    }
    change({ style: Object.keys(merged).length ? merged : undefined })
  }

  return <>
    <label className="wide-field"><span>Indicador · {activeCount} {activeCount === 1 ? 'activo' : 'activos'}</span>
      <select name="module" value={id} onChange={e => { setId(e.target.value); setError('') }}>
        {spec.modules.map((m, i) => <option key={m.id} value={m.id}>
          {items[i].visible ? '✓ ' : ''}{m.title}{m.previewOnly ? ' · solo vista' : ''}
        </option>)}
      </select>
    </label>
    <label className="checkbox-field"><input type="checkbox" name="module-visible" checked={selected.visible}
      onChange={e => change({ visible: e.currentTarget.checked })} />Mostrar {entry.title}</label>
    {entry.previewOnly && <p className="property-note">{entry.previewOnly}. Desactiva este indicador para FPRJ o BIN.</p>}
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
    <section className="property-section">
      <h3>Estilo de este indicador</h3>
      <label className="wide-field"><span>Fuente propia</span>
        <select name="module-font" value={selected.style?.font ?? ''}
          onChange={e => changeStyle({ font: e.currentTarget.value || undefined })}>
          <option value="">Heredar ({fonts.find(f => f.family === data.font)?.label ?? data.font})</option>
          {fonts.map(font => <option value={font.family} key={font.family}>{font.label}</option>)}
        </select>
      </label>
      <div className="field-grid">
        <NumberField label="Tamaño" value={effective.fontSize} min={12} max={32}
          onChange={fontSize => changeStyle({ fontSize: Math.round(fontSize) })} />
        <NumberField label="Contorno" value={effective.strokePx} min={0} max={4}
          onChange={strokePx => changeStyle({ strokePx: Math.round(strokePx) })} />
      </div>
      <div className="field-grid">
        <NumberField label="Aura" value={effective.halo} min={0} max={6}
          onChange={halo => changeStyle({ halo: Math.round(halo) })} />
      </div>
      <ColorField label="Valor" color={effective.valueColor} onChange={valueColor => changeStyle({ valueColor })} />
      <ColorField label="Etiqueta" color={effective.labelColor} onChange={labelColor => changeStyle({ labelColor })} />
      {(effective.strokePx > 0 || effective.halo > 0) && (
        <ColorField label="Efecto" color={effective.effectColor} onChange={effectColor => changeStyle({ effectColor })} />
      )}
      <label className="checkbox-field">
        <input name="module-show-panel" type="checkbox" checked={effective.showPanels}
          onChange={e => changeStyle({ showPanels: e.currentTarget.checked })} />
        <span>Mostrar recuadro propio</span>
      </label>
      {effective.showPanels && <>
        <ColorField label="Fondo" color={effective.panelFill} onChange={panelFill => changeStyle({ panelFill })} />
        <ColorField label="Borde" color={effective.panelBorder} onChange={panelBorder => changeStyle({ panelBorder })} />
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
