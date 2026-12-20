import { Crop, ImagePlus, Link2, SlidersHorizontal, Type } from 'lucide-react'
import { useRef, useState } from 'react'
import type { EditTool } from './canvas'
import { activeArt, clamp, customSize, fitSize, formatSize, isData, library, type DataStyle, type DialStyle,
  type Fit, type Layer, type Pair, type Profile, type Rect, type Transform } from './model'

function fieldName(label: string): string {
  return label.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}

function NumberField({ label, value, min, max, unit = 'px', onChange }: {
  label: string; value: number; min: number; max: number; unit?: string; onChange: (value: number) => void
}) {
  const [draft, setDraft] = useState<string>()
  return <label className="number-field">
    <span>{label}</span>
    <span className="number-value">
      <input name={fieldName(label)} type="number" min={min} max={max} value={draft ?? value}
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
      <span aria-hidden="true">{unit}</span>
    </span>
  </label>
}

function ColorField({ label, color, onChange }: { label: string; color: string; onChange: (value: string) => void }) {
  return <label className="color-field"><span>{label}</span><input name={fieldName(label)} type="color" value={color}
    onChange={event => onChange(event.currentTarget.value)} /><code>{color.toUpperCase()}</code></label>
}

function DialControls({ layer, onDial, fonts, onFont }: {
  layer: Layer; onDial: (changes: Partial<DialStyle>) => void
  fonts: { family: string; label: string }[]; onFont: (file: File) => void
}) {
  const dial = layer.dial!
  const [hour, setHour] = useState(0)
  const fontInput = useRef<HTMLInputElement>(null)
  const isTick = layer.id === 'ticks'
  const isNumber = layer.id === 'numbers'
  const isLetter = layer.id === 'letters'
  return <>
    <section className="property-section">
      <h3>{isTick ? 'Marcas del dial' : 'Tipografía'}</h3>
      {isLetter && <label className="wide-field"><span>Texto</span>
        <input name="dial-text" type="text" value={dial.text} maxLength={80}
          onChange={event => onDial({ text: event.currentTarget.value })} /></label>}
      {isTick ? <>
        <div className="mark-fields">
          <ColorField label="Marca menor" color={dial.color} onChange={color => onDial({ color })} />
          <div className="field-grid">
            <NumberField label="Ancho menor" value={dial.markWidth} min={1} max={50} onChange={markWidth => onDial({ markWidth })} />
            <NumberField label="Largo menor" value={dial.markLength} min={1} max={80} onChange={markLength => onDial({ markLength })} />
          </div>
          <ColorField label="Marca de hora" color={dial.majorColor} onChange={majorColor => onDial({ majorColor })} />
          <div className="field-grid">
            <NumberField label="Ancho de hora" value={dial.majorWidth} min={1} max={70} onChange={majorWidth => onDial({ majorWidth })} />
            <NumberField label="Largo de hora" value={dial.majorLength} min={1} max={100} onChange={majorLength => onDial({ majorLength })} />
          </div>
        </div>
      </> : <>
        <label className="wide-field"><span>Fuente</span><select name="dial-font" aria-label="Fuente" value={dial.font} onChange={event => onDial({ font: event.currentTarget.value })}>
          {fonts.map(font => <option value={font.family} key={font.family}>{font.label}</option>)}
        </select></label>
        <button className="secondary-button font-button" type="button" onClick={() => fontInput.current?.click()}>
          <Type size={14} /> Cargar fuente
        </button>
        <input name="dial-font-file" type="file" ref={fontInput} hidden aria-label="Archivo de fuente" accept=".ttf,.otf,.woff,.woff2"
          onChange={event => {
            const file = event.currentTarget.files?.[0]
            event.currentTarget.value = ''
            if (file) onFont(file)
          }} />
        <ColorField label="Color del texto" color={dial.color} onChange={color => onDial({ color })} />
        <NumberField label={isNumber ? 'Tamaño de números' : 'Tamaño de texto'}
          value={dial.fontSize} min={6} max={120} onChange={fontSize => onDial({ fontSize })} />
      </>}
    </section>
    <section className="property-section">
      <h3>Distribución</h3>
      {isNumber && <label className="wide-field"><span>Numeración</span><select name="dial-marks" value={dial.marks}
        onChange={event => onDial({ marks: event.currentTarget.value as DialStyle['marks'] })}>
        <option value="every">Las 12 horas</option><option value="quarters">Solo 12, 3, 6 y 9</option>
      </select></label>}
      {isLetter && <label className="wide-field"><span>Disposición del texto</span><select name="dial-letters" value={dial.letters}
        onChange={event => onDial({ letters: event.currentTarget.value as DialStyle['letters'] })}>
        <option value="line">En línea</option><option value="ring">Alrededor del dial</option>
      </select></label>}
      {(!isLetter || dial.letters === 'ring') ? <>
        <label className="wide-field"><span>Forma del recorrido</span><select name="dial-shape" value={dial.shape}
          onChange={event => onDial({ shape: event.currentTarget.value as DialStyle['shape'] })}>
          <option value="circle">Circular</option><option value="ellipse">Ovalada</option><option value="square">Cuadrada suave</option>
        </select></label>
        <div className="field-grid">
          <NumberField label={dial.shape === 'circle' ? 'Radio' : 'Radio horizontal'} value={dial.radiusX}
            min={10} max={251} onChange={radiusX => onDial({ radiusX })} />
          {dial.shape !== 'circle' && <NumberField label="Radio vertical" value={dial.radiusY}
            min={10} max={251} onChange={radiusY => onDial({ radiusY })} />}
          <NumberField label="Ángulo inicial" unit="°" value={dial.angle} min={-360} max={360}
            onChange={angle => onDial({ angle })} />
        </div>
        {isNumber && <>
          <label className="wide-field"><span>Número para ajuste individual</span><select name="dial-hour" value={hour}
            onChange={event => setHour(Number(event.currentTarget.value))}>
            {Array.from({ length: 12 }, (_, index) => <option key={index} value={index}>{index || 12}</option>)}
          </select></label>
          <div key={hour}><NumberField label="Ángulo de ese número" unit="°" value={dial.angles[hour] ?? hour * 30}
            min={-360} max={360} onChange={angle => onDial({ angles: { ...dial.angles, [hour]: angle } })} /></div>
        </>}
      </> : <p className="property-note">Usa X e Y en Transformar para colocar el texto.</p>}
    </section>
  </>
}

