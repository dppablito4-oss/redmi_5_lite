import { ArrowDownToLine, FilePlus2, FolderOpen, Moon, Upload, Pencil, Plus, RectangleVertical, CircleHelp, Redo2, Save, Sparkles, Undo2, Watch, X } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { measurePureBlack, sprite, type EditTool } from './canvas'
import { dataPreviewSprite } from './data'
import { createDigitalLayers, validDigital, type DigitalStyle } from './digital'
import { importBundleToNative } from './exchange/layers'
import { readFiles } from './exchange/project'
import { ExportDialog } from './ExportDialog'
import { DesktopSettings } from './DesktopSettings'
import { Inspector, type InspectorTab } from './Inspector'
import { LayerList } from './LayerList'
import { ToolRail, ContextBar, Presets, Shortcuts } from './StudioTools'
import { backgroundPreset, handPreset, reactor } from './presets'
import { decorative, indexCount, isExtra, layerKind, markGroupLabels } from './model'
import { Stage } from './Stage'
import { activeArt, asciiTitle, checkedResponse, createBlankLayers, customSize, decodeImage, defaultTransform,
  initialTime, isData, isProgress, isWidget, library, makeTabId, resizeLayer, slugForTitle,
  type Art, type DataStyle, type DialStyle, type FontOption, type Layer,
  type LayerId, type LayerPart, type Profile, type Rect, type Transform } from './model'
import { progressPreviewSprite, type ProgressStyle } from './progress'
import { isPack, unpack } from './assetPack'
import { hourImageSlot } from './numbering'
import { AOD_DATE_MODULES, positions } from './modules'
import { bytesToBase64, formatProjectSize, parseProject, projectBlob, readProject as readProjectFile, rememberProjectImage } from './projectFile'
import { applyWidgetPreset, widgetPreset } from './widgetPreset'
import { appendTabState, applyDialUpdate, closeTabState, nextTabName, pushLayerHistory, redoTab,
  reloadTabState, removeVariantFromLayer, reorderDecorativeLayers, selectVariant, undoTab, uniqueTabName,
  type CoalesceState, type InitialTab, type TabDoc } from './tabs'
import { useWorkspaceSync } from './useWorkspaceSync'
import { readProject, type WorkspaceVersion } from './workspace'

export type { InitialTab }

function thumbnailBounds(source: HTMLCanvasElement, trim: boolean): Rect {
  const { width, height } = source
  if (!trim) return [0, 0, width, height]
  const alpha = source.getContext('2d')!.getImageData(0, 0, width, height).data
  let left = width, top = height, right = 0, bottom = 0
  for (let index = 3; index < alpha.length; index += 4) {
    if (!alpha[index]) continue
    const x = ((index - 3) / 4) % width
    const y = Math.floor((index - 3) / (4 * width))
    left = Math.min(left, x)
    top = Math.min(top, y)
    right = Math.max(right, x + 1)
    bottom = Math.max(bottom, y + 1)
  }
  return right > left && bottom > top ? [left, top, right - left, bottom - top] : [0, 0, width, height]
}

function LayerThumbnail({ layer, profile }: { layer: Layer; profile: Profile }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const context = ref.current?.getContext('2d')
    if (!context) return
    const source = isData(layer.id)
      ? dataPreviewSprite(layer, profile.complications)
      : isProgress(layer.id)
        ? progressPreviewSprite(layer, profile)
        : sprite(layer)
    const bounds = thumbnailBounds(source, customSize(layer.id))
    const scale = Math.min(49 / bounds[2], 49 / bounds[3])
    const width = bounds[2] * scale
    const height = bounds[3] * scale
    context.clearRect(0, 0, 56, 56)
    context.drawImage(source, ...bounds, (56 - width) / 2, (56 - height) / 2, width, height)
  }, [layer, profile])
  return <canvas ref={ref} width={56} height={56} aria-hidden="true" />
}

