import { checkedResponse, createBlankLayers, decodeImage, type LayerId, type ModulePosition, type NumberMode, type Profile } from './model'
import { checkModules } from './modules'
import { selectVariant } from './tabs'

interface Pack {
  assets: { layer: LayerId; slot: string; name: string; png: string }[]
  warnings: string[]
  manifest: { name?: string; modules?: Omit<ModulePosition, 'visible'>[]; numbers?: NumberMode; insetPx?: number }
}

export const isPack = (file: File) => /\.zip$/i.test(file.name) || file.type === 'application/zip'

export async function unpack(file: File, profile: Profile) {
  if (file.size > profile.maxUpload) throw new Error('El ZIP supera el límite de carga.')
  const response = await checkedResponse(await fetch('/api/import-pack', {
    method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: file,
  }))
  const { assets, manifest, warnings }: Pack = await response.json()
  const layers = await createBlankLayers(profile)
  const modules = manifest.modules?.map(item => ({ ...item, visible: true }))
  if (modules) checkModules(modules, profile.complications)
  for (const [index, layer] of layers.entries()) {
    // A partial extraction must never present the blank template hands as imported artwork.
    layer.visible = false
    // Missing pieces stay empty even in the ZIP of individual layers.
    layer.libraries = { main: { entries: [], active: null } }
    layer.locked = false
    if (layer.data && modules?.length) {
      layer.visible = true
      layer.data.modules = modules
    }
    const pieces = assets.filter(asset => asset.layer === layer.id)
    if (layer.dial && (layer.id === 'numbers' || layer.id === 'ticks')) {
      const inset = manifest.insetPx ?? 18
      layer.dial.shape = 'roundedRect'
      layer.dial.insetPx = layer.id === 'ticks' ? inset : Math.min(109, inset + 31)
      if (layer.id === 'numbers') {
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
      const next = { ...layers[index], visible: true, libraries: { ...layers[index].libraries,
        [slot]: { active: null, entries: [art] } } }
      layers[index] = selectVariant(next, slot, art.id, profile)
    }
  }
  const name = (manifest.name?.trim() || file.name.replace(/\.zip$/i, '').replaceAll('_', ' ').trim() || 'Esfera').slice(0, 60)
  return { name, layers, warnings, count: assets.length }
}
