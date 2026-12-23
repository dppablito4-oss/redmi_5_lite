import { ModuleControls } from './ModuleControls'
import { ProgressControls } from './ProgressControls'
import { VisualControls } from './VisualControls'
import { ImagePlus, Trash2, Type } from 'lucide-react'
import { useRef, useState, type ReactNode } from 'react'
import type { EditTool } from './canvas'
import { MarkControls, MarkEffectFields } from './MarkControls'
import { HourShortcuts, NumberEffectFields, NumberingControls } from './NumberingControls'
import { ColorField, EffectFields, NumberField } from './PropertyFields'
import { colonWidth, type DigitalStyle } from './digital'
import { AOD_DATE_MODULES, positions, replaceModule } from './modules'
import { activeArt, layerKind, customSize, formatSize, indexCount, isData, isHourIndex, isProgress, library, markGroupLabels,
  type ArtEffects, type DataStyle, type DialStyle, type Layer, type MarkGroup, type Pair, type Profile, type Transform } from './model'
import type { ProgressStyle } from './progress'
import { numberAppearance } from './numbering'

function DialControls({ layer, onDial, fonts, onFont, onImport, onChoose, working }: {
  layer: Layer; onDial: (changes: Partial<DialStyle>) => void
  fonts: { family: string; label: string }[]; onFont: (file: File) => void
  onImport: (slot: string, files: File[]) => void; onChoose: (slot: string, id: string | null) => void; working: boolean
}) {
  const dial = layer.dial!
  const fontInput = useRef<HTMLInputElement>(null)
  const isTick = layerKind(layer.id) === 'ticks'
  const isNumber = layerKind(layer.id) === 'numbers'
  const isLetter = layerKind(layer.id) === 'letters'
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
          onChange={event => onDial({ shape: event.currentTarget.value as DialStyle['shape'], insetPx: dial.insetPx ?? (isTick ? 18 : 49) })}>
          <option value="circle">Circular</option><option value="ellipse">Ovalada</option><option value="square">Cuadrada suave</option><option value="roundedRect">Borde del 5 Lite</option>
        </select></label>
        <div className="field-grid">
          {dial.shape === 'roundedRect' ? <NumberField label="Margen" value={dial.insetPx ?? 18}
            min={8} max={109} onChange={insetPx => onDial({ insetPx })} /> : <NumberField label={dial.shape === 'circle' ? 'Radio' : 'Radio horizontal'} value={dial.radiusX}
            min={10} max={251} onChange={radiusX => onDial({ radiusX })} />}
          {dial.shape !== 'roundedRect' && dial.shape !== 'circle' && <NumberField label="Radio vertical" value={dial.radiusY}
            min={10} max={251} onChange={radiusY => onDial({ radiusY })} />}
          <NumberField label="Ángulo inicial" unit="°" value={dial.angle} min={-360} max={360}
            onChange={angle => onDial({ angle })} />
        </div>
      </> : <p className="property-note">Usa X e Y en Transformar para colocar el texto.</p>}
    </section>
    {isTick && <MarkControls layer={layer} onDial={onDial} onChoose={onChoose} onImport={onImport} working={working} />}
    {isNumber && <NumberingControls layer={layer} onDial={onDial}
      fonts={fonts} onImport={onImport} working={working} />}
  </>
}

function slots(layer: Layer): [string, string][] {
  const base: [string, string][] = [['main', layer.dial ? 'Imagen de toda la capa' : layer.label]]
  if (layerKind(layer.id) === 'ticks') {
    base.push(['minor', 'Marca menor'], ['major', 'Marca de hora'])
    for (const slot of Object.keys(layer.libraries)) {
      if (/^mark-\d+$/.test(slot) && library(layer, slot).entries.length) {
        base.push([slot, 'Índice ' + (Number(slot.slice(5)) + 1)])
      }
    }
  }
  if (layerKind(layer.id) === 'numbers') {
    for (let index = 0; index < 12; index++) base.push(['hour-' + index, 'Número ' + (index || 12)])
  }
  if (layerKind(layer.id) === 'letters' && layer.dial) {
    Array.from(layer.dial.text).forEach((letter, index) => {
      if (letter.trim()) base.push(['letter-' + index, 'Letra ' + (index + 1) + ' · ' + letter])
    })
  }
  return base
}

export type InspectorTab = 'art' | 'transform' | 'dial'

