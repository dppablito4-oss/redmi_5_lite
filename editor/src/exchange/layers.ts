import { clamp, createBlankLayers, defaultTransform, resizeLayer, type Layer, type LayerId,
  type ModulePosition, type Profile } from '../model'
import { digitalLayer, validDigital } from '../digital'
import { checkModules } from '../modules'
import type { Sheet, Widget } from './project'
import { artwork, hands, label, num, source, type Images } from './widgets'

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
  const offset = (boxW - span) * align / 2
  return num(w.X) + offset + span / 2
}

function metrics(widgets: Widget[], split: number, profile: Profile, images: Images) {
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
    const id = moduleIds[+source(w)]
    const module = spec.modules.find(m => m.id === id)
    if (!module || (w.Shape === '31') !== (id === 'weekday')) throw Error('Fuente sin equivalencia en Esfera: ' + source(w))
    const n = module.numbers[0]
    const [cx, cy] = n ? [n.position[0] + n.count * spec.digitSize[0] / 2, n.position[1] + spec.digitSize[1] / 2]
      : [module.panel[0] + module.weekdayOffset![0] + spec.weekdaySize[0] / 2,
         module.panel[1] + module.weekdayOffset![1] + spec.weekdaySize[1] / 2]
    const centerX = w.Shape === '32' && n
      ? indicatorCenterX(w, spec.digitSize[0], n.count, images)
      : num(w.X) + num(w.Width) / 2
    items.push({ id, visible: true, style: { aboveHands: split >= 0 && index > split, showPanels: false },
      x: Math.round(module.panel[0] + centerX - cx),
      y: Math.round(module.panel[1] + num(w.Y) + num(w.Height) / 2 - cy) })
  }
  checkModules(items, spec)
  return items
}

export async function nativeLayers(doc: Sheet, images: Images, profile: Profile) {
  if (doc.device !== '3652' || doc.gmf || doc.aod) throw Error('Solo puedes convertir el FPRJ principal de perfil 3652.')
  const widgets = doc.widgets
  const analog = widgets.findIndex(w => w.Shape === '27')
  const hours = widgets.find(w => w.Name === 'DigitalHours' && w.Shape === '32')
  const unsupported = widgets.find(w => !['27', '30', '31', '32'].includes(w.Shape) || num(w.Visible_Src))
  if (unsupported) throw Error('Conserva el ZIP. El perfil nativo no admite ' + label(unsupported) + '.')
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
    const art = { id: 'asset-' + crypto.randomUUID(), name: file, image }
    layer.libraries = { main: { entries: [art], active: art.id } }
    return image
  }

  // Rebuild supported sources from the trusted catalog, never pass a foreign descriptor to EasyFace.
  const modules = metrics(widgets, analog, profile, images)
  const data = get('data')
  data.data = { ...data.data!, modules, showPanels: false, aboveHands: false }
  data.visible = !!modules.length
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
    return [background, ...decoration, { ...clock, digital: style }, data]
  }
  const group = widgets[analog]
  if (num(group.X) + num(group.Width) / 2 !== 205 || num(group.Y) + num(group.Height) / 2 !== 251 ||
      group.Background_ImageName || num(group.Alpha, 255) !== 255) throw Error('Eje o fondo del reloj incompatible.')
  for (const [id, field, prefix] of hands) {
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
  return [background, ...decoration, ...layers.slice(1)]
}
