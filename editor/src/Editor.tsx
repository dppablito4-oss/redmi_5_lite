import { ArrowDownToLine, Eye, EyeOff, FilePlus2, FolderOpen, Upload, LockKeyhole, LockKeyholeOpen, Plus, RectangleVertical, CircleHelp, Redo2, Save, Sparkles, Undo2, Watch, X } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { measurePureBlack, sprite, type EditTool } from './canvas'
import { dataPreviewSprite } from './data'
import { createDigitalLayers, validDigital, type DigitalStyle } from './digital'
import { ExportDialog } from './ExportDialog'
import { DesktopSettings } from './DesktopSettings'
import { Inspector, type InspectorTab } from './Inspector'
import { ToolRail, ContextBar, Presets, Shortcuts } from './StudioTools'
import { backgroundPreset, handPreset, reactor } from './presets'
import { decorative, isExtra, layerKind } from './model'
import { Stage } from './Stage'
import { activeArt, asciiTitle, checkedResponse, createBlankLayers, customSize, decodeImage, defaultTransform,
  formatSize, initialTime, isData, isWidget, library, makeTabId, resizeLayer, slugForTitle,
  type Art, type ComplicationsSpec, type DataStyle, type DialStyle, type FontOption, type Layer,
  type LayerId, type Profile, type Rect, type Transform } from './model'
import { hourImageSlot } from './numbering'
import { bytesToBase64, formatProjectSize, parseProject, projectBlob, rememberProjectImage } from './projectFile'
import { mergeWorkspace, projectUrl, readProject, readWorkspace, responseRevision,
  type WorkspaceIndex, type WorkspaceVersion } from './workspace'

const MAX_HISTORY = 40

export interface InitialTab {
  id: string
  name: string
  layers: Layer[]
  closed?: boolean
  etag?: string
}

interface TabDoc {
  id: string
  name: string
  selected: LayerId
  past: Layer[][]
  present: Layer[]
  future: Layer[][]
}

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

function LayerThumbnail({ layer, complications }: { layer: Layer; complications: ComplicationsSpec }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const context = ref.current?.getContext('2d')
    if (!context) return
    const source = isData(layer.id) ? dataPreviewSprite(layer, complications) : sprite(layer)
    const bounds = thumbnailBounds(source, customSize(layer.id))
    const scale = Math.min(49 / bounds[2], 49 / bounds[3])
    const width = bounds[2] * scale
    const height = bounds[3] * scale
    context.clearRect(0, 0, 56, 56)
    context.drawImage(source, ...bounds, (56 - width) / 2, (56 - height) / 2, width, height)
  }, [layer, complications])
  return <canvas ref={ref} width={56} height={56} aria-hidden="true" />
}