function slots(layer: Layer): [string, string][] {
  const base: [string, string][] = [['main', layer.dial ? 'Imagen de toda la capa' : layer.label]]
  if (layer.id === 'ticks') return [...base, ['minor', 'Marca menor'], ['major', 'Marca de hora']]
  if (layer.id === 'numbers') {
    for (let index = 0; index < 12; index++) base.push(['hour-' + index, 'Número ' + (index || 12)])
  }
  if (layer.id === 'letters' && layer.dial) {
    Array.from(layer.dial.text).forEach((letter, index) => {
      if (letter.trim()) base.push(['letter-' + index, 'Letra ' + (index + 1) + ' · ' + letter])
    })
  }
  return base
}

export function Inspector({ layer, profile, working, tool, setTool, onEdit, onSize, onReset, onDial,
  onData, onToggleVisible, onImport, onChoose, fonts, onFont }: {
  layer: Layer; profile: Profile; working: boolean; tool: EditTool; setTool: (tool: EditTool) => void
  onEdit: (update: Partial<Transform>) => void; onSize: (size: Pair) => void; onReset: () => void
  onDial: (update: Partial<DialStyle>) => void; onData: (update: Partial<DataStyle>) => void
  onToggleVisible: () => void; onImport: (slot: string, files: File[]) => void
  onChoose: (slot: string, id: string | null) => void; fonts: { family: string; label: string }[]
  onFont: (file: File) => void
}) {
  const [tab, setTab] = useState<'art' | 'transform' | 'dial'>('art')
  const [selectedSlot, setSlot] = useState('main')
  const input = useRef<HTMLInputElement>(null)
  const fontInput = useRef<HTMLInputElement>(null)
  const source = activeArt(layer)
  const { transform, size } = layer
  const canvasSize = profile.canvas
  const standard = profile.geometries.standard[layer.id]
  const wide = profile.geometries.wide[layer.id]
  const options = slots(layer)
  const slot = options.some(([id]) => id === selectedSlot) ? selectedSlot : 'main'
  const collection = library(layer, slot)
  const canGenerate = slot !== 'main' || layer.dial !== undefined

  if (isData(layer.id) && layer.data) {
    const data = layer.data
    return <aside className="inspector panel" aria-label="Propiedades de capa">
      <div className="panel-heading inspector-heading">
        <div><h2>{layer.label}</h2><p>Fecha · Pasos · Kcal</p></div>
      </div>
      <div className="inspector-body">
        <section className="property-section">
          <h3>Indicadores</h3>
          <label className="checkbox-field">
            <input name="data-enabled" type="checkbox" checked={layer.visible} onChange={onToggleVisible} />
            <span>Activar fecha, día, pasos y calorías</span>
          </label>
          <label className="checkbox-field">
            <input name="data-above-hands" type="checkbox" checked={data.aboveHands}
              onChange={event => onData({ aboveHands: event.currentTarget.checked })} />
            <span>Mostrar valores sobre las agujas</span>
          </label>
          <p className="property-note">Posiciones fijas verificadas para FW 5.2.154: fecha y día (18/12 · VIE) arriba; pasos y calorías abajo.</p>
        </section>
        <section className="property-section">
          <h3>Tipografía</h3>
          <label className="wide-field"><span>Fuente</span><select name="data-font" aria-label="Fuente" value={data.font}
            onChange={event => onData({ font: event.currentTarget.value })}>
            {fonts.map(font => <option value={font.family} key={font.family}>{font.label}</option>)}
          </select></label>
          <button className="secondary-button font-button" type="button" onClick={() => fontInput.current?.click()}>
            <Type size={14} /> Cargar fuente
          </button>
          <input name="data-font-file" type="file" ref={fontInput} hidden aria-label="Archivo de fuente" accept=".ttf,.otf,.woff,.woff2"
            onChange={event => {
              const file = event.currentTarget.files?.[0]
              event.currentTarget.value = ''
              if (file) onFont(file)
            }} />
          <ColorField label="Color de valores" color={data.valueColor} onChange={valueColor => onData({ valueColor })} />
          <ColorField label="Color de etiquetas" color={data.labelColor} onChange={labelColor => onData({ labelColor })} />
        </section>
        <section className="property-section">
          <h3>Recuadros</h3>
          <label className="checkbox-field">
            <input name="data-show-panels" type="checkbox" checked={data.showPanels}
              onChange={event => onData({ showPanels: event.currentTarget.checked })} />
            <span>Mostrar recuadros de fondo</span>
          </label>
          {data.showPanels && <>
            <ColorField label="Fondo del recuadro" color={data.panelFill} onChange={panelFill => onData({ panelFill })} />
            <ColorField label="Borde del recuadro" color={data.panelBorder} onChange={panelBorder => onData({ panelBorder })} />
          </>}
        </section>
      </div>
    </aside>
  }

  function fit(fitMode: Fit) {
    if (!source) return
    const [width, height] = fitSize(size, source.image, fitMode)
    onEdit({ width, height, x: 0, y: 0 })
  }

  function crop(index: number, value: number) {
    const values: Rect = [...transform.crop]
    values[index] = value
    onEdit({ crop: values })
  }

  return <aside className="inspector panel" aria-label="Propiedades de capa">
    <div className="panel-heading inspector-heading">
      <div><h2>{layer.label}</h2><p>{formatSize(size)} en el diseño</p></div>
      {source && <img src={source.image.src} alt="" />}
    </div>
    <div className="inspector-tabs" role="group" aria-label="Propiedades">
      <button type="button" aria-pressed={tab === 'art'} onClick={() => setTab('art')}>Recursos</button>
      <button type="button" aria-pressed={tab === 'transform'} onClick={() => setTab('transform')}>Transformar</button>
      {layer.dial && <button type="button" aria-pressed={tab === 'dial'} onClick={() => setTab('dial')}>Dial</button>}
    </div>
    <div className="inspector-body">
      {tab === 'art' && <section className="property-section library-section">
        {options.length > 1 && <label className="wide-field"><span>Destino de la imagen</span><select name="art-slot" value={slot}
          onChange={event => setSlot(event.currentTarget.value)}>
          {options.map(([key, name]) => <option value={key} key={key}>{name}</option>)}
        </select></label>}
        <button type="button" className="secondary-button import-button" disabled={working}
          onClick={() => input.current?.click()}><ImagePlus size={17} /> {working ? 'Importando…' : 'Añadir imágenes'}</button>
        <input name="art-images" type="file" ref={input} hidden multiple aria-label="Archivos de imagen" accept=".png,.jpg,.jpeg,.webp"
          onChange={event => {
            const files = Array.from(event.currentTarget.files ?? [])
            event.currentTarget.value = ''
            if (files.length) onImport(slot, files)
          }} />
        <div className="assets-grid" aria-label="Variantes de imagen">
          {canGenerate && <button type="button" className="asset-option" aria-pressed={!collection.active}
            onClick={() => onChoose(slot, null)}><span className="asset-generated"><Type size={22} /></span>
            <span>{slot === 'main' ? 'Generado' : 'Predeterminado'}</span></button>}
          {collection.entries.map(art => <button type="button" className="asset-option" key={art.id} title={art.name}
            aria-pressed={collection.active === art.id} onClick={() => onChoose(slot, art.id)}>
            <span><img src={art.image.src} alt="" /></span><span>{art.name}</span>
          </button>)}
        </div>
        {layer.dial && slot !== 'main' && source && <p className="property-note">Elige «Generado» en Imagen de toda la capa para usar estas piezas.</p>}
        {collection.active && <button type="button" className="text-button" onClick={() => setTab('transform')}>Ajustar posición y recorte</button>}
      </section>}
      {tab === 'transform' && <>
        {customSize(layer.id) && <section className="property-section">
          <h3>Área del recurso</h3>
          <div className="field-grid">
            <NumberField label="Ancho del recurso" value={size[0]} min={1} max={canvasSize[0]} onChange={width => onSize([width, size[1]])} />
            <NumberField label="Alto del recurso" value={size[1]} min={1} max={canvasSize[1]} onChange={height => onSize([size[0], height])} />
          </div>
          <p className="property-note">El eje queda al centro. Para FPRJ, elige un tamaño del perfil.</p>
          <div className="button-row native-sizes">
            {standard && <button type="button" className="secondary-button"
              onClick={() => onSize(standard)}>Estándar · {formatSize(standard)}</button>}
            {wide && (wide[0] !== standard?.[0] || wide[1] !== standard?.[1]) &&
              <button type="button" className="secondary-button"
                onClick={() => onSize(wide)}>Ancho · {formatSize(wide)}</button>}
          </div>
        </section>}
        <section className="property-section">
          <h3><SlidersHorizontal size={15} /> Posición y escala</h3>
          <div className="field-grid">
            <NumberField label="Posición X" value={transform.x} min={-4096} max={4096} onChange={x => onEdit({ x })} />
            <NumberField label="Posición Y" value={transform.y} min={-4096} max={4096} onChange={y => onEdit({ y })} />
            <NumberField label="Ancho del arte" value={transform.width} min={1} max={8192} onChange={width => onEdit({ width })} />
            <NumberField label="Alto del arte" value={transform.height} min={1} max={8192} onChange={height => onEdit({ height })} />
            <NumberField label="Rotación" unit="°" value={transform.rotation} min={-360} max={360} onChange={rotation => onEdit({ rotation })} />
          </div>
          {source && <div className="button-row">
            <button type="button" className="secondary-button" onClick={() => fit('contain')}><Link2 size={14} /> Encajar</button>
            <button type="button" className="secondary-button" onClick={() => fit('cover')}>Rellenar</button>
            <button type="button" className="secondary-button" onClick={() => fit('stretch')}>Estirar al área</button>
          </div>}
        </section>
        {source && <section className="property-section">
          <h3><Crop size={15} /> Recorte</h3>
          <div className="field-grid">
            {['Izquierda', 'Arriba', 'Derecha', 'Abajo'].map((label, index) =>
              <NumberField key={label} label={label} unit="%" value={transform.crop[index]} min={0}
                max={99 - transform.crop[(index + 2) % 4]} onChange={value => crop(index, value)} />)}
          </div>
          <div className="button-row"><button type="button" className="secondary-button" aria-pressed={tool === 'crop'}
            onClick={() => setTool(tool === 'crop' ? 'move' : 'crop')}><Crop size={14} /> Ajustar en lienzo</button>
            <button type="button" className="secondary-button" disabled={transform.crop.every(value => value === 0)}
              onClick={() => onEdit({ crop: [0, 0, 0, 0] })}>Quitar recorte</button>
          </div>
        </section>}
        <section className="property-section">
          <h3>Color</h3>
          {(['contrast', 'saturation'] as const).map(key => <label className="slider" key={key}>
            <span>{key === 'contrast' ? 'Contraste' : 'Saturación'}</span>
            <span className="slider-value" aria-hidden="true">{transform[key]} %</span>
            <input name={key} type="range" min="0" max="200" value={transform[key]}
              onChange={event => onEdit({ [key]: event.currentTarget.valueAsNumber })} />
          </label>)}
          <button type="button" className="text-button" onClick={onReset}>Restablecer transformación</button>
        </section>
      </>}
      {tab === 'dial' && layer.dial && <>
        {source && <div className="generated-notice"><p>Esta capa está mostrando una imagen.</p>
          <button type="button" className="secondary-button" onClick={() => onChoose('main', null)}>Mostrar el dial generado</button></div>}
        <DialControls layer={layer} onDial={onDial} fonts={fonts} onFont={onFont} />
      </>}
    </div>
  </aside>
}
