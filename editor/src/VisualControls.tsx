import { AlignHorizontalJustifyCenter, AlignHorizontalJustifyEnd, AlignHorizontalJustifyStart,
  AlignVerticalJustifyCenter, AlignVerticalJustifyEnd, AlignVerticalJustifyStart, Crop, Crosshair, Link2, Unlink } from 'lucide-react'
import { useState } from 'react'
import { activeArt, clamp, customSize, defaultTransform, fitSize, type Layer, type Transform } from './model'
import { ColorField, NumberField } from './PropertyFields'
import type { EditTool } from './canvas'

type Edit = (change: Partial<Transform>) => void

export function FitButtons({ layer, edit }: { layer: Layer; edit: Edit }) {
  const image = activeArt(layer)?.image
  return <div className="fit-buttons">
    {image && (['contain', 'cover'] as const).map(mode => <button type="button" key={mode} onClick={() => {
      const [width, height] = fitSize(layer.size, image, mode)
      edit({ width, height, x: 0, y: 0 })
    }}>{mode === 'contain' ? 'Encajar' : 'Rellenar'}</button>)}
    <button type="button" onClick={() => edit({ x: 0, y: 0 })}>Centrar</button>
  </div>
}

function Slider({ name, label, value, min = 0, max = 200, onChange }: {
  name: string; label: string; value: number; min?: number; max?: number; onChange: (value: number) => void
}) {
  return <div className="quick-slider">
    <label htmlFor={name}>{label}</label>
    {name === 'rotation' && <div className="rotate-buttons">{[-90, 0, 90].map(step => <button key={step} type="button"
      onClick={() => onChange(step ? ((value + step + 540) % 360) - 180 : 0)}>{step > 0 ? '+' : ''}{step}°</button>)}</div>}
    <output>{value}{name === 'rotation' ? '°' : '%'}</output>
    <input id={name} name={name} type="range" min={min} max={max} value={value} onChange={event => onChange(event.currentTarget.valueAsNumber)} />
  </div>
}

const align = [
  ['Alinear a la izquierda', AlignHorizontalJustifyStart], ['Centrar horizontalmente', AlignHorizontalJustifyCenter],
  ['Alinear a la derecha', AlignHorizontalJustifyEnd], ['Alinear arriba', AlignVerticalJustifyStart],
  ['Centrar verticalmente', AlignVerticalJustifyCenter], ['Alinear abajo', AlignVerticalJustifyEnd],
] as const

