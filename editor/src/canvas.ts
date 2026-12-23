import { renderDataPanelsCanvas, renderDataValuesCanvas } from './data'
import { layout } from './modules'
import { renderProgressTracksCanvas, renderProgressValuesCanvas } from './progress'
import { addEffects, inkBounds } from './effects'
import { drawDial } from './dial'
import { colonWidth, drawDigital } from './digital'
import { activeArt, handAngle, initialTime, isData, isHand, isProgress, isWidget, type DialPart, type Layer, type LayerPart,
  type Pair, type Profile, type Rect } from './model'

const guideAccent = '#f2bc6b'
export type EditTool = 'move' | 'crop' | 'stretch'
const sprites = new WeakMap<Layer, HTMLCanvasElement>()
const partSprites = new WeakMap<Layer, { part: DialPart; mask: HTMLCanvasElement }>()
const selectionBounds = new WeakMap<HTMLCanvasElement, Rect | null>()

export function rotatePoint([x, y]: Pair, angle: number): Pair {
  const radians = angle * Math.PI / 180
  return [x * Math.cos(radians) - y * Math.sin(radians), y * Math.cos(radians) + x * Math.sin(radians)]
}

function artCenter(layer: Layer): Pair {
  return [
    Math.floor(layer.size[0] / 2) + layer.transform.x,
    Math.floor(layer.size[1] / 2) + layer.transform.y,
  ]
}

function cropRect(layer: Layer, cropped: boolean): Rect {
  const { width, height, crop } = layer.transform
  const [left, top, right, bottom] = cropped ? crop : [0, 0, 0, 0]
  return [
    width * (left / 100 - .5), height * (top / 100 - .5),
    width * (1 - (left + right) / 100), height * (1 - (top + bottom) / 100),
  ]
}

function drawImage(context: CanvasRenderingContext2D, layer: Layer, image: HTMLImageElement, cropped: boolean) {
  if (cropped) {
    context.beginPath()
    context.rect(...cropRect(layer, true))
    context.clip()
  }
  context.scale(layer.transform.flipX ? -1 : 1, layer.transform.flipY ? -1 : 1)
  context.drawImage(image, ...cropRect(layer, false))
}

function withArt(context: CanvasRenderingContext2D, layer: Layer) {
  context.translate(...artCenter(layer))
  context.rotate(layer.transform.rotation * Math.PI / 180)
}

export function sprite(layer: Layer): HTMLCanvasElement {
  const cached = sprites.get(layer)
  if (cached) return cached
  const image = paintSprite(layer)
  sprites.set(layer, image)
  return image
}

function paintSprite(layer: Layer, part?: DialPart): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = layer.size[0]
  canvas.height = layer.size[1]
  const context = canvas.getContext('2d', { willReadFrequently: true })!
  if (layer.digital) {
    drawDigital(context, layer.digital, initialTime, layer.transform)
    return canvas
  }
  const { contrast, saturation, width, height } = layer.transform
  const opacity = layer.transform.opacity ?? 100
  const hasEffects = Boolean(layer.transform.strokePx || layer.transform.halo)
  context.globalAlpha = hasEffects ? 1 : opacity / 100
  context.imageSmoothingQuality = 'high'
  context.filter = 'contrast(' + contrast + '%) saturate(' + saturation + '%) brightness(' + (layer.transform.brightness ?? 100) + '%)'
  withArt(context, layer)
  const art = activeArt(layer)
  if (art) drawImage(context, layer, art.image, true)
  else if (layer.dial) {
    context.scale((layer.transform.flipX ? -1 : 1) * width / layer.size[0], (layer.transform.flipY ? -1 : 1) * height / layer.size[1])
    drawDial(context, layer, part)
  }
  if (layer.transform.tint) {
    context.resetTransform()
    context.filter = 'none'
    context.globalAlpha = 1
    context.globalCompositeOperation = 'source-in'
    context.fillStyle = layer.transform.tint
    context.fillRect(0, 0, canvas.width, canvas.height)
  }
  const result = addEffects(canvas, layer.transform)
  if (hasEffects && opacity < 100) {
    const out = result.getContext('2d')!
    out.globalCompositeOperation = 'destination-in'
    out.fillStyle = `rgba(0, 0, 0, ${opacity / 100})`
    out.fillRect(0, 0, result.width, result.height)
    out.globalCompositeOperation = 'source-over'
  }
  return result
}

