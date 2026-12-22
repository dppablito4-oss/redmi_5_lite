import { numberAppearance, numberLabel } from './numbering'
import { expandedEffects } from './effects'
import { activeArt, layerKind, indexCount, isHourIndex, library, markEffects, type ArtEffects, type DialPart,
  type DialShape, type Layer, type MarkShape, type Pair } from './model'

export function packDialFontSize(sizes: Pair[]): number {
  if (!sizes.length) return 25
  const avgH = sizes.reduce((sum, [, h]) => sum + h, 0) / sizes.length
  const maxW = Math.max(...sizes.map(([w]) => w))
  return Math.min(120, Math.max(6, Math.max(Math.round(avgH), Math.ceil(maxW / 1.8))))
}

export function point(angle: number, shape: DialShape, radiusX: number, radiusY: number, inset = 18): Pair {
  const theta = angle * Math.PI / 180
  const x = Math.sin(theta)
  const y = -Math.cos(theta)
  if (shape === 'roundedRect') {
    // Offset of the 3652 screen. Corner centers stay fixed at (±95, ±141).
    const r = 110 - inset
    let distance = Math.min((205 - inset) / Math.abs(x), (251 - inset) / Math.abs(y))
    if (Math.abs(x * distance) > 95 && Math.abs(y * distance) > 141) {
      const q = 95 * Math.abs(x) + 141 * Math.abs(y)
      distance = q + Math.sqrt(Math.max(0, q * q - 95 ** 2 - 141 ** 2 + r * r))
    }
    return [x * distance, y * distance]
  }
  const exponent = shape === 'square' ? 4 : 2
  const ry = shape === 'circle' ? radiusX : radiusY
  const distance = (Math.abs(x / radiusX) ** exponent + Math.abs(y / ry) ** exponent) ** (-1 / exponent)
  return [x * distance, y * distance]
}

function paintPiece(context: CanvasRenderingContext2D, w: number, h: number,
  paint: (target: CanvasRenderingContext2D) => void, effects?: ArtEffects) {
  if (!effects?.strokePx && !effects?.halo) {
    paint(context)
    return
  }
  const glyph = document.createElement('canvas')
  glyph.width = Math.max(1, Math.ceil(w))
  glyph.height = Math.max(1, Math.ceil(h))
  const ink = glyph.getContext('2d')!
  ink.fillStyle = context.fillStyle
  ink.translate(glyph.width / 2, glyph.height / 2)
  paint(ink)
  const { image } = expandedEffects(glyph, effects)
  context.drawImage(image, -image.width / 2, -image.height / 2)
}

function stamp(context: CanvasRenderingContext2D, art: HTMLImageElement, width: number, height: number, effects?: ArtEffects) {
  const ratio = Math.min(width / art.width, height / art.height)
  const w = art.width * ratio
  const h = art.height * ratio
  paintPiece(context, w, h, target => target.drawImage(art, -w / 2, -h / 2, w, h), effects)
}

function drawMark(context: CanvasRenderingContext2D, shape: MarkShape, width: number, length: number) {
  const x = width / 2
  const y = length / 2
  context.beginPath()
  switch (shape) {
    case 'line':
      context.roundRect(-x, -y, width, length, Math.min(x, y))
      break
    case 'circle':
      context.arc(0, 0, Math.min(x, y), 0, 2 * Math.PI)
      break
    case 'triangle':
      context.moveTo(0, -y)
      context.lineTo(x, y)
      context.lineTo(-x, y)
      break
    case 'diamond':
      context.moveTo(0, -y)
      context.lineTo(x, 0)
      context.lineTo(0, y)
      context.lineTo(-x, 0)
      break
    default:
      context.rect(-x, -y, width, length)
  }
  context.fill()
}

