import { activeArt, clamp, defaultTransform, type Layer, type Pair, type Profile } from './model'

export type ProgressKind = 'arc' | 'bar'

export interface ProgressSourceSpec {
  code: string
  title: string
  min: number
  max: number
  sample: number
  experimental?: boolean
}

export interface ProgressItem {
  id: string
  kind: ProgressKind
  source: string
  x: number
  y: number
  width: number
  height: number
  rangeMin: number
  rangeMax: number
  radius: number
  lineWidth: number
  startAngle: number
  endAngle: number
  roundCaps: boolean
  aboveHands: boolean
  color: string
  showTrack: boolean
  trackColor: string
}

export interface ProgressStyle {
  items: ProgressItem[]
}

export const PROGRESS_ID_RE = /^[a-z0-9][a-z0-9_-]{0,23}$/
export const MAX_PROGRESS_WIDGETS = 8
const HEX_COLOR = /^#[0-9a-f]{6}$/i

export const FALLBACK_PROGRESS_SOURCES: ProgressSourceSpec[] = [
  { code: '0841', title: 'Batería (%)', min: 0, max: 100, sample: 72 },
  { code: '1021', title: 'Objetivo de pasos (%)', min: 0, max: 100, sample: 64 },
  { code: '1023', title: 'Objetivo de calorías (%)', min: 0, max: 100, sample: 53 },
  { code: '0821', title: 'Pasos', min: 0, max: 10000, sample: 6421 },
  { code: '0823', title: 'Calorías activas', min: 0, max: 500, sample: 318 },
  { code: '0822', title: 'Pulso (lpm)', min: 40, max: 200, sample: 72 },
  { code: '0828', title: 'Puntuación de sueño', min: 0, max: 100, sample: 81 },
  { code: '0826', title: 'Estrés (experimental)', min: 0, max: 100, sample: 32, experimental: true },
]

export function progressSources(profile?: Profile): ProgressSourceSpec[] {
  return profile?.progress?.sources?.length ? profile.progress.sources : FALLBACK_PROGRESS_SOURCES
}

export function unassignedProgressTextures(layer: Layer) {
  const assigned = new Set(layer.progress?.items.map(item => 'progress-' + item.id))
  return Object.entries(layer.libraries).flatMap(([slot, library]) => {
    const id = slot.slice('progress-'.length)
    if (!slot.startsWith('progress-') || !PROGRESS_ID_RE.test(id) || assigned.has(slot) || !library.entries.length) return []
    return [{ slot, id, art: library.entries.find(art => art.id === library.active) ?? library.entries[0] }]
  })
}

export function createProgressLayer(canvas: Pair): Layer {
  return {
    id: 'progress',
    label: 'Progreso',
    size: canvas,
    origin: [0, 0],
    visible: false,
    transform: defaultTransform({ id: 'progress', size: canvas }),
    libraries: {},
    progress: { items: [] },
  }
}

export function makeProgressId(): string {
  return crypto.randomUUID().replace(/-/g, '').slice(0, 8)
}

export function defaultArc(source = '0841', spec?: ProgressSourceSpec): ProgressItem {
  return {
    id: makeProgressId(),
    kind: 'arc',
    source,
    x: 115,
    y: 161,
    width: 180,
    height: 180,
    rangeMin: spec?.min ?? 0,
    rangeMax: spec?.max ?? 100,
    radius: 86,
    lineWidth: 10,
    startAngle: -135,
    endAngle: 135,
    roundCaps: true,
    aboveHands: false,
    color: '#e5a64b',
    showTrack: true,
    trackColor: '#252932',
  }
}

export function defaultBar(source = '0821', spec?: ProgressSourceSpec): ProgressItem {
  return {
    id: makeProgressId(),
    kind: 'bar',
    source,
    x: 115,
    y: 356,
    width: 180,
    height: 20,
    rangeMin: spec?.min ?? 0,
    rangeMax: spec?.max ?? 10000,
    radius: 90,
    lineWidth: 10,
    startAngle: 0,
    endAngle: 100,
    roundCaps: true,
    aboveHands: false,
    color: '#38bdf8',
    showTrack: true,
    trackColor: '#252932',
  }
}

export function validProgressItem(item: unknown, canvas: Pair = [410, 502]): item is ProgressItem {
  if (typeof item !== 'object' || item === null || Array.isArray(item)) return false
  const w = item as ProgressItem
  const ints = [w.x, w.y, w.width, w.height, w.rangeMin, w.rangeMax, w.radius, w.lineWidth, w.startAngle, w.endAngle]
  return (
    typeof w.id === 'string' && PROGRESS_ID_RE.test(w.id) &&
    (w.kind === 'arc' || w.kind === 'bar') &&
    typeof w.source === 'string' && /^\d{4}$/.test(w.source) &&
    ints.every(Number.isInteger) &&
    w.width >= 4 && w.width <= canvas[0] &&
    w.height >= 4 && w.height <= canvas[1] &&
    w.x >= 0 && w.y >= 0 &&
    w.x + w.width <= canvas[0] && w.y + w.height <= canvas[1] &&
    w.rangeMin >= 0 && w.rangeMax > w.rangeMin && w.rangeMax <= 1_000_000 &&
    w.radius >= 4 && w.radius <= 250 &&
    w.lineWidth >= 1 && w.lineWidth <= 64 &&
    w.startAngle >= -360 && w.startAngle <= 360 &&
    w.endAngle >= -360 && w.endAngle <= 360 &&
    (w.kind === 'bar' || w.startAngle !== w.endAngle) &&
    typeof w.roundCaps === 'boolean' &&
    typeof w.aboveHands === 'boolean' &&
    typeof w.color === 'string' && HEX_COLOR.test(w.color) &&
    typeof w.showTrack === 'boolean' &&
    typeof w.trackColor === 'string' && HEX_COLOR.test(w.trackColor)
  )
}

