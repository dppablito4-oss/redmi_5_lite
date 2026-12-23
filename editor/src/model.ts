import type { DigitalStyle } from './digital'
import type { ProgressSourceSpec, ProgressStyle } from './progress'

export type Pair = [number, number]
export type Rect = [number, number, number, number]
export type LayerId = `extra-${string}` | 'background' | 'ticks' | 'numbers' | 'letters' | 'data' | 'progress' | 'hour' | 'minute' | 'second' | 'center' | 'digital'
export type Fit = 'contain' | 'cover' | 'stretch'
export type Geometry = 'standard' | 'wide'
export type DialShape = 'circle' | 'ellipse' | 'square' | 'roundedRect'

export interface ArtEffects {
  strokePx?: number
  halo?: number
  effectColor?: string
}

export interface LayerDefinition {
  id: LayerId
  label: string
  size: Pair
  origin: Pair
  png: string
}

export interface ComplicationNumberSpec {
  name: string
  position: Pair
  count: number
  preview: string
  blanking?: boolean
}

export interface NumberFormat {
  count?: number
  alignment?: 0 | 1 | 2
  spacing?: number
  angle?: number
  blanking?: boolean
}

export type IconPosition = 'top' | 'top-left' | 'left' | 'right'
export type DateFormat = 'day-month' | 'month-day' | 'day-month-year' | 'month-name-day' | 'day-month-name'

export interface ModuleStyleOverride extends ArtEffects {
  dateFormat?: DateFormat
  dateWeekday?: boolean
  imageDigits?: boolean
  imageWeekdays?: boolean
  imageMonths?: boolean
  glyphSize?: Pair
  valueOpacity?: number
  number?: NumberFormat
  valueRow?: boolean
  unit?: string
  font?: string
  fontSize?: number
  label?: string
  valueColor?: string
  labelColor?: string
  showPanels?: boolean
  panelFill?: string
  panelBorder?: string
  bevel?: boolean
  aboveHands?: boolean
  iconPosition?: IconPosition
  iconSize?: number
  iconDx?: number
  iconDy?: number
  panelScale?: number
  panelDx?: number
  panelDy?: number
}

export interface ModulePosition {
  id: string
  visible: boolean
  x: number
  y: number
  style?: ModuleStyleOverride
}

export interface ModuleSpec {
  id: string
  title: string
  panel: Rect
  label: [string, number, number]
  numbers: ComplicationNumberSpec[]
  previewOnly: string
  weekdayOffset?: Pair | null
  monthOffset?: Pair | null
}

export interface ComplicationsSpec {
  modules: ModuleSpec[]
  digitSize: Pair
  weekdaySize: Pair
  weekdayPosition: Pair
  weekdayPreview: string
  weekdays: string[]
  monthSize: Pair
  monthPreview: string
  months: string[]
  panels: Rect[]
  labels: { text: string; x: number; y: number }[]
  numbers: ComplicationNumberSpec[]
}

export interface DataStyle extends ArtEffects {
  modules?: ModulePosition[]
  bevel?: boolean
  aboveHands: boolean
  showPanels: boolean
  font: string
  valueColor: string
  labelColor: string
  panelFill: string
  panelBorder: string
}

export interface Profile {
  canvas: Pair
  center: Pair
  maxUpload: number
  maxProjectBytes: number
  compiler: { available: boolean; reason?: string }
  geometries: Record<Geometry, Partial<Record<LayerId, Pair>>>
  complications: ComplicationsSpec
  progress?: { sources: ProgressSourceSpec[] }
  layers: LayerDefinition[]
}

export interface Transform extends ArtEffects {
  x: number
  y: number
  width: number
  height: number
  rotation: number
  crop: Rect
  contrast: number
  saturation: number
  opacity?: number
  brightness?: number
  flipX?: boolean
  flipY?: boolean
  tint?: string
}

export interface Art {
  id: string
  name: string
  image: HTMLImageElement
}

export interface Library {
  entries: Art[]
  active: string | null
  placements?: Record<string, { size: Pair; transform: Transform }>
  effects?: ArtEffects
}

export type NumberMode = 'arabic' | 'roman' | 'clock-roman' | 'none'

export interface NumberAppearance {
  font: string
  fontSize: number
  color: string
  weight: number
  opacity: number
  rotation: number
  spacing: number
  outline: number
  outlineColor: string
  shadow: number
  shadowColor: string
}

