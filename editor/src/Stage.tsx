import { Clock3, Crop, Eye, Focus, Maximize, Minimize, Minus, Move, Pause, Play, Plus, Scaling } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import { handlePoints, hitLayer, margin, render, rotatePoint, toArt, type EditTool } from './canvas'
import { colonWidth, type DigitalStyle } from './digital'
import { activeArt, clamp, formatSize, handAngle, initialTime, isWidget, nextSecond, referenceTimes,
  type Layer, type LayerId, type Pair, type Profile, type Rect, type Transform } from './model'

type Drag = { kind: 'move' | 'rotate' | 'crop' | 'stretch'; layer: Layer; start: Pair; at: string; handle: number; pointer: number }

function position(canvas: HTMLCanvasElement, event: PointerEvent<HTMLCanvasElement>): Pair {
  const rect = canvas.getBoundingClientRect()
  return [
    (event.clientX - rect.left) * canvas.width / rect.width - margin,
    (event.clientY - rect.top) * canvas.height / rect.height - margin,
  ]
}

function dragCrop(layer: Layer, corner: number, [x, y]: Pair): Rect {
  const { crop, width, height } = layer.transform
  const result: Rect = [...crop]
  const left = corner === 0 || corner === 3
  const top = corner < 2
  const limit = (value: number, opposite: number) => clamp(Math.round(value * 100), 0, 99 - opposite)
  result[left ? 0 : 2] = left ? limit(x / width + .5, crop[2]) : limit(.5 - x / width, crop[0])
  result[top ? 1 : 3] = top ? limit(y / height + .5, crop[3]) : limit(.5 - y / height, crop[1])
  return result
}

