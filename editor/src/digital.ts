import { decodeImage, defaultTransform, createDataLayer, type ArtEffects, type Layer, type Pair, type Profile } from './model'
import { createProgressLayer } from './progress'
import { expandedEffects, inkBounds } from './effects'

export const colonWidth = 24
export interface DigitalStyle {
  x: number
  y: number
  width: number
  height: number
  hours: string
  minutes: string
  separator: string
  typeface?: 'sport' | 'straight' | 'segments'
}

export function validDigital(value: unknown, [width, height]: Pair): value is DigitalStyle {
  if (typeof value !== 'object' || value === null) return false
  const style = value as DigitalStyle
  if (style.typeface !== undefined && !['sport', 'straight', 'segments'].includes(style.typeface)) return false
  return [style.x, style.y, style.width, style.height].every(Number.isInteger) &&
    style.x >= 0 && style.y >= 0 && style.width >= 24 && style.width <= 64 &&
    style.height >= 40 && style.height <= 132 && style.x + 4 * style.width + colonWidth <= width &&
    style.y + style.height <= height && [style.hours, style.minutes, style.separator].every(
      color => typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color))
}

export function digitalLayer(canvas: Pair): Layer {
  return {
    id: 'digital', label: 'Hora digital', size: canvas, origin: [0, 0], visible: true,
    transform: defaultTransform({ id: 'digital', size: canvas }), libraries: {},
    digital: { x: 65, y: 190, width: 64, height: 110, hours: '#e5faff', minutes: '#ffcb56', separator: '#ffe391' },
  }
}

