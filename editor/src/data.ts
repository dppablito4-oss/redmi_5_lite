import { layout } from './modules'
import type { ComplicationsSpec, Layer, Pair } from './model'

const panelsCache = new WeakMap<Layer, HTMLCanvasElement>()
const valuesCache = new WeakMap<Layer, HTMLCanvasElement>()
const previewCache = new WeakMap<Layer, HTMLCanvasElement>()

function roundedRect(context: CanvasRenderingContext2D, left: number, top: number, right: number, bottom: number, radius: number) {
  const width = right - left
  const height = bottom - top
  const r = Math.min(radius, width / 2, height / 2)
  context.beginPath()
  context.moveTo(left + r, top)
  context.arcTo(right, top, right, bottom, r)
  context.arcTo(right, bottom, left, bottom, r)
  context.arcTo(left, bottom, left, top, r)
  context.arcTo(left, top, right, top, r)
  context.closePath()
}

function renderGlyphCanvas([width, height]: Pair, text: string, fontSize: number, font: string, color: string): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d', { willReadFrequently: true })!
  context.clearRect(0, 0, width, height)
  context.font = '600 ' + fontSize + 'px ' + JSON.stringify(font) + ', sans-serif'
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.fillStyle = color
  context.fillText(text, width / 2, height / 2 + 1, Math.max(1, width - 2))

  // Ensure validate_assets sees exact alpha extrema (0, 255) for any font size or typeface.
  const img = context.getImageData(0, 0, width, height)
  const data = img.data
  let maxAlpha = 0
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] > maxAlpha) maxAlpha = data[i]
  }
  if (maxAlpha > 0 && maxAlpha < 255) {
    const scale = 255 / maxAlpha
    for (let i = 3; i < data.length; i += 4) {
      data[i] = data[i] === 0 ? 0 : Math.min(255, Math.round(data[i] * scale))
    }
    context.putImageData(img, 0, 0)
  }
  return canvas
}

export function renderDataPanelsCanvas(layer: Layer, spec: ComplicationsSpec): HTMLCanvasElement {
  const cached = panelsCache.get(layer)
  if (cached) return cached
  const canvas = document.createElement('canvas')
  canvas.width = layer.size[0]
  canvas.height = layer.size[1]
  const data = layer.data
  if (data) {
    const context = canvas.getContext('2d')!
    const { panels, labels } = layout(data, spec)
    if (data.showPanels) {
      for (const [left, top, right, bottom] of panels) {
        if (data.bevel) {
          const path = [[left + 9, top], [right - 9, top], [right + 3, top + 12], [right + 3, bottom - 12],
            [right - 9, bottom], [left + 9, bottom], [left - 3, bottom - 12], [left - 3, top + 12]]
          context.beginPath()
          for (const [x, y] of path) context.lineTo(x, y)
          context.closePath()
          context.strokeStyle = '#09090b'
          context.lineWidth = 6
          context.stroke()
          const rim = context.createLinearGradient(left, top, right, bottom)
          for (const [i, color] of [data.panelBorder, '#ffefc8', data.panelBorder, '#633b21',
            data.panelBorder, '#ffefc8', data.panelBorder].entries()) rim.addColorStop(i / 6, color)
          context.strokeStyle = rim
          context.lineWidth = 3.5
        } else {
          roundedRect(context, left, top, right, bottom, 8)
          context.strokeStyle = data.panelBorder
          context.lineWidth = 1
        }
        context.fillStyle = data.panelFill
        context.fill()
        context.stroke()
      }
    }
    context.font = '600 13px ' + JSON.stringify(data.font) + ', sans-serif'
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    context.fillStyle = data.labelColor
    for (const label of labels) {
      context.fillText(label.text, label.x, label.y)
    }
  }
  panelsCache.set(layer, canvas)
  return canvas
}

export function renderDataValuesCanvas(layer: Layer, spec: ComplicationsSpec): HTMLCanvasElement {
  const cached = valuesCache.get(layer)
  if (cached) return cached
  const canvas = document.createElement('canvas')
  canvas.width = layer.size[0]
  canvas.height = layer.size[1]
  const data = layer.data
  if (data) {
    const context = canvas.getContext('2d')!
    const [digitW] = spec.digitSize
    const digitCanvases = Array.from({ length: 10 }, (_, digit) =>
      renderGlyphCanvas(spec.digitSize, String(digit), 18, data.font, data.valueColor),
    )
    const { numbers, weekdayPosition } = layout(data, spec)
    for (const number of numbers) {
      const [x, y] = number.position
      const left = x + Math.floor((number.count - number.preview.length) * digitW / 2)
      for (let index = 0; index < number.preview.length; index++) {
        const digit = Number(number.preview[index])
        context.drawImage(digitCanvases[digit], left + index * digitW, y)
      }
    }
    if (weekdayPosition) {
      const weekday = renderGlyphCanvas(spec.weekdaySize, spec.weekdayPreview, 13, data.font, data.valueColor)
      context.drawImage(weekday, ...weekdayPosition)
    }
  }
  valuesCache.set(layer, canvas)
  return canvas
}

export function dataPreviewSprite(layer: Layer, spec: ComplicationsSpec): HTMLCanvasElement {
  const cached = previewCache.get(layer)
  if (cached) return cached
  const canvas = document.createElement('canvas')
  canvas.width = layer.size[0]
  canvas.height = layer.size[1]
  const context = canvas.getContext('2d')!
  context.drawImage(renderDataPanelsCanvas(layer, spec), 0, 0)
  context.drawImage(renderDataValuesCanvas(layer, spec), 0, 0)
  previewCache.set(layer, canvas)
  return canvas
}

export function renderComplicationGlyphs(layer: Layer, spec: ComplicationsSpec): Record<string, string> {
  const data = layer.data
  if (!data) return {}
  const glyphs: Record<string, string> = {}
  for (let digit = 0; digit < 10; digit++) {
    const canvas = renderGlyphCanvas(spec.digitSize, String(digit), 18, data.font, data.valueColor)
    glyphs['data-' + digit + '.png'] = canvas.toDataURL('image/png').split(',')[1]
  }
  if (!layout(data, spec).weekdayPosition) return glyphs
  for (let index = 0; index < spec.weekdays.length; index++) {
    const canvas = renderGlyphCanvas(spec.weekdaySize, spec.weekdays[index], 13, data.font, data.valueColor)
    glyphs['weekday-' + index + '.png'] = canvas.toDataURL('image/png').split(',')[1]
  }
  return glyphs
}