function selectionMask(layer: Layer, part?: DialPart): HTMLCanvasElement | undefined {
  if (!part) return sprite(layer)
  if (!layer.dial || activeArt(layer)) return undefined
  const cached = partSprites.get(layer)
  if (cached?.part === part) return cached.mask
  const mask = paintSprite(layer, part)
  partSprites.set(layer, { part, mask })
  return mask
}

function spriteBounds(mask: HTMLCanvasElement): Rect | null {
  const cached = selectionBounds.get(mask)
  if (cached !== undefined) return cached
  const bounds = inkBounds(mask) ?? null
  selectionBounds.set(mask, bounds)
  return bounds
}

function drawHaloFrame(context: CanvasRenderingContext2D, rect: Rect, unit: number, dpr: number) {
  const [x, y, right, bottom] = rect
  const margin = 2 * unit
  context.save()
  context.beginPath()
  context.roundRect(x - margin, y - margin, right - x + 2 * margin, bottom - y + 2 * margin, 4 * unit)
  context.lineWidth = 4 * unit
  context.strokeStyle = '#f2bc6b48'
  context.shadowColor = guideAccent
  context.shadowBlur = 9 * dpr
  context.stroke()
  context.shadowColor = 'transparent'
  context.lineWidth = 1.4 * unit
  context.strokeStyle = guideAccent
  context.stroke()
  context.restore()
}

function placeLayer(context: CanvasRenderingContext2D, layer: Layer, time: string, [x, y]: Pair) {
  context.translate(x, y)
  context.rotate(handAngle(layer.id, time) * Math.PI / 180)
  context.translate(layer.origin[0] - x, layer.origin[1] - y)
}

function toLayer(point: Pair, center: Pair, layer: Layer, time: string): Pair {
  const [x, y] = rotatePoint([point[0] - center[0], point[1] - center[1]], -handAngle(layer.id, time))
  return [x + center[0] - layer.origin[0], y + center[1] - layer.origin[1]]
}

export function toArt(point: Pair, center: Pair, layer: Layer, time: string): Pair {
  const [x, y] = toLayer(point, center, layer, time)
  const [cx, cy] = artCenter(layer)
  return rotatePoint([x - cx, y - cy], -layer.transform.rotation)
}

export function handlePoints(layer: Layer, tool: EditTool, unit: number): Pair[] {
  const [x, y, w, h] = cropRect(layer, true)
  const corners: Pair[] = [[x, y], [x + w, y], [x + w, y + h], [x, y + h],
    [x + w / 2, y], [x + w, y + h / 2], [x + w / 2, y + h], [x, y + h / 2]]
  return tool === 'move' ? [...corners, [x + w / 2, y - 25 * unit] as Pair] : corners
}

function ghost(context: CanvasRenderingContext2D, layer: Layer, image: HTMLImageElement, showCropGhost: boolean) {
  const { x, y, width, height } = layer.transform
  const extent = Math.max(...layer.size, width, height) + Math.abs(x) + Math.abs(y)
  // The rendered pixels stay at full opacity. Only the parts excluded by the frame or crop are ghosted.
  context.save()
  context.beginPath()
  context.rect(-extent, -extent, 2 * extent, 2 * extent)
  context.rect(0, 0, ...layer.size)
  context.clip('evenodd')
  withArt(context, layer)
  context.globalAlpha = .35
  drawImage(context, layer, image, !showCropGhost)
  context.restore()

  if (!showCropGhost) return
  context.save()
  context.beginPath()
  context.rect(0, 0, ...layer.size)
  context.clip()
  withArt(context, layer)
  context.beginPath()
  context.rect(...cropRect(layer, false))
  context.rect(...cropRect(layer, true))
  context.clip('evenodd')
  context.globalAlpha = .35
  drawImage(context, layer, image, false)
  context.restore()
}

