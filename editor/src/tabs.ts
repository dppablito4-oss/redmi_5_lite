import {
  activeArt,
  customSize,
  decorative,
  defaultTransform,
  library,
  resizeLayer,
  type DialStyle,
  type Layer,
  type LayerId,
  type Profile,
} from './model'

export const MAX_HISTORY = 40
export const COALESCE_MS = 600

export interface InitialTab {
  id: string
  name: string
  layers: Layer[]
  aodLayers?: Layer[]
  closed?: boolean
  etag?: string
}

export interface TabDoc {
  id: string
  name: string
  selected: LayerId
  past: Layer[][]
  present: Layer[]
  future: Layer[][]
  aodLayers?: Layer[]
}

export interface CoalesceState {
  key: string
  at: number
}

export function normalizeRotation(degrees: number): number {
  return ((((degrees + 180) % 360) + 360) % 360) - 180
}

export function nextTabName(prefix: string, tabs: Pick<TabDoc, 'name'>[]): string {
  const used = new Set(tabs.map(tab => tab.name))
  let index = 1
  while (used.has(prefix + ' ' + index)) index++
  return prefix + ' ' + index
}

export function uniqueTabName(base: string, existing: Pick<TabDoc, 'name'>[]): string {
  const clean = base.trim().slice(0, 60) || 'Esfera'
  const used = new Set(existing.map(tab => tab.name))
  if (!used.has(clean)) return clean
  let index = 2
  while (used.has(clean.slice(0, 56).trimEnd() + ' ' + index)) index++
  return clean.slice(0, 56).trimEnd() + ' ' + index
}

