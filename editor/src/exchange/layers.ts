import { clamp, createBlankLayers, defaultTransform, resizeLayer, type Layer, type LayerId,
  type ModulePosition, type ModuleStyleOverride, type Profile } from '../model'
import { digitalLayer, validDigital } from '../digital'
import { checkModules } from '../modules'
import { createProgressLayer, makeProgressId, progressSources, type ProgressItem } from '../progress'
import { descriptorNames, resources, sheet, type Files, type Sheet, type Widget } from './project'

export type Images = Map<string, HTMLImageElement>

export const hands = [
  ['hour', 'HourHand_ImageName', 'HourImage'],
  ['minute', 'MinuteHand_Image', 'MinuteImage'],
  ['second', 'SecondHand_Image', 'SecondImage'],
] as const

const source = (w: Widget) => w.Value_Src || w.Index_Src || w.Range_Val_Src || w.dataSrc || '0'
const num = (v: string | undefined, fallback = 0) => v !== undefined && Number.isFinite(+v) ? clamp(+v, -8192, 8192) : fallback
const label = (w: Widget) => w.Name || w.id || w.Shape || 'Widget'
const isLine = (w: Widget) => /^lineprogress_/i.test(w.Name ?? '')

export function artwork(images: Images, name = '') {
  if (!name) return
  const key = /\.png$/i.test(name) ? name : name + '.png'
  return images.get(key) ?? [...images].find(([path]) => path.toLowerCase() === key.toLowerCase())?.[1]
}

export function indicatorCenterX(w: Widget, defaultDigitWidth: number, defaultDigits: number, images: Images): number {
  const align = clamp(Math.round(num(w.Alignment, 1)), 0, 2)
  if (align === 1) return num(w.X) + num(w.Width) / 2
  const first = w.BitmapList?.split('|', 1)[0]?.replace(/^\(\d+\):/, '')
  const digitW = artwork(images, first)?.width ?? defaultDigitWidth
  const digits = clamp(num(w.Digits, defaultDigits), 1, 40)
  const spacing = num(w.Spacing)
  const stride = digitW + spacing
  const span = Math.max(digitW, digits * stride - spacing)
  const boxW = num(w.Width) || span
  if (boxW === digits * digitW) {
    return num(w.X) + Math.floor(boxW * align / 2) - Math.floor(span * align / 2) + Math.floor(span / 2)
  }
  const offset = (boxW - span) * align / 2
  return num(w.X) + offset + span / 2
}

function assignArtwork(layer: Layer, slot: string, file: string, image: HTMLImageElement) {
  const art = { id: 'asset-' + crypto.randomUUID(), name: file, image }
  layer.libraries[slot] = { entries: [art], active: art.id }
}

function imageOpacity(image: HTMLImageElement) {
  const canvas = document.createElement('canvas')
  canvas.width = Math.min(image.width, 140)
  canvas.height = Math.min(image.height, 48)
  const context = canvas.getContext('2d')!
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data
  let high = 0
  for (let index = 3; index < pixels.length && high < 255; index += 4) high = Math.max(high, pixels[index])
  return clamp(Math.round(high * 100 / 255), 10, 100)
}