function guides(context: CanvasRenderingContext2D, layer: Layer, center: Pair, at: string, tool: EditTool, unit: number) {
  const image = activeArt(layer)?.image
  context.save()
  placeLayer(context, layer, at, center)
  if (image) ghost(context, layer, image, tool === 'crop')
  context.strokeStyle = '#E8BA827A'
  context.lineWidth = unit
  context.setLineDash([4 * unit, 4 * unit])
  context.strokeRect(0, 0, ...layer.size)
  withArt(context, layer)
  const [x, y, w, h] = cropRect(layer, true)
  context.setLineDash([])
  context.strokeStyle = guideAccent
  if (tool === 'crop') context.strokeRect(x, y, w, h)
  const points = handlePoints(layer, tool, unit)
  if (tool === 'move') {
    context.beginPath()
    context.moveTo(x + w / 2, y)
    context.lineTo(...points[8])
    context.stroke()
  }
  context.fillStyle = '#15171c'
  context.lineWidth = 2 * unit
  points.forEach(([px, py], index) => {
    context.beginPath()
    if (index === 8) context.arc(px, py, 5.5 * unit, 0, Math.PI * 2)
    else context.roundRect(px - 4 * unit, py - 4 * unit, 8 * unit, 8 * unit, unit)
    context.fill()
    context.stroke()
  })
  context.restore()
}

export function drawComposition(
  context: CanvasRenderingContext2D, profile: Profile, layers: Layer[], at: string,
  samplePercent?: number,
) {
  const [width, height] = profile.canvas
  context.fillStyle = '#000'
  context.fillRect(0, 0, width, height)
  const drawLayer = (layer: Layer) => {
    if (!layer.visible || isData(layer.id) || isProgress(layer.id)) return
    if (layer.digital) {
      drawDigital(context, layer.digital, at, layer.transform)
      return
    }
    context.save()
    placeLayer(context, layer, at, profile.center)
    context.drawImage(sprite(layer), 0, 0)
    context.restore()
  }
  const dataLayer = layers.find(layer => isData(layer.id))
  const progressLayer = layers.find(layer => isProgress(layer.id))
  for (const layer of layers) {
    if (!isHand(layer.id) && layer.id !== 'center' && !isWidget(layer.id)) drawLayer(layer)
  }
  if (dataLayer?.visible) {
    context.drawImage(renderDataPanelsCanvas(dataLayer, profile.complications), 0, 0)
  }
  if (progressLayer?.visible && progressLayer.progress?.items.length) {
    context.drawImage(renderProgressTracksCanvas(progressLayer), 0, 0)
  }
  const clock = layers.find(layer => layer.digital)
  if (clock) drawLayer(clock)
  if (dataLayer?.visible) {
    context.drawImage(renderDataValuesCanvas(dataLayer, profile.complications, 'below'), 0, 0)
  }
  if (progressLayer?.visible && progressLayer.progress?.items.length) {
    context.drawImage(renderProgressValuesCanvas(progressLayer, profile, 'below', samplePercent), 0, 0)
  }
  for (const layer of layers) {
    if (isHand(layer.id)) drawLayer(layer)
  }
  if (dataLayer?.visible) {
    context.drawImage(renderDataValuesCanvas(dataLayer, profile.complications, 'above'), 0, 0)
  }
  if (progressLayer?.visible && progressLayer.progress?.items.length) {
    context.drawImage(renderProgressValuesCanvas(progressLayer, profile, 'above', samplePercent), 0, 0)
  }
  for (const layer of layers) {
    if (layer.id === 'center') drawLayer(layer)
  }
}

let measureCanvas: HTMLCanvasElement | undefined

