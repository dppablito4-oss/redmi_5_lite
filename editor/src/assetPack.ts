import type { Files } from './exchange/project'
import { checkedResponse, clamp, createBlankLayers, decodeImage, type DataStyle, type FontOption, type Layer, type LayerId, type ModulePosition, type NumberMode, type Profile } from './model'
import type { ProgressItem } from './progress'
import { packDialFontSize } from './dial'
import { checkModules } from './modules'
import { base64ToBytes } from './projectFile'
import { packProjectName, selectVariant } from './tabs'

interface PackFont {
  name: string
  family: string
  label: string
  data: string
}

interface Pack {
  assets: { layer: LayerId | 'aod_background'; slot: string; name: string; png: string }[]
  fonts?: PackFont[]
  warnings: string[]
  manifest: {
    name?: string
    modules?: (Omit<ModulePosition, 'visible'>)[]
    dataStyle?: Partial<DataStyle>
    progress?: ProgressItem[]
    aod?: boolean
    numbers?: NumberMode
    insetPx?: number
    fonts?: { numbers?: string; data?: string }
  }
}

export const isPack = (file: File) => /\.zip$/i.test(file.name) || file.type === 'application/zip'

export async function unpack(file: File, profile: Profile, existingTabs: { name: string }[] = []) {
  if (file.size > profile.maxUpload) throw new Error('El ZIP supera el límite de carga.')
  const response = await checkedResponse(await fetch('/api/import-pack', {
    method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: file,
  }))
  const result: Pack | { bundle: Files } = await response.json()
  if ('bundle' in result) return result
  const { assets, fonts: packFonts = [], manifest, warnings } = result
  const loadedFonts: FontOption[] = []
  const familyByName = new Map<string, string>()
  for (const font of packFonts) {
    const family = font.family + '-' + crypto.randomUUID().slice(0, 8)
    const face = await new FontFace(family, base64ToBytes(font.data), { weight: '100 900' }).load().catch(() => {
      throw new Error('No se pudo cargar la fuente del ZIP: ' + font.name)
    })
    document.fonts.add(face)
    familyByName.set(font.name.toLowerCase(), family)
    loadedFonts.push({ family, label: font.label, data: font.data })
  }
  const numbersFont = manifest.fonts?.numbers ? familyByName.get(manifest.fonts.numbers.toLowerCase()) : undefined
  const dataFont = manifest.fonts?.data ? familyByName.get(manifest.fonts.data.toLowerCase()) : undefined
  const layers = await createBlankLayers(profile)
  const modules = manifest.modules?.map(item => ({ ...item, visible: true }))
  if (modules) checkModules(modules, profile.complications)
  for (const [index, layer] of layers.entries()) {
    // A partial extraction must never present the blank template hands as imported artwork.
    layer.visible = false
    // Missing pieces stay empty even in the ZIP of individual layers.
    layer.libraries = layer.data || layer.dial || layer.progress ? {} : { main: { entries: [], active: null } }
    layer.locked = false
    if (layer.data) {
      if (manifest.dataStyle) layer.data = { ...layer.data, ...manifest.dataStyle }
      if (dataFont) layer.data.font = dataFont
      if (modules) {
        layer.visible = modules.length > 0
        layer.data.modules = modules
      }
    }
    if (layer.progress && manifest.progress?.length) {
      layer.progress = { items: manifest.progress }
      layer.visible = true
    }
    const pieces = assets.filter(asset => asset.layer === layer.id)
    if (layer.dial && (layer.id === 'numbers' || layer.id === 'ticks')) {
      const inset = manifest.insetPx ?? 18
      layer.dial.shape = 'roundedRect'
      layer.dial.insetPx = layer.id === 'ticks' ? inset : Math.min(109, inset + 31)
      if (layer.id === 'numbers') {
        if (numbersFont) layer.dial.font = numbersFont
        const mode = manifest.numbers ?? 'none'
        layer.visible = mode !== 'none'
        layer.dial.numbering = {
          mode: pieces.length && mode === 'none' ? 'arabic' : mode,
          hours: Object.fromEntries(Array.from({ length: 12 }, (_, i) => [i,
            pieces.some(p => p.slot === 'hour-' + i) ? { mode: 'image' } : mode === 'none' ? { mode: 'hidden' } : {}])),
        }
      } else if (pieces.length === 1) {
        layer.dial.indexes = { show: pieces[0].slot === 'major' ? 'hours' : 'minutes' }
      }
    }
    for (const { name, slot, png } of pieces) {
      const image = await decodeImage('data:image/png;base64,' + png)
      const art = { id: 'asset-' + crypto.randomUUID(), name, image }
      const keepVisible = layer.data ? layer.visible : layer.progress ? layer.visible : true
      const next = { ...layers[index], visible: keepVisible, libraries: { ...layers[index].libraries,
        [slot]: { active: null, entries: [art] } } }
      layers[index] = selectVariant(next, slot, art.id, profile)
      const dial = layers[index].dial
      if (dial && layers[index].id === 'ticks') {
        if (slot === 'major') {
          layers[index] = {
            ...layers[index],
            dial: {
              ...dial,
              majorWidth: clamp(image.width, 1, 70),
              majorLength: clamp(image.height, 1, 100),
            },
          }
        } else if (slot === 'minor') {
          layers[index] = {
            ...layers[index],
            dial: {
              ...dial,
              markWidth: clamp(image.width, 1, 50),
              markLength: clamp(image.height, 1, 80),
            },
          }
        }
      }
    }
    if (layers[index].id === 'numbers' && layers[index].dial) {
      const hourSizes = Object.entries(layers[index].libraries)
        .filter(([slot, lib]) => slot.startsWith('hour-') && lib.active)
        .map(([, lib]) => lib.entries.find(art => art.id === lib.active)?.image)
        .filter((img): img is HTMLImageElement => Boolean(img))
        .map(img => [img.width, img.height] as [number, number])
      if (hourSizes.length) {
        layers[index] = {
          ...layers[index],
          dial: { ...layers[index].dial!, fontSize: packDialFontSize(hourSizes) },
        }
      }
    }
  }
  const aodBgAsset = assets.find(asset => asset.layer === 'aod_background')
  let aodLayers: Layer[] | undefined
  if (aodBgAsset || manifest.aod) {
    aodLayers = layers.map(layer => {
      if (layer.id === 'second' || layer.id === 'data' || layer.id === 'progress') {
        return { ...layer, visible: false }
      }
      return { ...layer }
    })
    if (aodBgAsset) {
      const image = await decodeImage('data:image/png;base64,' + aodBgAsset.png)
      const art = { id: 'asset-' + crypto.randomUUID(), name: aodBgAsset.name, image }
      aodLayers = aodLayers.map(layer => {
        if (layer.id !== 'background') return layer
        const next = { ...layer, visible: true, libraries: { main: { active: null, entries: [art] } } }
        return selectVariant(next, 'main', art.id, profile)
      })
    }
  }
  const name = packProjectName(manifest.name, file.name, existingTabs)
  return { name, layers, aodLayers, warnings, count: assets.length, fonts: loadedFonts }
}