export function VisualControls({ layer, edit, tool, setTool }: {
  layer: Layer; edit: Edit; tool: EditTool; setTool: (tool: EditTool) => void
}) {
  const [linked, setLinked] = useState(true)
  const { transform: t, size } = layer
  const image = activeArt(layer)?.image
  const base = defaultTransform(layer, image)
  const scale = Math.round(100 * t.width / base.width)
  const bounded = (n: number) => clamp(Math.round(n), 1, 8192)
  function resize(width: number, height: number) { edit({ width: bounded(width), height: bounded(height) }) }
  function alignAt(index: number) {
    const horizontal = index < 3
    const angle = t.rotation * Math.PI / 180
    const c = Math.abs(Math.cos(angle)), s = Math.abs(Math.sin(angle))
    const [l, top, r, b] = t.crop
    const w = t.width * (100 - l - r) / 100, h = t.height * (100 - top - b) / 100
    const dx = t.width * (l - r) / 200, dy = t.height * (top - b) / 200
    const extent = horizontal ? w * c + h * s : w * s + h * c
    const offset = horizontal ? dx * Math.cos(angle) - dy * Math.sin(angle) : dx * Math.sin(angle) + dy * Math.cos(angle)
    const value = Math.round((index % 3 - 1) * (size[horizontal ? 0 : 1] - extent) / 2 - offset)
    edit(horizontal ? { x: value } : { y: value })
  }
  return <>
    <section className="visual-section">
      <h3>Alineación rápida</h3>
      <div className="alignment">{align.map(([title, Icon], i) =>
        <button type="button" title={title} aria-label={title} key={title} onClick={() => alignAt(i)}><Icon size={14} /></button>)}</div>
    </section>
    <section className="visual-section">
      <div className="adjust-heading"><h3>Ajuste visual</h3><FitButtons layer={layer} edit={edit} /></div>
      <Slider name="scale" label="Escala" min={15} max={Math.max(250, scale)} value={scale}
        onChange={v => resize(base.width * v / 100, base.height * v / 100)} />
      <Slider name="rotation" label="Rotación" min={-180} max={180} value={t.rotation} onChange={rotation => edit({ rotation })} />
      <Slider name="opacity" label="Opacidad" max={100} value={t.opacity ?? 100} onChange={opacity => edit({ opacity })} />
      {customSize(layer.id) && t.opacity !== undefined && t.opacity !== 100 &&
        <p className="property-note">Para FPRJ o BIN, esta capa necesita opacidad al 100 %.</p>}
    </section>
    <section className="visual-section tones">
      <h3>Apariencia y color</h3>
      {customSize(layer.id) && <div className="swatches">
        {['#f2bc6b','#ef4444','#38bdf8','#ffffff','#10b981','#e879f9'].map(tint =>
          <button key={tint} type="button" aria-label={'Teñir ' + tint} style={{ background: tint }} onClick={() => edit({ tint })} />)}
        <input aria-label="Tinte personalizado" type="color" value={t.tint ?? '#f2bc6b'} onChange={e => edit({ tint: e.target.value })} />
        <button type="button" onClick={() => edit({ tint: undefined })}>Original</button>
      </div>}
      <Slider name="contrast" label="Contraste" min={0} value={t.contrast} onChange={contrast => edit({ contrast })} />
      <Slider name="saturation" label="Saturación" value={t.saturation} onChange={saturation => edit({ saturation })} />
      {layer.id !== 'background' && <>
        <div className="field-grid">
          <NumberField label="Contorno" value={t.strokePx ?? 0} min={0} max={12} onChange={strokePx => edit({ strokePx })} />
          <NumberField label="Aura" value={t.halo ?? 0} min={0} max={12} onChange={halo => edit({ halo })} />
        </div>
        <ColorField label="Color del efecto" color={t.effectColor ?? '#000000'} onChange={effectColor => edit({ effectColor })} />
      </>}
      <Slider name="brightness" label="Brillo" min={50} max={180} value={t.brightness ?? 100} onChange={brightness => edit({ brightness })} />
    </section>
    {image && <section className="visual-section visual-crop">
      <h3>Recorte visual</h3>
      <button className="secondary-button accented" type="button" onClick={() => setTool(tool === 'crop' ? 'move' : 'crop')}>
        <Crop size={14} />{tool === 'crop' ? 'Aplicar recorte' : 'Recortar arrastrando en lienzo (C)'}</button>
      <button className="secondary-button" type="button" onClick={() => edit({ crop: [0,0,0,0] })}>Quitar recorte</button>
    </section>}
    <details className="visual-section precise">
      <summary><Crosshair size={14} /> Precisión exacta (Coordenadas)</summary>
      <div className="field-grid">
        <NumberField label="Posición X" value={t.x} min={-4096} max={4096} onChange={x => edit({ x })} />
        <NumberField label="Posición Y" value={t.y} min={-4096} max={4096} onChange={y => edit({ y })} />
        <NumberField label="Ancho del arte" value={t.width} min={1} max={8192}
          onChange={w => resize(w, linked ? t.height * w / t.width : t.height)} />
        <NumberField label="Alto del arte" value={t.height} min={1} max={8192}
          onChange={h => resize(linked ? t.width * h / t.height : t.width, h)} />
        <NumberField label="Opacidad de la capa" unit="%" value={t.opacity ?? 100} min={0} max={100} onChange={opacity => edit({ opacity })} />
        <NumberField label="Rotación exacta" unit="°" value={t.rotation} min={-180} max={180} onChange={rotation => edit({ rotation })} />
        {image && ['Izquierda', 'Arriba', 'Derecha', 'Abajo'].map((label, index) =>
          <NumberField key={label} label={label} unit="%" value={t.crop[index]} min={0} max={99 - t.crop[(index + 2) % 4]}
            onChange={v => { const crop: Transform['crop'] = [...t.crop]; crop[index] = v; edit({ crop }) }} />)}
      </div>
      <button type="button" className="secondary-button" aria-pressed={linked} onClick={() => setLinked(!linked)}>
        {linked ? <Link2 size={14} /> : <Unlink size={14} />} Bloquear proporción</button>
      {image && <button type="button" className="secondary-button" onClick={() => edit({ width: size[0], height: size[1], x: 0, y: 0 })}>Estirar al área</button>}
      {customSize(layer.id) && <p className="property-note">X e Y desplazan el arte respecto al pivote nativo.</p>}
    </details>
  </>
}