export function measurePureBlack(profile: Profile, layers: Layer[], at: string): number {
  const [width, height] = profile.canvas
  if (!measureCanvas || measureCanvas.width !== width || measureCanvas.height !== height) {
    measureCanvas = document.createElement('canvas')
    measureCanvas.width = width
    measureCanvas.height = height
  }
  const context = measureCanvas.getContext('2d', { willReadFrequently: true })!
  drawComposition(context, profile, layers, at)
  const pixels = context.getImageData(0, 0, width, height).data
  let pureBlack = 0
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i] === 0 && pixels[i + 1] === 0 && pixels[i + 2] === 0) pureBlack++
  }
  return (pureBlack / (width * height)) * 100
}

export function render(
  canvas: HTMLCanvasElement, profile: Profile, layers: Layer[], at: string, selected: Layer | undefined,
  tool: EditTool, origin: Pair, zoom: number, frame = false, dpr = 1, part?: LayerPart,
  samplePercent?: number,
) {
  const context = canvas.getContext('2d')!
  const [width, height] = profile.canvas
  const ratio = zoom / 100
  const unit = 100 / zoom
  context.setTransform(1, 0, 0, 1, 0, 0)
  context.clearRect(0, 0, canvas.width, canvas.height)
  context.save()
  context.setTransform(dpr, 0, 0, dpr, 0, 0)
  context.translate(origin[0], origin[1])
  context.scale(ratio, ratio)
  context.save()
  context.beginPath()
  context.roundRect(0, 0, width, height, frame ? 110 : 0)
  context.clip()
  drawComposition(context, profile, layers, at, samplePercent)
  context.restore()
  if (selected?.visible) {
    if (selected.digital) {
      const { x, y, width, height } = selected.digital
      drawHaloFrame(context, [x, y, x + 4 * width + colonWidth, y + height], unit, dpr)
    } else if (selected.data) {
      for (const { item, panel } of layout(selected.data, profile.complications).entries) {
        if (part?.kind === 'module' && item.id !== part.id) continue
        drawHaloFrame(context, panel, unit, dpr)
      }
    } else if (selected.progress) {
      for (const item of selected.progress.items) {
        if (part?.kind === 'progress' && item.id !== part.id) continue
        drawHaloFrame(context, [item.x, item.y, item.x + item.width, item.y + item.height], unit, dpr)
      }
    } else {
      const mask = selectionMask(selected, part?.kind === 'module' || part?.kind === 'progress' ? undefined : part)
      const bounds = mask ? spriteBounds(mask) : null
      if (bounds) {
        context.save()
        placeLayer(context, selected, at, profile.center)
        drawHaloFrame(context, bounds, unit, dpr)
        context.restore()
      }
      if (!part && !selected.locked) guides(context, selected, profile.center, at, tool, unit)
    }
  }
  if (selected?.visible && !selected.locked && (isHand(selected.id) || selected.id === 'center') && !layers.some(layer => layer.digital)) {
    const [x, y] = profile.center
    context.strokeStyle = guideAccent
    context.lineWidth = unit
    context.beginPath()
    context.moveTo(x - 8 * unit, y)
    context.lineTo(x + 8 * unit, y)
    context.moveTo(x, y - 8 * unit)
    context.lineTo(x, y + 8 * unit)
    context.stroke()
  }
  context.restore()
}

export function hitLayer(point: Pair, center: Pair, layers: Layer[], at: string, current: Layer | undefined) {
  const clock = layers.find(layer => layer.digital && layer.visible && !layer.locked)
  const style = clock?.digital
  if (style && point[0] >= style.x && point[0] < style.x + 4 * style.width + colonWidth &&
      point[1] >= style.y && point[1] < style.y + style.height) return clock
  if (current?.visible && !current.locked && !isWidget(current.id)) {
    const [x, y] = toArt(point, center, current, at)
    const [left, top, w, h] = cropRect(current, true)
    if (x >= left && y >= top && x < left + w && y < top + h) return current
  }
  return [...layers].reverse().find(layer => {
    if (layer.locked || !layer.visible || isWidget(layer.id)) return false
    const [x, y] = toLayer(point, center, layer, at)
    if (x < 0 || y < 0 || x >= layer.size[0] || y >= layer.size[1]) return false
    return sprite(layer).getContext('2d')!.getImageData(Math.floor(x), Math.floor(y), 1, 1).data[3] > 16
  })
}
