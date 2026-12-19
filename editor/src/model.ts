export type Pair = [number, number]
export type Rect = [number, number, number, number]
export type LayerId = 'background' | 'ticks' | 'numbers' | 'letters' | 'data' | 'hour' | 'minute' | 'second' | 'center'
export type Fit = 'contain' | 'cover' | 'stretch'
export type Geometry = 'standard' | 'wide'
export type DialShape = 'circle' | 'ellipse' | 'square'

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
}

export interface ComplicationsSpec {
  digitSize: Pair
  weekdaySize: Pair
  weekdayPosition: Pair
  weekdayPreview: string
  weekdays: string[]
  panels: Rect[]
  labels: { text: string; x: number; y: number }[]
  numbers: ComplicationNumberSpec[]
}

export interface DataStyle {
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
  compiler: { available: boolean; reason?: string }
  geometries: Record<Geometry, Partial<Record<LayerId, Pair>>>
  complications: ComplicationsSpec
  layers: LayerDefinition[]
}

export interface Transform {
  x: number
  y: number
  width: number
  height: number
  rotation: number
  crop: Rect
  contrast: number
  saturation: number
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
}

export interface DialStyle {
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
  font: string
  fontSize: number
  text: string
  letters: 'line' | 'ring'
}

export interface Layer extends Omit<LayerDefinition, 'png'> {
  visible: boolean
  transform: Transform
  libraries: Record<string, Library>
  dial?: DialStyle
  data?: DataStyle
}

export const initialTime = '10:08:35'
export const referenceTimes = ['00:00:00', '03:15:30', '06:30:45', initialTime]
export const isHand = (id: LayerId) => id === 'hour' || id === 'minute' || id === 'second'
export const isData = (id: LayerId) => id === 'data'
export const customSize = (id: LayerId) => isHand(id) || id === 'center'
export interface FontOption {
  family: string
  label: string
  data?: string
}

export const fonts: FontOption[] = [
  { family: 'Geist Variable', label: 'Geist' },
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
