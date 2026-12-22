import { useState } from 'react'
import { inside, positions, rectFor } from './modules'
import { NumberField } from './PropertyFields'
import type { ComplicationsSpec, DataStyle, ModulePosition } from './model'

export function ModuleControls({ data, spec, edit, focus, setId }: {
  focus?: string; setId: (id: string) => void
  data: DataStyle; spec: ComplicationsSpec; edit: (change: Partial<DataStyle>) => void
}) {
  const id = focus ?? data.modules?.find(m => m.visible)?.id ?? 'date'
  const items = positions(data, spec)
  const index = items.findIndex(m => m.id === id)
  const selected = items[index], entry = spec.modules[index]
  const [l, t, r, b] = rectFor(selected, entry)
  const conflict = items.find((m, i) => {
    const [x, y, right, bottom] = rectFor(m, spec.modules[i])
    return m.visible && m.id !== id && l < right && r > x && t < bottom && b > y
  })
  const [error, setError] = useState('')
  function change(patch: Partial<ModulePosition>) {
    const next = { ...selected, ...patch }
    if (!inside(rectFor(next, entry))) return setError('El recuadro sale del borde redondeado.')
    setError('')
    setId(id)
    edit({ modules: items.map(m => m.id === id ? next : m) })
  }
  return <>
    <label className="wide-field"><span>Indicador · {items.filter(m => m.visible).length} activos</span>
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
    <button className="secondary-button" type="button" onClick={() =>
      edit({ modules: items.map(m => ({ ...m, visible: m.id === id })) })}>Mostrar solo este</button>
  </>
}