export function packProjectName(
  manifestName: string | undefined,
  filename: string,
  existing: Pick<TabDoc, 'name'>[],
): string {
  const fromJson = manifestName?.trim()
  if (fromJson) return uniqueTabName(fromJson, existing)
  const cleaned = filename
    .replace(/\.zip$/i, '')
    .replace(/^watchface[_ -]?assets[_ -]?/i, '')
    .replaceAll('_', ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return cleaned ? uniqueTabName(cleaned, existing) : nextTabName('Esfera', existing)
}

export function selectVariant(layer: Layer, slot: string, id: string | null, profile: Profile): Layer {
  const current = library(layer, slot)
  if (current.active === id) return layer
  const updated = { ...current, active: id }
  if (slot !== 'main') {
    const generated = selectVariant(layer, 'main', null, profile)
    return { ...generated, libraries: { ...generated.libraries, [slot]: updated } }
  }

  const placements = {
    ...current.placements,
    [current.active ?? 'generated']: { size: layer.size, transform: layer.transform },
  }
  const variant = { ...layer, libraries: { ...layer.libraries, main: { ...updated, placements } } }
  const saved = placements[id ?? 'generated']
  if (saved) return { ...resizeLayer(variant, saved.size, profile.center), transform: saved.transform }

  const image = activeArt(variant)?.image
  if (image && customSize(layer.id)) {
    const fit = Math.min(1, profile.canvas[0] / image.width, profile.canvas[1] / image.height)
    const width = Math.max(1, Math.round(image.width * fit))
    const height = Math.max(1, Math.round(image.height * fit))
    const next = resizeLayer(variant, [Math.max(layer.size[0], width), Math.max(layer.size[1], height)], profile.center)
    return { ...next, transform: { ...defaultTransform(next), width, height } }
  }
  return { ...variant, transform: defaultTransform(variant, image) }
}

export function removeVariantFromLayer(layer: Layer, slot: string, id: string, profile: Profile): Layer {
  if (id === 'sample' || id === 'blank') return layer
  const current = library(layer, slot)
  const entries = current.entries.filter(art => art.id !== id)
  const active = current.active === id ? entries[0]?.id ?? null : current.active
  const next = slot === 'main' ? selectVariant(layer, slot, active, profile) : layer
  const placements = { ...library(next, slot).placements }
  delete placements[id]
  const updated = { ...next, libraries: { ...next.libraries, [slot]: { entries, active, placements } } }
  const numbering = updated.dial?.numbering
  const hour = slot.startsWith('hour-') ? Number(slot.slice(5)) : -1
  const override = numbering?.hours?.[hour]
  if (!active && updated.dial && override?.mode === 'image') {
    updated.dial = {
      ...updated.dial,
      numbering: {
        ...numbering,
        hours: { ...numbering?.hours, [hour]: { ...override, mode: undefined } },
      },
    }
  }
  return updated
}

export function applyDialUpdate(layer: Layer, update: Partial<DialStyle>): Layer {
  if (!layer.dial) return layer
  const { text } = update
  if (text === undefined || text === layer.dial.text) return { ...layer, dial: { ...layer.dial, ...update } }
  // Letter art is stored by position; keep it only where the same letter is still in that position.
  const before = Array.from(layer.dial.text)
  const after = Array.from(text)
  const libraries = Object.fromEntries(Object.entries(layer.libraries).filter(([slot]) => {
    if (!slot.startsWith('letter-')) return true
    const index = Number(slot.slice(7))
    return before[index] === after[index]
  }))
  return { ...layer, libraries, dial: { ...layer.dial, ...update } }
}

export function reorderDecorativeLayers(layers: Layer[], id: LayerId, to: LayerId | boolean): Layer[] | null {
  const source = layers.find(item => item.id === id)
  if (!source || source.locked || !decorative(id)) return null
  const art = layers.filter(item => decorative(item.id))
  const index = typeof to === 'boolean' ? (to ? art.length - 1 : 0) : art.findIndex(item => item.id === to)
  if (index < 0 || index === art.indexOf(source)) return null
  art.splice(art.indexOf(source), 1)
  art.splice(index, 0, source)
  return [...art, ...layers.filter(item => !decorative(item.id))]
}

export function appendTabState(tabs: TabDoc[], added: TabDoc): TabDoc[] {
  return [...tabs, added]
}

export function reloadTabState(tabs: TabDoc[], id: string, name: string, layers: Layer[], aodLayers?: Layer[]): TabDoc[] {
  return tabs.map(tab => {
    if (tab.id !== id) return tab
    const selected = layers.some(layer => layer.id === tab.selected) ? tab.selected : 'background'
    const base: TabDoc = { ...tab, name, selected, present: layers, past: [], future: [] }
    if (aodLayers !== undefined) base.aodLayers = aodLayers
    else delete base.aodLayers
    return base
  })
}

export function closeTabState(
  tabs: TabDoc[],
  id: string,
  activeTabId: string,
  replacement?: TabDoc,
): { closedTab: TabDoc; remaining: TabDoc[]; nextActiveId: string; addedReplacement: boolean } | null {
  const closedTab = tabs.find(tab => tab.id === id)
  if (!closedTab) return null
  const remaining = tabs.filter(tab => tab.id !== id)
  let addedReplacement = false
  if (!remaining.length && replacement) {
    remaining.push(replacement)
    addedReplacement = true
  }
  const nextActiveId = activeTabId === id
    ? remaining[remaining.length - 1].id
    : activeTabId
  return { closedTab, remaining, nextActiveId, addedReplacement }
}

export function pushLayerHistory(
  tab: TabDoc,
  next: Layer[],
  coalesce: CoalesceState,
  coalesceKey: string | undefined,
  now: number,
): { tab: TabDoc; coalesce: CoalesceState } {
  if (next === tab.present) return { tab, coalesce }
  if (coalesceKey && coalesce.key === coalesceKey && now - coalesce.at < COALESCE_MS) {
    return { tab: { ...tab, present: next }, coalesce: { key: coalesceKey, at: now } }
  }
  const past = tab.past.length >= MAX_HISTORY
    ? [...tab.past.slice(tab.past.length - MAX_HISTORY + 1), tab.present]
    : [...tab.past, tab.present]
  return {
    tab: { ...tab, past, present: next, future: [] },
    coalesce: { key: coalesceKey ?? '', at: now },
  }
}

export function undoTab(tab: TabDoc): TabDoc {
  if (!tab.past.length) return tab
  const previous = tab.past[tab.past.length - 1]
  return { ...tab, past: tab.past.slice(0, -1), present: previous, future: [tab.present, ...tab.future] }
}

export function redoTab(tab: TabDoc): TabDoc {
  if (!tab.future.length) return tab
  const next = tab.future[0]
  return { ...tab, past: [...tab.past, tab.present], present: next, future: tab.future.slice(1) }
}
