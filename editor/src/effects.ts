import type { Transform } from './model'

const clipped = new WeakSet<HTMLCanvasElement>()
export const clippedEffect = (image: HTMLCanvasElement) => clipped.has(image)

// Work on a padded mask so we can detect clipping before exporting a native sprite.
export function addEffects(source: HTMLCanvasElement, transform: Transform): HTMLCanvasElement {
  const { strokePx = 0, halo = 0, effectColor = '#000000' } = transform
  if (!strokePx && !halo) return source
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
    const steps = Math.ceil(Math.PI * 2 * strokePx)
    for (let i = 0; i < steps; i++) {
      const angle = i * Math.PI * 2 / steps
      ctx.drawImage(source, pad + Math.round(Math.sin(angle) * strokePx), pad + Math.round(Math.cos(angle) * strokePx))
    }
    ctx.drawImage(source, pad, pad)
  }
  ctx.globalCompositeOperation = 'source-in'
  ctx.fillStyle = effectColor
  ctx.fillRect(0, 0, mask.width, mask.height)
  ctx.globalCompositeOperation = 'source-over'
  ctx.drawImage(source, pad, pad)
  const result = document.createElement('canvas')
  result.width = source.width
  result.height = source.height
  result.getContext('2d')!.drawImage(mask, -pad, -pad)
  const pixels = ctx.getImageData(0, 0, mask.width, mask.height).data
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] <= 16) continue
    const x = i / 4 % mask.width - pad, y = Math.floor(i / 4 / mask.width) - pad
    if (x < 0 || y < 0 || x >= source.width || y >= source.height) {
      clipped.add(result)
      break
    }
  }
  return result
}
