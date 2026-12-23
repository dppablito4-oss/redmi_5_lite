import type { Layer, Profile } from './model'
import { AOD_DATE_MODULES, checkModules, positions, replaceModule } from './modules'
import { makeProgressId, MAX_PROGRESS_WIDGETS, progressSources } from './progress'

function moduleSlots(id: string) {
  return [`icon-${id}`, `panel-${id}`, ...Array.from({ length: 10 }, (_, i) => `digit-${id}-${i}`),
    ...Array.from({ length: 7 }, (_, i) => `weekday-${id}-${i}`),
    ...Array.from({ length: 12 }, (_, i) => `month-${id}-${i + 1}`)]
}

export function widgetPreset(layer: Layer, id: string, profile: Profile): Layer {
  const libraries: Layer['libraries'] = {}
  if (layer.data) {
    const item = positions(layer.data, profile.complications).find(entry => entry.id === id)
    if (!item?.visible) throw new Error('Selecciona un indicador visible.')
    for (const slot of moduleSlots(id)) {
      if (layer.libraries[slot]) libraries[slot] = layer.libraries[slot]
    }
    if (!libraries[`panel-${id}`] && layer.libraries['panel-default']) {
      libraries[`panel-${id}`] = layer.libraries['panel-default']
    }
    // Resolve inherited presentation so the widget has the same style in another project.
    const { font, valueColor, labelColor, showPanels, panelFill, panelBorder,
      bevel, aboveHands, strokePx, halo, effectColor } = layer.data
    const style = { font, valueColor, labelColor, showPanels, panelFill, panelBorder,
      bevel, aboveHands, strokePx, halo, effectColor, ...item.style }
    return { ...layer, libraries, data: { ...layer.data, modules: [{ ...item, style }] } }
  }
  const item = layer.progress?.items.find(entry => entry.id === id)
  if (!item) throw new Error('Selecciona una barra o un arco.')
  const slot = 'progress-' + id
  if (layer.libraries[slot]) libraries[slot] = layer.libraries[slot]
  return { ...layer, libraries, progress: { items: [item] } }
}

export function applyWidgetPreset(
  layers: Layer[], preset: Layer, profile: Profile, aod: boolean,
): { layers: Layer[]; id: string } {
  const target = layers.find(layer => layer.id === preset.id)
  if (!target || target.locked) throw new Error('La capa de destino no está disponible o está bloqueada.')
  const libraries = { ...target.libraries }
  let id: string
  let updated: Layer
  if (preset.id === 'data' && target.data && preset.data?.modules?.length === 1) {
    const [item] = preset.data.modules
    if (!item.visible || !positions(target.data, profile.complications).some(entry => entry.id === item.id)) {
      throw new Error('El archivo no contiene un indicador válido.')
    }
    if (aod && (!layers.some(layer => layer.digital) || !AOD_DATE_MODULES.has(item.id))) {
      throw new Error('En AOD digital se pueden copiar los indicadores de calendario.')
    }
    id = item.id
    const existing = positions(target.data, profile.complications)
    const modules = replaceModule(aod && !target.visible ? existing.map(entry => ({ ...entry, visible: false })) : existing, item)
    checkModules(modules, profile.complications)
    for (const slot of moduleSlots(id)) {
      if (preset.libraries[slot]) libraries[slot] = preset.libraries[slot]
      else delete libraries[slot]
    }
    updated = { ...target, libraries, visible: true, data: { ...target.data, modules } }
  } else if (preset.id === 'progress' && preset.progress?.items.length === 1) {
    if (aod) throw new Error('Las barras y los arcos se pueden copiar a la pantalla Activa.')
    const items = target.progress?.items ?? []
    if (items.length >= MAX_PROGRESS_WIDGETS) throw new Error('Ya hay ocho arcos o barras en esta pantalla.')
    const [item] = preset.progress.items
    if (!progressSources(profile).some(source => source.code === item.source)) throw new Error('Fuente de progreso desconocida.')
    do { id = makeProgressId() } while (items.some(entry => entry.id === id))
    const texture = preset.libraries['progress-' + item.id]
    if (texture) libraries['progress-' + id] = texture
    updated = { ...target, libraries, visible: true, progress: { items: [...items, { ...item, id }] } }
  } else {
    throw new Error('El archivo debe contener un indicador, una barra o un arco.')
  }
  return { layers: layers.map(layer => layer.id === target.id ? updated : layer), id }
}
