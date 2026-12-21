import { Crop, ImagePlus, Link2, SlidersHorizontal, Trash2, Type } from 'lucide-react'
import { useRef, useState } from 'react'
import type { EditTool } from './canvas'
import { MarkControls } from './MarkControls'
import { NumberingControls } from './NumberingControls'
import { ColorField, NumberField } from './PropertyFields'
import { colonWidth, type DigitalStyle } from './digital'
import { activeArt, customSize, fitSize, formatSize, isData, isHand, library, type DataStyle, type DialStyle,
  type Fit, type Layer, type Pair, type Profile, type Rect, type Transform } from './model'

function DialControls({ layer, onDial, fonts, onFont, onImport, onChoose, working }: {
  layer: Layer; onDial: (changes: Partial<DialStyle>) => void
  fonts: { family: string; label: string }[]; onFont: (file: File) => void
  onImport: (slot: string, files: File[]) => void; onChoose: (slot: string, id: string | null) => void; working: boolean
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
      </> : <p className="property-note">Usa X e Y en Transformar para colocar el texto.</p>}
    </section>
    {isTick && <MarkControls layer={layer} onDial={onDial} onChoose={onChoose} onImport={onImport} working={working} />}
    {isNumber && <NumberingControls layer={layer} hour={hour} setHour={setHour} onDial={onDial}
      fonts={fonts} onImport={onImport} working={working} />}
  </>
}

function slots(layer: Layer): [string, string][] {
  const base: [string, string][] = [['main', layer.dial ? 'Imagen de toda la capa' : layer.label]]
  if (layer.id === 'ticks') {
    base.push(['minor', 'Marca menor'], ['major', 'Marca de hora'])
    for (const slot of Object.keys(layer.libraries)) {
      if (/^mark-\d+$/.test(slot) && library(layer, slot).entries.length) {
        base.push([slot, 'Índice ' + (Number(slot.slice(5)) + 1)])
      }
    }
  }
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

export type InspectorTab = 'art' | 'transform' | 'dial'

export function Inspector({ tab, setTab, layer, profile, working, tool, setTool, onEdit, onSize, onReset, onDial,
  onData, onDigital, digitalFace, onToggleVisible, onImport, onChoose, onRemove, fonts, onFont }: {
  tab: InspectorTab; setTab: (tab: InspectorTab) => void
  layer: Layer; profile: Profile; working: boolean; tool: EditTool; setTool: (tool: EditTool) => void
  onEdit: (update: Partial<Transform>) => void; onSize: (size: Pair) => void; onReset: () => void
  onDial: (update: Partial<DialStyle>) => void; onData: (update: Partial<DataStyle>) => void
  digitalFace: boolean
  onDigital: (update: Partial<DigitalStyle>) => void
  onToggleVisible: () => void; onImport: (slot: string, files: File[]) => void
  onChoose: (slot: string, id: string | null) => void; fonts: { family: string; label: string }[]
  onRemove: (slot: string, id: string) => void
  onFont: (file: File) => void
}) {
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

  if (layer.digital) {
    const clock = layer.digital
    return <aside className="inspector panel" aria-label="Propiedades de capa">
      <div className="panel-heading"><div><h2>Hora digital</h2><p>HH:MM · 24 horas</p></div></div>
      <div className="inspector-body">
        <section className="property-section">
          <h3>Posición y tamaño</h3>
          <label className="wide-field"><span>Estilo de cifras</span>
            <select name="digital-style" value={clock.typeface ?? 'sport'}
              onChange={event => onDigital({ typeface: event.currentTarget.value as DigitalStyle['typeface'] })}>
              <option value="sport">Deportivo</option>
              <option value="straight">Recto</option>
              <option value="segments">Siete segmentos</option>
            </select>
          </label>
          <div className="field-grid">
            <NumberField label="Posición X" value={clock.x} min={0}
              max={canvasSize[0] - 4 * clock.width - colonWidth} onChange={x => onDigital({ x })} />
            <NumberField label="Posición Y" value={clock.y} min={0}
              max={canvasSize[1] - clock.height} onChange={y => onDigital({ y })} />
            <NumberField label="Ancho por cifra" value={clock.width} min={24}
              max={Math.min(64, Math.floor((canvasSize[0] - clock.x - colonWidth) / 4))}
              onChange={width => onDigital({ width })} />
            <NumberField label="Alto de cifras" value={clock.height} min={40}
              max={Math.min(132, canvasSize[1] - clock.y)} onChange={height => onDigital({ height })} />
          </div>
        </section>
        <section className="property-section">
          <h3>Color</h3>
          <ColorField label="Horas" color={clock.hours} onChange={hours => onDigital({ hours })} />
          <ColorField label="Minutos" color={clock.minutes} onChange={minutes => onDigital({ minutes })} />
          <ColorField label="Separador" color={clock.separator} onChange={separator => onDigital({ separator })} />
        </section>
      </div>
    </aside>
  }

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
          {!digitalFace && <label className="checkbox-field">
            <input name="data-above-hands" type="checkbox" checked={data.aboveHands}
              onChange={event => onData({ aboveHands: event.currentTarget.checked })} />
            <span>Mostrar valores sobre las agujas</span>
          </label>}
          <p className="property-note">La vista previa usa valores de ejemplo. La fecha y el día van arriba, los pasos y las calorías abajo.</p>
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
            {digitalFace && <label className="checkbox-field">
              <input name="data-bevel" type="checkbox" checked={data.bevel ?? false}
                onChange={event => onData({ bevel: event.currentTarget.checked })} />
              <span>Marco biselado</span>
            </label>}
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
      <div><h2>{layer.label}</h2><p>{formatSize(size)} de recurso</p></div>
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
          {collection.entries.map(art => <div className="asset-card" key={art.id}>
            <button type="button" className="asset-option" title={art.name}
              aria-pressed={collection.active === art.id} onClick={() => onChoose(slot, art.id)}>
              <span><img src={art.image.src} alt="" /></span><span>{art.name}</span>
            </button>
            {art.id !== 'sample' && art.id !== 'blank' && <button type="button" className="asset-remove" disabled={working}
              title={'Eliminar ' + art.name} aria-label={'Eliminar ' + art.name} onClick={() => onRemove(slot, art.id)}>
              <Trash2 size={13} />
            </button>}
          </div>)}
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
            <NumberField label="Opacidad de la capa" unit="%" value={transform.opacity ?? 100} min={0} max={100}
              onChange={opacity => onEdit({ opacity })} />
            <NumberField label="Rotación" unit="°" value={transform.rotation} min={-360} max={360} onChange={rotation => onEdit({ rotation })} />
          </div>
          {isHand(layer.id) && <p className="property-note">
            La cruz del pivote indica el eje nativo ({profile.center.join(', ')}). X e Y desplazan el arte respecto a ese eje.
          </p>}
          {customSize(layer.id) && <p className="property-note">Para exportar FPRJ o BIN, deja esta capa al 100 % de opacidad.</p>}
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
        <DialControls layer={layer} onDial={onDial} fonts={fonts} onFont={onFont} onImport={onImport} onChoose={onChoose} working={working} />
      </>}
    </div>
  </aside>
}