export interface HourOverride extends Partial<NumberAppearance> {
  text?: string
  x?: number
  y?: number
  mode?: 'text' | 'image' | 'hidden'
}

export interface Numbering extends Partial<NumberAppearance> {
  mode?: NumberMode
  hours?: Record<number, HourOverride>
}

export type MarkShape = 'line' | 'rectangle' | 'circle' | 'triangle' | 'diamond'
export const markGroupLabels = { minor: 'Marcas de segundos', major: 'Marcas cada 5 minutos' } as const
export type MarkGroup = keyof typeof markGroupLabels
export type DialPart = { kind: 'hour'; hour: number } | { kind: 'marks'; group: MarkGroup; index?: number }
export type LayerPart = DialPart | { kind: 'module'; id: string } | { kind: 'progress'; id: string }

export interface MarkOverride extends ArtEffects {
  x?: number
  y?: number
  angle?: number
  rotation?: number
  width?: number
  length?: number
  opacity?: number
  color?: string
  shape?: MarkShape
  hidden?: boolean
}

export interface MarkSettings {
  count?: number
  show?: 'all' | 'hours' | 'minutes'
  opacity?: number
  rotation?: number
  shape?: MarkShape
  groups?: Partial<Record<MarkGroup, Pick<MarkOverride, 'shape' | 'opacity' | 'rotation'> & ArtEffects>>
  items?: Record<number, MarkOverride>
}

export function indexCount(settings?: MarkSettings): number {
  const count = settings?.count ?? 60
  return Number.isInteger(count) ? clamp(count, 1, 120) : 60
}

export function isHourIndex(index: number, count: number): boolean {
  const hour = Math.round(index * 12 / count)
  return count <= 12 || Math.round(hour * count / 12) === index
}

export function markEffects(settings: MarkSettings | undefined, group: MarkGroup, index?: number): ArtEffects {
  const defaults = settings?.groups?.[group]
  const mark = index === undefined ? undefined : settings?.items?.[index]
  return {
    strokePx: mark?.strokePx ?? defaults?.strokePx,
    halo: mark?.halo ?? defaults?.halo,
    effectColor: mark?.effectColor ?? defaults?.effectColor,
  }
}

export interface DialStyle {
  insetPx?: number
  shape: DialShape
  radiusX: number
  radiusY: number
  angle: number
  angles: Record<number, number>
  color: string
  majorColor: string
  markWidth: number
  markLength: number
  majorWidth: number
  majorLength: number
  marks: 'every' | 'quarters'
  numbering?: Numbering
  indexes?: MarkSettings
  font: string
  fontSize: number
  text: string
  letters: 'line' | 'ring'
}

export interface Layer extends Omit<LayerDefinition, 'png'> {
  locked?: boolean
  visible: boolean
  transform: Transform
  libraries: Record<string, Library>
  dial?: DialStyle
  data?: DataStyle
  progress?: ProgressStyle
  digital?: DigitalStyle
}

export const isExtra = (id: LayerId) => id.startsWith('extra-')
export const layerKind = (id: LayerId): LayerId => isExtra(id) ? id.split('-')[1] as LayerId : id
export const decorative = (id: LayerId) => isExtra(id) || ['letters', 'numbers', 'ticks', 'background'].includes(id)
export const initialTime = '10:08:35'
export const referenceTimes = ['00:00:00', '03:15:30', '06:30:45', initialTime]
export const isHand = (id: LayerId) => id === 'hour' || id === 'minute' || id === 'second'
export const isData = (id: LayerId) => id === 'data'
export const isProgress = (id: LayerId) => id === 'progress'
export const isWidget = (id: LayerId) => isData(id) || isProgress(id) || id === 'digital'
export const customSize = (id: LayerId) => isHand(id) || id === 'center'
export interface FontOption {
  family: string
  label: string
  data?: string
}

export const fonts: FontOption[] = [
  { family: 'Geist Variable', label: 'Geist' },
  { family: 'Inter Variable', label: 'Inter' },
  { family: 'JetBrains Mono Variable', label: 'JetBrains Mono' },
  { family: 'Georgia', label: 'Georgia' },
  { family: 'Arial', label: 'Arial' },
  { family: 'Courier New', label: 'Courier New' },
]
const emptyLibrary: Library = { entries: [], active: null }
export const library = (layer: Layer, slot = 'main') => layer.libraries[slot] ?? emptyLibrary
export const activeArt = (layer: Layer, slot = 'main') => {
  const { entries, active } = library(layer, slot)
  return entries.find(art => art.id === active)
}

