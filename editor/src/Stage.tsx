import { Clock3, Download, Minus, Pause, Play, Plus } from 'lucide-react'
import { clampModulePosition, inside, positions, rectFor } from './modules'
import { clampProgressPosition, type ProgressItem } from './progress'
import { Rulers } from './Rulers'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type PointerEvent } from 'react'
import { drawComposition, handlePoints, hitLayer, render, rotatePoint, toArt, type EditTool } from './canvas'
import { colonWidth, type DigitalStyle } from './digital'
import { activeArt, clamp, handAngle, initialTime, isHand, isWidget, nextSecond, referenceTimes, slugForTitle,
  type ModulePosition, type Layer, type LayerId, type LayerPart, type Pair, type Profile, type Rect, type Transform } from './model'
import { normalizeRotation } from './tabs'

type Drag = { moduleId?: string; progressId?: string; kind: 'move' | 'rotate' | 'crop' | 'stretch'; layer: Layer; start: Pair; at: string; handle: number; pointer: number }

function position(canvas: HTMLCanvasElement, event: PointerEvent<HTMLCanvasElement>, origin: Pair, unit: number): Pair {
  const rect = canvas.getBoundingClientRect()
  return [
    (event.clientX - rect.left - origin[0]) * unit,
    (event.clientY - rect.top - origin[1]) * unit,
  ]
}

export function dragCrop(layer: Layer, corner: number, [x, y]: Pair): Rect {
  const { crop, width, height } = layer.transform
  const result: Rect = [...crop]
  const left = corner === 0 || corner === 3 || corner === 7
  const top = corner < 2 || corner === 4
  const limit = (value: number, opposite: number) => clamp(Math.round(value * 100), 0, 99 - opposite)
  if (corner !== 4 && corner !== 6) result[left ? 0 : 2] = left ? limit(x / width + .5, crop[2]) : limit(.5 - x / width, crop[0])
  if (corner !== 5 && corner !== 7) result[top ? 1 : 3] = top ? limit(y / height + .5, crop[3]) : limit(.5 - y / height, crop[1])
  return result
}

