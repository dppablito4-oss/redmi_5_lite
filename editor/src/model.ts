export type Pair = [number, number]
export type LayerId = 'background' | 'numbers' | 'letters' | 'hour' | 'minute' | 'second' | 'center'
export type Fit = 'contain' | 'cover' | 'stretch'

export interface LayerDefinition {
  id: LayerId
  label: string
  size: Pair
  origin: Pair
  png: string
}

export interface Profile {
  canvas: Pair
  center: Pair
  maxUpload: number
  layers: LayerDefinition[]
}

export interface Transform {
  x: number
  y: number
  width: number
  height: number
  fit: Fit
  contrast: number
  saturation: number
}

export interface Layer extends Omit<LayerDefinition, 'png'> {
  source: HTMLImageElement
  sourceName: string
  visible: boolean
  transform: Transform
}

export const initialTime = '10:08:35'
export const isHand = (id: LayerId) => id === 'hour' || id === 'minute' || id === 'second'

export function fitSize(size: Pair, image: HTMLImageElement, fit: Fit): Pair {
  if (fit === 'stretch') return size
  const ratio = (fit === 'cover' ? Math.max : Math.min)(size[0] / image.width, size[1] / image.height)
  return [Math.max(1, Math.round(image.width * ratio)), Math.max(1, Math.round(image.height * ratio))]
}

export function defaultTransform(layer: Pick<Layer, 'id' | 'size'>, source: HTMLImageElement): Transform {
  const fit = layer.id === 'background' ? 'cover' : 'contain'
  const [width, height] = fitSize(layer.size, source, fit)
  return { x: 0, y: 0, width, height, fit, saturation: 100, contrast: 100 }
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

export function loadLayer(definition: LayerDefinition): Promise<Layer> {
  const { png, ...layer } = definition
  return decodeImage(`data:image/png;base64,${png}`).then(source => ({
    ...layer, source, sourceName: 'Arte de muestra', visible: true, transform: defaultTransform(layer, source),
  }))
}

export async function checkedResponse(response: Response): Promise<Response> {
  if (response.ok) return response
  const body = await response.json().catch(() => ({}))
  throw new Error(body.error ?? `La operación falló (HTTP ${response.status}).`)
}

export const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
export const formatSize = ([width, height]: Pair) => `${width} × ${height} px`
