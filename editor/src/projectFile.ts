import { checkModules } from './modules'
import { decorative, isExtra, layerKind, customSize, decodeImage, fonts as builtInFonts, resizeLayer, type DataStyle, type DialStyle,
  type ArtEffects, type FontOption, type Layer, type LayerId, type Library, type Pair, type Profile, type Transform } from './model'
import { digitalLayer, validDigital, type DigitalStyle } from './digital'
import { createProgressLayer, MAX_PROGRESS_WIDGETS, validProgressItem, type ProgressStyle } from './progress'

const PROJECT_VERSION = 1
const projectImages = new WeakMap<HTMLImageElement, string>()

interface SavedArt {
  id: string
  name: string
  png?: string
}

interface SavedLibrary {
  entries: SavedArt[]
  active: string | null
  placements?: Record<string, { size: Pair; transform: Transform }>
  effects?: ArtEffects
}

interface SavedLayer {
  locked?: boolean
  label?: string
  id: LayerId
  visible: boolean
  size: Pair
  transform: Transform
  dial?: DialStyle
  data?: DataStyle
  progress?: ProgressStyle
  digital?: DigitalStyle
  libraries: Record<string, SavedLibrary>
}

interface ProjectFile {
  version: typeof PROJECT_VERSION
  name?: string
  fonts: { family: string; label: string; data: string }[]
  layers: SavedLayer[]
  aod?: SavedLayer[]
}

function imageToBase64Png(image: HTMLImageElement): string {
  const stored = projectImages.get(image)
  if (stored) return stored
  const canvas = document.createElement('canvas')
  canvas.width = image.naturalWidth || image.width
  canvas.height = image.naturalHeight || image.height
  canvas.getContext('2d')!.drawImage(image, 0, 0)
  const encoded = canvas.toDataURL('image/png').split(',')[1]
  projectImages.set(image, encoded)
  return encoded
}

export function rememberProjectImage(image: HTMLImageElement, png: ArrayBuffer): void {
  projectImages.set(image, bytesToBase64(png))
}

export function bytesToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer)
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}

export function base64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64)
  const buffer = new ArrayBuffer(binary.length)
  const bytes = new Uint8Array(buffer)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

function serializeLayers(layers: Layer[]): SavedLayer[] {
  return layers.map(layer => {
    const libraries: Record<string, SavedLibrary> = Object.create(null)
    for (const [slot, lib] of Object.entries(layer.libraries)) {
      libraries[slot] = {
        active: lib.active,
        placements: lib.placements,
        effects: lib.effects,
        entries: lib.entries.map(art => art.id === 'sample'
          ? { id: art.id, name: art.name }
          : { id: art.id, name: art.name, png: imageToBase64Png(art.image) }),
      }
    }
    return {
      id: layer.id, locked: layer.locked, label: isExtra(layer.id) ? layer.label : undefined,
      visible: layer.visible,
      size: layer.size,
      transform: layer.transform,
      dial: layer.dial,
      data: layer.data,
      progress: layer.progress,
      digital: layer.digital,
      libraries,
    }
  })
}

function serializeProject(layers: Layer[], fontOptions: FontOption[], name?: string, aodLayers?: Layer[]): string {
  const usedFamilies = new Set<string>()
  for (const layer of layers) {
    if (layer.data) {
      usedFamilies.add(layer.data.font)
      for (const module of layer.data.modules ?? []) {
        if (module.style?.font) usedFamilies.add(module.style.font)
      }
    }
    if (!layer.dial) continue
    usedFamilies.add(layer.dial.font)
    const numbering = layer.dial.numbering
    if (numbering?.font) usedFamilies.add(numbering.font)
    for (const hour of Object.values(numbering?.hours ?? {})) {
      if (hour.font) usedFamilies.add(hour.font)
    }
  }
  const savedFonts = fontOptions
    .filter((font): font is { family: string; label: string; data: string } => Boolean(font.data) && usedFamilies.has(font.family))
    .map(({ family, label, data }) => ({ family, label, data }))

  const payload: ProjectFile = {
    version: PROJECT_VERSION,
    name,
    fonts: savedFonts,
    layers: serializeLayers(layers),
    ...(aodLayers?.length ? { aod: serializeLayers(aodLayers) } : {}),
  }
  return JSON.stringify(payload)
}

export function formatProjectSize(bytes: number): string {
  const unit = bytes < 1024 * 1024 ? 'KiB' : 'MiB'
  const size = bytes / (unit === 'KiB' ? 1024 : 1024 * 1024)
  return size.toLocaleString('es', { maximumFractionDigits: 1 }) + ' ' + unit
}

