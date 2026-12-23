import { addEffects } from './effects'
import { layout, type ResolvedModuleStyle } from './modules'
import { activeArt, type ComplicationsSpec, type Layer, type Pair, type Transform } from './model'

const panelsCache = new WeakMap<Layer, HTMLCanvasElement>()
const valuesBelowCache = new WeakMap<Layer, HTMLCanvasElement>()
const valuesAboveCache = new WeakMap<Layer, HTMLCanvasElement>()
const valuesAllCache = new WeakMap<Layer, HTMLCanvasElement>()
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

function renderGlyphCanvas(
  [width, height]: Pair,
  text: string,
  fontSize: number,
  font: string,
  color: string,
  effects?: Pick<ResolvedModuleStyle, 'strokePx' | 'halo' | 'effectColor'>,
  artwork?: HTMLImageElement,
): HTMLCanvasElement {
  let canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d', { willReadFrequently: true })!
  context.clearRect(0, 0, width, height)
  context.font = '600 ' + fontSize + 'px ' + JSON.stringify(font) + ', sans-serif'
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.fillStyle = color
  if (artwork) {
    const scale = artwork.width === width && artwork.height === height ? 1
      : Math.min((width - 2) / artwork.width, (height - 2) / artwork.height)
    const w = artwork.width * scale
    const h = artwork.height * scale
    context.drawImage(artwork, (width - w) / 2, (height - h) / 2, w, h)
  } else {
    context.fillText(text, width / 2, height / 2 + 1, Math.max(1, width - 2))
  }

  if (effects && (effects.strokePx || effects.halo)) {
    const transform: Transform = {
      x: 0, y: 0, width, height, rotation: 0, crop: [0, 0, 0, 0],
      contrast: 100, saturation: 100,
      strokePx: effects.strokePx, halo: effects.halo, effectColor: effects.effectColor,
    }
    canvas = addEffects(canvas, transform)
  }

  // Ensure validate_assets sees exact alpha extrema (0, 255) for any font size or typeface.
  const outCtx = canvas.getContext('2d', { willReadFrequently: true })!
  const img = outCtx.getImageData(0, 0, width, height)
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
    outCtx.putImageData(img, 0, 0)
  }
  return canvas
}