function ResourceEffects({ layer, slot, onEdit, onDial, onArtEffects }: {
  layer: Layer; slot: string; onEdit: (update: Partial<Transform>) => void
  onDial: (update: Partial<DialStyle>) => void; onArtEffects: (slot: string, change: ArtEffects) => void
}) {
  const dial = layer.dial
  if (!dial || slot === 'main') return <EffectFields value={layer.transform} onChange={onEdit} />
  if (slot.startsWith('hour-')) {
    const hour = Number(slot.slice(5))
    const numbering = dial.numbering ?? {}
    const individual = numbering.hours?.[hour]
    return <NumberEffectFields value={numberAppearance(dial, individual)} colors={{ ...numbering, ...individual }} onChange={change =>
      onDial({ numbering: { ...numbering, hours: { ...numbering.hours, [hour]: { ...individual, ...change } } } })} />
  }
  if (slot === 'major' || slot === 'minor' || slot.startsWith('mark-')) {
    const index = slot.startsWith('mark-') ? Number(slot.slice(5)) : undefined
    const group = index === undefined ? slot as MarkGroup : isHourIndex(index, indexCount(dial.indexes)) ? 'major' : 'minor'
    return <MarkEffectFields dial={dial} group={group} index={index} onDial={onDial} />
  }
  return <EffectFields value={library(layer, slot).effects ?? {}} onChange={change => onArtEffects(slot, change)} />
}