export function fitSize(size: Pair, image: Pick<HTMLImageElement, 'width' | 'height'>, fit: Fit): Pair {
  if (fit === 'stretch') return size
  const ratio = (fit === 'cover' ? Math.max : Math.min)(size[0] / image.width, size[1] / image.height)
  return [Math.max(1, Math.round(image.width * ratio)), Math.max(1, Math.round(image.height * ratio))]
}

export function defaultTransform(layer: Pick<Layer, 'id' | 'size'>, source?: HTMLImageElement): Transform {
  const [width, height] = source ? fitSize(layer.size, source, layer.id === 'background' ? 'cover' : 'contain') : layer.size
  return { x: 0, y: 0, width, height, rotation: 0, crop: [0, 0, 0, 0], saturation: 100, contrast: 100 }
}

export function resizeLayer(layer: Layer, size: Pair, [x, y]: Pair): Layer {
  return { ...layer, size, origin: [x - Math.floor(size[0] / 2), y - Math.floor(size[1] / 2)] }
}

function dialDefaults(id: LayerId): DialStyle | undefined {
  if (!['numbers', 'letters', 'ticks'].includes(id)) return
  return {
    shape: 'square', radiusX: id === 'ticks' ? 178 : 140, radiusY: id === 'ticks' ? 210 : 166,
    angle: 0, angles: {}, color: id === 'ticks' ? '#577074' : '#eaf6f2', majorColor: '#81e2d0',
    markWidth: 1, markLength: 7, majorWidth: 3, majorLength: 13,
    marks: 'every', font: 'Geist Variable', fontSize: id === 'numbers' ? 25 : 18,
    text: 'ÓRBITA', letters: 'line',
  }
}

export function handAngle(id: LayerId, at: string): number {
  const [hour = 0, minute = 0, second = 0] = at.split(':').map(Number)
  switch (id) {
    case 'hour': return 30 * (hour % 12) + 0.5 * minute + second / 120
    case 'minute': return 6 * minute + 0.1 * second
    case 'second': return 6 * second
    default: return 0
  }
}

export function nextSecond(at: string): string {
  const [hour, minute, second = 0] = at.split(':').map(Number)
  const elapsed = (hour * 3600 + minute * 60 + second + 1) % 86400
  return [Math.floor(elapsed / 3600), Math.floor(elapsed / 60) % 60, elapsed % 60]
    .map(value => String(value).padStart(2, '0')).join(':')
}

export function decodeImage(url: string): Promise<HTMLImageElement> {
  const image = new Image()
  image.src = url
  return image.decode().then(() => image)
}

export async function loadLayer(definition: LayerDefinition): Promise<Layer> {
  const { png, ...layer } = definition
  const image = await decodeImage('data:image/png;base64,' + png)
  const dial = dialDefaults(layer.id)
  return {
    ...layer, visible: true, dial, transform: defaultTransform(layer),
    libraries: { main: { entries: [{ id: 'sample', name: 'Arte de muestra', image }], active: dial ? null : 'sample' } },
  }
}

export function createDataLayer(canvas: Pair): Layer {
  return {
    id: 'data',
    label: 'Datos',
    size: canvas,
    origin: [0, 0],
    visible: false,
    transform: defaultTransform({ id: 'data', size: canvas }),
    libraries: { main: emptyLibrary },
    data: {
      aboveHands: true,
      showPanels: true,
      font: 'Geist Variable',
      valueColor: '#eaf6f2',
      labelColor: '#91ccc3',
      panelFill: '#0e171a',
      panelBorder: '#2c494d',
    },
  }
}

export async function checkedResponse(response: Response): Promise<Response> {
  if (response.ok) return response
  const body = await response.json().catch(() => ({}))
  throw new Error(body.error ?? 'La operación falló (HTTP ' + response.status + ').')
}

export const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
export const formatSize = ([width, height]: Pair) => width + ' × ' + height + ' px'