export function Stage({ title, pan, frame, guides, blocked, contextBar, profile, layers, selected, part, tool, setTool, preview, setPreview, onSelect, onEdit, onDigital, onModules, onModuleFocus, onProgressItems, onProgressFocus, onDrop, onGestureStart }: {
  title: string; pan: boolean; frame: boolean; guides: boolean; blocked?: boolean; contextBar: ReactNode
  profile: Profile; layers: Layer[]; selected: Layer; part?: LayerPart; tool: EditTool; setTool: (tool: EditTool) => void
  preview: boolean; setPreview: (preview: boolean) => void
  onModuleFocus: (id: string) => void
  onModules: (modules: ModulePosition[]) => void
  onProgressFocus: (id: string) => void
  onProgressItems: (items: ProgressItem[]) => void
  onDigital: (update: Partial<DigitalStyle>) => void
  onGestureStart: () => void
  onSelect: (id: LayerId) => void; onEdit: (id: LayerId, change: Partial<Transform>) => void; onDrop: (files: File[]) => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const surface = useRef<HTMLDivElement>(null)
  const drag = useRef<Drag | null>(null)
  const [offset, setOffset] = useState<Pair>([0, 0])
  const [viewport, setViewport] = useState<Pair>([0, 0])
  const [cursor, setCursor] = useState<Pair>()
  const [snap, setSnap] = useState<[number | null, number | null]>([null, null])
  const hand = useRef<Pair | null>(null)
  const [at, setAt] = useState(() => layers.some(layer => activeArt(layer)?.id === 'background-0') ? '14:27:33' : initialTime)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [samplePercent, setSamplePercent] = useState<number>()
  const hasProgress = layers.some(l => l.id === 'progress' && l.visible && (l.progress?.items.length ?? 0) > 0)
  const [fitZoom, setFitZoom] = useState(75)
  const [manualZoom, setManualZoom] = useState<number>()
  const [moving, setMoving] = useState(false)
  const [width, height] = profile.canvas
  const zoom = manualZoom ?? fitZoom
  const unit = 100 / zoom
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1
  const mode = activeArt(selected) ? tool : 'move'
  const origin: Pair = [(viewport[0] - width / unit) / 2 + offset[0], (viewport[1] - height / unit) / 2 + offset[1]]

  useLayoutEffect(() => {
    const el = surface.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    setViewport([rect.width, rect.height])
    setFitZoom(clamp(Math.floor(Math.min((rect.width - 100) / width, (rect.height - 250) / height) * 100), 25, 150))
    const observer = new ResizeObserver(([entry]) => {
      const box = entry.contentRect
      setViewport([box.width, box.height])
      setFitZoom(clamp(Math.floor(Math.min((box.width - 100) / width, (box.height - 250) / height) * 100), 25, 150))
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [width, height])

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
    if (canvas.current && viewport[0] > 0 && viewport[1] > 0) {
      render(canvas.current, profile, layers, at, preview ? undefined : selected, mode, origin, zoom, frame, dpr, part, samplePercent)
    }
  }, [profile, layers, at, preview, selected, part, mode, origin[0], origin[1], zoom, frame, dpr, viewport[0], viewport[1], samplePercent])

  function start(event: PointerEvent<HTMLCanvasElement>) {
    if (blocked || pan || preview || event.button !== 0 || drag.current) return
    const point = position(event.currentTarget, event, origin, unit)
    const canTransformSelected = !part && selected.visible && !selected.locked && !isWidget(selected.id)
    const artPoint = toArt(point, profile.center, selected, at)
    const handle = canTransformSelected ? handlePoints(selected, mode, unit).findIndex(([x, y]) =>
      Math.hypot(artPoint[0] - x, artPoint[1] - y) <= 10 * unit) : -1
    const data = layers.find(l => l.id === 'data' && l.visible && !l.locked)
    if (handle < 0 && data?.data && !event.altKey && mode === 'move') {
      const spec = profile.complications
      const hit = positions(data.data, spec).reverse().find(item => {
        const [x, y, r, b] = rectFor(item, spec.modules.find(m => m.id === item.id)!)
        return item.visible && point[0] >= x && point[0] <= r && point[1] >= y && point[1] <= b
      })
      if (hit) {
        const upperLayers = layers.filter(l =>
          l.id === 'center' || (!data.data!.aboveHands && isHand(l.id)) || Boolean(l.digital))
        const blockedByUpper = selected.id !== 'data' &&
          Boolean(hitLayer(point, profile.center, upperLayers, at, undefined))
        if (!blockedByUpper) {
          onGestureStart()
          onSelect('data')
          onModuleFocus(hit.id)
          setPlaying(false)
          drag.current = { layer: data, moduleId: hit.id, start: point, at, pointer: event.pointerId, handle: -1, kind: 'move' }
          event.currentTarget.focus({ preventScroll: true })
          event.currentTarget.setPointerCapture(event.pointerId)
          setMoving(true)
          return
        }
      }
    }
    const progress = layers.find(l => l.id === 'progress' && l.visible && !l.locked)
    if (handle < 0 && progress?.progress?.items.length && !event.altKey && mode === 'move') {
      const hit = [...progress.progress.items].reverse().find(item =>
        point[0] >= item.x && point[0] <= item.x + item.width && point[1] >= item.y && point[1] <= item.y + item.height)
      if (hit && selected.id === 'progress') {
        onGestureStart()
        onSelect('progress')
        onProgressFocus(hit.id)
        setPlaying(false)
        drag.current = { layer: progress, progressId: hit.id, start: point, at, pointer: event.pointerId, handle: -1, kind: 'move' }
        event.currentTarget.focus({ preventScroll: true })
        event.currentTarget.setPointerCapture(event.pointerId)
        setMoving(true)
        return
      }
    }
    const candidates = event.altKey ? layers.filter(item => item.id !== selected.id) : layers
    const layer = handle >= 0 ? selected : hitLayer(point, profile.center, candidates, at, event.altKey ? undefined : selected)
    if (!layer || layer.id === 'data' || layer.id === 'progress') return
    onGestureStart()
    onSelect(layer.id)
    setPlaying(false)
    drag.current = { layer, start: point, at, pointer: event.pointerId, handle,
      kind: handle < 0 ? 'move' : handle === 8 ? 'rotate' : mode === 'crop' ? 'crop' : 'stretch' }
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
    const point = position(event.currentTarget, event, origin, unit)
    if (drag.current.progressId && layer.progress) {
      const items = [...layer.progress.items]
      const i = items.findIndex(item => item.id === drag.current?.progressId)
      if (i >= 0) {
        const item = items[i]
        const [cx, cy] = clampProgressPosition(item, item.x + point[0] - start[0], item.y + point[1] - start[1], profile.canvas)
        items[i] = { ...item, x: cx, y: cy }
        onProgressItems(items)
      }
      return
    }
    if (drag.current.moduleId && layer.data) {
      const spec = profile.complications
      const items = positions(layer.data, spec)
      const i = items.findIndex(m => m.id === drag.current?.moduleId)
      const item = items[i]
      const template = spec.modules[i]
      const [l, t, r, b] = rectFor(item, template)
      const rawX = l + point[0] - start[0]
      const rawY = t + point[1] - start[1]
      const [sx, sy] = snapped(rawX, rawY, r - l, b - t, event.altKey)
      const nextX = Math.round(sx)
      const nextY = Math.round(sy)
      if (inside(rectFor({ ...item, x: nextX, y: nextY }, template))) {
        items[i] = { ...item, x: nextX, y: nextY }
        onModules(items)
      } else {
        setSnap([null, null])
        const [cx, cy] = clampModulePosition(item, rawX, rawY, template)
        items[i] = { ...item, x: cx, y: cy }
        onModules(items)
      }
      return
    }
    if (layer.digital) {
      const clock = layer.digital
      const [x, y] = snapped(clock.x + point[0] - start[0], clock.y + point[1] - start[1],
        clock.width * 4 + colonWidth, clock.height, event.altKey)
      moveClock(clock, x - clock.x, y - clock.y)
    } else if (kind === 'crop') {
      const [x, y] = toArt(point, profile.center, layer, at)
      const [sx, sy] = toArt(start, profile.center, layer, at)
      const [hx, hy] = handlePoints(layer, 'crop', unit)[handle]
      onEdit(layer.id, { crop: dragCrop(layer, handle, [hx + x - sx, hy + y - sy]) })
    } else if (kind === 'stretch') {
      const [x, y] = toArt(point, profile.center, layer, at)
      const [sx, sy] = toArt(start, profile.center, layer, at)
      const [cl, ct, cr, cb] = layer.transform.crop
      const fx = Math.max(0.01, (100 - cl - cr) / 100)
      const fy = Math.max(0.01, (100 - ct - cb) / 100)
      const signX = handle === 0 || handle === 3 || handle === 7 ? -1 : 1
      const signY = handle < 2 || handle === 4 ? -1 : 1
      let width = handle === 4 || handle === 6 ? layer.transform.width
        : clamp(Math.round(layer.transform.width + 2 * (x - sx) * signX / fx), 1, 8192)
      let height = handle === 5 || handle === 7 ? layer.transform.height
        : clamp(Math.round(layer.transform.height + 2 * (y - sy) * signY / fy), 1, 8192)
      if (handle < 4 && (event.shiftKey || mode === 'move')) {
        const rx = width / layer.transform.width
        const ry = height / layer.transform.height
        const raw = Math.abs(rx - 1) >= Math.abs(ry - 1) ? rx : ry
        const minRatio = 1 / Math.min(layer.transform.width, layer.transform.height)
        const maxRatio = 8192 / Math.max(layer.transform.width, layer.transform.height)
        const ratio = clamp(raw, minRatio, maxRatio)
        width = clamp(Math.round(layer.transform.width * ratio), 1, 8192)
        height = clamp(Math.round(layer.transform.height * ratio), 1, 8192)
      }
      onEdit(layer.id, { width, height })
    } else if (kind === 'rotate') {
      const [x, y] = toArt(point, profile.center, layer, at)
      const [sx, sy] = toArt(start, profile.center, layer, at)
      const degrees = layer.transform.rotation + (Math.atan2(y, x) - Math.atan2(sy, sx)) * 180 / Math.PI
      const step = event.shiftKey ? 15 : 1
      const rotation = Math.round(degrees / step) * step
      onEdit(layer.id, { rotation: normalizeRotation(rotation) })
    } else {
      const [dx, dy] = rotatePoint([point[0] - start[0], point[1] - start[1]], -handAngle(layer.id, at))
      const t = layer.transform
      const [x, y] = snapped(t.x + dx + (width - t.width) / 2, t.y + dy + (height - t.height) / 2,
        t.width, t.height, event.altKey || !!handAngle(layer.id, at) || t.rotation !== 0 || t.crop.some(Boolean))
      onEdit(layer.id, { x: clamp(Math.round(x - (width - t.width) / 2), -4096, 4096),
        y: clamp(Math.round(y - (height - t.height) / 2), -4096, 4096) })
    }
  }

  function snapped(x: number, y: number, w: number, h: number, off: boolean): Pair {
    const lines: [number | null, number | null] = [null, null]
    const align = (v: number, length: number, total: number, axis: number) => {
      if (guides && !off) {
        for (const factor of [.5, 0, 1]) {
          const target = (total - length) * factor
          if (Math.abs(v - target) < 4 * unit) {
            lines[axis] = total * factor
            return target
          }
        }
      }
      return v
    }
    const result: Pair = [align(x, w, width, 0), align(y, h, height, 1)]
    setSnap(lines)
    return result
  }

  function stop(event: PointerEvent<HTMLCanvasElement>) {
    if (drag.current?.pointer !== event.pointerId) return
    drag.current = null
    setSnap([null, null])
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

  const coords = selected.digital ?? selected.transform

  function snapshot() {
    const clean = document.createElement('canvas')
    clean.width = width
    clean.height = height
    drawComposition(clean.getContext('2d')!, profile, layers, at)
    clean.toBlob(blob => {
      if (!blob) return
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.download = slugForTitle(title) + '.png'
      link.href = url
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    }, 'image/png')
  }

  return <main className={preview ? 'workspace is-preview' : 'workspace'} aria-label="Editor de esfera">
    <div className={'stage-surface' + (pan ? ' panning' : '')} ref={surface}
      onPointerDownCapture={event => {
        if (!pan && event.button !== 1) return
        event.preventDefault()
        event.stopPropagation()
        event.currentTarget.setPointerCapture(event.pointerId)
        hand.current = [event.clientX - offset[0], event.clientY - offset[1]]
      }}
      onPointerMove={event => {
        const rect = event.currentTarget.getBoundingClientRect()
        if (guides || drag.current) setCursor([event.clientX - rect.left, event.clientY - rect.top])
        if (hand.current) setOffset([event.clientX - hand.current[0], event.clientY - hand.current[1]])
      }}
      onPointerLeave={() => setCursor(undefined)}
      onLostPointerCapture={() => { hand.current = null }}
      onDragOver={event => { if (event.dataTransfer.types.includes('Files')) event.preventDefault() }}
      onDrop={event => {
        event.preventDefault()
        if (!preview) onDrop(Array.from(event.dataTransfer.files))
      }}>
      {frame && <div className="watch-outline" style={{ left: origin[0], top: origin[1],
        width: width / unit, height: height / unit, borderRadius: 110 / unit, boxShadow:
          '0 0 0 ' + 11 / unit + 'px #1d2027, 0 0 0 ' + 14 / unit + 'px #30343e, 0 16px 48px #000b' }} />}
      <canvas width={Math.max(1, Math.round(viewport[0] * dpr))} height={Math.max(1, Math.round(viewport[1] * dpr))} ref={canvas} aria-label="Composición de la esfera" tabIndex={0}
        className={'stage-canvas ' + (preview ? 'preview' : moving ? 'moving' : mode === 'crop' ? 'cropping' : 'editable')}
        onPointerDown={start} onPointerMove={move} onPointerUp={stop} onLostPointerCapture={stop} onPointerCancel={stop}
        onDoubleClick={() => { if (!selected.locked && activeArt(selected) && !pan && !preview) setTool(mode === 'crop' ? 'move' : 'crop') }}
        onKeyDown={event => {
          const directions: Record<string, Pair> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
          const direction = directions[event.key]
          if (blocked || preview || selected.locked || !selected.visible || selected.id === 'data' || !direction) return
          event.preventDefault()
          const step = event.shiftKey ? 10 : 1
          if (selected.digital) return moveClock(selected.digital, direction[0] * step, direction[1] * step)
          const [dx, dy] = rotatePoint(direction, -handAngle(selected.id, at))
          onEdit(selected.id, { x: clamp(selected.transform.x + Math.round(dx * step), -4096, 4096),
            y: clamp(selected.transform.y + Math.round(dy * step), -4096, 4096) })
        }} />
      {moving && guides && <>
        {snap[0] !== null && <i className="snap-x" style={{ left: origin[0] + snap[0] / unit }} />}
        {snap[1] !== null && <i className="snap-y" style={{ top: origin[1] + snap[1] / unit }} />}
      </>}
      {moving && cursor && !drag.current?.moduleId && <output className="live-badge" style={{ left: cursor[0] + 12, top: cursor[1] + 12 }}>
        {drag.current?.kind === 'rotate' ? selected.transform.rotation + '°' :
          drag.current?.kind === 'stretch' ? coords.width + ' × ' + coords.height : 'X ' + coords.x + ' · Y ' + coords.y}
      </output>}
      {guides && !preview && <Rulers origin={origin} viewport={viewport} cursor={cursor} zoom={zoom} />}
    </div>
    {!preview && contextBar}
    {preview && <div className="context-bar">
      <button type="button" onClick={() => setPreview(false)}>Volver a editar</button>
      <button type="button" className="primary-button" onClick={snapshot}><Download size={14} />Descargar PNG</button>
    </div>}
    <div className="stage-footer">
      <div className="time-control">
        <button type="button" className="icon-button" aria-label={playing ? 'Pausar hora' : 'Reproducir hora'}
          onClick={() => setPlaying(value => !value)}>{playing ? <Pause size={14} fill="currentColor" /> : <Play size={14} fill="currentColor" />}</button>
        <input name="preview-time" aria-label="Hora de vista previa" type="time" step="1" value={at}
          onChange={event => { if (event.currentTarget.value) selectTime(event.currentTarget.value) }} />
        <select aria-label="Velocidad de reproducción" title="Velocidad de reproducción" value={speed}
          onChange={event => setSpeed(Number(event.currentTarget.value))}>
          {[1, 10, 60].map(value => <option value={value} key={value}>{value}×</option>)}
        </select>
        <button type="button" className="icon-button" aria-label="Usar hora actual" title="Usar hora actual"
          onClick={showCurrentTime}><Clock3 size={14} /></button>
        <select className="compact-times" aria-label="Horas de referencia" value=""
          onChange={event => { if (event.target.value) selectTime(event.target.value) }}>
          <option value="">Horas</option>
          {['10:10:30', ...referenceTimes].map(time => <option value={time} key={time}>{time}</option>)}
        </select>
        {['10:10:30', referenceTimes[1], referenceTimes[0], referenceTimes[2], referenceTimes[3]].map(time => <button className="reference" type="button" key={time}
          title={time} aria-pressed={at === time} onClick={() => selectTime(time)}>{time.slice(0,5)}</button>)}
        {hasProgress && (
          <label className="progress-sample" title="Simular porcentaje en arcos y barras">
            <span>{samplePercent ?? 72}%</span>
            <input name="progress-sample" type="range" min={0} max={100} value={samplePercent ?? 72}
              onChange={event => setSamplePercent(event.currentTarget.valueAsNumber)} />
          </label>
        )}
      </div>
      <div className="zoom-control" aria-label="Zoom del lienzo" role="group">
        <button type="button" className="icon-button" aria-label="Alejar" disabled={zoom <= 25}
          onClick={() => setZoom(zoom - 10)}><Minus size={13} /></button>
        <details><summary title="Zoom del lienzo">{zoom}%</summary>
          <input name="canvas-zoom" type="range" aria-label="Zoom" min="25" max="400" value={zoom}
            onChange={event => setZoom(event.currentTarget.valueAsNumber)} /></details>
        <button type="button" className="icon-button" aria-label="Acercar" disabled={zoom >= 400}
          onClick={() => setZoom(zoom + 10)}><Plus size={13} /></button>
        <button type="button" aria-label="Ajustar lienzo" title="Ajustar lienzo"
          onClick={() => { setManualZoom(undefined); setOffset([0,0]) }}>Ajustar</button>
      </div>
    </div>
  </main>
}
