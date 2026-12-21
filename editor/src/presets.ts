import { customSize, decodeImage, defaultTransform, library, resizeLayer, type Art, type Layer, type Profile } from './model'
import reactorUrl from './assets/reactor.svg'
import amoledUrl from './assets/amoled.svg'
import chronoUrl from './assets/chrono.svg'
import galaxyUrl from './assets/galaxy.svg'

export const backgrounds = [
  ['Reactor', reactorUrl], ['AMOLED', amoledUrl], ['Cronógrafo', chronoUrl], ['Galaxia', galaxyUrl],
]
export const palettes = [
  ['Iron Tech', '#E5A64B', '#F2BC6B', '#EF4444', '#F2BC6B'],
  ['Minimalista blanco', '#FFFFFF', '#E5E7EB', '#38BDF8', '#FFFFFF'],
  ['Cibernético neón', '#38BDF8', '#22D3EE', '#E879F9', '#38BDF8'],
]

function variant(layer: Layer, art: Art): Layer {
  const lib = library(layer)
  const entries = [...lib.entries.filter(item => item.id !== art.id), art]
  const placements = { ...lib.placements, [lib.active ?? 'generated']: { size: layer.size, transform: layer.transform } }
  return { ...layer, visible: true, transform: defaultTransform(layer),
    libraries: { ...layer.libraries, main: { entries, active: art.id, placements } } }
}

export async function backgroundPreset(layer: Layer, index: number) {
  const [name, url] = backgrounds[index]
  return variant(layer, { id: 'background-' + index, name, image: await decodeImage(url) })
}

// Draw each hand upright in its own supported resource, centered on the native pivot.
export async function handPreset(layer: Layer, index: number, profile: Profile) {
  const [name, hour, minute, second, cap] = palettes[index]
  const size = profile.geometries.wide[layer.id]!
  const canvas = document.createElement('canvas')
  ;[canvas.width, canvas.height] = size
  const ctx = canvas.getContext('2d')!
  ctx.translate(size[0] / 2, size[1] / 2)
  ctx.strokeStyle = '#111'
  ctx.lineWidth = 1.4
  function circle(y: number, radius: number, color: string) {
    ctx.beginPath()
    ctx.arc(0, y, radius, 0, Math.PI * 2)
    ctx.fillStyle = color
    ctx.fill()
    ctx.stroke()
  }
  if (layer.id === 'center') {
    circle(0, 14, cap)
    circle(0, 7, second)
    circle(0, 3, '#fff')
  } else if (layer.id === 'second') {
    ctx.fillStyle = second
    ctx.fillRect(-1.5, -163, 3, 203)
    circle(11, 4.5, second)
  } else {
    const short = layer.id === 'hour'
    const gradient = ctx.createLinearGradient(-9, 0, 9, 0)
    gradient.addColorStop(0, hour)
    gradient.addColorStop(.5, '#FFFBEB')
    gradient.addColorStop(1, hour)
    ctx.fillStyle = short ? gradient : minute
    const shape = new Path2D(short ? 'M0 -110 L9 -72 L5 12 L-5 12 L-9 -72 Z' : 'M0 -154 L7 -120 L4 12 L-4 12 L-7 -120 Z')
    ctx.fill(shape)
    ctx.stroke(shape)
    ctx.fillStyle = short ? '#38BDF8' : '#fff'
    ctx.fillRect(short ? -2 : -1.5, short ? -86 : -130, short ? 4 : 3, short ? 58 : 86)
  }
  const image = await decodeImage(canvas.toDataURL())
  const next = variant(layer, { id: 'hands-' + index, name, image })
  return { ...resizeLayer(next, size, profile.center), transform: defaultTransform({ id: layer.id, size }) }
}

export async function reactor(base: Layer[], profile: Profile) {
  return Promise.all(base.map(async (layer): Promise<Layer> => {
    if (layer.id === 'background') return backgroundPreset(layer, 0)
    if (customSize(layer.id)) return handPreset(layer, 0, profile)
    if (layer.id === 'letters') return { ...layer, visible: false }
    if (layer.id === 'ticks') return { ...layer, dial: { ...layer.dial!, shape: 'circle', radiusX: 136,
      majorColor: '#fde68a', color: '#868693', markLength: 12, majorLength: 19, indexes: { shape: 'line' } } }
    if (layer.id === 'numbers') return { ...layer, dial: { ...layer.dial!, shape: 'circle', radiusX: 156,
      font: 'Inter Variable', fontSize: 28, color: '#f3f4f6', marks: 'quarters', numbering: { weight: 800, shadow: 5 } } }
    return layer
  }))
}
