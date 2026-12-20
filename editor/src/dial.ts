import { activeArt, type DialShape, type Layer, type Pair } from './model'

function point(angle: number, shape: DialShape, radiusX: number, radiusY: number): Pair {
  const theta = angle * Math.PI / 180
  const x = Math.sin(theta)
  const y = -Math.cos(theta)
  const exponent = shape === 'square' ? 4 : 2
  const ry = shape === 'circle' ? radiusX : radiusY
  const distance = (Math.abs(x / radiusX) ** exponent + Math.abs(y / ry) ** exponent) ** (-1 / exponent)
  return [x * distance, y * distance]
}

function stamp(context: CanvasRenderingContext2D, art: HTMLImageElement, width: number, height: number) {
  const ratio = Math.min(width / art.width, height / art.height)
  const w = art.width * ratio
  const h = art.height * ratio
  context.drawImage(art, -w / 2, -h / 2, w, h)
}

export function drawDial(context: CanvasRenderingContext2D, layer: Layer) {
  const dial = layer.dial
  if (!dial) return
  context.font = '600 ' + dial.fontSize + 'px "' + dial.font + '", sans-serif'
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.fillStyle = dial.color
  const labels = layer.id === 'letters' ? Array.from(dial.text) : []

  if (layer.id === 'letters' && dial.letters === 'line') {
    const glyphs = labels.map((label, index) => ({
      label, image: activeArt(layer, 'letter-' + index)?.image,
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
    glyphs.forEach(({ label, image }, index) => {
      const advance = widths[index]
      const center = x + advance / 2
      if (image) {
        context.save()
        context.translate(center, 0)
        stamp(context, image, advance, dial.fontSize)
        context.restore()
      } else context.fillText(label, center, 0)
      x += advance
    })
    return
  }

  const count = layer.id === 'ticks' ? 60 : layer.id === 'numbers' ? 12 : labels.length
  for (let index = 0; index < count; index++) {
    if (layer.id === 'numbers' && dial.marks === 'quarters' && index % 3 !== 0) continue
    const angle = dial.angle + (dial.angles[index] ?? index * 360 / count)
    const [x, y] = point(angle, dial.shape, dial.radiusX, dial.radiusY)
    context.save()
    context.translate(x, y)
    if (layer.id === 'ticks') {
      const major = index % 5 === 0
      const width = major ? dial.majorWidth : dial.markWidth
      const length = major ? dial.majorLength : dial.markLength
      const art = activeArt(layer, major ? 'major' : 'minor')?.image
      context.rotate(angle * Math.PI / 180)
      context.fillStyle = major ? dial.majorColor : dial.color
      if (art) stamp(context, art, width, length)
      else context.fillRect(-width / 2, -length / 2, width, length)
    } else if (layer.id === 'numbers') {
      const art = activeArt(layer, 'hour-' + index)?.image
      if (art) stamp(context, art, dial.fontSize * 1.8, dial.fontSize)
      else context.fillText(String(index || 12), 0, 0)
    } else {
      const art = activeArt(layer, 'letter-' + index)?.image
      if (art) stamp(context, art, dial.fontSize * 1.4, dial.fontSize)
      else context.fillText(labels[index], 0, 0)
    }
    context.restore()
  }
}