export function faceIdForTitle(title: string): string {
  const normalized = title.trim().toLowerCase()
  let hash = 0x811c9dc5
  for (let index = 0; index < normalized.length; index++) {
    hash ^= normalized.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return '746' + String(hash % 1_000_000).padStart(6, '0')
}

export function slugForTitle(title: string): string {
  return title.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'esfera'
}

export function asciiTitle(name: string): string {
  const cleaned = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^ -~]/g, '')
    .trim()
    .slice(0, 23)
  return cleaned || 'Orbita'
}

export function makeTabId(): string {
  return 'esfera-' + crypto.randomUUID().replace(/-/g, '').slice(0, 12)
}

async function canvasToImage([width, height]: Pair, draw: (context: CanvasRenderingContext2D) => void): Promise<HTMLImageElement> {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  draw(canvas.getContext('2d')!)
  return decodeImage(canvas.toDataURL('image/png'))
}

export async function createBlankLayers(profile: Profile): Promise<Layer[]> {
  const [, centerY] = profile.center
  const bg = await canvasToImage(profile.canvas, context => {
    context.fillStyle = '#000000'
    context.fillRect(0, 0, profile.canvas[0], profile.canvas[1])
  })
  const hourSize = profile.geometries.standard.hour ?? [20, profile.canvas[1]]
  const minuteSize = profile.geometries.standard.minute ?? [20, profile.canvas[1]]
  const secondSize = profile.geometries.standard.second ?? [44, profile.canvas[1]]
  const capSize = profile.geometries.standard.center ?? [20, 20]

  const hourImg = await canvasToImage(hourSize, context => {
    const cx = Math.floor(hourSize[0] / 2)
    context.fillStyle = '#f2f4f0'
    context.fillRect(cx - 3, centerY - 92, 6, 108)
  })
  const minuteImg = await canvasToImage(minuteSize, context => {
    const cx = Math.floor(minuteSize[0] / 2)
    context.fillStyle = '#c8d1d9'
    context.fillRect(cx - 2, centerY - 142, 4, 162)
  })
  const secondImg = await canvasToImage(secondSize, context => {
    const cx = Math.floor(secondSize[0] / 2)
    context.fillStyle = '#ff6b57'
    context.fillRect(cx - 1, centerY - 168, 2, 194)
  })
  const capImg = await canvasToImage(capSize, context => {
    const cx = capSize[0] / 2
    const cy = capSize[1] / 2
    context.beginPath()
    context.arc(cx, cy, 5, 0, Math.PI * 2)
    context.fillStyle = '#161a1f'
    context.fill()
    context.lineWidth = 2
    context.strokeStyle = '#d7dde3'
    context.stroke()
  })

  const makeArtLayer = (id: LayerId, label: string, size: Pair, origin: Pair, image: HTMLImageElement): Layer => ({
    id, label, size, origin, visible: true, transform: defaultTransform({ id, size }),
    libraries: { main: { entries: [{ id: 'blank', name: 'Base en blanco', image }], active: 'blank' } },
  })
  const makeDialLayer = (id: LayerId, label: string): Layer => {
    const dial = dialDefaults(id)!
    if (id === 'letters') dial.text = ''
    return {
      id, label, size: profile.canvas, origin: [0, 0], visible: false, dial,
      transform: defaultTransform({ id, size: profile.canvas }),
      libraries: { main: emptyLibrary },
    }
  }
  const centeredOrigin = (size: Pair): Pair => [
    profile.center[0] - Math.floor(size[0] / 2),
    profile.center[1] - Math.floor(size[1] / 2),
  ]

  return [
    makeArtLayer('background', 'Fondo', profile.canvas, [0, 0], bg),
    makeDialLayer('ticks', 'Marcas'),
    makeDialLayer('numbers', 'Números'),
    makeDialLayer('letters', 'Letras'),
    createDataLayer(profile.canvas),
    {
      id: 'progress',
      label: 'Progreso',
      size: profile.canvas,
      origin: [0, 0],
      visible: false,
      transform: defaultTransform({ id: 'progress', size: profile.canvas }),
      libraries: {},
      progress: { items: [] },
    },
    makeArtLayer('hour', 'Horario', hourSize, centeredOrigin(hourSize), hourImg),
    makeArtLayer('minute', 'Minutero', minuteSize, centeredOrigin(minuteSize), minuteImg),
    makeArtLayer('second', 'Segundero', secondSize, centeredOrigin(secondSize), secondImg),
    makeArtLayer('center', 'Tapa del eje', capSize, centeredOrigin(capSize), capImg),
  ]
}