function metrics(widgets: Widget[], split: number, profile: Profile, images: Images, data: Layer) {
  const moduleIds: Record<number, string> = {
    1812: 'day', 1012: 'month', 2012: 'weekday', 821: 'steps', 823: 'calories', 841: 'battery',
    822: 'heart', 826: 'stress', 812: 'year', 1021: 'stepGoal', 1023: 'calorieGoal', 824: 'standing',
    1022: 'heartZone', 828: 'sleepScore', 2041: 'bluetooth', 3041: 'lock', 1841: 'sleep',
    1821: 'distance', 2031: 'temperature',
  }
  const items: ModulePosition[] = []
  const spec = profile.complications
  for (const [index, w] of widgets.entries()) {
    if (!['31', '32'].includes(w.Shape) || ['DigitalHours', 'DigitalMinutes'].includes(w.Name)) continue
    const id = w.Shape === '31' && +source(w) === 1012 ? 'monthName' : moduleIds[+source(w)]
    const module = spec.modules.find(m => m.id === id)
    if (!module || (w.Shape === '31') !== (id === 'weekday' || id === 'monthName')) throw Error('Fuente sin equivalencia en Esfera: ' + source(w))
    const n = module.numbers[0]
    const offset = module.weekdayOffset ?? module.monthOffset
    const listSize = id === 'monthName' ? spec.monthSize : spec.weekdaySize
    const [cx, cy] = n ? [n.position[0] + n.count * spec.digitSize[0] / 2, n.position[1] + spec.digitSize[1] / 2]
      : [module.panel[0] + offset![0] + listSize[0] / 2,
         module.panel[1] + offset![1] + listSize[1] / 2]
    const centerX = w.Shape === '32' && n
      ? indicatorCenterX(w, spec.digitSize[0], n.count, images)
      : num(w.X) + num(w.Width) / 2
    const degrees = Math.round(Number(/_angle\[(\d+)\]/.exec(w.Name)?.[1] ?? 0) / 10) % 360
    const number = n ? {
      count: clamp(Math.round(num(w.Digits, n.count)), 1, 6),
      alignment: clamp(Math.round(num(w.Alignment, 1)), 0, 2) as 0 | 1 | 2,
      spacing: clamp(Math.round(num(w.Spacing)), 0, 12),
      blanking: w.Blanking === undefined ? n.blanking : w.Blanking === '1',
      angle: degrees > 180 ? degrees - 360 : degrees,
    } : undefined
    const style: ModuleStyleOverride = { aboveHands: split >= 0 && index > split, showPanels: false, number }
    const kind = n ? 'digit' : id === 'monthName' ? 'month' : 'weekday'
    const first = kind === 'month' ? 1 : 0
    const length = kind === 'digit' ? 10 : kind === 'month' ? 12 : 7
    const entries = new Map(w.BitmapList?.split('|').map((part, i) => {
      const indexed = /^\((\d+)\):(.*)$/.exec(part)
      return indexed ? [Number(indexed[1]), indexed[2]] : [first + i, part]
    }))
    const resources = Array.from({ length }, (_, i) => {
      const file = entries.get(first + i) ?? ''
      return { file, image: artwork(images, file) }
    })
    if (resources.every(entry => entry.image)) {
      resources.forEach(({ file, image }, i) => assignArtwork(data, `${kind}-${id}-${first + i}`, file, image!))
      const image = resources[0].image!
      style.valueOpacity = Math.min(imageOpacity(image), clamp(Math.round(num(w.Alpha, 255) * 100 / 255), 10, 100))
      const [minWidth, maxWidth] = kind === 'digit' ? [8, 36] : kind === 'weekday' ? [36, 140] : [24, 90]
      if (image.width >= minWidth && image.width <= maxWidth && image.height >= 12 && image.height <= 48 &&
          resources.every(entry => entry.image?.width === image.width && entry.image.height === image.height)) {
        style.glyphSize = [image.width, image.height]
      }
      if (kind === 'digit') style.imageDigits = true
      else if (kind === 'month') style.imageMonths = true
      else style.imageWeekdays = true
    }
    items.push({ id, visible: true, style,
      x: Math.round(module.panel[0] + centerX - cx),
      y: Math.round(module.panel[1] + num(w.Y) + num(w.Height) / 2 - cy) })
  }
  checkModules(items, spec)
  return items
}

function sampleColor(image: HTMLImageElement | undefined, fallback: string): string {
  if (!image) return fallback
  try {
    const c = document.createElement('canvas')
    c.width = 1; c.height = 1
    const ctx = c.getContext('2d')
    if (!ctx) return fallback
    ctx.drawImage(image, 0, 0, image.width, image.height, 0, 0, 1, 1)
    const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data
    if (a < 16) return fallback
    return '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('')
  } catch {
    return fallback
  }
}