export function Inspector({ tab, setTab, layer, profile, working, tool, setTool, onEdit, onSize, onReset, onDial,
  hour, onHourFocus, markGroup, markIndex, onMarkIndex, moduleFocus, onModuleFocus, progressFocus, onProgressFocus, onShowLayer, onDeleteText, onData, onProgress, onDigital, digitalFace, aod, widgetActions, onToggleVisible,
  onImport, onChoose, onRemove, onArtEffects, fonts, onFont }: {
  tab: InspectorTab; setTab: (tab: InspectorTab) => void
  layer: Layer; profile: Profile; working: boolean; tool: EditTool; setTool: (tool: EditTool) => void
  onEdit: (update: Partial<Transform>) => void; onSize: (size: Pair) => void; onReset: () => void
  onDial: (update: Partial<DialStyle>) => void; onData: (update: Partial<DataStyle>, enableLayer?: boolean) => void
  onProgress: (next: ProgressStyle, enableLayer?: boolean, texture?: { slot: string; artId: string }) => void
  aod: boolean
  widgetActions: (id: string | undefined, kind: 'data' | 'progress') => ReactNode
  hour?: number; onHourFocus: (hour: number) => void; markGroup?: MarkGroup; markIndex?: number; onMarkIndex: (index?: number) => void; moduleFocus?: string
  onModuleFocus: (id: string) => void; progressFocus?: string; onProgressFocus: (id?: string) => void; onShowLayer: () => void; onDeleteText?: () => void
  digitalFace: boolean
  onDigital: (update: Partial<DigitalStyle>) => void
  onToggleVisible: () => void; onImport: (slot: string, files: File[]) => void
  onChoose: (slot: string, id: string | null) => void; fonts: { family: string; label: string }[]
  onRemove: (slot: string, id: string) => void
  onArtEffects: (slot: string, change: ArtEffects) => void
  onFont: (file: File) => void
}) {
  const [selectedSlot, setSlot] = useState('main')
  const input = useRef<HTMLInputElement>(null)
  const fontInput = useRef<HTMLInputElement>(null)
  const defaultPanelInput = useRef<HTMLInputElement>(null)
  const source = activeArt(layer)
  const { size } = layer
  const canvasSize = profile.canvas
  const standard = profile.geometries.standard[layer.id]
  const wide = profile.geometries.wide[layer.id]
  const options = slots(layer)
  const slot = options.some(([id]) => id === selectedSlot) ? selectedSlot : 'main'
  const collection = library(layer, slot)
  const canGenerate = slot !== 'main' || layer.dial !== undefined

  if (layer.locked) return <aside className="inspector panel" aria-label="Propiedades de capa">
    <div className="panel-heading"><h2>{layer.label}</h2></div>
    <p className="property-note property-section">Capa bloqueada. Pulsa el candado en Capas para editarla.</p>
  </aside>

  if (layer.dial && (hour !== undefined || markGroup)) return <aside className="inspector panel" aria-label="Propiedades de capa">
    <div className="panel-heading">
      <h2>{markGroup ? markGroupLabels[markGroup] : 'Número ' + (hour || 12)}</h2>
      <button type="button" className="secondary-button" onClick={onShowLayer}>Volver</button>
    </div>
    <div className="inspector-body">
      {hour !== undefined && <HourShortcuts layer={layer} hour={hour} onSelect={onHourFocus} />}
      {source && <div className="generated-notice"><p>La imagen de la capa tapa los elementos generados.</p>
        <button type="button" className="secondary-button" onClick={() => onChoose('main', null)}>Mostrar el dial generado</button></div>}
      {markGroup ? <MarkControls key={markGroup} layer={layer} group={markGroup} selectedIndex={markIndex} onSelectIndex={onMarkIndex}
        onDial={onDial} onChoose={onChoose} onImport={onImport} working={working} />
        : <NumberingControls key={hour} layer={layer} hour={hour} onDial={onDial} fonts={fonts} onImport={onImport} working={working} />}
    </div>
  </aside>

  if (layer.digital) {
    const clock = layer.digital
    return <aside className="inspector panel" aria-label="Propiedades de capa">
      <div className="panel-heading"><div><h2>Hora digital</h2><p>HH:MM · 24 horas</p></div></div>
      <div className="inspector-body">
        <section className="property-section">
          <h3>Efectos de las cifras</h3>
          <EffectFields value={layer.transform} onChange={onEdit} />
        </section>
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

  if (isProgress(layer.id) && layer.progress) {
    const selected = progressFocus ? layer.progress.items.find(i => i.id === progressFocus) : undefined
    return <aside className="inspector panel" aria-label="Propiedades de capa">
      <div className="panel-heading">
        <h2>{selected ? (selected.kind === 'arc' ? 'Arco de progreso' : 'Barra de progreso') : 'Progreso'}</h2>
        {selected && <button type="button" className="secondary-button" onClick={() => onProgressFocus(undefined)}>Volver</button>}
      </div>
      <div className="inspector-body">
        {aod ? <p className="property-note">Configura las barras y arcos en la pantalla Activa.</p> : widgetActions(selected?.id, 'progress')}
        <ProgressControls
          layer={layer}
          progress={layer.progress}
          profile={profile}
          focusId={progressFocus}
          digitalFace={digitalFace}
          visible={layer.visible}
          working={working || aod}
          onFocus={onProgressFocus}
          onChange={onProgress}
          onToggleVisible={onToggleVisible}
          onImport={onImport}
          onChoose={onChoose}
        />
      </div>
    </aside>
  }

  if (isData(layer.id) && layer.data) {
    const data = layer.data
    const spec = profile.complications
    const items = positions(data, spec)
    const entry = spec.modules.find(item => item.id === moduleFocus && items.some(position => position.id === item.id && position.visible))
    if (entry) return <aside className="inspector panel" aria-label="Propiedades de capa">
      <div className="panel-heading"><h2>{entry.title}</h2>
        <button type="button" className="secondary-button" onClick={onShowLayer}>Volver</button>
      </div>
      <div className="inspector-body property-section">
        {widgetActions(entry.id, 'data')}
        <ModuleControls key={entry.id} focus={entry.id} onRemove={onShowLayer} data={data} spec={spec}
          edit={onData} fonts={fonts} digitalFace={digitalFace}
          layer={layer} working={working} onImport={onImport} onChoose={onChoose} />
      </div>
    </aside>
    const available = spec.modules.filter(item => (!aod || (digitalFace && AOD_DATE_MODULES.has(item.id))) &&
      !items.some(position => position.id === item.id && position.visible))
    return <aside className="inspector panel" aria-label="Propiedades de capa">
      <div className="panel-heading inspector-heading">
        <div><h2>{layer.label}</h2><p>Redmi Watch 5 Lite</p></div>
      </div>
      <div className="inspector-body">
        <section className="property-section">
          <h3>Indicadores</h3>
          {(!aod || digitalFace) && widgetActions(undefined, 'data')}
          <label className="checkbox-field">
            <input name="data-enabled" type="checkbox" checked={layer.visible} onChange={onToggleVisible} />
            <span>Mostrar capa de datos</span>
          </label>
          {available.length > 0 && <label className="wide-field"><span>Añadir indicador</span>
            <select name="module-add" value="" disabled={working} onChange={event => {
              const item = items.find(position => position.id === event.currentTarget.value)
              if (!item) return
              onData({ modules: replaceModule(items, { ...item, visible: true }) }, true)
              onModuleFocus(item.id)
            }}>
              <option value="">Seleccionar indicador…</option>
              {available.map(item => <option key={item.id} value={item.id}>{item.title}{item.previewOnly ? ' · solo vista' : ''}</option>)}
            </select>
          </label>}
          {!digitalFace && <label className="checkbox-field">
            <input name="data-above-hands" type="checkbox" checked={data.aboveHands}
              onChange={event => onData({ aboveHands: event.currentTarget.checked })} />
            <span>Mostrar valores sobre las agujas</span>
          </label>}
          <p className="property-note">Datos simulados. Arrastra cada recuadro en el lienzo. Los indicadores nuevos requieren prueba física.</p>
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
          <h3>Efectos de los valores</h3>
          <EffectFields value={data} maxStroke={4} maxGlow={6} onChange={onData} />
        </section>
        <section className="property-section">
          <h3>Recuadros</h3>
          <label className="checkbox-field">
            <input name="data-show-panels" type="checkbox" checked={data.showPanels}
              onChange={event => onData({ showPanels: event.currentTarget.checked })} />
            <span>Mostrar recuadros de fondo</span>
          </label>
          {data.showPanels && <>
            <div className="button-row">
              <button className="secondary-button" type="button" disabled={working}
                onClick={() => defaultPanelInput.current?.click()}>
                <ImagePlus size={14} /> Cargar marco general (PNG)
              </button>
              {activeArt(layer, 'panel-default') && (
                <button className="secondary-button" type="button" disabled={working}
                  onClick={() => onChoose('panel-default', null)}>
                  <Trash2 size={14} /> Quitar marco general
                </button>
              )}
            </div>
            <input ref={defaultPanelInput} name="data-default-panel-file" type="file" hidden accept=".png,.webp,.jpg,.jpeg"
              onChange={event => {
                const files = Array.from(event.currentTarget.files ?? [])
                event.currentTarget.value = ''
                if (files.length) onImport('panel-default', files)
              }} />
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

  return <aside className="inspector panel" aria-label="Propiedades de capa">
    <div className="panel-heading inspector-heading">
      <div><h2>{layer.label}</h2><p>{formatSize(size)}</p></div>
      <button type="button" className="secondary-button" onClick={onReset}>Restablecer</button>
    </div>
    <div className="inspector-tabs" role="group" aria-label="Propiedades">
      <button type="button" aria-pressed={tab === 'transform'} onClick={() => setTab('transform')}>Transformar</button>
      {layer.dial && <button type="button" aria-pressed={tab === 'dial'} onClick={() => setTab('dial')}>Dial</button>}
      <button type="button" aria-pressed={tab === 'art'} onClick={() => setTab('art')}>Recursos</button>
    </div>
    <div className="inspector-body">
      {layer.dial && layerKind(layer.id) === 'numbers' && <HourShortcuts layer={layer} onSelect={onHourFocus} />}
      {tab !== 'art' && <section className="property-section">
        <h3>Efectos de la capa</h3>
        <EffectFields value={layer.transform} onChange={onEdit} />
      </section>}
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
        <div className="property-section resource-effects">
          <h3>{slot === 'main' ? 'Efectos de la capa' : 'Efectos de este recurso'}</h3>
          <ResourceEffects key={slot} layer={layer} slot={slot} onEdit={onEdit} onDial={onDial} onArtEffects={onArtEffects} />
        </div>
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
        <VisualControls layer={layer} edit={onEdit} tool={tool} setTool={setTool} />
      </>}
      {tab === 'dial' && layer.dial && <>
        {source && <div className="generated-notice"><p>Esta capa está mostrando una imagen.</p>
          <button type="button" className="secondary-button" onClick={() => onChoose('main', null)}>Mostrar el dial generado</button></div>}
        <DialControls layer={layer} onDial={onDial} fonts={fonts} onFont={onFont} onImport={onImport} onChoose={onChoose} working={working} />
        {onDeleteText && <section className="property-section">
          <button type="button" className="secondary-button" disabled={working} onClick={onDeleteText}>
            <Trash2 size={14} /> Eliminar texto
          </button>
        </section>}
      </>}
    </div>
  </aside>
}