export function clampProgressPosition(item: ProgressItem, x: number, y: number, canvas: Pair): [number, number] {
  return [
    clamp(Math.round(x), 0, Math.max(0, canvas[0] - item.width)),
    clamp(Math.round(y), 0, Math.max(0, canvas[1] - item.height)),
  ]
}

function drawProgressShape(
  ctx: CanvasRenderingContext2D,
  item: ProgressItem,
  t: number,
  color: string,
) {
  const ratio = clamp(t, 0, 1)
  ctx.save()
  ctx.translate(item.x, item.y)
  ctx.strokeStyle = color
  ctx.lineWidth = item.lineWidth
  ctx.lineCap = item.roundCaps ? 'round' : 'butt'
  ctx.beginPath()
  if (item.kind === 'bar') {
    const cy = item.height / 2
    const pad = item.roundCaps ? item.lineWidth / 2 : 0
    const x0 = Math.min(pad, item.width / 2)
    const maxLen = Math.max(0, item.width - 2 * pad)
    const x1 = x0 + maxLen * ratio
    ctx.moveTo(x0, cy)
    ctx.lineTo(Math.max(x0, x1), cy)
  } else {
    const cx = item.width / 2
    const cy = item.height / 2
    const r = Math.max(1, item.radius - item.lineWidth / 2)
    const a0 = (item.startAngle - 90) * Math.PI / 180
    const a1 = (item.startAngle + (item.endAngle - item.startAngle) * ratio - 90) * Math.PI / 180
    ctx.arc(cx, cy, r, a0, a1, item.endAngle < item.startAngle)
  }
  ctx.stroke()
  ctx.restore()
}

export function renderProgressTracksCanvas(layer: Layer): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = layer.size[0]
  canvas.height = layer.size[1]
  const items = layer.progress?.items ?? []
  if (!items.length) return canvas
  const ctx = canvas.getContext('2d')!
  for (const item of items) {
    if (item.showTrack) drawProgressShape(ctx, item, 1, item.trackColor)
  }
  return canvas
}

export function renderProgressValuesCanvas(
  layer: Layer,
  profile: Profile,
  phase: 'below' | 'above' | 'all' = 'all',
  samplePercent?: number,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = layer.size[0]
  canvas.height = layer.size[1]
  const items = layer.progress?.items ?? []
  if (!items.length) return canvas
  const sources = progressSources(profile)
  const ctx = canvas.getContext('2d')!
  for (const item of items) {
    if (phase !== 'all' && (item.aboveHands ? 'above' : 'below') !== phase) continue
    const spec = sources.find(s => s.code === item.source)
    const t = samplePercent !== undefined
      ? samplePercent / 100
      : ((spec?.sample ?? 72) - item.rangeMin) / Math.max(1, item.rangeMax - item.rangeMin)
    const tex = activeArt(layer, 'progress-' + item.id)?.image
    if (tex) {
      const temp = document.createElement('canvas')
      temp.width = item.width
      temp.height = item.height
      const tctx = temp.getContext('2d')!
      tctx.save()
      tctx.translate(-item.x, -item.y)
      drawProgressShape(tctx, item, t, '#ffffff')
      tctx.restore()
      tctx.globalCompositeOperation = 'source-in'
      tctx.imageSmoothingQuality = 'high'
      tctx.drawImage(tex, 0, 0, item.width, item.height)
      ctx.drawImage(temp, item.x, item.y)
    } else {
      drawProgressShape(ctx, item, t, item.color)
    }
  }
  return canvas
}

export function progressPreviewSprite(layer: Layer, profile: Profile): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = layer.size[0]
  canvas.height = layer.size[1]
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(renderProgressTracksCanvas(layer), 0, 0)
  ctx.drawImage(renderProgressValuesCanvas(layer, profile, 'all'), 0, 0)
  return canvas
}

export function renderProgressSprites(layer: Layer): Record<string, string> {
  const items = layer.progress?.items ?? []
  const result: Record<string, string> = {}
  for (const item of items) {
    const canvas = document.createElement('canvas')
    canvas.width = item.width
    canvas.height = item.height
    const ctx = canvas.getContext('2d')!
    const tex = activeArt(layer, 'progress-' + item.id)?.image
    if (tex) {
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(tex, 0, 0, item.width, item.height)
    } else {
      ctx.fillStyle = item.color
      ctx.fillRect(0, 0, item.width, item.height)
    }
    result[`progress-${item.id}.png`] = canvas.toDataURL('image/png').split(',')[1]
  }
  return result
}

export function progressExportPayload(layer: Layer) {
  const items = layer.progress?.items ?? []
  return items.map(item => ({
    id: item.id,
    kind: item.kind,
    source: item.source,
    x: item.x,
    y: item.y,
    width: item.width,
    height: item.height,
    rangeMin: item.rangeMin,
    rangeMax: item.rangeMax,
    radius: item.radius,
    lineWidth: item.lineWidth,
    startAngle: item.startAngle,
    endAngle: item.endAngle,
    roundCaps: item.roundCaps,
    aboveHands: item.aboveHands,
  }))
}
