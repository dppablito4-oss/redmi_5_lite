import { Clock3, Eye, Focus, Minus, MousePointer2, Pause, Play, Plus, ScanLine } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import { hitLayer, render, rotatePoint } from './canvas'
import { clamp, formatSize, handAngle, initialTime, nextSecond, type Layer, type LayerId, type Pair, type Profile } from './model'

function position(canvas: HTMLCanvasElement, event: PointerEvent<HTMLCanvasElement>): Pair {
  const rect = canvas.getBoundingClientRect()
  return [(event.clientX - rect.left) * canvas.width / rect.width, (event.clientY - rect.top) * canvas.height / rect.height]
}

export function Stage({ profile, layers, selected, onSelect, onMove, onDrop }: {
  profile: Profile; layers: Layer[]; selected: Layer; onSelect: (id: LayerId) => void;
  onMove: (id: LayerId, x: number, y: number) => void; onDrop: (file: File) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const surface = useRef<HTMLDivElement>(null)
  const drag = useRef<{ layer: Layer; angle: number; start: Pair } | null>(null)
  const [preview, setPreview] = useState(false)
  const [at, setAt] = useState(initialTime)
  const [playing, setPlaying] = useState(false)
  const [fitZoom, setFitZoom] = useState(80)
  const [manualZoom, setManualZoom] = useState<number>()
  const [moving, setMoving] = useState(false)
  const [width, height] = profile.canvas
  const zoom = manualZoom ?? fitZoom

  useLayoutEffect(() => {
    const element = surface.current
    if (!element) return
    const observer = new ResizeObserver(([entry]) => {
      const available = Math.floor((entry.contentRect.width - 74) * 100 / width)
      setFitZoom(clamp(available, 40, 80))
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [width])

  useEffect(() => {
    if (!playing) return
    const timer = window.setInterval(() => setAt(nextSecond), 1000)
    return () => window.clearInterval(timer)
  }, [playing])

  useLayoutEffect(() => {
    if (canvas.current) render(canvas.current, profile, layers, at, preview ? undefined : selected)
  }, [profile, layers, at, preview, selected])

  function start(event: PointerEvent<HTMLCanvasElement>) {
    if (preview || event.button !== 0) return
    const point = position(event.currentTarget, event)
    const layer = hitLayer(point, profile.center, layers, at)
    if (!layer) return
    onSelect(layer.id)
    setPlaying(false)
    drag.current = { layer, angle: handAngle(layer.id, at), start: point }
    event.currentTarget.setPointerCapture(event.pointerId)
    setMoving(true)
  }

  function move(event: PointerEvent<HTMLCanvasElement>) {
    if (!drag.current) return
    const { layer, angle, start } = drag.current
    const [x, y] = position(event.currentTarget, event)
    const [dx, dy] = rotatePoint([x - start[0], y - start[1]], -angle)
    onMove(layer.id, clamp(layer.transform.x + Math.round(dx), -4096, 4096),
      clamp(layer.transform.y + Math.round(dy), -4096, 4096))
  }

  function stop() {
    drag.current = null
    setMoving(false)
  }

  return <main className="workspace" aria-label="Editor de esfera" onDragOver={event => {
    if (event.dataTransfer.types.includes('Files')) event.preventDefault()
  }} onDrop={event => {
    event.preventDefault()
    const file = event.dataTransfer.files[0]
    if (file) onDrop(file)
  }}>
    <div className="workspace-heading">
      <div><h1>Lienzo</h1><p>{formatSize(profile.canvas)}</p></div>
      <div className="view-switch" role="group" aria-label="Modo de vista">
        <button type="button" aria-pressed={!preview} onClick={() => setPreview(false)}><MousePointer2 size={15} /> Edición</button>
        <button type="button" aria-pressed={preview} onClick={() => setPreview(true)}><Eye size={16} /> Vista previa</button>
      </div>
    </div>
    <div className="stage-surface" ref={surface}>
      <div className="device-zone">
        <div className="device" style={{ width: width * zoom / 100 + 26 }}>
          <div className="watch-screen">
            <canvas width={width} height={height} ref={canvas} aria-label="Composición de la esfera"
              className={preview ? 'preview' : moving ? 'moving' : 'editable'}
              onPointerDown={start} onPointerMove={move} onLostPointerCapture={stop} onPointerCancel={stop} />
          </div>
        </div>
      </div>
    </div>
    <div className="stage-footer">
      <div className="time-control">
        <button type="button" className="icon-button" aria-label={playing ? 'Pausar hora' : 'Reproducir hora'}
          title={playing ? 'Pausar hora' : 'Reproducir hora'} onClick={() => setPlaying(value => !value)}>
          {playing ? <Pause size={16} /> : <Play size={16} />}
        </button>
        <label><Clock3 size={14} /><input aria-label="Hora de vista previa" type="time" step="1" value={at}
          onChange={event => { if (event.currentTarget.value) setAt(event.currentTarget.value) }} /></label>
      </div>
      <div className="zoom-control" aria-label="Zoom del lienzo" role="group">
        <button type="button" className="icon-button" aria-label="Alejar" disabled={zoom <= 40}
          onClick={() => setManualZoom(clamp(zoom - 10, 40, 150))}><Minus size={16} /></button>
        <output>{zoom} %</output>
        <button type="button" className="icon-button" aria-label="Acercar" disabled={zoom >= 150}
          onClick={() => setManualZoom(clamp(zoom + 10, 40, 150))}><Plus size={16} /></button>
        <button type="button" className="icon-button reset-zoom" aria-label="Restablecer zoom" title="Restablecer zoom"
          onClick={() => setManualZoom(undefined)}><Focus size={16} /></button>
      </div>
    </div>
    <div className="canvas-hint"><ScanLine size={14} /> {preview
      ? 'Vista sin guías'
      : 'Arrastra una capa para moverla o suelta una imagen para reemplazarla.'}</div>
  </main>
}