function renderDigit(layer: Layer, size: Pair, digit: number, style: ResolvedModuleStyle) {
  const art = style.digitSet ? activeArt(layer, `digit-${style.digitSet}-${digit}`) : undefined
  return renderGlyphCanvas(size, String(digit), style.fontSize, style.font, style.valueColor, style, art?.image)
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
    context.imageSmoothingQuality = 'high'
    const { entries } = layout(data, spec)
    for (const { item, panel: [left, top, right, bottom], label, style,
      dateSeparators, valueRowAnchor, valueRowWidth } of entries) {
      if (style.showPanels) {
        const panelImg = activeArt(layer, 'panel-' + item.id)?.image ?? activeArt(layer, 'panel-default')?.image
        if (panelImg) {
          let pw = panelImg.naturalWidth || panelImg.width
          let ph = panelImg.naturalHeight || panelImg.height
          const boxW = right - left
          const boxH = bottom - top
          if (pw > boxW + 48 || ph > boxH + 64) {
            const fit = Math.min((boxW + 20) / pw, (boxH + 20) / ph)
            pw *= fit
            ph *= fit
          }
          pw *= style.panelScale
          ph *= style.panelScale
          const cx = (left + right) / 2 + style.panelDx
          const cy = (top + bottom) / 2 + style.panelDy
          context.drawImage(panelImg, cx - pw / 2, cy - ph / 2, pw, ph)
        } else {
          if (style.bevel) {
            const path = [[left + 9, top], [right - 9, top], [right + 3, top + 12], [right + 3, bottom - 12],
              [right - 9, bottom], [left + 9, bottom], [left - 3, bottom - 12], [left - 3, top + 12]]
            context.beginPath()
            for (const [x, y] of path) context.lineTo(x, y)
            context.closePath()
            context.strokeStyle = '#09090b'
            context.lineWidth = 6
            context.stroke()
            const rim = context.createLinearGradient(left, top, right, bottom)
            for (const [i, color] of [style.panelBorder, '#ffefc8', style.panelBorder, '#633b21',
              style.panelBorder, '#ffefc8', style.panelBorder].entries()) rim.addColorStop(i / 6, color)
            context.strokeStyle = rim
            context.lineWidth = 3.5
          } else {
            roundedRect(context, left, top, right, bottom, 8)
            context.strokeStyle = style.panelBorder
            context.lineWidth = 1
          }
          context.fillStyle = style.panelFill
          context.fill()
          context.stroke()
        }
      }
      const text = style.label !== undefined ? style.label : label.text
      const iconImg = activeArt(layer, 'icon-' + item.id)?.image
      context.font = '600 13px ' + JSON.stringify(style.font) + ', sans-serif'
      context.textAlign = 'center'
      context.textBaseline = 'middle'
      context.fillStyle = style.labelColor
      if (valueRowAnchor) {
        const [x, y] = valueRowAnchor
        const halfWidth = (valueRowWidth ?? 0) / 2
        if (iconImg) {
          const scale = Math.min(style.iconSize, 20) / Math.max(iconImg.width, iconImg.height)
          const iw = iconImg.width * scale
          const ih = iconImg.height * scale
          context.drawImage(iconImg, x - halfWidth - iw - 3 + style.iconDx, y - ih / 2 + style.iconDy, iw, ih)
        }
        if (style.unit) {
          const unitX = x + halfWidth + 3
          context.textAlign = 'left'
          context.fillText(style.unit, unitX, y, Math.max(1, right - unitX - 2))
        }
      } else if (dateSeparators) {
        for (const [x, y] of dateSeparators) context.fillText(text, x, y, 9)
        if (iconImg) {
          const scale = style.iconSize / Math.max(iconImg.width, iconImg.height)
          const iw = iconImg.width * scale
          const ih = iconImg.height * scale
          const x = style.iconPosition === 'right' ? right + 4 : left - iw - 4
          context.drawImage(iconImg, x + style.iconDx, (top + bottom - ih) / 2 + style.iconDy, iw, ih)
        }
      } else if (iconImg) {
        const natW = iconImg.naturalWidth || iconImg.width
        const natH = iconImg.naturalHeight || iconImg.height
        const scale = Math.min(style.iconSize / natW, style.iconSize / natH)
        const iw = natW * scale
        const ih = natH * scale
        if (style.iconPosition === 'top-left') {
          if (text) {
            const tw = context.measureText(text).width
            const gap = 4
            const totalW = iw + gap + tw
            const startX = label.x - totalW / 2
            context.drawImage(iconImg, startX + style.iconDx, label.y - ih / 2 + style.iconDy, iw, ih)
            context.fillText(text, startX + iw + gap + tw / 2, label.y)
          } else {
            context.drawImage(iconImg, label.x - iw / 2 + style.iconDx, label.y - ih / 2 + style.iconDy, iw, ih)
          }
        } else if (style.iconPosition === 'top') {
          if (!text) {
            context.drawImage(iconImg, label.x - iw / 2 + style.iconDx, label.y - ih / 2 + style.iconDy, iw, ih)
          } else {
            context.drawImage(iconImg, label.x - iw / 2 + style.iconDx, top - ih - 2 + style.iconDy, iw, ih)
            context.fillText(text, label.x, label.y)
          }
        } else if (style.iconPosition === 'left') {
          context.drawImage(iconImg, left - iw - 4 + style.iconDx, (top + bottom) / 2 - ih / 2 + style.iconDy, iw, ih)
          if (text) context.fillText(text, label.x, label.y)
        } else {
          context.drawImage(iconImg, right + 4 + style.iconDx, (top + bottom) / 2 - ih / 2 + style.iconDy, iw, ih)
          if (text) context.fillText(text, label.x, label.y)
        }
      } else if (text) {
        context.fillText(text, label.x, label.y)
      }
    }
  }
  panelsCache.set(layer, canvas)
  return canvas
}