export function Stage({ title, focusMode, onFocusMode, profile, layers, selected, tool, setTool, preview, setPreview, onSelect, onEdit, onDigital, onDrop, onGestureStart }: {
  title: string; focusMode: boolean; onFocusMode: () => void
  profile: Profile; layers: Layer[]; selected: Layer; tool: EditTool; setTool: (tool: EditTool) => void
  preview: boolean; setPreview: (preview: boolean) => void
  onDigital: (update: Partial<DigitalStyle>) => void
  onGestureStart: () => void
  onSelect: (id: LayerId) => void; onEdit: (id: LayerId, change: Partial<Transform>) => void; onDrop: (files: File[]) => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const surface = useRef<HTMLDivElement>(null)
  const drag = useRef<Drag | null>(null)
  const [at, setAt] = useState(initialTime)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [fitZoom, setFitZoom] = useState(75)
  const [manualZoom, setManualZoom] = useState<number>()
  const [moving, setMoving] = useState(false)
  const [width, height] = profile.canvas
  const workWidth = width + margin * 2
  const workHeight = height + margin * 2
  const zoom = manualZoom ?? fitZoom
  const unit = 100 / zoom
  const mode = activeArt(selected) ? tool : 'move'

  useLayoutEffect(() => {
    const viewport = surface.current
    if (!viewport) return
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      setFitZoom(clamp(Math.floor(Math.min((width - 14) / workWidth, (height - 14) / workHeight) * 100), 25, 100))
    })
    observer.observe(viewport)
    return () => observer.disconnect()
  }, [workWidth, workHeight])

  useLayoutEffect(() => {
    const viewport = surface.current
    if (!viewport) return
    viewport.scrollLeft = Math.max(0, (viewport.scrollWidth - viewport.clientWidth) / 2)
    viewport.scrollTop = Math.max(0, (viewport.scrollHeight - viewport.clientHeight) / 2)
  }, [zoom])

  useEffect(() => {
    if (!playing) return
    const timer = window.setInterval(() => setAt(nextSecond), 1000 / speed)
    return () => window.clearInterval(timer)
  }, [playing, speed])

  useEffect(() => {
    const viewport = surface.current
    if (!viewport) return
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.altKey) return
      event.preventDefault()
      setManualZoom(current => clamp(Math.round((current ?? fitZoom) + (event.deltaY < 0 ? 10 : -10)), 25, 400))
    }
    viewport.addEventListener('wheel', onWheel, { passive: false })
    return () => viewport.removeEventListener('wheel', onWheel)
  }, [fitZoom])

  useLayoutEffect(() => {
    if (canvas.current) render(canvas.current, profile, layers, at, preview ? undefined : selected, mode, unit)
  }, [profile, layers, at, preview, selected, mode, unit])

  function start(event: PointerEvent<HTMLCanvasElement>) {
    if (preview || event.button !== 0 || drag.current) return
    const point = position(event.currentTarget, event)
    const canTransformSelected = selected.visible && !isWidget(selected.id)
    const artPoint = toArt(point, profile.center, selected, at)
    const handle = canTransformSelected ? handlePoints(selected, mode, unit).findIndex(([x, y]) =>
      Math.hypot(artPoint[0] - x, artPoint[1] - y) <= 10 * unit) : -1
    const layer = handle >= 0 ? selected : hitLayer(point, profile.center, layers, at, event.altKey ? undefined : selected)
    if (!layer || layer.id === 'data') return
    onGestureStart()
    onSelect(layer.id)
    setPlaying(false)
    drag.current = { layer, start: point, at, pointer: event.pointerId, handle,
      kind: handle < 0 ? 'move' : mode === 'move' ? 'rotate' : mode }
    event.currentTarget.focus({ preventScroll: true })
    event.currentTarget.setPointerCapture(event.pointerId)
    setMoving(true)
  }

  function moveClock(clock: DigitalStyle, dx: number, dy: number) {
    onDigital({
      x: clamp(clock.x + Math.round(dx), 0, width - 4 * clock.width - colonWidth),
      y: clamp(clock.y + Math.round(dy), 0, height - clock.height),
    })
  }

  function move(event: PointerEvent<HTMLCanvasElement>) {
    if (!drag.current || drag.current.pointer !== event.pointerId) return
    const { layer, at, start, kind, handle } = drag.current
    const point = position(event.currentTarget, event)
    if (layer.digital) {
      moveClock(layer.digital, point[0] - start[0], point[1] - start[1])
    } else if (kind === 'crop') {
      const [x, y] = toArt(point, profile.center, layer, at)
      const [sx, sy] = toArt(start, profile.center, layer, at)
      const [hx, hy] = handlePoints(layer, 'crop', unit)[handle]
      onEdit(layer.id, { crop: dragCrop(layer, handle, [hx + x - sx, hy + y - sy]) })
    } else if (kind === 'stretch') {
      const [x, y] = toArt(point, profile.center, layer, at)
      const [sx, sy] = toArt(start, profile.center, layer, at)
      const width = clamp(Math.round(layer.transform.width + 2 * (x - sx) * (handle === 0 || handle === 3 ? -1 : 1)), 1, 8192)
      const height = clamp(Math.round(layer.transform.height + 2 * (y - sy) * (handle < 2 ? -1 : 1)), 1, 8192)
      onEdit(layer.id, { width, height })
    } else if (kind === 'rotate') {
      const [x, y] = toArt(point, profile.center, layer, at)
      const [sx, sy] = toArt(start, profile.center, layer, at)
      const degrees = layer.transform.rotation + (Math.atan2(y, x) - Math.atan2(sy, sx)) * 180 / Math.PI
      const step = event.shiftKey ? 15 : 1
      const rotation = Math.round(degrees / step) * step
      onEdit(layer.id, { rotation: ((rotation + 540) % 360) - 180 })
    } else {
      const [dx, dy] = rotatePoint([point[0] - start[0], point[1] - start[1]], -handAngle(layer.id, at))
      onEdit(layer.id, {
        x: clamp(layer.transform.x + Math.round(dx), -4096, 4096),
        y: clamp(layer.transform.y + Math.round(dy), -4096, 4096),
      })
    }
  }

  function stop(event: PointerEvent<HTMLCanvasElement>) {
    if (drag.current?.pointer !== event.pointerId) return
    drag.current = null
    setMoving(false)
  }

  function setZoom(value: number) {
    setManualZoom(clamp(Math.round(value), 25, 400))
  }

  function selectTime(value: string) {
    setAt(value)
    setPlaying(false)
  }

  function showCurrentTime() {
    const now = new Date()
    selectTime([now.getHours(), now.getMinutes(), now.getSeconds()]
      .map(part => String(part).padStart(2, '0')).join(':'))
  }

  return <main className={preview ? 'workspace is-preview' : 'workspace'} aria-label="Editor de esfera">
    <div className="workspace-heading">
      <div className="workspace-title"><h1 title={title}>{title}</h1><p>{formatSize(profile.canvas)}</p></div>
      <div className="view-switch" role="group" aria-label="Herramientas del lienzo">
        <button type="button" aria-pressed={!preview && mode === 'move'} onClick={() => {
          setPreview(false); setTool('move')
        }}><Move size={15} /> Editar</button>
        <button type="button" disabled={!activeArt(selected)} aria-pressed={!preview && mode === 'crop'} onClick={() => {
          setPreview(false); setTool('crop')
        }}><Crop size={15} /> Recortar</button>
        <button type="button" disabled={!activeArt(selected)} aria-pressed={!preview && mode === 'stretch'} onClick={() => {
          setPreview(false); setTool('stretch')
        }}><Scaling size={15} /> Estirar</button>
        <button className="preview-toggle" type="button" aria-pressed={preview}
          onClick={() => setPreview(!preview)}><Eye size={16} /> Vista previa</button>
        <button className="focus-toggle" type="button" aria-label={focusMode ? 'Mostrar paneles' : 'Enfocar lienzo'}
          title={focusMode ? 'Mostrar paneles' : 'Enfocar lienzo'} onClick={onFocusMode}>
          {focusMode ? <Minimize size={16} /> : <Maximize size={16} />}
        </button>
      </div>
    </div>
    <div className="stage-surface" ref={surface} onDragOver={event => {
      if (event.dataTransfer.types.includes('Files')) event.preventDefault()
    }} onDrop={event => {
      event.preventDefault()
      if (!preview) onDrop(Array.from(event.dataTransfer.files))
    }}>
      <div className="device-zone">
        <div className="work-area" style={{ width: workWidth / unit, height: workHeight / unit }}>
          <div className="watch-outline" style={{ left: margin / unit, top: margin / unit,
            width: width / unit, height: height / unit }} />
          <canvas width={workWidth} height={workHeight} ref={canvas} aria-label="Composición de la esfera" tabIndex={0}
            className={preview ? 'preview' : moving ? 'moving' : mode === 'crop' ? 'cropping' : 'editable'}
            style={preview ? { clipPath: `inset(${margin / workHeight * 100}% ${margin / workWidth * 100}% round ${16 / unit}px)` } : undefined}
            onPointerDown={start} onPointerMove={move} onPointerUp={stop} onLostPointerCapture={stop} onPointerCancel={stop}
            onKeyDown={event => {
              const directions: Record<string, Pair> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
              const direction = directions[event.key]
              if (preview || !selected.visible || selected.id === 'data' || !direction) return
              event.preventDefault()
              const step = event.shiftKey ? 10 : 1
              if (selected.digital) return moveClock(selected.digital, direction[0] * step, direction[1] * step)
              const [dx, dy] = rotatePoint(direction, -handAngle(selected.id, at))
              onEdit(selected.id, { x: clamp(selected.transform.x + Math.round(dx * step), -4096, 4096),
                y: clamp(selected.transform.y + Math.round(dy * step), -4096, 4096) })
            }} />
        </div>
      </div>
    </div>
    <div className="stage-footer">
      <div className="time-control">
        <button type="button" className="icon-button" aria-label={playing ? 'Pausar hora' : 'Reproducir hora'}
          onClick={() => setPlaying(value => !value)}>{playing ? <Pause size={15} /> : <Play size={15} />}</button>
        <input name="preview-time" aria-label="Hora de vista previa" type="time" step="1" value={at}
          onChange={event => { if (event.currentTarget.value) selectTime(event.currentTarget.value) }} />
        <select aria-label="Velocidad de reproducción" title="Velocidad de reproducción" value={speed}
          onChange={event => setSpeed(Number(event.currentTarget.value))}>
          {[1, 10, 60].map(value => <option value={value} key={value}>{value}×</option>)}
        </select>
        <button type="button" className="icon-button time-now" aria-label="Usar hora actual" title="Usar hora actual"
          onClick={showCurrentTime}><Clock3 size={16} /></button>
      </div>
      <div className="zoom-control" aria-label="Zoom del lienzo" role="group">
        <button type="button" className="icon-button" aria-label="Alejar" disabled={zoom <= 25}
          onClick={() => setZoom(zoom - 10)}><Minus size={15} /></button>
        <input name="canvas-zoom" type="range" aria-label="Zoom" min="25" max="400" value={zoom} onChange={event => setZoom(event.currentTarget.valueAsNumber)} />
        <output aria-live="polite">{zoom} %</output>
        <button type="button" className="icon-button" aria-label="Acercar" disabled={zoom >= 400}
          onClick={() => setZoom(zoom + 10)}><Plus size={15} /></button>
        <button type="button" className="icon-button reset-zoom" aria-label="Ajustar lienzo" title="Ajustar lienzo"
          onClick={() => setManualZoom(undefined)}><Focus size={16} /></button>
      </div>
    </div>
    <div className="stage-reference">
      <div className="reference-times" role="group" aria-label="Horas de referencia">
        {referenceTimes.map(time => <button type="button" key={time} aria-pressed={at === time}
          onClick={() => selectTime(time)}>{time}</button>)}
      </div>
      <span className="canvas-hint">{preview ? 'Simulación de escritorio'
        : selected.digital ? 'Arrastra la hora o usa las flechas para moverla'
        : isWidget(selected.id) ? 'Edita los datos de esta capa en el panel derecho'
        : mode === 'crop' ? 'Arrastra una esquina para recortar'
        : mode === 'stretch' ? 'Arrastra una esquina para estirar'
        : 'Alt + clic para seleccionar otra capa'}</span>
    </div>
  </main>
}