export function Editor({ profile, sampleLayers, initialTabs, initialActiveId, initialFonts, restored, initialWorkspace }: {
  profile: Profile
  sampleLayers: Layer[]
  initialTabs: InitialTab[]
  initialActiveId: string
  initialFonts: FontOption[]
  restored: boolean
  initialWorkspace?: WorkspaceVersion
}) {
  const [tabs, setTabs] = useState<TabDoc[]>(() => initialTabs.filter(tab => !tab.closed).map(tab => ({
    id: tab.id, name: tab.name, selected: 'background', past: [], present: tab.layers, future: [], aodLayers: tab.aodLayers,
  })))
  const [closedTabs, setClosedTabs] = useState<{ id: string; name: string }[]>(() =>
    initialTabs.filter(tab => tab.closed).map(({ id, name }) => ({ id, name })))
  const closedTabsRef = useRef(closedTabs)
  const [compiler, setCompiler] = useState(profile.compiler)
  const [activeTabId, setActiveTabId] = useState(initialActiveId)
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameDraft, setRenameDraft] = useState('')
  const [tool, setTool] = useState<EditTool>('move')
  const [preview, setPreview] = useState(false)
  const [frame, setFrame] = useState(true)
  const [guides, setGuides] = useState(true)
  const [pan, setPan] = useState(false)
  const [space, setSpace] = useState(false)
  const [panel, setPanel] = useState(true)
  const [resources, setResources] = useState(false)
  const shortcuts = useRef<HTMLDialogElement>(null)
  const [focusMode, setFocusMode] = useState(false)
  const [partSelection, setPartSelection] = useState<{ tab: string; layer: LayerId; part: LayerPart }>()
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('transform')
  const [uploading, setUploading] = useState(false)
  const [fontOptions, setFonts] = useState<FontOption[]>(initialFonts)
  const [notice, setNotice] = useState({ text: '', error: false })

  const [screenMode, setScreenMode] = useState<'active' | 'aod'>('active')
  const activeTab = tabs.find(tab => tab.id === activeTabId) ?? tabs[0]
  const hasAod = Boolean(activeTab.aodLayers?.length)
  const editingAod = screenMode === 'aod' && hasAod
  const layers = editingAod ? activeTab.aodLayers! : activeTab.present
  const active = layers.find(layer => layer.id === activeTab.selected) ?? layers[0]
  const selected = active.id
  const activePart = partSelection?.tab === activeTab.id && partSelection.layer === selected ? partSelection.part : undefined
  const markIndex = activePart?.kind === 'marks' ? activePart.index : undefined
  const partSlot = activePart?.kind === 'marks' ? (markIndex === undefined ? activePart.group : 'mark-' + markIndex)
    : activePart?.kind === 'hour' ? 'hour-' + activePart.hour : 'main'
  const importTarget = markIndex !== undefined ? (indexCount(active.dial?.indexes) === 60 ? 'marca de ' + markIndex + ' s' : 'marca ' + (markIndex + 1))
    : activePart?.kind === 'marks' ? markGroupLabels[activePart.group].toLowerCase()
    : activePart?.kind === 'hour' ? 'número ' + (activePart.hour || 12) : active.label
  const [pureBlack, setPureBlack] = useState(() => measurePureBlack(profile, layers, initialTime))

  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const folderInput = useRef<HTMLInputElement>(null)
  const projectInput = useRef<HTMLInputElement>(null)
  const widgetInput = useRef<HTMLInputElement>(null)
  const tabList = useRef<HTMLDivElement>(null)
  const busy = useRef(false)
  const sampleLayersRef = useRef(sampleLayers)
  const coalesceRef = useRef<CoalesceState>({ key: '', at: 0 })
  const assetUrls = useRef(new Set<string>())
  const tabsRef = useRef(tabs)
  const activeTabIdRef = useRef(activeTab.id)
  const fontsRef = useRef(fontOptions)

  tabsRef.current = tabs
  activeTabIdRef.current = activeTab.id
  fontsRef.current = fontOptions

  const {
    flushDirty,
    scheduleSave,
    saveError,
    saveLabel,
    projectBytes,
    conflicts,
    projectRevisions,
    dirtyTabsRef,
    workspaceBaseline,
  } = useWorkspaceSync({
    initialTabs,
    initialActiveId,
    restored,
    initialWorkspace,
    activeTabId: activeTab.id,
    fontOptions,
    maxProjectBytes: profile.maxProjectBytes,
    tabsRef,
    activeTabIdRef,
    fontsRef,
    closedTabsRef,
    busyRef: busy,
    exportDialogRef: dialog,
    setNotice,
  })
  const activeConflict = conflicts.current.has(activeTab.id)
  const pendingConflict = tabs.find(tab => conflicts.current.has(tab.id))

  useLayoutEffect(() => {
    const rail = tabList.current
    const tab = rail?.querySelector<HTMLElement>('.active')
    if (!tab || !rail) return
    const reveal = () => {
      const box = tab.getBoundingClientRect()
      const bounds = rail.getBoundingClientRect()
      if (box.left < bounds.left) rail.scrollLeft += box.left - bounds.left
      else if (box.right > bounds.right) rail.scrollLeft += box.right - bounds.right
    }
    reveal()
    const observer = new ResizeObserver(reveal)
    observer.observe(rail)
    // A rename in another window can move this tab without changing its width.
    for (const item of rail.children) observer.observe(item)
    return () => observer.disconnect()
  }, [activeTab.id, tabs.length])

  useEffect(() => {
    const urls = assetUrls.current
    return () => { for (const url of urls) URL.revokeObjectURL(url) }
  }, [])

  useEffect(() => {
    const urls = assetUrls.current
    if (!urls.size) return
    const referenced = new Set<string>()
    for (const tab of tabs) {
      for (const stack of [tab.past, [tab.present], tab.future]) {
        for (const snapshot of stack) {
          for (const layer of snapshot) {
            for (const lib of Object.values(layer.libraries)) {
              for (const art of lib.entries) {
                if (art.image.src.startsWith('blob:')) referenced.add(art.image.src)
              }
            }
          }
        }
      }
    }
    for (const url of Array.from(urls)) {
      if (!referenced.has(url)) {
        URL.revokeObjectURL(url)
        urls.delete(url)
      }
    }
  }, [tabs])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setPureBlack(measurePureBlack(profile, layers, initialTime))
    }, 150)
    return () => window.clearTimeout(timer)
  }, [profile, layers])

  const commitLayers = useCallback((update: (previous: Layer[]) => Layer[], coalesceKey?: string,
    tabId = activeTabIdRef.current, destination = screenMode) => {
    const currentTab = tabsRef.current.find(tab => tab.id === tabId)
    if (!currentTab) return
    if (destination === 'aod' && currentTab.aodLayers?.length) {
      const nextAod = update(currentTab.aodLayers)
      if (nextAod === currentTab.aodLayers) return
      const nextTabs = tabsRef.current.map(tab => tab.id === tabId ? { ...tab, aodLayers: nextAod } : tab)
      tabsRef.current = nextTabs
      setTabs(nextTabs)
      scheduleSave(tabId)
      return
    }
    if (update(currentTab.present) === currentTab.present) return
    const nextTabs = tabsRef.current.map(tab => {
      if (tab.id !== tabId) return tab
      const next = update(tab.present)
      const result = pushLayerHistory(tab, next, coalesceRef.current, coalesceKey, Date.now())
      coalesceRef.current = result.coalesce
      return result.tab
    })
    tabsRef.current = nextTabs
    setTabs(nextTabs)
    scheduleSave(tabId)
  }, [scheduleSave, screenMode])

  const undo = useCallback(() => {
    const tabId = activeTabIdRef.current
    const currentTab = tabsRef.current.find(tab => tab.id === tabId)
    if (!currentTab || !currentTab.past.length) return
    coalesceRef.current = { key: '', at: 0 }
    setNotice(prev => prev.error ? prev : { text: '', error: false })
    const nextTabs = tabsRef.current.map(tab => tab.id === tabId ? undoTab(tab) : tab)
    tabsRef.current = nextTabs
    setTabs(nextTabs)
    scheduleSave(tabId)
  }, [scheduleSave])

  const redo = useCallback(() => {
    const tabId = activeTabIdRef.current
    const currentTab = tabsRef.current.find(tab => tab.id === tabId)
    if (!currentTab || !currentTab.future.length) return
    coalesceRef.current = { key: '', at: 0 }
    setNotice(prev => prev.error ? prev : { text: '', error: false })
    const nextTabs = tabsRef.current.map(tab => tab.id === tabId ? redoTab(tab) : tab)
    tabsRef.current = nextTabs
    setTabs(nextTabs)
    scheduleSave(tabId)
  }, [scheduleSave])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (busy.current || document.querySelector('dialog[open]')) return
      if ((!event.ctrlKey && !event.metaKey) || event.altKey) return
      const target = event.target as HTMLElement | null
      if (target && (target.tagName === 'TEXTAREA' || (target.tagName === 'INPUT' && ['text', 'number', 'time', 'search'].includes((target as HTMLInputElement).type)))) {
        return
      }
      const key = event.key.toLowerCase()
      if (key === 'z' && !event.shiftKey) {
        event.preventDefault()
        undo()
      } else if (key === 'y' || (key === 'z' && event.shiftKey)) {
        event.preventDefault()
        redo()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [undo, redo])

  function select(id: LayerId) {
    setPartSelection(undefined)
    if (id !== selected) {
      setInspectorTab(layers.find(layer => layer.id === id)?.dial ? 'dial' : 'transform')
      setTool('move')
    }
    const tabId = activeTabIdRef.current
    setTabs(previousTabs => previousTabs.map(tab => tab.id === tabId ? { ...tab, selected: id } : tab))
    setNotice(prev => prev.error ? prev : { text: '', error: false })
  }

  function selectLayerPart(layer: LayerId, part: LayerPart) {
    select(layer)
    setPartSelection({ tab: activeTab.id, layer, part })
  }

  function changeLayer(id: LayerId, update: (layer: Layer) => Layer, coalesceKey?: string, tabId?: string) {
    commitLayers(previous => {
      let changed = false
      const next = previous.map(layer => {
        if (layer.id !== id || layer.locked) return layer
        const updated = update(layer)
        if (updated !== layer) changed = true
        return updated
      })
      return changed ? next : previous
    }, coalesceKey, tabId)
  }

  function removeVariant(slot: string, id: string) {
    if (id === 'sample' || id === 'blank') return
    changeLayer(selected, layer => removeVariantFromLayer(layer, slot, id, profile))
    setNotice({ text: '', error: false })
  }

  function checkLayerBudget(tabId: string, id: LayerId, update: (layer: Layer) => Layer, fonts = fontsRef.current) {
    const tab = tabsRef.current.find(item => item.id === tabId)
    if (!tab) throw new Error('La pestaña ya no está abierta.')
    const replace = (layers: Layer[]) => layers.map(layer => layer.id === id ? update(layer) : layer)
    const aod = screenMode === 'aod' && tab.aodLayers
    projectBlob(aod ? tab.present : replace(tab.present), fonts, tab.name, profile.maxProjectBytes,
      aod ? replace(aod) : tab.aodLayers)
  }

  function editDigital(update: Partial<DigitalStyle>) {
    changeLayer('digital', item => {
      const digital = { ...item.digital, ...update }
      return validDigital(digital, profile.canvas) ? { ...item, digital } : item
    }, 'digital:' + activeTabIdRef.current + ':' + Object.keys(update).join(','))
  }

  function edit(id: LayerId, update: Partial<Transform>) {
    setNotice(prev => prev.error ? prev : { text: '', error: false })
    const key = 'transform:' + activeTabIdRef.current + ':' + id + ':' + Object.keys(update).sort().join(',')
    changeLayer(id, layer => ({ ...layer, transform: { ...layer.transform, ...update } }), key)
  }

  function editDial(id: LayerId, update: Partial<DialStyle>, tabId = activeTabIdRef.current) {
    const previous = tabsRef.current.find(tab => tab.id === tabId)?.present.find(layer => layer.id === id)?.dial
    const numbering = update.numbering
    const changedFont = update.font && update.font !== previous?.font
    const changedNumberFont = numbering?.font && numbering.font !== previous?.numbering?.font
    const changedHourFont = numbering?.hours && Object.entries(numbering.hours).some(([index, hour]) =>
      hour.font && hour.font !== previous?.numbering?.hours?.[Number(index)]?.font)
    if (changedFont || changedNumberFont || changedHourFont) {
      try {
        checkLayerBudget(tabId, id, layer => layer.dial ? { ...layer, dial: { ...layer.dial, ...update } } : layer)
      } catch (reason) {
        setNotice({ text: reason instanceof Error ? reason.message : 'No se pudo aplicar el cambio.', error: true })
        return
      }
    }
    setNotice(prev => prev.error ? prev : { text: '', error: false })
    const key = 'dial:' + tabId + ':' + id + ':' + Object.keys(update).sort().join(',')
    changeLayer(id, layer => applyDialUpdate(layer, update), key, tabId)
  }

  function editProgress(next: ProgressStyle, enableLayer = false, texture?: { slot: string; artId: string }) {
    const tabId = activeTabIdRef.current
    setNotice(prev => prev.error ? prev : { text: '', error: false })
    changeLayer('progress', layer => {
      const updated = { ...layer, visible: layer.visible || enableLayer, progress: next }
      return texture ? selectVariant(updated, texture.slot, texture.artId, profile) : updated
    }, enableLayer ? undefined : 'progress:' + tabId, tabId)
  }

  function createAod() {
    const tab = tabsRef.current.find(item => item.id === activeTabIdRef.current)
    if (!tab || tab.aodLayers?.length) return
    const aodLayers = tab.present.map(layer => {
      if (layer.data) return { ...layer, visible: false, data: { ...layer.data, modules: [] } }
      if (layer.id === 'second' || layer.id === 'progress') return { ...layer, visible: false }
      return { ...layer }
    })
    const nextTabs = tabsRef.current.map(item => item.id === tab.id ? { ...item, aodLayers, selected: 'background' as const } : item)
    tabsRef.current = nextTabs
    setTabs(nextTabs)
    setScreenMode('aod')
    scheduleSave(tab.id)
    setNotice({ text: 'Pantalla AOD creada (sin segundero). Edita las capas y exporta el BIN.', error: false })
  }

  function removeAod() {
    const tab = tabsRef.current.find(item => item.id === activeTabIdRef.current)
    if (!tab?.aodLayers?.length) return
    const nextTabs = tabsRef.current.map(item => item.id === tab.id ? { ...item, aodLayers: undefined, selected: 'background' as const } : item)
    tabsRef.current = nextTabs
    setTabs(nextTabs)
    setScreenMode('active')
    scheduleSave(tab.id)
    setNotice({ text: 'Pantalla AOD eliminada.', error: false })
  }

  function selectProgress() {
    setPanel(true)
    setResources(false)
    setFocusMode(false)
    chooseMode('move')
    select('progress')
    const item = layers.find(layer => layer.id === 'progress')
    if (item && !item.visible && !item.locked) changeLayer('progress', layer => ({ ...layer, visible: true }))
  }

  function editData(id: LayerId, update: Partial<DataStyle>, enableLayer = false) {
    const tabId = activeTabIdRef.current
    if (update.font) {
      try {
        checkLayerBudget(tabId, id, layer => layer.data ? { ...layer, data: { ...layer.data, ...update } } : layer)
      } catch (reason) {
        setNotice({ text: reason instanceof Error ? reason.message : 'No se pudo aplicar el cambio.', error: true })
        return
      }
    }
    setNotice(prev => prev.error ? prev : { text: '', error: false })
    const key = 'data:' + tabId + ':' + id + ':' + Object.keys(update).sort().join(',')
    changeLayer(id, layer => layer.data ? { ...layer, visible: layer.visible || enableLayer, data: { ...layer.data, ...update } } : layer, key, tabId)
  }

  function chooseMode(mode: EditTool) {
    setPan(false)
    setTool(mode)
    if (mode !== 'move') {
      setInspectorTab('transform')
      setPartSelection(undefined)
    }
    setPreview(false)
  }

  function switchTab(id: string) {
    if (id === activeTab.id) return
    coalesceRef.current = { key: '', at: 0 }
    setRenamingId(null)
    setScreenMode('active')
    setInspectorTab('transform')
    chooseMode('move')
    activeTabIdRef.current = id
    setActiveTabId(id)
    setNotice(prev => prev.error ? prev : { text: '', error: false })
    void flushDirty()
  }

  async function appendTab(name: string, present: Layer[], selected: LayerId = 'background', aodLayers?: Layer[]) {
    const id = makeTabId()
    const added: TabDoc = { id, name, selected, present, past: [], future: [], aodLayers }
    const nextTabs = appendTabState(tabsRef.current, added)
    tabsRef.current = nextTabs
    setTabs(nextTabs)
    activeTabIdRef.current = id
    setActiveTabId(id)
    scheduleSave(id)
    await flushDirty()
    return !dirtyTabsRef.current.has(id)
  }

  async function resolveConflict(asCopy: boolean) {
    const tab = tabsRef.current.find(item => item.id === activeTabIdRef.current)
    if (busy.current || !tab || !conflicts.current.has(tab.id)) return
    busy.current = true
    setUploading(true)
    const localRevision = dirtyTabsRef.current.get(tab.id)
    let savedCopy = ''
    try {
      if (asCopy) {
        const name = nextTabName(tab.name.slice(0, 46) + ' · copia', [...tabsRef.current, ...closedTabsRef.current])
        projectBlob(tab.present, fontsRef.current, name, profile.maxProjectBytes, tab.aodLayers)
        // Leave the original dirty unless its local snapshot is safely on disk.
        if (!(await appendTab(name, tab.present, tab.selected, tab.aodLayers))) return
        savedCopy = name
      }
      const { raw, etag } = await readProject(tab.id)
      const loaded = await parseProject(raw, sampleLayersRef.current, profile)
      if (dirtyTabsRef.current.get(tab.id) !== localRevision) {
        throw new Error('La pestaña cambió durante la recarga. Vuelve a intentarlo.')
      }
      const merged = [...fontsRef.current]
      for (const font of loaded.fonts) {
        if (font.data && !merged.some(item => item.family === font.family)) merged.push(font)
      }
      fontsRef.current = merged
      setFonts(merged)
      projectRevisions.current.set(tab.id, etag)
      dirtyTabsRef.current.delete(tab.id)
      conflicts.current.delete(tab.id)
      const name = loaded.name ?? tab.name
      workspaceBaseline.current = {
        ...workspaceBaseline.current,
        tabs: workspaceBaseline.current.tabs.map(item => item.id === tab.id ? { ...item, name } : item),
      }
      const nextTabs = reloadTabState(tabsRef.current, tab.id, name, loaded.layers, loaded.aodLayers)
      tabsRef.current = nextTabs
      setTabs(nextTabs)
      await flushDirty()
      setNotice({ text: savedCopy ? 'Copia guardada: ' + savedCopy : 'Versión guardada cargada: ' + name, error: false })
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'No se pudo resolver el conflicto.'
      setNotice({ text: savedCopy ? 'Copia guardada. El original sigue en conflicto. ' + message : message, error: true })
    } finally {
      busy.current = false
      setUploading(false)
    }
  }

  async function addTab(kind: 'blank' | 'template' | 'digital' | 'reactor') {
    if (busy.current) return
    busy.current = true
    setUploading(true)
    try {
      const nextLayers = kind === 'digital' ? await createDigitalLayers(profile)
        : kind === 'reactor' ? await reactor(sampleLayers, profile)
        : kind === 'blank' ? await createBlankLayers(profile) : sampleLayersRef.current
      const allTabs = [...tabsRef.current, ...closedTabsRef.current]
      const name = nextTabName(kind === 'digital' ? 'Núcleo' : kind === 'reactor' ? 'Reactor' : kind === 'blank' ? 'Esfera' : 'Orbita', allTabs)
      chooseMode('move')
      setInspectorTab('transform')
      setResources(false)
      if (await appendTab(name, nextLayers, kind === 'digital' ? 'digital' : 'background')) {
        setNotice({ text: (kind === 'blank' ? 'Nueva esfera en blanco: ' : 'Nueva plantilla: ') + name, error: false })
      }
    } catch (reason) {
      setNotice({ text: reason instanceof Error ? reason.message : 'No se pudo crear la pestaña.', error: true })
    } finally {
      busy.current = false
      setUploading(false)
    }
  }

  async function closeTab(id: string) {
    if (busy.current) return
    busy.current = true
    setUploading(true)
    try {
      const replacement = tabsRef.current.length === 1 ? {
        id: makeTabId(),
        name: nextTabName('Esfera', [...tabsRef.current, ...closedTabsRef.current]),
        selected: 'background' as const, past: [], future: [],
        present: await createBlankLayers(profile),
      } : undefined
      await flushDirty()
      if (dirtyTabsRef.current.has(id)) {
        setNotice({ text: 'No se pudo guardar esta esfera. La pestaña sigue abierta.', error: true })
        return
      }
      const closed = closeTabState(tabsRef.current, id, activeTabIdRef.current, replacement)
      if (!closed) return
      const { closedTab, remaining, nextActiveId, addedReplacement } = closed
      tabsRef.current = remaining
      setTabs(remaining)
      if (addedReplacement && replacement) {
        scheduleSave(replacement.id)
      }
      closedTabsRef.current = [...closedTabsRef.current, { id, name: closedTab.name }]
      setClosedTabs(closedTabsRef.current)
      activeTabIdRef.current = nextActiveId
      setActiveTabId(nextActiveId)
      setRenamingId(null)
      await flushDirty()
    } catch (reason) {
      setNotice({ text: reason instanceof Error ? reason.message : 'No se pudo cerrar la pestaña.', error: true })
    } finally {
      busy.current = false
      setUploading(false)
    }
  }

  async function reopenTab(id: string) {
    const closed = closedTabsRef.current.find(tab => tab.id === id)
    if (!closed || busy.current) return
    busy.current = true
    setUploading(true)
    try {
      const { raw, etag } = await readProject(id)
      const parsed = await parseProject(raw, sampleLayersRef.current, profile)
      const mergedFonts = [...fontsRef.current]
      for (const font of parsed.fonts) {
        if (font.data && !mergedFonts.some(item => item.family === font.family)) mergedFonts.push(font)
      }
      fontsRef.current = mergedFonts
      setFonts(mergedFonts)
      projectRevisions.current.set(id, etag)
      const name = parsed.name || closed.name
      closedTabsRef.current = closedTabsRef.current.filter(tab => tab.id !== id)
      setClosedTabs(closedTabsRef.current)
      // switchTab flushes immediately, before React commits the render.
      const nextTabs = appendTabState(tabsRef.current, {
        id, name, present: parsed.layers, aodLayers: parsed.aodLayers, selected: 'background', past: [], future: [],
      })
      tabsRef.current = nextTabs
      setTabs(nextTabs)
      switchTab(id)
    } catch (reason) {
      setNotice({ text: reason instanceof Error ? reason.message : 'No se pudo reabrir la pestaña.', error: true })
    } finally {
      busy.current = false
      setUploading(false)
    }
  }

  function startRename(tab: TabDoc) {
    setRenamingId(tab.id)
    setRenameDraft(tab.name)
  }

  function commitRename(id: string) {
    const trimmed = renameDraft.trim().slice(0, 60)
    setRenamingId(null)
    if (!trimmed) return
    const nextTabs = tabsRef.current.map(tab => tab.id === id ? { ...tab, name: trimmed } : tab)
    tabsRef.current = nextTabs
    setTabs(nextTabs)
    scheduleSave(id)
    void flushDirty()
    setNotice({ text: 'Renombrado a: ' + trimmed, error: false })
  }

  async function importImages(slot: string, files: File[]) {
    if (files.some(isPack)) {
      if (files.length !== 1) return setNotice({ text: 'Abre un solo ZIP a la vez.', error: true })
      return openProject(files[0])
    }
    const match = isData(active.id) ? /^(digit|weekday|month)-set:([a-zA-Z]+)$/.exec(slot) : null
    const setKind = match?.[1]
    const moduleId = match?.[2]
    const first = setKind === 'month' ? 1 : 0
    const setLength = setKind === 'month' ? 12 : setKind === 'weekday' ? 7 : 10
    if (setKind) {
      const expected = Array.from({ length: setLength }, (_, i) => `${first + i}.png`)
      const names = new Set(files.map(file => file.name.toLowerCase()))
      if (files.length !== setLength || expected.some(name => !names.has(name))) {
        return setNotice({ text: `Selecciona ${setLength} PNG, desde ${first}.png hasta ${first + setLength - 1}.png.`, error: true })
      }
    }
    const widgetArtSlot = (isData(active.id) && (setKind || slot.startsWith('icon-') || slot.startsWith('panel-')))
      || (isProgress(active.id) && slot.startsWith('progress-'))
    if (active.locked || busy.current || !files.length || (isWidget(active.id) && !widgetArtSlot)) return
    const target = active
    const tabId = activeTabIdRef.current
    busy.current = true
    setUploading(true)
    setNotice({ text: 'Importando en ' + target.label.toLowerCase() + '…', error: false })
    let imported = new Map<string, Art[]>()
    let count = 0
    const errors: string[] = []
    let committed = false

    function withImages(layer: Layer, additions: Map<string, Art[]>): Layer {
      let next = { ...layer, visible: true }
      for (const [destination, images] of additions) {
        const current = library(next, destination)
        next = selectVariant({ ...next, libraries: { ...next.libraries,
          [destination]: { ...current, entries: setKind ? images : [...current.entries, ...images] } } },
        destination, images[0].id, profile)
      }
      if ((slot === 'number-set' || slot.startsWith('hour-')) && next.dial) {
        const numbering = next.dial.numbering ?? {}
        const hours = { ...numbering.hours }
        for (const destination of additions.keys()) {
          const hour = Number(destination.slice('hour-'.length))
          hours[hour] = { ...hours[hour], mode: 'image' }
        }
        next = { ...next, dial: { ...next.dial, numbering: { ...numbering, hours } } }
      }
      if (setKind && next.data && additions.size === setLength) {
        const flag = setKind === 'digit' ? 'imageDigits' : setKind === 'weekday' ? 'imageWeekdays' : 'imageMonths'
        const modules = positions(next.data, profile.complications).map(item => item.id === moduleId
          ? { ...item, style: { ...item.style, [flag]: true } } : item)
        next = { ...next, data: { ...next.data, modules } }
      }
      return next
    }

    try {
      for (const file of files) {
        let url: string | undefined
        try {
          const destination = setKind ? `${setKind}-${moduleId}-${file.name.slice(0, -4)}`
            : slot === 'number-set' ? hourImageSlot(file.name) : slot
          if (!destination) throw new Error('Usa un nombre del 1 al 12, por ejemplo 04.png.')
          if (slot === 'number-set' && imported.has(destination)) throw new Error('Ya hay una imagen para esta hora.')
          if (file.size > profile.maxUpload) throw new Error('La imagen supera los ' + formatProjectSize(profile.maxUpload) + '.')
          const response = await checkedResponse(await fetch('/api/import', {
            method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: file,
          }))
          const png = await response.blob()
          url = URL.createObjectURL(png)
          const image = await decodeImage(url)
          if (setKind) {
            const sample = document.createElement('canvas')
            sample.width = 36; sample.height = 48
            const context = sample.getContext('2d')!
            context.drawImage(image, 0, 0, 36, 48)
            if (!context.getImageData(0, 0, 36, 48).data.some((alpha, index) => index % 4 === 3 && alpha > 0)) {
              throw new Error('La imagen no contiene píxeles visibles.')
            }
          }
          rememberProjectImage(image, await png.arrayBuffer())
          const art = { id: 'asset-' + crypto.randomUUID(), name: file.name, image }
          const candidate = new Map(imported)
          candidate.set(destination, [...(candidate.get(destination) ?? []), art])
          checkLayerBudget(tabId, target.id, layer => withImages(layer, candidate))
          imported = candidate
          count++
        } catch (reason) {
          if (url) URL.revokeObjectURL(url)
          errors.push(file.name + ': ' + (reason instanceof Error ? reason.message : 'No se pudo abrir la imagen.'))
        }
      }
      if (setKind && errors.length) throw new Error(errors.join(' '))
      if (count) {
        checkLayerBudget(tabId, target.id, layer => withImages(layer, imported))
        changeLayer(target.id, layer => withImages(layer, imported), undefined, tabId)
        committed = true
      }
      const success = count ? count + (count === 1 ? ' imagen añadida a ' : ' imágenes añadidas a ') + target.label.toLowerCase() + '.' : ''
      setNotice({ text: [success, ...errors].filter(Boolean).join(' '), error: errors.length > 0 })
    } catch (reason) {
      setNotice({ text: reason instanceof Error ? reason.message : 'No se pudieron añadir las imágenes.', error: true })
    } finally {
      for (const images of imported.values()) {
        for (const { image } of images) {
          if (committed) assetUrls.current.add(image.src)
          else URL.revokeObjectURL(image.src)
        }
      }
      busy.current = false
      setUploading(false)
    }
  }

  async function importFont(file: File) {
    if (busy.current) return
    const target = active.id
    const tabId = activeTabIdRef.current
    busy.current = true
    setUploading(true)
    try {
      if (file.size > 8 * 1024 * 1024) throw new Error('La fuente supera los 8 MB.')
      const buffer = await file.arrayBuffer()
      const font: FontOption = {
        family: 'esfera-font-' + crypto.randomUUID(),
        label: file.name,
        data: bytesToBase64(buffer),
      }
      const face = await new FontFace(font.family, buffer, { weight: '100 900' }).load().catch(() => {
        throw new Error('No se pudo cargar la fuente. Usa un archivo TTF, OTF, WOFF o WOFF2.')
      })
      const nextFonts = [...fontsRef.current, font]
      const withFont = (layer: Layer) => layer.data ? { ...layer, data: { ...layer.data, font: font.family } }
        : layer.dial ? { ...layer, dial: { ...layer.dial, font: font.family } } : layer
      checkLayerBudget(tabId, target, withFont, nextFonts)
      document.fonts.add(face)
      fontsRef.current = nextFonts
      setFonts(nextFonts)
      changeLayer(target, withFont, undefined, tabId)
      setNotice({ text: 'Fuente cargada: ' + file.name, error: false })
    } catch (reason) {
      setNotice({ text: reason instanceof Error ? reason.message : 'No se pudo cargar la fuente.', error: true })
    } finally {
      busy.current = false
      setUploading(false)
    }
  }

  function saveProject() {
    try {
      const filename = slugForTitle(activeTab.name) + '.esfera.json'
      const blob = projectBlob(activeTab.present, fontOptions, activeTab.name, profile.maxProjectBytes, activeTab.aodLayers)
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = filename
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      void flushDirty()
      setNotice({ text: (window.pywebview ? 'Respaldo preparado: ' : 'Respaldo descargado: ') + filename, error: false })
    } catch (reason) {
      setNotice({ text: reason instanceof Error ? reason.message : 'No se pudo guardar el proyecto.', error: true })
    }
  }

  function insertWidget(preset: Layer, destination: 'active' | 'aod', fonts = fontsRef.current) {
    const tab = tabsRef.current.find(item => item.id === activeTabIdRef.current)
    const target = destination === 'aod' ? tab?.aodLayers : tab?.present
    if (!tab || !target) throw new Error('La pantalla de destino no está disponible.')
    const plan = applyWidgetPreset(target, preset, profile, destination === 'aod')
    projectBlob(destination === 'active' ? plan.layers : tab.present, fonts, tab.name, profile.maxProjectBytes,
      destination === 'aod' ? plan.layers : tab.aodLayers)
    setFonts(fonts)
    fontsRef.current = fonts
    commitLayers(() => plan.layers, undefined, tab.id, destination)
    if (destination === screenMode) {
      selectLayerPart(preset.id, { kind: preset.id === 'data' ? 'module' : 'progress', id: plan.id })
    }
  }

  function shareWidget(id: string, operation: 'save' | 'duplicate' | 'other') {
    try {
      const preset = widgetPreset(active, id, profile)
      if (operation === 'save') {
        const name = active.id === 'data' ? profile.complications.modules.find(item => item.id === id)?.title ?? id : id
        const blob = projectBlob([preset], fontsRef.current, name, profile.maxProjectBytes)
        const url = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = url
        link.download = slugForTitle(name) + '.esfera-widget.json'
        link.click()
        window.setTimeout(() => URL.revokeObjectURL(url), 1000)
        setNotice({ text: 'Widget guardado con sus recursos.', error: false })
      } else {
        const destination = operation === 'duplicate' ? screenMode : editingAod ? 'active' : 'aod'
        insertWidget(preset, destination)
        setNotice({ text: destination === 'aod' ? 'Widget copiado a AOD.' : 'Widget copiado a Activa.', error: false })
      }
    } catch (reason) {
      setNotice({ text: reason instanceof Error ? reason.message : 'No se pudo compartir el widget.', error: true })
    }
  }

  function openSelection(event: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.currentTarget.files ?? [])
    event.currentTarget.value = ''
    if (files.length) void openProject(files[0], files)
  }

  async function openProject(file: File, selection: File[] = [file]) {
    if (busy.current) return
    busy.current = true
    setUploading(true)
    try {
      if (selection.length > 1 || /\.fprj$|^wfDef\.json$/i.test(file.name))
        file = await readFiles(selection, profile.maxUpload)
      if (file.size > profile.maxProjectBytes) throw new Error('El archivo supera el límite de ' + formatProjectSize(profile.maxProjectBytes) + '.')
      if (/\.esfera-widget\.json$/i.test(file.name)) {
        const raw = await file.text()
        const saved = readProjectFile(raw, sampleLayersRef.current, profile.canvas)
        if (saved.aod || saved.layers.length !== 1 || !['data', 'progress'].includes(saved.layers[0].id)) {
          throw new Error('El archivo debe contener un indicador, una barra o un arco.')
        }
        const loaded = await parseProject(raw, sampleLayersRef.current, profile)
        const preset = loaded.layers.find(layer => layer.id === saved.layers[0].id)!
        const merged = [...fontsRef.current]
        for (const font of loaded.fonts) {
          if (!merged.some(entry => entry.family === font.family)) merged.push(font)
        }
        insertWidget(preset, screenMode, merged)
        setNotice({ text: 'Widget cargado con sus recursos.', error: false })
        return
      }
      if (isPack(file)) {
        setNotice({ text: 'Validando recursos del ZIP…', error: false })
        const allTabs = [...tabsRef.current, ...closedTabsRef.current]
        const result = await unpack(file, profile, allTabs)
        if ('bundle' in result) {
          const imported = await importBundleToNative(result.bundle, profile)
          const name = uniqueTabName(imported.title, allTabs)
          const blob = projectBlob(imported.layers, fontsRef.current, name, profile.maxProjectBytes, imported.aodLayers)
          await parseProject(await blob.text(), sampleLayersRef.current, profile)
          setPreview(false)
          setPan(false)
          setTool('move')
          setInspectorTab('transform')
          const saved = await appendTab(name, imported.layers, 'background', imported.aodLayers)
          const extra = imported.aodLayers ? ' (con pantalla AOD)' : ''
          setNotice({ text: (saved ? 'Proyecto FPRJ 3652 importado: ' : 'Importado (guardado pendiente): ') + name + extra, error: !saved })
          return
        }
        const { name, layers, aodLayers, warnings, count, fonts: packFonts } = result
        const mergedFonts = [...fontsRef.current]
        for (const font of packFonts) {
          if (font.data && !mergedFonts.some(item => item.family === font.family)) mergedFonts.push(font)
        }
        projectBlob(layers, mergedFonts, name, profile.maxProjectBytes, aodLayers)
        setFonts(mergedFonts)
        fontsRef.current = mergedFonts
        setPreview(false)
        setPan(false)
        setTool('move')
        setInspectorTab('transform')
        const saved = await appendTab(name, layers, layers.find(l => l.visible)?.id, aodLayers)
        if (!saved) warnings.push('Guardado pendiente.')
        const extra = aodLayers ? ' (con pantalla AOD)' : ''
        setNotice({ text: [count + ' PNG organizados en ' + name + extra + '.', ...warnings].join(' '), error: !!warnings.length })
        return
      }
      const raw = await file.text()
      const loaded = await parseProject(raw, sampleLayersRef.current, profile)
      const mergedFonts = [...fontsRef.current]
      for (const font of loaded.fonts) {
        if (font.data && !mergedFonts.some(item => item.family === font.family)) mergedFonts.push(font)
      }
      setFonts(mergedFonts)
      fontsRef.current = mergedFonts
      const baseName = loaded.name || file.name.replace(/(\.esfera)?\.json$/i, '').trim() || 'Esfera'
      const name = uniqueTabName(baseName, [...tabsRef.current, ...closedTabsRef.current])
      const saved = await appendTab(name, loaded.layers, undefined, loaded.aodLayers)
      setNotice({ text: saved ? 'Proyecto abierto en nueva pestaña: ' + name
        : 'Proyecto abierto. El guardado local está pendiente.', error: !saved })
    } catch (reason) {
      setNotice({ text: reason instanceof Error ? reason.message : 'No se pudo abrir el proyecto.', error: true })
    } finally {
      busy.current = false
      setUploading(false)
    }
  }

  function insertDecoration(copy: boolean) {
    if (busy.current || (copy && (!decorative(selected) || active.locked))) return
    const original = copy ? active : sampleLayers.find(layer => layer.id === 'letters')!
    if (layerKind(original.id) !== 'letters' && layers.filter(layer => isExtra(layer.id) && layerKind(layer.id) !== 'letters').length >= 32) {
      setNotice({ text: 'Ya hay 32 capas decorativas adicionales sin contar los textos.', error: true })
      return
    }
    const id: LayerId = ('extra-' + layerKind(original.id) + '-' + crypto.randomUUID().slice(-12)) as LayerId
    const textNames = layers.filter(layer => layerKind(layer.id) === 'letters').map(layer => ({ name: layer.label }))
    const added: Layer = copy ? { ...original, id, label: (original.label + ' copia').slice(0, 60) } : {
      ...original, id, label: nextTabName('Texto', textNames),
      libraries: {}, visible: true, dial: { ...original.dial!, text: 'Texto', color: '#f2bc6b', font: 'Inter Variable' },
    }
    const next = [...layers]
    next.splice(copy ? layers.indexOf(active) + 1 : layers.filter(l => decorative(l.id)).length, 0, added)
    try {
      projectBlob(next, fontOptions, activeTab.name, profile.maxProjectBytes)
    } catch (error) {
      setNotice({ text: String(error), error: true })
      return
    }
    commitLayers(() => next)
    select(id)
    chooseMode('move')
    setFocusMode(false)
    setPanel(true)
    setResources(false)
    if (added.dial) setInspectorTab('dial')
    if (!copy) requestAnimationFrame(() => document.querySelector<HTMLInputElement>('[name=dial-text]')?.select())
  }

  function removeDecoration() {
    if ((!isExtra(selected) && selected !== 'letters') || active.locked || busy.current) return
    if (selected === 'letters') {
      changeLayer(selected, item => ({ ...item, visible: false, libraries: {}, dial: { ...item.dial!, text: '' } }))
    } else commitLayers(items => items.filter(item => item.id !== selected))
    select('background')
  }

  function reorder(id: LayerId, to: LayerId | boolean) {
    if (busy.current) return
    const next = reorderDecorativeLayers(layers, id, to)
    if (next) commitLayers(() => next)
  }

  async function applyPreset(hands: boolean, index: number) {
    if (busy.current) return
    const target = (item: Layer) => hands ? customSize(item.id) : item.id === 'background'
    if (layers.some(item => target(item) && item.locked)) {
      setNotice({ text: 'Desbloquea las capas que quieras cambiar.', error: true })
      return
    }
    busy.current = true
    setUploading(true)
    const tabId = activeTab.id
    try {
      const updated = await Promise.all(layers.filter(target).map(item =>
        hands ? handPreset(item, index, profile) : backgroundPreset(item, index)))
      const replace = (items: Layer[]) => items.map(item => updated.find(l => l.id === item.id) ?? item)
      const current = tabsRef.current.find(tab => tab.id === tabId)
      if (!current || current.present !== layers) throw Error('Cambió el proyecto. Vuelve a elegir el estilo.')
      projectBlob(replace(layers), fontsRef.current, current.name, profile.maxProjectBytes)
      commitLayers(replace, undefined, tabId)
      if (activeTabIdRef.current === tabId) {
        select(hands ? 'hour' : 'background')
        chooseMode('move')
      }
    } catch (error) {
      setNotice({ text: String(error), error: true })
    } finally {
      busy.current = false
      setUploading(false)
    }
  }

  function selectData() {
    setPanel(true)
    setResources(false)
    setFocusMode(false)
    chooseMode('move')
    select('data')
    const item = layers.find(layer => layer.id === 'data')
    if (item && !item.visible && !item.locked) changeLayer('data', layer => ({ ...layer, visible: true }))
  }

  const shortcutHandlerRef = useRef<(event: KeyboardEvent) => void>(() => {})
  shortcutHandlerRef.current = (event: KeyboardEvent) => {
    if (event.altKey || event.repeat || document.querySelector('dialog[open]') ||
      (event.target as HTMLElement)?.closest('input, select, textarea, [contenteditable]')) return
    const key = event.key.toLowerCase()
    if (event.ctrlKey || event.metaKey) {
      if (!['o', 's', 'd'].includes(key) || busy.current) return
      event.preventDefault()
      if (key === 's') saveProject()
      if (key === 'o') projectInput.current?.click()
      if (key === 'd') insertDecoration(true)
      return
    }
    if (key === 'v' || key === 'escape') chooseMode('move')
    if (key === 'c' && activeArt(active) && !active.locked) chooseMode('crop')
    if (key === 'h') setPan(true)
    if (key === 'r') setGuides(value => !value)
    if (key === 't') insertDecoration(false)
    if (key === 'd') selectData()
    if (key === 'delete') removeDecoration()
    if (key === '?') shortcuts.current?.showModal()
    if (key === ' ' && !(event.target as HTMLElement)?.closest('button,summary')) {
      event.preventDefault()
      setSpace(true)
    }
  }

  useEffect(() => {
    const keydown = (event: KeyboardEvent) => shortcutHandlerRef.current(event)
    const up = (event: KeyboardEvent) => { if (event.key === ' ') setSpace(false) }
    const reset = () => setSpace(false)
    window.addEventListener('keydown', keydown)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', reset)
    return () => {
      window.removeEventListener('keydown', keydown)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', reset)
    }
  }, [])

  return <div className={'studio' + (focusMode ? ' is-focused' : '') + (panel ? '' : ' no-layers')}>
    <header className="app-header">
      <div className="identity">
        <span className="brand-mark"><Watch size={17} strokeWidth={1.8} /></span>
        <strong>Esfera <span>Studio</span></strong>
      </div>
      <span className="device-profile"><i /> Redmi Watch 5 Lite <small>· 410×502</small></span>
      <div className="tab-bar" role="navigation" aria-label="Pestañas de esferas">
        <div className="tab-list" role="tablist" ref={tabList}>
          {tabs.map(tab => {
            const isActive = tab.id === activeTab.id
            return <div key={tab.id} className={'tab-item' + (isActive ? ' active' : '')} role="presentation">
              {renamingId === tab.id ? (
                <input
                  name="tab-rename"
                  aria-label="Nombre de la esfera"
                  className="tab-rename"
                  autoFocus
                  maxLength={60}
                  value={renameDraft}
                  onChange={event => setRenameDraft(event.currentTarget.value)}
                  onBlur={() => commitRename(tab.id)}
                  onKeyDown={event => {
                    if (event.key === 'Enter') commitRename(tab.id)
                    else if (event.key === 'Escape') setRenamingId(null)
                  }}
                />
              ) : (
                <button
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  className="tab-select"
                  title="Doble clic para renombrar"
                  onClick={() => switchTab(tab.id)}
                  onDoubleClick={() => startRename(tab)}
                >
                  {tab.name}
                </button>
              )}
              {isActive && renamingId !== tab.id && (
                <button
                  type="button"
                  className="tab-control tab-edit"
                  aria-label={'Renombrar ' + tab.name}
                  title="Renombrar esfera"
                  disabled={uploading}
                  onClick={() => startRename(tab)}
                >
                  <Pencil size={12} />
                </button>
              )}
              <button
                type="button"
                className="tab-control"
                aria-label={'Cerrar pestaña ' + tab.name}
                title="Cerrar pestaña"
                disabled={uploading}
                onClick={() => void closeTab(tab.id)}
              >
                <X size={13} />
              </button>
            </div>
          })}
        </div>
        <div className="tab-actions">
          {!!closedTabs.length && <select aria-label="Reabrir proyecto" disabled={uploading} value=""
            onChange={event => void reopenTab(event.currentTarget.value)}>
            <option value="">Reabrir…</option>
            {closedTabs.map(tab => <option key={tab.id} value={tab.id}>{tab.name}</option>)}
          </select>}
          <details className="new-menu" onBlur={event => {
            if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false
          }} onKeyDown={event => {
            const menu = event.currentTarget
            if (event.key !== 'Escape' || !menu.open) return
            event.preventDefault()
            menu.open = false
            menu.querySelector('summary')?.focus()
          }}>
            <summary className="secondary-button" aria-label="Nuevo proyecto"><Plus size={15} /> Nuevo</summary>
            <div onClick={event => {
              const menu = event.currentTarget.closest('details')!
              menu.open = false
              menu.querySelector('summary')?.focus()
            }}>
              <button type="button" disabled={uploading} onClick={() => folderInput.current?.click()}><FolderOpen /> Carpeta FPRJ (3652)</button>
              <button type="button" disabled={uploading} onClick={() => void addTab('blank')}><FilePlus2 /> En blanco</button>
              <button type="button" disabled={uploading} onClick={() => void addTab('template')}><Sparkles /> Plantilla Órbita</button>
              <button type="button" disabled={uploading} onClick={() => void addTab('reactor')}><Watch /> Reactor</button>
              <button type="button" disabled={uploading} onClick={() => void addTab('digital')}><Watch /> Digital</button>
              <button type="button" disabled={uploading} onClick={() => {
                const name = uniqueTabName(activeTab.name + ' copia', [...tabsRef.current, ...closedTabsRef.current])
                setScreenMode('active')
                void appendTab(name, activeTab.present, activeTab.selected, activeTab.aodLayers)
              }}><FilePlus2 /> Duplicar esfera</button>
            </div>
          </details>
        </div>
      </div>
      <div className="header-actions">
        <div className="header-group header-history" role="group" aria-label="Historial de edición">
          <button className="icon-button" type="button" aria-label="Deshacer" title="Deshacer (Ctrl+Z)"
            disabled={!activeTab.past.length || uploading} onClick={undo}><Undo2 size={17} /></button>
          <button className="icon-button" type="button" aria-label="Rehacer" title="Rehacer (Ctrl+Y)"
            disabled={!activeTab.future.length || uploading} onClick={redo}><Redo2 size={17} /></button>
        </div>
        <div className="header-group" role="group" aria-label="Vista y ajustes">
          <button type="button" className="secondary-button frame-toggle" aria-pressed={frame}
            aria-label="Marco del reloj" title="Mostrar u ocultar marco del reloj"
            onClick={() => setFrame(value => !value)}><RectangleVertical size={15} /> <span>Marco</span></button>
          <DesktopSettings onCompiler={setCompiler} />
        </div>
        <div className="header-group header-files" role="group" aria-label="Archivos del proyecto">
          <button className="secondary-button" type="button" disabled={uploading} title="Abrir JSON, ZIP o FPRJ con sus PNG. Para una carpeta, usa Nuevo." onClick={() => projectInput.current?.click()}>
            <FolderOpen size={15} /> Abrir
          </button>
          <button className="secondary-button" type="button" disabled={uploading} onClick={saveProject}>
            <Save size={15} /> Guardar copia
          </button>
        </div>
        <input ref={projectInput} name="project-file" type="file" hidden aria-label="Abrir proyecto o ZIP"
          accept=".json,.esfera.json,.fprj,.zip,.png" multiple onChange={openSelection} />
        <input ref={widgetInput} type="file" hidden accept=".json" aria-label="Archivo de widget"
          onChange={event => {
            const file = event.currentTarget.files?.[0]
            event.currentTarget.value = ''
            if (file) {
              if (/\.esfera-widget\.json$/i.test(file.name)) void openProject(file)
              else setNotice({ text: 'Selecciona un archivo .esfera-widget.json.', error: true })
            }
          }} />
        <input ref={folderInput} type="file" hidden multiple aria-label="Carpeta FPRJ 3652"
          {...{ webkitdirectory: '' }} onChange={openSelection} />
        <button className="primary-button" type="button" disabled={uploading} onClick={() => dialog.current?.showModal()}>
          <ArrowDownToLine size={17} /> Exportar
        </button>
      </div>
    </header>
    <div className="editor-grid">
      <ToolRail mode={tool} choose={chooseMode} pan={pan || space} togglePan={() => setPan(value => !value)}
        guides={guides} toggleGuides={() => setGuides(value => !value)} text={() => insertDecoration(false)} widgets={selectData} progress={selectProgress} digital={() => { if (layers.some(item => item.digital)) { select('digital'); chooseMode('move') } else void addTab('digital') }}
        canCrop={!!activeArt(active) && !active.locked} preview={preview} togglePreview={() => setPreview(!preview)}
        focused={focusMode} focus={() => setFocusMode(!focusMode)} panel={panel}
        togglePanel={() => { setFocusMode(false); setPanel(!panel) }} />
      <aside className="layers panel" aria-label="Capas de la esfera">
        <div className="panel-switch">
          <button type="button" aria-pressed={!resources} onClick={() => setResources(false)}>Capas</button>
          <button type="button" aria-pressed={resources} onClick={() => setResources(true)}>Recursos</button>
        </div>
        <div className="screen-switch" role="group" aria-label="Pantalla activa o AOD">
          <button type="button" className={editingAod ? 'secondary-button' : 'primary-button'}
            onClick={() => setScreenMode('active')}>Activa</button>
          {hasAod ? (
            <>
              <button type="button" className={editingAod ? 'primary-button' : 'secondary-button'}
                onClick={() => setScreenMode('aod')}><Moon size={13} /> AOD</button>
              <button type="button" className="icon-button" title="Quitar pantalla AOD" aria-label="Quitar pantalla AOD"
                onClick={removeAod}><X size={13} /></button>
            </>
          ) : (
            <button type="button" className="secondary-button" onClick={createAod}><Moon size={13} /> + AOD</button>
          )}
        </div>
        {resources ? <Presets apply={applyPreset} digital={layers.some(layer => layer.digital)} busy={uploading}
          library={() => {
            if (isWidget(selected)) select('background')
            setInspectorTab('art')
            setResources(false)
          }} /> : <>
        <div className="layer-meta"><span>{layers.length} capas</span><span>{editingAod ? 'Pantalla AOD' : 'Arrastra para ordenar'}</span></div>
        <LayerList key={activeTab.id + ':' + (editingAod ? 'aod' : 'active')} layers={layers} selected={selected} part={activePart} spec={profile.complications} busy={uploading}
          thumbnail={layer => <LayerThumbnail layer={layer} profile={profile} />}
          onSelect={select} onSelectPart={selectLayerPart} onReorder={reorder} onAddText={() => insertDecoration(false)}
          onLock={id => commitLayers(items => items.map(item => item.id === id ? { ...item, locked: !item.locked } : item))}
          onVisibility={id => changeLayer(id, item => ({ ...item, visible: !item.visible }))} />
        </>}
        <div className="import-area" onDragOver={event => event.preventDefault()} onDrop={event => {
          event.preventDefault()
          void importImages(partSlot, Array.from(event.dataTransfer.files))
        }}>
          <button type="button" className="text-button" disabled={uploading || active.locked || isWidget(active.id)} onClick={() => input.current?.click()}>
            <Upload size={14} /> {isWidget(active.id) ? 'Ajustar en Propiedades' : 'Cargar imagen en ' + importTarget}
          </button>
          <small>PNG, JPEG, WebP o ZIP de esfera</small>
          <input ref={input} name="layer-images" type="file" hidden multiple aria-label="Imágenes para la capa activa" accept=".png,.jpeg,.jpg,.webp,.zip"
            onChange={event => {
              const files = Array.from(event.currentTarget.files ?? [])
              event.currentTarget.value = ''
              void importImages(partSlot, files)
            }} />
        </div>
      </aside>
      <Stage key={activeTab.id + ':' + (editingAod ? 'aod' : 'active')} title={activeTab.name} pan={pan || space} guides={guides} frame={frame} blocked={uploading}
        contextBar={<ContextBar layer={active} tool={tool} choose={chooseMode} edit={patch => edit(selected, patch)}
          duplicate={() => insertDecoration(true)} remove={removeDecoration} reorder={front => reorder(selected, front)} />}
        profile={profile} layers={layers} selected={active} part={activePart} tool={tool} setTool={chooseMode} preview={preview}
        setPreview={setPreview} onGestureStart={() => { coalesceRef.current = { key: '', at: 0 } }} onSelect={select} onEdit={edit} onDigital={editDigital}
        onModuleFocus={id => setPartSelection({ tab: activeTab.id, layer: 'data', part: { kind: 'module', id } })}
        onModules={modules => editData('data', { modules })}
        onProgressFocus={id => setPartSelection({ tab: activeTab.id, layer: 'progress', part: { kind: 'progress', id } })}
        onProgressItems={items => editProgress({ items })}
        onDrop={files => void importImages(partSlot, files)} />
      <Inspector key={activeTab.id + ':' + (editingAod ? 'aod' : 'active') + ':' + active.id} tab={inspectorTab === 'dial' && !active.dial ? 'transform' : inspectorTab} setTab={setInspectorTab} layer={active} profile={profile} working={uploading} tool={tool} setTool={chooseMode}
        onEdit={update => edit(selected, update)} onSize={size => changeLayer(selected, layer => resizeLayer(layer, size, profile.center))}
        onReset={() => changeLayer(selected, layer => ({ ...layer, transform: defaultTransform(layer, activeArt(layer)?.image) }))}
        moduleFocus={activePart?.kind === 'module' ? activePart.id : undefined}
        onModuleFocus={id => selectLayerPart('data', { kind: 'module', id })}
        progressFocus={activePart?.kind === 'progress' ? activePart.id : undefined}
        onProgressFocus={id => { if (id) selectLayerPart('progress', { kind: 'progress', id }); else select('progress') }}
        hour={activePart?.kind === 'hour' ? activePart.hour : undefined}
        onHourFocus={hour => selectLayerPart(active.id, { kind: 'hour', hour })}
        markGroup={activePart?.kind === 'marks' ? activePart.group : undefined} markIndex={markIndex}
        onMarkIndex={index => {
          if (activePart?.kind === 'marks') setPartSelection({ tab: activeTab.id, layer: selected, part: { ...activePart, index } })
        }} onShowLayer={() => select(selected)}
        onDeleteText={layerKind(active.id) === 'letters' ? removeDecoration : undefined}
        onDial={update => editDial(selected, update)} onData={(update, enableLayer) => editData(selected, update, enableLayer)}
        onProgress={editProgress}
        aod={editingAod}
        widgetActions={(id, kind) => <div className="field-grid">
          {id && <button type="button" className="secondary-button" disabled={uploading}
            onClick={() => shareWidget(id, 'save')}>Guardar widget</button>}
          <button type="button" className="secondary-button" disabled={uploading || active.locked}
            onClick={() => widgetInput.current?.click()}>Cargar widget</button>
          {id && kind === 'progress' && !editingAod && <button type="button" className="secondary-button"
            disabled={uploading || active.locked} onClick={() => shareWidget(id, 'duplicate')}>Duplicar widget</button>}
          {id && kind === 'data' && hasAod && (editingAod || (
            activeTab.present.some(layer => layer.digital) && AOD_DATE_MODULES.has(id)
          )) && <button type="button" className="secondary-button" disabled={uploading}
            onClick={() => shareWidget(id, 'other')}>{editingAod ? 'Copiar a Activa' : 'Copiar a AOD'}</button>}
        </div>}
        digitalFace={layers.some(layer => layer.digital)} onDigital={editDigital}
        onToggleVisible={() => changeLayer(selected, item => ({ ...item, visible: !item.visible }))}
        onImport={(slot, files) => void importImages(slot, files)}
        onChoose={(slot, id) => changeLayer(selected, layer => selectVariant(layer, slot, id, profile))}
        onRemove={removeVariant}
        onArtEffects={(slot, change) => changeLayer(selected, layer => {
          const current = library(layer, slot)
          return { ...layer, libraries: { ...layer.libraries, [slot]: { ...current, effects: { ...current.effects, ...change } } } }
        }, 'resource-effects:' + activeTab.id + ':' + selected + ':' + slot + ':' + Object.keys(change).join(','))}
        fonts={fontOptions} onFont={file => void importFont(file)} />
    </div>
    {(pendingConflict || saveError) && <div className="save-alerts">
      {pendingConflict && <section className="save-conflict" aria-label="Conflicto de guardado">
        {activeConflict ? <>
          <div role="alert">Otra ventana cambió esta esfera. Guarda tus cambios como copia o descártalos al recargar.</div>
          <div className="button-row">
            <button type="button" className="secondary-button" disabled={uploading}
              onClick={() => void resolveConflict(true)}>Guardar como copia</button>
            <button type="button" className="secondary-button" disabled={uploading}
              onClick={() => void resolveConflict(false)}>Recargar versión guardada</button>
          </div>
        </> : <>
          <div role="alert">Hay cambios sin guardar en «{pendingConflict.name}».</div>
          <button type="button" className="secondary-button" disabled={uploading}
            onClick={() => switchTab(pendingConflict.id)}>Revisar conflicto</button>
        </>}
      </section>}
      {saveError && <p className="save-error error-text" role="alert">{saveError}</p>}
    </div>}
    <footer className="app-footer">
      <span className={notice.error || pendingConflict || saveError ? 'error-text' : 'save-message'} role="status">{notice.text || saveLabel}</span>
      {!notice.text && <span className="status-hint">Arrastra para mover · Shift fija ángulos · Doble clic para recortar · Alt+Clic capa inferior</span>}
      <span className="footer-meta">
        {notice.text && <span>{saveLabel}</span>}
        {projectBytes !== undefined && <span aria-label="Tamaño del proyecto">
          {formatProjectSize(projectBytes)} / {formatProjectSize(profile.maxProjectBytes)}
        </span>}
        <span className="black-reading"><i aria-hidden="true" /> Negro puro AMOLED <strong>{pureBlack.toFixed(1)} %</strong></span>
        <button type="button" className="icon-button" aria-label="Atajos de teclado" title="Atajos de teclado"
          onClick={() => shortcuts.current?.showModal()}><CircleHelp size={14} /></button>
      </span>
    </footer>
    <Shortcuts dialog={shortcuts} />
    <ExportDialog key={activeTab.id} profile={{ ...profile, compiler }} layers={activeTab.present} aodLayers={activeTab.aodLayers} dialog={dialog} blocked={uploading}
      pureBlack={pureBlack} defaultTitle={asciiTitle(activeTab.name)}
      onSuccess={text => setNotice({ text, error: false })} />
  </div>
}