export function drawDial(context: CanvasRenderingContext2D, layer: Layer, part?: DialPart) {
  const dial = layer.dial
  if (!dial) return
  context.font = '600 ' + dial.fontSize + 'px ' + JSON.stringify(dial.font) + ', sans-serif'
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.fillStyle = dial.color
  const kind = layerKind(layer.id)
  const labels = kind === 'letters' ? Array.from(dial.text) : []

  if (kind === 'letters' && dial.letters === 'line') {
    const glyphs = labels.map((label, index) => ({
      label, image: activeArt(layer, 'letter-' + index)?.image, effects: library(layer, 'letter-' + index).effects,
    }))
    if (!glyphs.some(glyph => glyph.image)) {
      context.fillText(dial.text, 0, 79, layer.size[0])
      return
    }
    const widths = glyphs.map(({ label, image }) => image ? dial.fontSize : context.measureText(label).width)
    const width = widths.reduce((total, advance) => total + advance, 0)
    context.translate(0, 79)
    context.scale(Math.min(1, layer.size[0] / width), 1)
    let x = -width / 2
    glyphs.forEach(({ label, image, effects }, index) => {
      const advance = widths[index]
      const center = x + advance / 2
      if (image) {
        context.save()
        context.translate(center, 0)
        stamp(context, image, advance, dial.fontSize, effects)
        context.restore()
      } else context.fillText(label, center, 0)
      x += advance
    })
    return
  }

  const count = kind === 'ticks' ? indexCount(dial.indexes) : kind === 'numbers' ? 12 : labels.length
  for (let index = 0; index < count; index++) {
    const markGroup = isHourIndex(index, count) ? 'major' : 'minor'
    if (part?.kind === 'hour' && (kind !== 'numbers' || index !== part.hour)) continue
    if (part?.kind === 'marks' && (kind !== 'ticks' || part.group !== markGroup ||
        (part.index !== undefined && part.index !== index))) continue
    const hour = kind === 'numbers' ? dial.numbering?.hours?.[index] : undefined
    if (kind === 'numbers' && (dial.numbering?.mode === 'none' || hour?.mode === 'hidden' ||
        (dial.marks === 'quarters' && index % 3 !== 0 && !hour?.mode))) continue
    const indexes = kind === 'ticks' ? dial.indexes : undefined
    const mark = indexes?.items?.[index]
    const major = markGroup === 'major'
    if (kind === 'ticks' && (mark?.hidden ||
        (indexes?.show === 'hours' && !major) || (indexes?.show === 'minutes' && major))) continue
    const angle = dial.angle + (mark?.angle ?? dial.angles[index] ?? index * 360 / count)
    const [x, y] = point(angle, dial.shape, dial.radiusX, dial.radiusY, dial.insetPx)
    context.save()
    context.translate(x, y)
    if (kind === 'ticks') {
      const group = indexes?.groups?.[markGroup]
      const width = mark?.width ?? (major ? dial.majorWidth : dial.markWidth)
      const length = mark?.length ?? (major ? dial.majorLength : dial.markLength)
      const art = activeArt(layer, 'mark-' + index)?.image ?? activeArt(layer, markGroup)?.image
      context.translate(mark?.x ?? 0, mark?.y ?? 0)
      context.rotate((angle + (mark?.rotation ?? group?.rotation ?? indexes?.rotation ?? 0)) * Math.PI / 180)
      context.globalAlpha *= (mark?.opacity ?? group?.opacity ?? indexes?.opacity ?? 100) / 100
      context.fillStyle = mark?.color ?? (major ? dial.majorColor : dial.color)
      const effects = markEffects(indexes, markGroup, index)
      if (art) stamp(context, art, width, length, effects)
      else paintPiece(context, width, length,
        target => drawMark(target, mark?.shape ?? group?.shape ?? indexes?.shape ?? 'rectangle', width, length), effects)
    } else if (kind === 'numbers') {
      const style = numberAppearance(dial, hour)
      const art = hour?.mode === 'text' ? undefined : activeArt(layer, 'hour-' + index)?.image
      context.translate(hour?.x ?? 0, hour?.y ?? 0)
      context.rotate(style.rotation * Math.PI / 180)
      context.globalAlpha *= style.opacity / 100
      if (style.shadow) {
        context.shadowBlur = style.shadow
        context.shadowColor = style.shadowColor
        context.shadowOffsetY = 1
      }
      if (art) {
        const size = Number.isFinite(style.fontSize) ? Math.min(120, Math.max(6, style.fontSize)) : 25
        stamp(context, art, size * 1.8, size, { strokePx: style.outline, effectColor: style.outlineColor })
      }
      else if (hour?.mode !== 'image') {
        const label = hour?.text ?? numberLabel(index, dial.numbering?.mode)
        context.font = style.weight + ' ' + style.fontSize + 'px ' + JSON.stringify(style.font) + ', sans-serif'
        context.letterSpacing = style.spacing + 'px'
        context.fillStyle = style.color
        if (style.outline) {
          context.lineWidth = style.outline * 2
          context.lineJoin = 'round'
          context.strokeStyle = style.outlineColor
          context.strokeText(label, 0, 0)
          context.shadowBlur = 0
          context.shadowColor = 'transparent'
        }
        context.fillText(label, 0, 0)
      }
    } else {
      const art = activeArt(layer, 'letter-' + index)?.image
      if (art) stamp(context, art, dial.fontSize * 1.4, dial.fontSize, library(layer, 'letter-' + index).effects)
      else context.fillText(labels[index], 0, 0)
    }
    context.restore()
  }
}
