import { handAngle, type Layer, type Pair, type Profile } from './model'

const sprites = new WeakMap<Layer, HTMLCanvasElement>()

export function sprite(layer: Layer): HTMLCanvasElement {
  const cached = sprites.get(layer)
  if (cached) return cached
  const canvas = document.createElement('canvas')
  const [width, height] = layer.size
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d', { willReadFrequently: true })!
  const style = layer.transform
  context.imageSmoothingQuality = 'high'
  context.filter = `contrast(${style.contrast}%) saturate(${style.saturation}%)`
  context.drawImage(
    layer.source, Math.round((width - style.width) / 2) + style.x,
    Math.round((height - style.height) / 2) + style.y, style.width, style.height,
  )
  sprites.set(layer, canvas)
  return canvas
}

export function rotatePoint([x, y]: Pair, angle: number): Pair {
  const radians = angle * Math.PI / 180
  return [x * Math.cos(radians) - y * Math.sin(radians), y * Math.cos(radians) + x * Math.sin(radians)]
}

function layerTransform(context: CanvasRenderingContext2D, layer: Layer, time: string, [x, y]: Pair) {
  context.translate(x, y)
  context.rotate(handAngle(layer.id, time) * Math.PI / 180)
  context.translate(layer.origin[0] - x, layer.origin[1] - y)
}

export function render(
  canvas: HTMLCanvasElement, profile: Profile, layers: Layer[], time: string, selection: Layer | undefined,
) {
  const context = canvas.getContext('2d')!
  context.clearRect(0, 0, ...profile.canvas)
  for (const layer of layers) {
    if (!layer.visible) continue
    context.save()
    layerTransform(context, layer, time, profile.center)
    context.drawImage(sprite(layer), 0, 0)
    context.restore()
  }
  if (!selection?.visible) return
  const [width, height] = selection.size
  const [x, y] = profile.center
  context.save()
  layerTransform(context, selection, time, profile.center)
  context.strokeStyle = 'rgba(190, 173, 255, 0.8)'
  context.lineWidth = 1
  context.setLineDash([4, 5])
  context.strokeRect(1, 1, width - 2, height - 2)
  context.restore()
  context.strokeStyle = '#c6b6ff'
  context.lineWidth = 1
  context.beginPath()
  context.moveTo(x - 8, y)
  context.lineTo(x + 8, y)
  context.moveTo(x, y - 8)
  context.lineTo(x, y + 8)
  context.stroke()
}

export function hitLayer(point: Pair, center: Pair, layers: Layer[], time: string): Layer | undefined {
  return [...layers].reverse().find(layer => {
    if (!layer.visible) return false
    const [x, y] = rotatePoint([point[0] - center[0], point[1] - center[1]], -handAngle(layer.id, time))
    const column = Math.floor(x + center[0] - layer.origin[0])
    const row = Math.floor(y + center[1] - layer.origin[1])
    if (column < 0 || row < 0 || column >= layer.size[0] || row >= layer.size[1]) return false
    return sprite(layer).getContext('2d')!.getImageData(column, row, 1, 1).data[3] > 16
  })
}