function importProgress(widgets: Widget[], split: number, profile: Profile, images: Images, layer: Layer): ProgressItem[] {
  const allowed = progressSources(profile)
  const items: ProgressItem[] = []
  for (const [index, w] of widgets.entries()) {
    if (!['42', '29'].includes(w.Shape)) continue
    const code = source(w).padStart(4, '0')
    const spec = allowed.find(s => s.code === code) ?? allowed[0]
    const bar = isLine(w)
    const fg = artwork(images, w.Foreground_ImageName)
    const id = makeProgressId()
    if (fg) assignArtwork(layer, 'progress-' + id, w.Foreground_ImageName, fg)
    items.push({
      id,
      kind: bar ? 'bar' : 'arc',
      source: spec.code,
      x: clamp(Math.round(num(w.X)), 0, Math.max(0, profile.canvas[0] - Math.max(4, Math.round(num(w.Width, 180))))),
      y: clamp(Math.round(num(w.Y)), 0, Math.max(0, profile.canvas[1] - Math.max(4, Math.round(num(w.Height, bar ? 20 : 180))))),
      width: clamp(Math.round(num(w.Width, 180)), 4, profile.canvas[0]),
      height: clamp(Math.round(num(w.Height, bar ? 20 : 180)), 4, profile.canvas[1]),
      rangeMin: Math.max(0, Math.round(num(w.Range_Min, spec.min))),
      rangeMax: Math.max(Math.max(0, Math.round(num(w.Range_Min, spec.min))) + 1, Math.round(num(w.Range_Max, spec.max))),
      radius: clamp(Math.round(num(w.Radius, 86)), 4, 250),
      lineWidth: clamp(Math.round(num(w.Line_Width, 8)), 1, 64),
      startAngle: bar ? 0 : clamp(Math.round(num(w.StartAngle, -135)), -360, 360),
      endAngle: bar ? 100 : clamp(Math.round(num(w.EndAngle, 135)), -360, 360),
      roundCaps: w.Butt_cap_ending_style_En !== '1',
      aboveHands: split >= 0 && index > split,
      color: sampleColor(fg, bar ? '#38bdf8' : '#e5a64b'),
      showTrack: Boolean(w.Background_ImageName),
      trackColor: '#252932',
    })
  }
  return items.slice(0, 8)
}

