import type { ArtEffects, Rect } from './model'

const clipped = new WeakSet<HTMLCanvasElement>()
export const clippedEffect = (image: HTMLCanvasElement) => clipped.has(image)

export function expandedEffects(source: HTMLCanvasElement, style: ArtEffects) {
  const amount = (value?: number) => value !== undefined && Number.isFinite(value) ? Math.max(0, Math.min(24, value)) : 0
  const strokePx = amount(style.strokePx)
  const halo = amount(style.halo)
  const { effectColor = '#000000' } = style
  if (!strokePx && !halo) return { image: source, pad: 0 }
  const pad = Math.ceil(strokePx + 3 * halo) + 1
  const mask = document.createElement('canvas')
  mask.width = source.width + 2 * pad
  mask.height = source.height + 2 * pad
  const ctx = mask.getContext('2d', { willReadFrequently: true })!
  if (halo) {
    ctx.filter = 'blur(' + halo + 'px)'
    ctx.drawImage(source, pad, pad)
    ctx.filter = 'none'
  }
  if (strokePx) {
    // Progressive circular dilation keeps the stroke completely solid for thin hands.
    let cur = document.createElement('canvas')
    cur.width = mask.width
    cur.height = mask.height
    cur.getContext('2d')!.drawImage(source, pad, pad)
    let curR = 0
    while (curR < strokePx) {
      const d = Math.min(strokePx - curR, curR === 0 ? 1 : 2 * curR)
      const next = document.createElement('canvas')
      next.width = mask.width
      next.height = mask.height
      const nextCtx = next.getContext('2d')!
      nextCtx.drawImage(cur, 0, 0)
      const steps = Math.max(8, Math.ceil(Math.PI * 2 * d))
      for (let i = 0; i < steps; i++) {
        const angle = i * Math.PI * 2 / steps
        nextCtx.drawImage(cur, Math.round(Math.sin(angle) * d), Math.round(Math.cos(angle) * d))
      }
      cur = next
      curR += d
    }
    ctx.drawImage(cur, 0, 0)
  }
  ctx.globalCompositeOperation = 'source-in'
  ctx.fillStyle = effectColor
  ctx.fillRect(0, 0, mask.width, mask.height)
  ctx.globalCompositeOperation = 'source-over'
  ctx.drawImage(source, pad, pad)
  return { image: mask, pad }
}

export function inkBounds(image: HTMLCanvasElement, threshold = 16): Rect | undefined {
  const { width, height } = image
  const pixels = image.getContext('2d')!.getImageData(0, 0, width, height).data
  let left = width, top = height, right = 0, bottom = 0
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (pixels[(y * width + x) * 4 + 3] <= threshold) continue
      left = Math.min(left, x)
      top = Math.min(top, y)
      right = Math.max(right, x + 1)
      bottom = Math.max(bottom, y + 1)
    }
  }
  return right > left ? [left, top, right, bottom] : undefined
}

// Keep the native resource dimensions and flag effects cut by those dimensions.
export function addEffects(source: HTMLCanvasElement, style: ArtEffects): HTMLCanvasElement {
  const { image, pad } = expandedEffects(source, style)
  if (!pad) return source
  const result = document.createElement('canvas')
  result.width = source.width
  result.height = source.height
  result.getContext('2d')!.drawImage(image, -pad, -pad)
  const bounds = inkBounds(image)
  if (bounds && (bounds[0] < pad || bounds[1] < pad || bounds[2] > pad + source.width || bounds[3] > pad + source.height)) clipped.add(result)
  return result
}