export function projectBlob(layers: Layer[], fontOptions: FontOption[], name?: string, maxBytes?: number, aodLayers?: Layer[]): Blob {
  const blob = new Blob([serializeProject(layers, fontOptions, name, aodLayers)], { type: 'application/json' })
  if (maxBytes !== undefined && blob.size > maxBytes) {
    throw new Error(`El proyecto supera el límite de ${formatProjectSize(maxBytes)}. Elimina variantes desde Recursos o importa archivos más pequeños.`)
  }
  return blob
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isSize(value: unknown): value is Pair {
  return Array.isArray(value) && value.length === 2 &&
    value.every(part => Number.isInteger(part) && part > 0)
}

function validArtEffects(value: Record<string, unknown>, maxStroke = 12, maxGlow = 12): boolean {
  const fits = (effect: unknown, max: number) => effect === undefined ||
    (typeof effect === 'number' && effect >= 0 && effect <= max)
  return fits(value.strokePx, maxStroke) && fits(value.halo, maxGlow) &&
    (value.effectColor === undefined || (typeof value.effectColor === 'string' && /^#[0-9a-f]{6}$/i.test(value.effectColor)))
}

function isTransform(value: unknown): value is Transform {
  if (!isRecord(value)) return false
  const { x, y, width, height, rotation, contrast, saturation, opacity, crop } = value
  return [x, y, width, height, rotation, contrast, saturation].every(part => Number.isFinite(part)) &&
    validArtEffects(value) &&
    (value.brightness === undefined || typeof value.brightness === 'number' && value.brightness >= 0 && value.brightness <= 200) &&
    (value.flipX === undefined || typeof value.flipX === 'boolean') &&
    (value.flipY === undefined || typeof value.flipY === 'boolean') &&
    (value.tint === undefined || typeof value.tint === 'string' && /^#[0-9a-f]{6}$/i.test(value.tint)) &&
    (opacity === undefined || (typeof opacity === 'number' && opacity >= 0 && opacity <= 100)) &&
    typeof width === 'number' && width >= 1 && width <= 8192 &&
    typeof height === 'number' && height >= 1 && height <= 8192 &&
    Array.isArray(crop) && crop.length === 4 &&
    crop.every(part => Number.isFinite(part) && part >= 0 && part <= 99) &&
    crop[0] + crop[2] <= 99 && crop[1] + crop[3] <= 99
}

function validDial(value: unknown, fallback: DialStyle): boolean {
  if (!isRecord(value)) return false
  const { numbering, indexes, angles } = value
  const isFiniteRecord = (record: unknown) => isRecord(record) && Object.values(record).every(Number.isFinite)
  const validOverrides = (settings: unknown, key: string) => {
    if (settings === undefined) return true
    if (!isRecord(settings)) return false
    const items = settings[key]
    return items === undefined || (isRecord(items) && Object.values(items).every(isRecord))
  }
  const validMarkEffects = (settings: unknown, key: string) => {
    if (settings === undefined) return true
    if (!isRecord(settings)) return false
    const entries = settings[key]
    return entries === undefined || (isRecord(entries) && Object.values(entries).every(item => isRecord(item) && validArtEffects(item)))
  }
  return Object.entries(fallback).every(([key, defaultValue]) => value[key] === undefined ||
    typeof value[key] === typeof defaultValue) &&
    (value.insetPx === undefined || typeof value.insetPx === 'number' && value.insetPx >= 8 && value.insetPx <= 109) &&
    (angles === undefined || isFiniteRecord(angles)) &&
    validOverrides(numbering, 'hours') && validMarkEffects(indexes, 'items') && validMarkEffects(indexes, 'groups')
}

function validateSavedLayerList(rawLayers: unknown, baseLayers: Layer[], canvas: Pair): void {
  if (!Array.isArray(rawLayers)) throw new Error('Formato de capas no compatible.')
  const baseById = new Map(baseLayers.map(layer => [layer.id, layer]))
  baseById.set('digital', digitalLayer(canvas))
  baseById.set('progress', createProgressLayer(canvas))
  const seen = new Set<LayerId>()
  let extras = 0
  for (const saved of rawLayers) {
    if (isRecord(saved) && typeof saved.id === 'string' && /^extra-(letters|background|numbers|ticks)-[a-f0-9]{12}$/.test(saved.id)) {
      const id = saved.id as LayerId
      if (layerKind(id) !== 'letters' && ++extras > 32) throw new Error('El proyecto supera las 32 capas decorativas adicionales sin contar los textos.')
      const template = baseById.get(layerKind(id))!
      baseById.set(id, { ...template, id })
    }
    const base = isRecord(saved) ? baseById.get(saved.id as LayerId) : undefined
    if (!base || seen.has(base.id)) throw new Error('El proyecto tiene una capa desconocida o duplicada.')
    seen.add(base.id)
    if (base.id === 'digital' && !validDigital(saved.digital, canvas)) {
      throw new Error('Los ajustes de la hora digital no caben en el lienzo.')
    }
    if (base.id === 'progress' && saved.progress !== undefined) {
      if (!isRecord(saved.progress) || !Array.isArray(saved.progress.items) ||
          saved.progress.items.length > MAX_PROGRESS_WIDGETS ||
          !saved.progress.items.every((item: unknown) => validProgressItem(item, canvas))) {
        throw new Error('Los ajustes de barras o arcos no son válidos.')
      }
    }
    const fitsCanvas = (size: unknown) => isSize(size) && size.every((part, index) => part <= canvas[index])
    if ((saved.size !== undefined && !fitsCanvas(saved.size)) ||
        (saved.transform !== undefined && !isTransform(saved.transform))) {
      throw new Error('Dimensiones o transformación inválidas en ' + base.label + '.')
    }
    if (base.dial && saved.dial !== undefined && !validDial(saved.dial, base.dial)) {
      throw new Error('Ajustes de dial inválidos en ' + base.label + '.')
    }
    if (base.data && isRecord(saved.data) && !validArtEffects(saved.data, 4, 6)) {
      throw new Error('Efectos inválidos en la capa Datos.')
    }
    if (saved.libraries === undefined) continue
    if (!isRecord(saved.libraries)) throw new Error('Biblioteca inválida en ' + base.label + '.')
    for (const [slot, lib] of Object.entries(saved.libraries)) {
      if (!isRecord(lib) || !Array.isArray(lib.entries)) throw new Error('Biblioteca inválida en ' + base.label + '.')
      if (lib.effects !== undefined && (!isRecord(lib.effects) || !validArtEffects(lib.effects))) {
        throw new Error('Efectos de imagen inválidos en ' + base.label + '.')
      }
      const ids = new Set<string>()
      const hasSample = base.libraries[slot]?.entries.some(art => art.id === 'sample')
      for (const art of lib.entries) {
        if (!isRecord(art) || typeof art.id !== 'string' || !art.id || ids.has(art.id) ||
            (art.id === 'sample' ? !hasSample : typeof art.png !== 'string' || !art.png)) {
          throw new Error('Recurso faltante o duplicado en ' + base.label + '.')
        }
        ids.add(art.id)
      }
      if (lib.active != null && (typeof lib.active !== 'string' || !ids.has(lib.active))) {
        throw new Error('Recurso seleccionado no encontrado en ' + base.label + '.')
      }
      if (lib.placements !== undefined && (!isRecord(lib.placements) ||
          Object.values(lib.placements).some(item => !isRecord(item) || !fitsCanvas(item.size) || !isTransform(item.transform)))) {
        throw new Error('Ajuste de imagen inválido en ' + base.label + '.')
      }
    }
  }
  if (seen.has('digital') && [...seen].some(id => !isExtra(id) && !['background', 'digital', 'data', 'progress'].includes(id))) {
    throw new Error('Este perfil experimental admite Fondo, Hora digital, Datos y Progreso.')
  }
}

export function readProject(raw: string, baseLayers: Layer[], canvas: Pair): ProjectFile {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    throw new Error('El archivo no es un proyecto JSON válido.')
  }
  if (!isRecord(parsed) || parsed.version !== PROJECT_VERSION || !Array.isArray(parsed.layers)) {
    throw new Error('Formato de proyecto no compatible (se esperaba version: ' + PROJECT_VERSION + ').')
  }
  validateSavedLayerList(parsed.layers, baseLayers, canvas)
  if (parsed.aod !== undefined) validateSavedLayerList(parsed.aod, baseLayers, canvas)
  if (parsed.fonts !== undefined && (!Array.isArray(parsed.fonts) || parsed.fonts.some(font =>
      !isRecord(font) || typeof font.family !== 'string' || !font.family ||
      typeof font.label !== 'string' || typeof font.data !== 'string' || !font.data))) {
    throw new Error('El proyecto contiene una fuente inválida.')
  }
  return parsed as unknown as ProjectFile
}

async function hydrateLayers(savedList: SavedLayer[], baseLayers: Layer[], profile: Profile): Promise<Layer[]> {
  const savedById = new Map<LayerId, SavedLayer>()
  for (const item of savedList) {
    if (item && typeof item.id === 'string') savedById.set(item.id, item)
  }

  const layers: Layer[] = []
  const progressBase = baseLayers.find(layer => layer.id === 'progress') ?? createProgressLayer(profile.canvas)
  const templates = savedById.has('digital')
    ? [baseLayers.find(layer => layer.id === 'background')!, digitalLayer(profile.canvas),
      baseLayers.find(layer => layer.id === 'data')!, progressBase]
    : baseLayers.some(l => l.id === 'progress') ? baseLayers : [...baseLayers, progressBase]
  const extras = savedList.filter(item => isExtra(item.id)).map(item => {
    const template = baseLayers.find(base => base.id === layerKind(item.id))!
    return { ...template, id: item.id, label: typeof item.label === 'string' ? item.label.slice(0, 60) : template.label }
  })
  const order = Array.from(savedById.keys())
  const art = [...templates.filter(item => decorative(item.id)), ...extras]
  const artById = new Map(art.map(layer => [layer.id, layer]))
  const orderedArt = order
    .map(id => artById.get(id))
    .filter((item): item is Layer => Boolean(item))
  for (const [defaultIndex, item] of art.entries()) {
    if (!savedById.has(item.id)) {
      orderedArt.splice(Math.min(defaultIndex, orderedArt.length), 0, item)
    }
  }
  for (const base of [...orderedArt, ...templates.filter(item => !decorative(item.id))]) {
    const saved = savedById.get(base.id)
    if (!saved) {
      layers.push(base)
      continue
    }
    const libraries: Record<string, Library> = Object.create(null)
    for (const [slot, savedLib] of Object.entries(saved.libraries ?? {})) {
      const entries = []
      const sampleArt = base.libraries[slot]?.entries.find(art => art.id === 'sample')
      for (const art of savedLib.entries) {
        if (art.id === 'sample' && sampleArt) {
          entries.push(sampleArt)
        } else {
          const image = await decodeImage('data:image/png;base64,' + art.png)
          if (art.png) projectImages.set(image, art.png)
          entries.push({ id: art.id, name: art.name || 'Imagen', image })
        }
      }
      libraries[slot] = { entries, active: savedLib.active ?? null, placements: savedLib.placements, effects: savedLib.effects }
    }

    const resized = customSize(base.id) && Array.isArray(saved.size) && saved.size.length === 2
      ? resizeLayer(base, [saved.size[0], saved.size[1]], profile.center)
      : base
    layers.push({
      ...resized,
      locked: saved.locked === true,
      visible: typeof saved.visible === 'boolean' ? saved.visible : base.visible,
      transform: saved.transform ?? base.transform,
      dial: saved.dial ? { ...base.dial, ...saved.dial } : base.dial,
      data: saved.data ? { ...base.data, ...saved.data } : base.data,
      progress: base.id === 'progress' ? (saved.progress ?? base.progress ?? { items: [] }) : undefined,
      digital: base.digital ? saved.digital : undefined,
      libraries: saved.libraries !== undefined ? libraries : base.libraries,
    })
  }
  return layers
}

export async function parseProject(
  raw: string, baseLayers: Layer[], profile: Profile,
): Promise<{ name?: string; layers: Layer[]; aodLayers?: Layer[]; fonts: FontOption[] }> {
  const parsed = readProject(raw, baseLayers, profile.canvas)
  for (const layer of [...parsed.layers, ...(parsed.aod ?? [])]) {
    if (layer.data?.modules !== undefined) checkModules(layer.data.modules, profile.complications)
  }
  const nextFonts: FontOption[] = [...builtInFonts]
  if (Array.isArray(parsed.fonts)) {
    for (const font of parsed.fonts) {
      if (!font?.family || !font?.label || !font?.data) continue
      const face = new FontFace(font.family, base64ToBytes(font.data), { weight: '100 900' })
      document.fonts.add(await face.load())
      if (!nextFonts.some(item => item.family === font.family)) {
        nextFonts.push({ family: font.family, label: font.label, data: font.data })
      }
    }
  }
  const layers = await hydrateLayers(parsed.layers, baseLayers, profile)
  const aodLayers = parsed.aod?.length ? await hydrateLayers(parsed.aod, baseLayers, profile) : undefined
  return { name: typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name.trim() : undefined,
    layers, aodLayers, fonts: nextFonts }
}
