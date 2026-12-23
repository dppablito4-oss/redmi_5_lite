import { ChevronDown, ChevronRight, Eye, EyeOff, LockKeyhole, LockKeyholeOpen, Plus, Type } from 'lucide-react'
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { positions } from './modules'
import { activeArt, decorative, layerKind, markGroupLabels, type ComplicationsSpec, type Layer, type LayerId, type LayerPart, type MarkGroup } from './model'

const layerMime = 'application/x-esfera-layer'
const hours = Array.from({ length: 12 }, (_, index) => index + 1)
const markGroups = Object.entries(markGroupLabels) as [MarkGroup, string][]

export function LayerList({ layers, selected, part, spec, busy, thumbnail, onSelect, onSelectPart,
  onLock, onVisibility, onReorder, onAddText }: {
  layers: Layer[]; selected: LayerId; part?: LayerPart; spec: ComplicationsSpec; busy: boolean
  thumbnail: (layer: Layer) => ReactNode
  onSelect: (id: LayerId) => void; onSelectPart: (id: LayerId, part: LayerPart) => void
  onLock: (id: LayerId) => void; onVisibility: (id: LayerId) => void
  onReorder: (from: LayerId, to: LayerId) => void; onAddText: () => void
}) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const list = useRef<HTMLUListElement>(null)
  const hasNumbers = layers.some(layer => layer.id === 'numbers')
  const marks = layers.find(layer => layer.id === 'ticks')
  const texts = layers.filter(layer => layerKind(layer.id) === 'letters' &&
    (layer.id !== 'letters' || layer.visible || layer.dial?.text || activeArt(layer)))

  useLayoutEffect(() => {
    const kind = layerKind(selected)
    if (kind === 'letters') setExpanded(previous => ({ ...previous, text: true }))
    if (selected === 'ticks' && hasNumbers) setExpanded(previous => ({ ...previous, numbers: true }))
    if (part) setExpanded(previous => ({ ...previous, [selected]: true }))
  }, [selected, part, hasNumbers])

  useLayoutEffect(() => {
    const rail = list.current
    const row = rail?.querySelector<HTMLElement>('.selected, .layer-child[aria-current=true]')
    if (!rail || !row) return
    const bounds = rail.getBoundingClientRect()
    const item = row.getBoundingClientRect()
    if (item.top < bounds.top || item.bottom > bounds.bottom) {
      rail.scrollTop += item.top - bounds.top - (bounds.height - item.height) / 2
    }
  }, [selected, part, expanded])

  function disclosure(id: string, title: string) {
    const open = !!expanded[id]
    const Icon = open ? ChevronDown : ChevronRight
    return <button type="button" className="icon-button layer-disclosure" aria-expanded={open}
      aria-label={title} onClick={() => setExpanded(previous => ({ ...previous, [id]: !open }))}>
      <Icon size={14} />
    </button>
  }

  function child(id: LayerId, value: LayerPart, label: string, current: boolean) {
    return <li key={label}><button type="button" className="layer-child" aria-current={selected === id && current}
      onClick={() => onSelectPart(id, value)}>{label}</button></li>
  }

  function row(layer: Layer, label = layer.label, children?: ReactNode) {
    const selectedRow = layer.id === selected && !part
    return <li key={layer.id}>
      <div className={'layer-row' + (selectedRow ? ' selected' : '') + (layer.visible ? '' : ' hidden')}
        draggable={decorative(layer.id) && !layer.locked}
        onDragStart={event => event.dataTransfer.setData(layerMime, layer.id)}
        onDragOver={event => { if (decorative(layer.id) && event.dataTransfer.types.includes(layerMime)) event.preventDefault() }}
        onDrop={event => { event.preventDefault(); onReorder(event.dataTransfer.getData(layerMime) as LayerId, layer.id) }}>
        {children && disclosure(layer.id, label + ' · subelementos')}
        <button type="button" className="layer-select" aria-pressed={selectedRow} onClick={() => onSelect(layer.id)}>
          <span className="layer-icon">{thumbnail(layer)}</span>
          <span className="layer-label"><strong title={label}>{label}</strong></span>
        </button>
        <button type="button" className="icon-button lock" aria-pressed={!!layer.locked} disabled={busy}
          aria-label={(layer.locked ? 'Desbloquear ' : 'Bloquear ') + label} onClick={() => onLock(layer.id)}>
          {layer.locked ? <LockKeyhole size={14} /> : <LockKeyholeOpen size={14} />}
        </button>
        <button type="button" className="icon-button visibility" disabled={layer.locked}
          aria-label={(layer.visible ? 'Ocultar ' : 'Mostrar ') + label.toLowerCase()} onClick={() => onVisibility(layer.id)}>
          {layer.visible ? <Eye size={16} /> : <EyeOff size={16} />}
        </button>
      </div>
      {children && expanded[layer.id] && <ul className="layer-children" aria-label={'Subelementos de ' + label}>{children}</ul>}
    </li>
  }

  function markRow(layer: Layer) {
    return row(layer, layer.label, markGroups.map(([group, label]) => child(layer.id, { kind: 'marks', group }, label,
      part?.kind === 'marks' && part.group === group)))
  }

  const textGroup = <li key="text">
    <div className="layer-row">
      <button type="button" className="layer-select" aria-expanded={!!expanded.text}
        onClick={() => setExpanded(previous => ({ ...previous, text: !previous.text }))}>
        {expanded.text ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        <span className="layer-icon"><Type size={15} /></span>
        <span className="layer-label"><strong>Textos</strong></span>
      </button>
      <button type="button" className="icon-button" aria-label="Añadir texto al proyecto" title="Añadir texto" disabled={busy}
        onClick={onAddText}><Plus size={16} /></button>
    </div>
    {expanded.text && <ul className="layer-children" aria-label="Textos del proyecto">
      {texts.length ? [...texts].reverse().map(layer => row(layer, layer.dial?.text && layer.dial.text !== 'Texto' ? layer.dial.text : layer.label))
        : <li className="layer-empty">Pulsa + para añadir texto.</li>}
    </ul>}
  </li>

  return <ul className="layer-list" ref={list}>
    {!layers.some(layer => layer.id === 'letters') && textGroup}
    {[...layers].reverse().map(layer => {
      if (layer.id === 'letters') return textGroup
      if (layerKind(layer.id) === 'letters') return null
      if (layerKind(layer.id) === 'numbers') return row(layer, layer.label, <>
        {layer.id === 'numbers' && marks && markRow(marks)}
        {hours.map(hour => child(layer.id, { kind: 'hour', hour: hour % 12 }, 'Número ' + hour,
          part?.kind === 'hour' && part.hour === hour % 12))}
      </>)
      if (layerKind(layer.id) === 'ticks') return layer.id === 'ticks' && hasNumbers ? null : markRow(layer)
      if (layer.data) {
        const children = positions(layer.data, spec).filter(item => item.visible)
        return row(layer, layer.label, children.length ? children.map(({ id }) => child(layer.id, { kind: 'module', id },
          spec.modules.find(item => item.id === id)!.title, part?.kind === 'module' && part.id === id))
          : <li className="layer-empty">Selecciona Datos para añadir un indicador.</li>)
      }
      if (layer.progress) {
        const items = layer.progress.items
        return row(layer, layer.label, items.length ? items.map(item => child(layer.id, { kind: 'progress', id: item.id },
          (item.kind === 'arc' ? 'Arco' : 'Barra') + ' · ' + item.source,
          part?.kind === 'progress' && part.id === item.id))
          : <li className="layer-empty">Selecciona Progreso para añadir arcos o barras.</li>)
      }
      return row(layer)
    })}
  </ul>
}