function selectVariant(layer: Layer, slot: string, id: string | null, profile: Profile): Layer {
  const current = library(layer, slot)
  if (current.active === id) return layer
  const updated = { ...current, active: id }
  if (slot !== 'main') {
    const generated = selectVariant(layer, 'main', null, profile)
    return { ...generated, libraries: { ...generated.libraries, [slot]: updated } }
  }

  const placements = { ...current.placements,
    [current.active ?? 'generated']: { size: layer.size, transform: layer.transform } }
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

function nextTabName(prefix: string, tabs: TabDoc[]): string {
  const used = new Set(tabs.map(tab => tab.name))
  let index = 1
  while (used.has(prefix + ' ' + index)) index++
  return prefix + ' ' + index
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
    id: tab.id, name: tab.name, selected: 'background', past: [], present: tab.layers, future: [],
  })))
  const [closedTabs, setClosedTabs] = useState<{ id: string; name: string }[]>(() =>
    initialTabs.filter(tab => tab.closed).map(({ id, name }) => ({ id, name })))
  const closedTabsRef = useRef(closedTabs)
  const writeQueue = useRef(Promise.resolve())
  const lastWriteFailed = useRef(false)
  const [compiler, setCompiler] = useState(profile.compiler)
  const projectRevisions = useRef(new Map(initialTabs.flatMap(tab => tab.etag ? [[tab.id, tab.etag]] : [])))
  const workspaceVersion = useRef(initialWorkspace)
  const workspaceBaseline = useRef<WorkspaceIndex>({
    activeId: restored ? initialActiveId : null,
    tabs: initialTabs.filter(tab => tab.etag || tab.closed).map(({ id, name, closed }) => ({ id, name, closed })),
  })
  const conflicts = useRef(new Set<string>())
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
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('transform')
  const [uploading, setUploading] = useState(false)
  const [fontOptions, setFonts] = useState<FontOption[]>(initialFonts)
  const [notice, setNotice] = useState({ text: '', error: false })
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'error' | 'conflict'>('saved')
  const [saveError, setSaveError] = useState('')
  const [projectBytes, setProjectBytes] = useState<number>()

  const activeTab = tabs.find(tab => tab.id === activeTabId) ?? tabs[0]
  const activeConflict = conflicts.current.has(activeTab.id)
  const layers = activeTab.present
  const active = layers.find(layer => layer.id === activeTab.selected) ?? layers[0]
  const selected = active.id
  const [pureBlack, setPureBlack] = useState(() => measurePureBlack(profile, layers, initialTime))

  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const projectInput = useRef<HTMLInputElement>(null)
  const tabList = useRef<HTMLDivElement>(null)
  const layerList = useRef<HTMLUListElement>(null)
  const busy = useRef(false)
  const sampleLayersRef = useRef(sampleLayers)
  const coalesceRef = useRef<{ key: string; at: number }>({ key: '', at: 0 })
  const assetUrls = useRef(new Set<string>())
  const dirtyTabsRef = useRef(new Map<string, symbol>(restored ? [] : [[initialActiveId, Symbol()]]))
  const tabsRef = useRef(tabs)
  const activeTabIdRef = useRef(activeTab.id)
  const fontsRef = useRef(fontOptions)
  const saveTimerRef = useRef<number | undefined>(undefined)

  tabsRef.current = tabs
  activeTabIdRef.current = activeTab.id
  fontsRef.current = fontOptions

  useLayoutEffect(() => {
    const list = layerList.current
    const row = list?.querySelector<HTMLLIElement>('.selected')
    if (!list || !row) return
    const rail = list.getBoundingClientRect()
    const item = row.getBoundingClientRect()
    if (item.top < rail.top || item.bottom > rail.bottom) {
      list.scrollTop += item.top - rail.top - (rail.height - item.height) / 2
    }
  }, [selected, activeTab.id, focusMode, resources, panel])

  useLayoutEffect(() => {
    const rail = tabList.current
    const tab = rail?.querySelector<HTMLElement>('.active')
    if (!tab || !rail) return
    const box = tab.getBoundingClientRect()
    const bounds = rail.getBoundingClientRect()
    if (box.left < bounds.left || box.right > bounds.right) rail.scrollLeft += box.left - bounds.left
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

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        setProjectBytes(projectBlob(layers, fontOptions, activeTab.name).size)
      } catch {
        setProjectBytes(undefined)
      }
    }, 250)
    return () => window.clearTimeout(timer)
  }, [layers, fontOptions, activeTab.name])

  const persistWorkspace = useCallback(async () => {
    const previous = workspaceBaseline.current
    const dirty = dirtyTabsRef.current
    const activeId = activeTabIdRef.current
    const current: WorkspaceIndex = {
      activeId: dirty.has(activeId) ? previous.activeId : activeId,
      tabs: [
        ...tabsRef.current.filter(tab => !dirty.has(tab.id)).map(({ id, name }) => ({ id, name })),
        ...closedTabsRef.current.map(({ id, name }) => ({ id, name, closed: true })),
        ...previous.tabs.filter(tab => dirty.has(tab.id)),
      ],
    }
    if (previous.activeId === current.activeId && previous.tabs.length === current.tabs.length &&
        current.tabs.every(tab => previous.tabs.some(old => old.id === tab.id && old.name === tab.name && old.closed === tab.closed))) return

    let remote = workspaceVersion.current ?? await readWorkspace()
    for (let attempt = 0; attempt < 3; attempt++) {
      const response = await fetch('/api/projects/workspace', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'If-Match': remote.etag },
        body: JSON.stringify(mergeWorkspace(previous, current, remote.index)),
      })
      if (response.status === 409) {
        remote = await readWorkspace()
        workspaceVersion.current = remote
        continue
      }
      await checkedResponse(response)
      workspaceVersion.current = { index: await response.json(), etag: responseRevision(response) }
      workspaceBaseline.current = current
      return
    }
    throw new Error('Las pestañas cambiaron en otra ventana. Vuelve a intentar guardar.')
  }, [])

  const flushDirty = useCallback(() => {
    window.clearTimeout(saveTimerRef.current)
    saveTimerRef.current = undefined
    writeQueue.current = writeQueue.current.then(async () => {
      let failure = ''
      for (const [id, revision] of Array.from(dirtyTabsRef.current)) {
        const tab = tabsRef.current.find(item => item.id === id)
        if (!tab || conflicts.current.has(id)) continue
        try {
          const etag = projectRevisions.current.get(id)
          const response = await fetch(projectUrl(id), {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(etag ? { 'If-Match': etag } : { 'If-None-Match': '*' }),
            },
            body: projectBlob(tab.present, fontsRef.current, tab.name, profile.maxProjectBytes),
          })
          if (response.status === 409) {
            conflicts.current.add(id)
            continue
          }
          await checkedResponse(response)
          projectRevisions.current.set(id, responseRevision(response))
          if (dirtyTabsRef.current.get(id) === revision) dirtyTabsRef.current.delete(id)
        } catch (reason) {
          failure = reason instanceof Error ? reason.message : 'No se pudo guardar el proyecto.'
        }
      }
      try {
        await persistWorkspace()
      } catch (reason) {
        failure ||= reason instanceof Error ? reason.message : 'No se pudieron guardar las pestañas.'
      }
      lastWriteFailed.current = Boolean(failure)
      setSaveError(failure)
      const pending = [...dirtyTabsRef.current.keys()].some(id => !conflicts.current.has(id))
      setSaveState(failure ? 'error' : pending ? 'saving' : conflicts.current.size ? 'conflict' : 'saved')
    })
    return writeQueue.current
  }, [persistWorkspace, profile.maxProjectBytes])

  const scheduleSave = useCallback((tabId: string) => {
    dirtyTabsRef.current.set(tabId, Symbol())
    setSaveState('saving')
    if (saveTimerRef.current !== undefined) window.clearTimeout(saveTimerRef.current)
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = undefined
      void flushDirty()
    }, 700)
  }, [flushDirty])

  useEffect(() => {
    if (!restored) {
      void flushDirty()
    }
    // Only persist initial default tab once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    window.esferaClose = async () => {
      if (busy.current || dialog.current?.querySelector('fieldset:disabled') ||
          document.querySelector('.desktop-settings[aria-busy="true"]')) {
        setNotice({ text: 'Espera a que termine la operación antes de cerrar.', error: true })
        return 'busy'
      }
      // Number inputs commit and clamp their draft on blur. Finish that React
      // update before taking the snapshot that will be written on close.
      flushSync(() => {
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
      })
      document.body.inert = true
      try {
        await flushDirty()
        if (!lastWriteFailed.current && !dirtyTabsRef.current.size) return 'ready'
        return 'blocked'
      } finally {
        document.body.inert = false
      }
    }
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!dirtyTabsRef.current.size) return
      event.preventDefault()
      event.returnValue = true
    }
    const onVisibility = () => {
      if (document.visibilityState === 'hidden' && dirtyTabsRef.current.size) void flushDirty()
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      delete window.esferaClose
      window.removeEventListener('beforeunload', onBeforeUnload)
      document.removeEventListener('visibilitychange', onVisibility)
      window.clearTimeout(saveTimerRef.current)
    }
  }, [flushDirty])

  const commitLayers = useCallback((update: (previous: Layer[]) => Layer[], coalesceKey?: string, tabId = activeTabIdRef.current) => {
    const currentTab = tabsRef.current.find(tab => tab.id === tabId)
    if (!currentTab || update(currentTab.present) === currentTab.present) return
    setTabs(previousTabs => {
      const nextTabs = previousTabs.map(tab => {
        if (tab.id !== tabId) return tab
        const next = update(tab.present)
        if (next === tab.present) return tab
        const now = Date.now()
        if (coalesceKey && coalesceRef.current.key === coalesceKey && now - coalesceRef.current.at < 600) {
          coalesceRef.current.at = now
          return { ...tab, present: next }
        }
        coalesceRef.current = { key: coalesceKey ?? '', at: now }
        const past = tab.past.length >= MAX_HISTORY
          ? [...tab.past.slice(tab.past.length - MAX_HISTORY + 1), tab.present]
          : [...tab.past, tab.present]
        return { ...tab, past, present: next, future: [] }
      })
      tabsRef.current = nextTabs
      return nextTabs
    })
    scheduleSave(tabId)
  }, [scheduleSave])

  const undo = useCallback(() => {
    const tabId = activeTabIdRef.current
    const currentTab = tabsRef.current.find(tab => tab.id === tabId)
    if (!currentTab || !currentTab.past.length) return
    coalesceRef.current = { key: '', at: 0 }
    setNotice(prev => prev.error ? prev : { text: '', error: false })
    setTabs(previousTabs => {
      const nextTabs = previousTabs.map(tab => {
        if (tab.id !== tabId || !tab.past.length) return tab
        const previous = tab.past[tab.past.length - 1]
        return { ...tab, past: tab.past.slice(0, -1), present: previous, future: [tab.present, ...tab.future] }
      })
      tabsRef.current = nextTabs
      return nextTabs
    })
    scheduleSave(tabId)
  }, [scheduleSave])

  const redo = useCallback(() => {
    const tabId = activeTabIdRef.current
    const currentTab = tabsRef.current.find(tab => tab.id === tabId)
    if (!currentTab || !currentTab.future.length) return
    coalesceRef.current = { key: '', at: 0 }
    setNotice(prev => prev.error ? prev : { text: '', error: false })
    setTabs(previousTabs => {
      const nextTabs = previousTabs.map(tab => {
        if (tab.id !== tabId || !tab.future.length) return tab
        const next = tab.future[0]
        return { ...tab, past: [...tab.past, tab.present], present: next, future: tab.future.slice(1) }
      })
      tabsRef.current = nextTabs
      return nextTabs
    })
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
    if (id !== selected) {
      setInspectorTab(layers.find(layer => layer.id === id)?.dial ? 'dial' : 'transform')
      setTool('move')
    }
    const tabId = activeTabIdRef.current
    setTabs(previousTabs => previousTabs.map(tab => tab.id === tabId ? { ...tab, selected: id } : tab))
    setNotice(prev => prev.error ? prev : { text: '', error: false })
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
    changeLayer(selected, layer => {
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
        updated.dial = { ...updated.dial, numbering: { ...numbering,
          hours: { ...numbering?.hours, [hour]: { ...override, mode: undefined } } } }
      }
      return updated
    })
    setNotice({ text: '', error: false })
  }

  function checkLayerBudget(tabId: string, id: LayerId, update: (layer: Layer) => Layer, fonts = fontsRef.current) {
    const tab = tabsRef.current.find(item => item.id === tabId)
    if (!tab) throw new Error('La pestaña ya no está abierta.')
    projectBlob(tab.present.map(layer => layer.id === id ? update(layer) : layer), fonts, tab.name, profile.maxProjectBytes)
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
    changeLayer(id, layer => {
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
    }, key, tabId)
  }

  function editData(id: LayerId, update: Partial<DataStyle>, tabId = activeTabIdRef.current) {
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
    changeLayer(id, layer => layer.data ? { ...layer, data: { ...layer.data, ...update } } : layer, key, tabId)
  }

  function chooseMode(mode: EditTool) {
    setPan(false)
    setTool(mode)
    if (mode !== 'move') setInspectorTab('transform')
    setPreview(false)
  }

  function switchTab(id: string) {
    if (id === activeTab.id) return
    coalesceRef.current = { key: '', at: 0 }
    setRenamingId(null)
    setInspectorTab('transform')
    chooseMode('move')
    activeTabIdRef.current = id
    setActiveTabId(id)
    setNotice(prev => prev.error ? prev : { text: '', error: false })
    void flushDirty()
  }

  async function appendTab(name: string, present: Layer[], selected: LayerId = 'background') {
    const id = makeTabId()
    const added: TabDoc = { id, name, selected, present, past: [], future: [] }
    setTabs(prev => {
      const nextTabs = [...prev, added]
      tabsRef.current = nextTabs
      return nextTabs
    })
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
    try {
      if (asCopy) {
        const name = nextTabName(tab.name.slice(0, 46) + ' · copia', tabsRef.current)
        projectBlob(tab.present, fontsRef.current, name, profile.maxProjectBytes)
        if (await appendTab(name, tab.present, tab.selected)) {
          setNotice({ text: 'Copia guardada: ' + name, error: false })
        }
        return
      }
      const localRevision = dirtyTabsRef.current.get(tab.id)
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
      setTabs(prev => {
        const nextTabs = prev.map(item => item.id === tab.id
          ? { ...item, name, present: loaded.layers, past: [], future: [] }
          : item)
        tabsRef.current = nextTabs
        return nextTabs
      })
      await flushDirty()
      setNotice({ text: 'Versión guardada cargada: ' + name, error: false })
    } catch (reason) {
      setNotice({ text: reason instanceof Error ? reason.message : 'No se pudo resolver el conflicto.', error: true })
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
      const name = nextTabName(kind === 'digital' ? 'Núcleo' : kind === 'reactor' ? 'Reactor' : kind === 'blank' ? 'Lienzo' : 'Orbita', tabsRef.current)
      chooseMode('move')
      setInspectorTab('transform')
      setResources(false)
      if (await appendTab(name, nextLayers, kind === 'digital' ? 'digital' : 'background')) {
        setNotice({ text: (kind === 'blank' ? 'Nuevo lienzo en blanco: ' : 'Nueva plantilla: ') + name, error: false })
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
        id: makeTabId(), name: 'Lienzo 1', selected: 'background' as const, past: [], future: [],
        present: await createBlankLayers(profile),
      } : undefined
      await flushDirty()
      if (dirtyTabsRef.current.has(id)) {
        setNotice({ text: 'No se pudo guardar esta esfera. La pestaña sigue abierta.', error: true })
        return
      }
      let closedTab: TabDoc | undefined
      let nextActiveId = activeTabIdRef.current
      setTabs(prev => {
        const target = prev.find(tab => tab.id === id)
        if (!target) return prev
        closedTab = target
        const remaining = prev.filter(tab => tab.id !== id)
        if (!remaining.length && replacement) {
          remaining.push(replacement)
          scheduleSave(replacement.id)
        }
        if (activeTabIdRef.current === id) {
          nextActiveId = remaining[remaining.length - 1].id
        }
        tabsRef.current = remaining
        return remaining
      })
      if (!closedTab) return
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
      setTabs(prev => {
        if (prev.some(tab => tab.id === id)) return prev
        const nextTabs: TabDoc[] = [...prev, { id, name, present: parsed.layers,
          selected: 'background', past: [], future: [] }]
        tabsRef.current = nextTabs
        return nextTabs
      })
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
    setTabs(prev => {
      const nextTabs = prev.map(tab => tab.id === id ? { ...tab, name: trimmed } : tab)
      tabsRef.current = nextTabs
      return nextTabs
    })
    scheduleSave(id)
  }

  async function importImages(slot: string, files: File[]) {
    if (active.locked || busy.current || !files.length || isWidget(active.id)) return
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
          [destination]: { ...current, entries: [...current.entries, ...images] } } },
        destination, images[0].id, profile)
      }
      if (slot === 'number-set' && next.dial) {
        const numbering = next.dial.numbering ?? {}
        const hours = { ...numbering.hours }
        for (const destination of additions.keys()) {
          const hour = Number(destination.slice('hour-'.length))
          hours[hour] = { ...hours[hour], mode: 'image' }
        }
        next = { ...next, dial: { ...next.dial, numbering: { ...numbering, hours } } }
      }
      return next
    }

    try {
      for (const file of files) {
        let url: string | undefined
        try {
          const destination = slot === 'number-set' ? hourImageSlot(file.name) : slot
          if (!destination) throw new Error('Usa un nombre del 1 al 12, por ejemplo 04.png.')
          if (slot === 'number-set' && imported.has(destination)) throw new Error('Ya hay una imagen para esta hora.')
          if (file.size > profile.maxUpload) throw new Error('La imagen supera los ' + formatProjectSize(profile.maxUpload) + '.')
          const response = await checkedResponse(await fetch('/api/import', {
            method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: file,
          }))
          const png = await response.blob()
          url = URL.createObjectURL(png)
          const image = await decodeImage(url)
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
      const face = await new FontFace(font.family, buffer, { weight: '600' }).load().catch(() => {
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
      const blob = projectBlob(layers, fontOptions, activeTab.name, profile.maxProjectBytes)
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

  async function openProject(file: File) {
    if (busy.current) return
    busy.current = true
    setUploading(true)
    try {
      if (file.size > profile.maxProjectBytes) throw new Error('El archivo supera el límite de ' + formatProjectSize(profile.maxProjectBytes) + '.')
      const raw = await file.text()
      const loaded = await parseProject(raw, sampleLayersRef.current, profile)
      const mergedFonts = [...fontsRef.current]
      for (const font of loaded.fonts) {
        if (font.data && !mergedFonts.some(item => item.family === font.family)) mergedFonts.push(font)
      }
      setFonts(mergedFonts)
      fontsRef.current = mergedFonts
      const baseName = loaded.name || file.name.replace(/(\.esfera)?\.json$/i, '').trim() || 'Proyecto'
      const name = baseName.slice(0, 60)
      const saved = await appendTab(name, loaded.layers)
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
    if (layers.filter(layer => isExtra(layer.id)).length >= 32) {
      setNotice({ text: 'Ya hay 32 capas adicionales.', error: true })
      return
    }
    const original = copy ? active : sampleLayers.find(layer => layer.id === 'letters')!
    const id: LayerId = ('extra-' + layerKind(original.id) + '-' + crypto.randomUUID().slice(-12)) as LayerId
    const added: Layer = copy ? { ...original, id, label: (original.label + ' copia').slice(0, 60) } : {
      ...original, id, label: 'Texto ' + (1 + layers.filter(l => isExtra(l.id) && layerKind(l.id) === 'letters').length),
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
    if (!isExtra(selected) || active.locked || busy.current) return
    commitLayers(items => items.filter(item => item.id !== selected))
    select('background')
  }

  function reorder(id: LayerId, to: LayerId | boolean) {
    const source = layers.find(item => item.id === id)
    if (!source || source.locked || !decorative(id) || busy.current) return
    const art = layers.filter(item => decorative(item.id))
    const index = typeof to === 'boolean' ? (to ? art.length - 1 : 0) : art.findIndex(item => item.id === to)
    if (index < 0 || index === art.indexOf(source)) return
    art.splice(art.indexOf(source), 1)
    art.splice(index, 0, source)
    commitLayers(() => [...art, ...layers.filter(item => !decorative(item.id))])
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

  const saveLabel = saveState === 'saving' ? 'Guardando…' : saveState === 'error' ? 'Error al guardar'
    : saveState === 'conflict' ? 'Cambios pendientes por conflicto' : 'Guardado local'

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
              <button
                type="button"
                className="tab-close"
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
          <details className="new-menu" onBlur={e => {
            if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false
          }}>
            <summary title="Nuevo proyecto" aria-label="Nuevo proyecto"><Plus size={16} /></summary>
            <div onClick={e => { e.currentTarget.closest('details')!.open = false }}>
              <button type="button" disabled={uploading} onClick={() => void addTab('blank')}><FilePlus2 /> En blanco</button>
              <button type="button" disabled={uploading} onClick={() => void addTab('template')}><Sparkles /> Plantilla Órbita</button>
              <button type="button" disabled={uploading} onClick={() => void addTab('reactor')}><Watch /> Reactor</button>
            </div>
          </details>
          <button type="button" className="secondary-button tab-new" disabled={uploading} onClick={() => void addTab('digital')}>
            <Watch size={14} /> Digital
          </button>
        </div>
      </div>
      <div className="header-actions">
        <DesktopSettings onCompiler={setCompiler} />
        <button className="icon-button" type="button" aria-label="Deshacer" title="Deshacer (Ctrl+Z)"
          disabled={!activeTab.past.length || uploading} onClick={undo}><Undo2 size={17} /></button>
        <button className="icon-button" type="button" aria-label="Rehacer" title="Rehacer (Ctrl+Y)"
          disabled={!activeTab.future.length || uploading} onClick={redo}><Redo2 size={17} /></button>
        <button type="button" className="secondary-button frame-toggle" aria-pressed={frame} title="Mostrar u ocultar marco del reloj"
          onClick={() => setFrame(value => !value)}><RectangleVertical size={14} /> Marco</button>
        <button className="secondary-button" type="button" disabled={uploading} onClick={() => projectInput.current?.click()}>
          <FolderOpen size={15} /> Abrir
        </button>
        <button className="secondary-button" type="button" disabled={uploading} onClick={saveProject}>
          <Save size={15} /> Guardar
        </button>
        <input ref={projectInput} name="project-file" type="file" hidden aria-label="Abrir proyecto"
          accept=".json,.esfera.json" onChange={event => {
            const file = event.currentTarget.files?.[0]
            event.currentTarget.value = ''
            if (file) void openProject(file)
          }} />
        <button className="primary-button" type="button" disabled={uploading} onClick={() => dialog.current?.showModal()}>
          <ArrowDownToLine size={17} /> Exportar
        </button>
      </div>
    </header>
    <div className="editor-grid">
      <ToolRail mode={tool} choose={chooseMode} pan={pan || space} togglePan={() => setPan(value => !value)}
        guides={guides} toggleGuides={() => setGuides(value => !value)} text={() => insertDecoration(false)} widgets={selectData} digital={() => { if (layers.some(item => item.digital)) { select('digital'); chooseMode('move') } else void addTab('digital') }}
        canCrop={!!activeArt(active) && !active.locked} preview={preview} togglePreview={() => setPreview(!preview)}
        focused={focusMode} focus={() => setFocusMode(!focusMode)} panel={panel}
        togglePanel={() => { setFocusMode(false); setPanel(!panel) }} />
      <aside className="layers panel" aria-label="Capas de la esfera">
        <div className="panel-switch">
          <button type="button" aria-pressed={!resources} onClick={() => setResources(false)}>Capas</button>
          <button type="button" aria-pressed={resources} onClick={() => setResources(true)}>Recursos</button>
        </div>
        {resources ? <Presets apply={applyPreset} digital={layers.some(layer => layer.digital)} busy={uploading}
          library={() => {
            if (isWidget(selected)) select('background')
            setInspectorTab('art')
            setResources(false)
          }} /> : <>
        <div className="layer-meta"><span>{layers.length} capas</span><span>Arrastra para ordenar</span></div>
        <ul className="layer-list" ref={layerList}>
          {[...layers].reverse().map(layer => <li key={layer.id}
            draggable={decorative(layer.id) && !layer.locked} onDragStart={e => e.dataTransfer.setData('application/x-esfera-layer', layer.id)}
            onDragOver={e => { if (decorative(layer.id) && e.dataTransfer.types.includes('application/x-esfera-layer')) e.preventDefault() }}
            onDrop={e => { e.preventDefault(); reorder(e.dataTransfer.getData('application/x-esfera-layer') as LayerId, layer.id) }}
            className={'layer-row' + (layer.id === selected ? ' selected' : '') + (layer.visible ? '' : ' hidden')}>
            <button type="button" className="layer-select" aria-label={layer.label}
              aria-pressed={layer.id === selected} onClick={() => select(layer.id)}>
              <span className="layer-icon"><LayerThumbnail layer={layer} complications={profile.complications} /></span>
              <span className="layer-label"><strong>{layer.label}</strong><small>{layer.digital ? 'HH:MM · 24 h' : isData(layer.id) ? 'Indicadores' : customSize(layer.id) && layer.id !== 'center' ? 'Manecilla' : formatSize(layer.size)}</small></span>
            </button>
            <button type="button" className="icon-button lock" aria-pressed={!!layer.locked}
              title={layer.locked ? 'Desbloquear capa' : 'Bloquear capa'} disabled={uploading}
              aria-label={(layer.locked ? 'Desbloquear ' : 'Bloquear ') + layer.label}
              onClick={() => commitLayers(items => items.map(item => item.id === layer.id ? { ...item, locked: !item.locked } : item))}>
              {layer.locked ? <LockKeyhole size={14} /> : <LockKeyholeOpen size={14} />}
            </button>
            <button type="button" className="icon-button visibility" disabled={layer.locked}
              aria-label={(layer.visible ? 'Ocultar ' : 'Mostrar ') + layer.label.toLowerCase()}
              title={layer.visible ? 'Ocultar capa' : 'Mostrar capa'}
              onClick={() => changeLayer(layer.id, item => ({ ...item, visible: !item.visible }))}>
              {layer.visible ? <Eye size={16} /> : <EyeOff size={16} />}
            </button>
          </li>)}
        </ul>
        </>}
        <div className="import-area" onDragOver={event => event.preventDefault()} onDrop={event => {
          event.preventDefault()
          void importImages('main', Array.from(event.dataTransfer.files))
        }}>
          <button type="button" className="text-button" disabled={uploading || active.locked || isWidget(active.id)} onClick={() => input.current?.click()}>
            <Upload size={14} /> {isWidget(active.id) ? 'Ajustar en Propiedades' : 'Cargar imagen en ' + active.label}
          </button>
          <small>PNG, JPEG o WebP</small>
          <input ref={input} name="layer-images" type="file" hidden multiple aria-label="Imágenes para la capa activa" accept=".png,.jpeg,.jpg,.webp"
            onChange={event => {
              const files = Array.from(event.currentTarget.files ?? [])
              event.currentTarget.value = ''
              void importImages('main', files)
            }} />
        </div>
      </aside>
      <Stage key={activeTab.id} title={activeTab.name} pan={pan || space} guides={guides} frame={frame} blocked={uploading}
        contextBar={<ContextBar layer={active} tool={tool} choose={chooseMode} edit={patch => edit(selected, patch)}
          duplicate={() => insertDecoration(true)} remove={removeDecoration} reorder={front => reorder(selected, front)} />}
        profile={profile} layers={layers} selected={active} tool={tool} setTool={chooseMode} preview={preview}
        setPreview={setPreview} onGestureStart={() => { coalesceRef.current = { key: '', at: 0 } }} onSelect={select} onEdit={edit} onDigital={editDigital} onDrop={files => void importImages('main', files)} />
      <Inspector key={activeTab.id + ':' + active.id} tab={inspectorTab === 'dial' && !active.dial ? 'transform' : inspectorTab} setTab={setInspectorTab} layer={active} profile={profile} working={uploading} tool={tool} setTool={chooseMode}
        onEdit={update => edit(selected, update)} onSize={size => changeLayer(selected, layer => resizeLayer(layer, size, profile.center))}
        onReset={() => changeLayer(selected, layer => ({ ...layer, transform: defaultTransform(layer, activeArt(layer)?.image) }))}
        onDial={update => editDial(selected, update)} onData={update => editData(selected, update)}
        digitalFace={layers.some(layer => layer.digital)} onDigital={editDigital}
        onToggleVisible={() => changeLayer(selected, item => ({ ...item, visible: !item.visible }))}
        onImport={(slot, files) => void importImages(slot, files)}
        onChoose={(slot, id) => changeLayer(selected, layer => selectVariant(layer, slot, id, profile))}
        onRemove={removeVariant}
        fonts={fontOptions} onFont={file => void importFont(file)} />
    </div>
    {activeConflict && <section className="save-conflict" aria-label="Conflicto de guardado">
      <div role="alert">Otra ventana cambió este proyecto. Guarda una copia para conservar tus cambios o recarga la versión guardada.</div>
      <div className="button-row">
        <button type="button" className="secondary-button" disabled={uploading}
          onClick={() => void resolveConflict(true)}>Guardar como copia</button>
        <button type="button" className="secondary-button" disabled={uploading}
          onClick={() => void resolveConflict(false)}>Recargar versión guardada</button>
      </div>
    </section>}
    {saveError && <p className="save-error error-text" role="alert">{saveError}</p>}
    <footer className="app-footer">
      <span className={notice.error ? 'error-text' : 'save-message'} role="status">{notice.text || saveLabel}</span>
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
    <ExportDialog key={activeTab.id} profile={{ ...profile, compiler }} layers={layers} dialog={dialog} blocked={uploading}
      pureBlack={pureBlack} defaultTitle={asciiTitle(activeTab.name)}
      onSuccess={text => setNotice({ text, error: false })} />
  </div>
}