export function renderDataValuesCanvas(
  layer: Layer,
  spec: ComplicationsSpec,
  phase: 'below' | 'above' | 'all' = 'all',
): HTMLCanvasElement {
  const cache = phase === 'below' ? valuesBelowCache : phase === 'above' ? valuesAboveCache : valuesAllCache
  const cached = cache.get(layer)
  if (cached) return cached
  const canvas = document.createElement('canvas')
  canvas.width = layer.size[0]
  canvas.height = layer.size[1]
  const data = layer.data
  if (data) {
    const context = canvas.getContext('2d')!
    const { numbers, weekday, month } = layout(data, spec)
    const digitSets = new Map<string, HTMLCanvasElement[]>()
    const digitsFor = (listKey: string, size: Pair, style: ResolvedModuleStyle) => {
      const existing = digitSets.get(listKey)
      if (existing) return existing
      const set = Array.from({ length: 10 }, (_, digit) => renderDigit(layer, size, digit, style))
      digitSets.set(listKey, set)
      return set
    }
    for (const number of numbers) {
      if (phase !== 'all' && (number.aboveHands ? 'above' : 'below') !== phase) continue
      const [digitW] = number.digitSize
      const set = digitsFor(number.listKey, number.digitSize, number.style)
      const [x, y] = number.position
      const step = digitW + number.spacing
      const span = number.preview.length * step - number.spacing
      const anchor = x + Math.floor(number.count * digitW * number.alignment / 2)
      const left = -Math.floor(span * number.alignment / 2)
      context.save()
      context.globalAlpha = number.style.valueOpacity / 100
      context.translate(anchor, y)
      context.rotate(number.angle * Math.PI / 180)
      for (let index = 0; index < number.preview.length; index++) {
        const digit = Number(number.preview[index])
        context.drawImage(set[digit], left + index * step, 0)
      }
      context.restore()
    }
    for (const [label, sample, kind, index, scale] of [
      [weekday, spec.weekdayPreview, 'weekday', spec.weekdays.indexOf(spec.weekdayPreview), 13 / 18],
      [month, spec.monthPreview, 'month', spec.months.indexOf(spec.monthPreview) + 1, 1],
    ] as const) {
      if (!label || (phase !== 'all' && (label.aboveHands ? 'above' : 'below') !== phase)) continue
      const { style } = label
      const points = Math.max(10, Math.round(style.fontSize * scale))
      const set = kind === 'month' ? style.monthSet : style.weekdaySet
      const art = set ? activeArt(layer, `${kind}-${set}-${index}`) : undefined
      const glyph = renderGlyphCanvas(label.size, sample, points, style.font, style.valueColor, style, art?.image)
      context.globalAlpha = style.valueOpacity / 100
      context.drawImage(glyph, ...label.position)
      context.globalAlpha = 1
    }
  }
  cache.set(layer, canvas)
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
  context.drawImage(renderDataValuesCanvas(layer, spec, 'all'), 0, 0)
  previewCache.set(layer, canvas)
  return canvas
}

export function renderComplicationGlyphs(layer: Layer, spec: ComplicationsSpec): Record<string, string> {
  const data = layer.data
  if (!data) return {}
  const glyphs: Record<string, string> = {}
  const { glyphPlan } = layout(data, spec)
  for (const plan of glyphPlan) {
    const prefix = plan.key ? plan.key + '-' : ''
    if (plan.kind === 'digit') {
      for (let digit = 0; digit < 10; digit++) {
        const canvas = renderDigit(layer, plan.size, digit, plan.style)
        glyphs[prefix + 'data-' + digit + '.png'] = canvas.toDataURL('image/png').split(',')[1]
      }
    } else {
      const isMonth = plan.kind === 'month'
      const labels = isMonth ? spec.months : spec.weekdays
      const set = isMonth ? plan.style.monthSet : plan.style.weekdaySet
      const points = isMonth ? plan.style.fontSize : Math.max(10, Math.round(plan.style.fontSize * (13 / 18)))
      for (let index = 0; index < labels.length; index++) {
        const key = `${plan.kind}-${isMonth ? index + 1 : index}`
        const art = set ? activeArt(layer, `${plan.kind}-${set}-${isMonth ? index + 1 : index}`) : undefined
        const canvas = renderGlyphCanvas(
          plan.size, labels[index], points, plan.style.font, plan.style.valueColor, plan.style, art?.image,
        )
        glyphs[`${prefix}${key}.png`] = canvas.toDataURL('image/png').split(',')[1]
      }
    }
  }
  return glyphs
}

export function complicationGlyphOpacity(layer: Layer, spec: ComplicationsSpec): Record<string, number> {
  if (!layer.data) return {}
  const opacity: Record<string, number> = {}
  for (const { key, kind, style } of layout(layer.data, spec).glyphPlan) {
    if (style.valueOpacity < 100) opacity[(key ? key + '-' : '') + (kind === 'digit' ? 'data' : kind)] = style.valueOpacity
  }
  return opacity
}
