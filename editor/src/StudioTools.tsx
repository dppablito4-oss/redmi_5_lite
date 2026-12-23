import { Copy, Crop, ChevronsDown, ChevronsUp, Eye, FlipHorizontal2, FlipVertical2, Hand, LayoutGrid,
  Maximize, Minimize, MousePointer2, PanelLeft, Ruler, Scaling, Trash2, Type, X } from 'lucide-react'
import type { ReactNode, RefObject } from 'react'
import { activeArt, decorative, isExtra, isWidget, type Layer, type Transform } from './model'
import { backgrounds, palettes } from './presets'
import type { EditTool } from './canvas'
import { FitButtons } from './VisualControls'

export function IconAction({ title, active, disabled, click, children }: {
  title: string; active?: boolean; disabled?: boolean; click: () => void; children: ReactNode
}) {
  return <button type="button" title={title} aria-label={title} aria-pressed={active} disabled={disabled}
    className="icon-button" onClick={click}>{children}</button>
}

export function ToolRail({ mode, choose, pan, togglePan, guides, toggleGuides, text, widgets, progress, digital, canCrop,
  preview, togglePreview, focused, focus, panel, togglePanel }: {
  mode: EditTool; choose: (mode: EditTool) => void; pan: boolean; togglePan: () => void
  guides: boolean; toggleGuides: () => void; text: () => void; widgets: () => void; progress: () => void; digital: () => void; canCrop: boolean
  preview: boolean; togglePreview: () => void; focused: boolean; focus: () => void; panel: boolean; togglePanel: () => void
}) {
  const editing = !preview && !pan
  return <nav className="tool-rail" aria-label="Herramientas del lienzo">
    <IconAction title="Mover y seleccionar (V)" active={editing && mode === 'move'} click={() => choose('move')}><MousePointer2 /></IconAction>
    <IconAction title="Recortar (C)" active={editing && mode === 'crop'} disabled={!canCrop} click={() => choose('crop')}><Crop /></IconAction>
    <IconAction title="Añadir texto (T)" click={text}><Type /></IconAction>
    <details className="widget-menu" onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false }}>
      <summary title="Datos del reloj (D)" aria-label="Datos del reloj (D)" className="icon-button"><LayoutGrid /></summary>
      <div onClick={e => { e.currentTarget.closest('details')!.open = false }}>
        <button type="button" onClick={widgets}>Fecha, día, pasos y calorías</button>
        <button type="button" onClick={progress}>Arcos y barras de progreso</button>
        <button type="button" onClick={digital}>Hora digital</button>
      </div>
    </details>
    <IconAction title="Desplazar lienzo (H o Espacio)" active={pan} click={togglePan}><Hand /></IconAction>
    <hr />
    <IconAction title="Reglas y guías inteligentes (R)" active={guides} click={toggleGuides}><Ruler /></IconAction>
    <IconAction title="Estirar" active={editing && mode === 'stretch'} disabled={!canCrop} click={() => choose('stretch')}><Scaling /></IconAction>
    <IconAction title="Vista previa" active={preview} click={togglePreview}><Eye /></IconAction>
    <div className="rail-spacer" />
    <IconAction title={focused ? 'Mostrar paneles' : 'Enfocar lienzo'} active={focused} click={focus}>{focused ? <Minimize /> : <Maximize />}</IconAction>
    <IconAction title="Mostrar u ocultar capas" active={!panel} click={togglePanel}><PanelLeft /></IconAction>
  </nav>
}

export function Presets({ apply, digital, library, busy }: {
  apply: (hands: boolean, index: number) => void; digital: boolean; library: () => void; busy: boolean
}) {
  return <div className="preset-panel">
    <h3>Plantillas de fondo</h3>
    <div className="preset-grid">{backgrounds.map(([name, url], i) =>
      <button type="button" key={name} disabled={busy} onClick={() => apply(false, i)}><img src={url} alt="" />{name}</button>)}</div>
    {!digital && <><h3>Estilos de manecillas</h3>
      {palettes.map(([name, first,, second], i) => <button className="palette" key={name} disabled={busy}
        type="button" onClick={() => apply(true, i)}>{name}<i style={{ background: first }} /><i style={{ background: second }} /></button>)}</>}
    <h3>Biblioteca de la capa</h3>
    <button type="button" className="secondary-button" onClick={library}>Administrar variantes</button>
  </div>
}

export function ContextBar({ layer, tool, choose, edit, duplicate, remove, reorder }: {
  layer: Layer; tool: EditTool; choose: (mode: EditTool) => void; edit: (change: Partial<Transform>) => void
  duplicate: () => void; remove: () => void; reorder: (front: boolean) => void
}) {
  if (layer.locked || isWidget(layer.id)) return null
  if (tool === 'crop' && activeArt(layer)) return <div className="context-bar crop-bar">
    <span>Recorte visual</span>
    <button type="button" onClick={() => edit({ crop: [0,0,0,0] })}>Restablecer</button>
    <button type="button" className="primary-button" onClick={() => choose('move')}>Aplicar recorte</button>
  </div>
  return <div className="context-bar" role="group" aria-label="Acciones de capa">
    <span>{layer.label}</span>
    <FitButtons layer={layer} edit={edit} />
    {activeArt(layer) && <button type="button" className="crop-link" onClick={() => choose('crop')}><Crop size={14} />Recortar</button>}
    <IconAction title="Voltear horizontal" click={() => edit({ flipX: !layer.transform.flipX })}><FlipHorizontal2 /></IconAction>
    <IconAction title="Voltear vertical" click={() => edit({ flipY: !layer.transform.flipY })}><FlipVertical2 /></IconAction>
    {decorative(layer.id) && <>
      <IconAction title="Duplicar capa" click={duplicate}><Copy /></IconAction>
      <IconAction title="Traer al frente" click={() => reorder(true)}><ChevronsUp /></IconAction>
      <IconAction title="Enviar atrás" click={() => reorder(false)}><ChevronsDown /></IconAction>
    </>}
    {isExtra(layer.id) && <IconAction title="Eliminar capa (Supr)" click={remove}><Trash2 /></IconAction>}
  </div>
}

export function Shortcuts({ dialog }: { dialog: RefObject<HTMLDialogElement | null> }) {
  return <dialog ref={dialog} className="export-dialog shortcuts">
    <div className="dialog-heading"><h2>Atajos de teclado</h2>
      <IconAction title="Cerrar" click={() => dialog.current?.close()}><X size={17} /></IconAction></div>
    {Object.entries({ V: 'Mover y seleccionar', C: 'Recortar imagen', T: 'Añadir texto', D: 'Datos del reloj',
      'H / Espacio': 'Desplazar el lienzo', R: 'Reglas y guías', 'Ctrl + rueda': 'Zoom', 'Alt + clic': 'Buscar otra capa',
      'Shift + giro': 'Girar en pasos de 15°', 'Flechas': 'Mover 1 px en el lienzo', 'Shift + flechas': 'Mover 10 px',
      'Ctrl + D': 'Duplicar decoración', Supr: 'Eliminar capa adicional', 'Ctrl + Z / Y': 'Deshacer / Rehacer',
      'Ctrl + S': 'Guardar copia', 'Ctrl + O': 'Abrir proyecto' }).map(([key, label]) =>
      <p key={key}><kbd>{key}</kbd>{label}</p>)}
  </dialog>
}