function createCanvas(width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

const glyphCache = new WeakMap<DigitalStyle, Record<string, HTMLCanvasElement>>()
const styledGlyphCache = new WeakMap<DigitalStyle, { key: string; glyphs: Record<string, HTMLCanvasElement> }>()

// Clockwise from the top, then the horizontal bar across the middle.
const segments = ['abcdef', 'bc', 'abdeg', 'abcdg', 'bcfg', 'acdfg', 'acdefg', 'abc', 'abcdefg', 'abcdfg']

function drawSegments(ctx: CanvasRenderingContext2D, digit: number) {
  ctx.scale(ctx.canvas.width / 64, ctx.canvas.height / 110)
  for (const [i, [x, y, angle, length]] of [
    [32, 16, 0, 38], [54, 35.5, 90, 33], [54, 74.5, 90, 33], [32, 94, 0, 38],
    [10, 74.5, 90, 33], [10, 35.5, 90, 33], [32, 55, 0, 38],
  ].entries()) {
    if (!segments[digit].includes('abcdefg'[i])) continue
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(angle * Math.PI / 180)
    const half = length / 2
    ctx.beginPath()
    for (const [px, py] of [[-half, 0], [5 - half, -5], [half - 5, -5], [half, 0], [half - 5, 5], [5 - half, 5]]) {
      ctx.lineTo(px, py)
    }
    ctx.fill()
    ctx.restore()
  }
}

function plainDigitalGlyphs(style: DigitalStyle) {
  const cached = glyphCache.get(style)
  if (cached) return cached
  const glyphs: Record<string, HTMLCanvasElement> = {}
  for (const [prefix, color] of [['hour', style.hours], ['minute', style.minutes]]) {
    for (let i = 0; i < 10; i++) {
      const canvas = createCanvas(style.width, style.height)
      const ctx = canvas.getContext('2d')!
      glyphs[`${prefix}-${i}.png`] = canvas
      ctx.fillStyle = color
      if (style.typeface === 'segments') {
        drawSegments(ctx, i)
        continue
      }
      const text = String(i)
      const slant = style.typeface === 'straight' ? 'normal' : 'italic'
      ctx.font = `${slant} 800 ${Math.floor(style.height * .88)}px "Geist Variable", sans-serif`
      const metrics = ctx.measureText(text)
      const baseline = (style.height + metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2
      const inkWidth = metrics.actualBoundingBoxLeft + metrics.actualBoundingBoxRight
      ctx.translate(style.width / 2, baseline)
      ctx.scale(Math.min(1, (style.width - 5) / inkWidth), 1)
      ctx.fillText(text, (metrics.actualBoundingBoxLeft - metrics.actualBoundingBoxRight) / 2, 0)
    }
  }
  const colon = createCanvas(colonWidth, style.height)
  const ctx = colon.getContext('2d')!
  ctx.fillStyle = style.separator
  for (const y of [.4, .62]) {
    ctx.beginPath()
    ctx.arc(colonWidth / 2, style.height * y, Math.min(6, style.height * .055), 0, Math.PI * 2)
    ctx.fill()
  }
  glyphs['colon.png'] = colon
  glyphCache.set(style, glyphs)
  return glyphs
}

export function digitalGlyphs(style: DigitalStyle, effects?: ArtEffects) {
  const plain = plainDigitalGlyphs(style)
  if (!effects?.strokePx && !effects?.halo) return plain
  const key = JSON.stringify([effects.strokePx, effects.halo, effects.effectColor])
  const cached = styledGlyphCache.get(style)
  if (cached?.key === key) return cached.glyphs
  const glyphs = Object.fromEntries(Object.entries(plain).map(([name, source]) => {
    const { image } = expandedEffects(source, effects)
    const bounds = inkBounds(image, 0)
    if (!bounds) return [name, source]
    const [left, top, right, bottom] = bounds
    const [cx, cy] = [image.width / 2, image.height / 2]
    const fit = Math.min(1, source.width / (2 * Math.max(cx - left, right - cx)),
      source.height / (2 * Math.max(cy - top, bottom - cy)))
    const result = createCanvas(source.width, source.height)
    result.getContext('2d')!.drawImage(image, (source.width - image.width * fit) / 2,
      (source.height - image.height * fit) / 2, image.width * fit, image.height * fit)
    return [name, result]
  }))
  styledGlyphCache.set(style, { key, glyphs })
  return glyphs
}

export function drawDigital(ctx: CanvasRenderingContext2D, style: DigitalStyle, at: string, effects?: ArtEffects) {
  const glyphs = digitalGlyphs(style, effects)
  const [hours, minutes] = at.split(':')
  const { x, y, width } = style
  ctx.drawImage(glyphs[`hour-${hours[0]}.png`], x, y)
  ctx.drawImage(glyphs[`hour-${hours[1]}.png`], x + width, y)
  ctx.drawImage(glyphs['colon.png'], x + width * 2, y)
  ctx.drawImage(glyphs[`minute-${minutes[0]}.png`], x + width * 2 + colonWidth, y)
  ctx.drawImage(glyphs[`minute-${minutes[1]}.png`], x + width * 3 + colonWidth, y)
}

export async function createDigitalLayers(profile: Profile): Promise<Layer[]> {
  const art = await decodeImage(new URL('./assets/nucleo.png', import.meta.url).href)
  let image = art
  if (art.naturalWidth !== profile.canvas[0] || art.naturalHeight !== profile.canvas[1]) {
    const canvas = createCanvas(...profile.canvas)
    const ctx = canvas.getContext('2d')!
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(art, 0, 0, ...profile.canvas)
    image = await decodeImage(canvas.toDataURL('image/png'))
  }
  const data = createDataLayer(profile.canvas)
  data.visible = true
  data.data = { ...data.data!, valueColor: '#f1faff', labelColor: '#ffca71', panelFill: '#08090b',
    panelBorder: '#e1a549', bevel: true }
  return [{
    id: 'background', label: 'Fondo', size: profile.canvas, origin: [0, 0], visible: true,
    transform: defaultTransform({ id: 'background', size: profile.canvas }),
    libraries: { main: { entries: [{ id: 'nucleo', name: 'Marco Núcleo', image }], active: 'nucleo' } },
  }, digitalLayer(profile.canvas), data, createProgressLayer(profile.canvas)]
}