export async function nativeLayers(
  doc: Sheet,
  images: Images,
  profile: Profile,
  { allowAod = false }: { allowAod?: boolean } = {},
) {
  if (doc.device !== '3652' || doc.gmf || (doc.aod && !allowAod)) {
    throw Error('Solo puedes importar proyectos FPRJ del Redmi Watch 5 Lite (perfil 3652).')
  }
  const widgets = doc.widgets
  const analog = widgets.findIndex(w => w.Shape === '27')
  const hours = widgets.find(w => w.Name === 'DigitalHours' && w.Shape === '32')
  const unsupported = widgets.find(w => !['27', '29', '30', '31', '32', '42'].includes(w.Shape) || num(w.Visible_Src))
  if (unsupported) throw Error('Widget no compatible con el perfil nativo 3652: ' + label(unsupported) + '.')
  if (widgets.filter(w => w.Shape === '27').length + Number(!!hours) !== 1)
    throw Error('Se necesita un único reloj analógico o el perfil digital de Esfera.')
  const layers = await createBlankLayers(profile)
  const get = (id: LayerId) => layers.find(l => l.id === id)!
  const requireImage = (name: string) => {
    const image = artwork(images, name)
    if (!image) throw Error('Falta la imagen ' + (name || 'del widget') + '. Selecciona la carpeta con images/.')
    return image
  }
  function assign(layer: Layer, file: string) {
    const image = requireImage(file)
    assignArtwork(layer, 'main', file, image)
    return image
  }

  // Rebuild supported sources from the trusted catalog, never pass a foreign descriptor to EasyFace.
  const data = get('data')
  const modules = metrics(widgets, analog, profile, images, data)
  data.data = { ...data.data!, modules, showPanels: false, aboveHands: false }
  data.visible = !!modules.length

  const progress = createProgressLayer(profile.canvas)
  const progressItems = importProgress(widgets, analog, profile, images, progress)
  progress.progress = { items: progressItems }
  progress.visible = !!progressItems.length

  const background = get('background')
  const decoration: Layer[] = []
  let hasBackground = false
  for (const w of widgets) {
    if (w.Shape !== '30' || w.Name === 'Center' || (hours && w.Name === 'DigitalColon')) continue
    const image = requireImage(w.Bitmap)
    const width = num(w.Width, image.width), height = num(w.Height, image.height)
    const x = num(w.X), y = num(w.Y)
    if (width <= 0 || height <= 0) throw Error('Tamaño de imagen inválido en ' + label(w))
    const first = !hasBackground && !decoration.length && !x && !y && width === 410 && height === 502
    const layer: Layer = first ? background : { ...background,
      id: ('extra-background-' + crypto.randomUUID().slice(-12)) as LayerId, label: label(w).slice(0, 60) }
    assign(layer, w.Bitmap)
    layer.transform = { ...defaultTransform(layer), width, height, x: x + width / 2 - 205, y: y + height / 2 - 251,
      opacity: Math.min(100, Math.max(0, num(w.Alpha, 255) / 2.55)) }
    if (first) hasBackground = true
    else decoration.push(layer)
  }
  if (decoration.length > 32) throw Error('Máximo 32 imágenes adicionales para Esfera.')
  if (hours) {
    const clock = digitalLayer(profile.canvas)
    const minutes = widgets.find(w => w.Name === 'DigitalMinutes')
    const style = { ...clock.digital!, x: num(hours.X), y: num(hours.Y), width: num(hours.Width), height: num(hours.Height) }
    if (!minutes || +source(hours) !== 811 || +source(minutes) !== 1011 ||
        num(minutes.X) !== style.x + style.width * 2 + 24 || num(minutes.Y) !== style.y ||
        !validDigital(style, profile.canvas)) throw Error('La hora digital no coincide con el perfil de Esfera.')
    return [background, ...decoration, { ...clock, digital: style }, data, progress]
  }
  const group = widgets[analog]
  if (num(group.X) + num(group.Width) / 2 !== 205 || num(group.Y) + num(group.Height) / 2 !== 251 ||
      group.Background_ImageName || num(group.Alpha, 255) !== 255) throw Error('Eje o fondo del reloj incompatible.')
  for (const [id, field, prefix] of hands) {
    if (id === 'second' && allowAod && !group[field]) {
      get(id).visible = false
      continue
    }
    const image = requireImage(group[field])
    const px = num(group[prefix + '_rotate_xc']), py = num(group[prefix + '_rotate_yc'])
    const size = [profile.geometries.standard[id]!, profile.geometries.wide[id]!].find(([w, h]) =>
      px >= 0 && py >= 0 && px <= w / 2 && py <= h / 2 && image.width - px <= w / 2 && image.height - py <= h / 2)
    if (!size) throw Error('El pivote de ' + id + ' no cabe en el perfil validado.')
    const layer = resizeLayer(get(id), size, profile.center)
    assign(layer, group[field])
    layer.transform = { ...defaultTransform(layer), width: image.width, height: image.height,
      x: image.width / 2 - px, y: image.height / 2 - py }
    layers[layers.findIndex(l => l.id === id)] = layer
  }
  const cap = widgets.find(w => w.Name === 'Center' && w.Shape === '30')
  if (cap) {
    const image = requireImage(cap.Bitmap)
    const size = [profile.geometries.standard.center!, profile.geometries.wide.center!].find(([w, h]) =>
      image.width === w && image.height === h && num(cap.X) === 205 - w / 2 && num(cap.Y) === 251 - h / 2)
    if (!size) throw Error('La tapa debe estar centrada y usar el tamaño del perfil.')
    const layer = resizeLayer(get('center'), size, profile.center)
    assign(layer, cap.Bitmap)
    layer.transform = defaultTransform(layer)
    layers[layers.findIndex(l => l.id === 'center')] = layer
  } else get('center').visible = false
  return [background, ...decoration, ...layers.slice(1).filter(l => l.id !== 'data' && l.id !== 'progress'), data, progress]
}

export async function importBundleToNative(
  bundle: Files,
  profile: Profile,
): Promise<{ title: string; layers: Layer[]; aodLayers?: Layer[] }> {
  const names = descriptorNames(bundle)
  const mainPath = names.find(name => !/(^|\/)AOD\//i.test(name))
  if (!mainPath) throw Error('No se encontró el FPRJ principal en el paquete.')
  const mainSheet = sheet(bundle, mainPath)
  const mainImages = await resources(bundle, mainSheet.folder)
  const layers = await nativeLayers(mainSheet, mainImages, profile)
  const aodPath = names.find(name => /(^|\/)AOD\//i.test(name))
  let aodLayers: Layer[] | undefined
  if (aodPath) {
    const aodSheet = sheet(bundle, aodPath, true)
    const aodImages = await resources(bundle, aodSheet.folder)
    aodLayers = await nativeLayers(aodSheet, aodImages, profile, { allowAod: true })
  }
  return { title: mainSheet.title, layers, aodLayers }
}
