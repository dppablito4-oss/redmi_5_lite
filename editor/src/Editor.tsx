import { ArrowDownToLine, Eye, EyeOff, FilePlus2, FolderOpen, ImagePlus, Layers3, Redo2, Save, Sparkles, Undo2, Watch, X } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { measurePureBlack, sprite, type EditTool } from './canvas'
import { dataPreviewSprite } from './data'
import { ExportDialog } from './ExportDialog'
import { Inspector, type InspectorTab } from './Inspector'
import { Stage } from './Stage'
import { activeArt, asciiTitle, checkedResponse, createBlankLayers, customSize, decodeImage, defaultTransform,
  formatSize, initialTime, isData, library, makeTabId, resizeLayer, slugForTitle,
  type Art, type ComplicationsSpec, type DataStyle, type DialStyle, type FontOption, type Layer,
  type LayerId, type Profile, type Rect, type Transform } from './model'
import { hourImageSlot } from './numbering'
import { bytesToBase64, parseProject, serializeProject } from './projectFile'

const MAX_HISTORY = 40
const MAX_PROJECT_BYTES = 32 * 1024 * 1024

export interface InitialTab {
  id: string
  name: string
  layers: Layer[]
  closed?: boolean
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

export function Editor({ profile, sampleLayers, initialTabs, initialActiveId, initialFonts, restored }: {
  profile: Profile
  sampleLayers: Layer[]
  initialTabs: InitialTab[]
  initialActiveId: string
  initialFonts: FontOption[]
  restored: boolean
}) {
  const [tabs, setTabs] = useState<TabDoc[]>(() => initialTabs.filter(tab => !tab.closed).map(tab => ({
    id: tab.id, name: tab.name, selected: 'background', past: [], present: tab.layers, future: [],
  })))
  const [closedTabs, setClosedTabs] = useState(() => initialTabs.filter(tab => tab.closed))
  const closedTabsRef = useRef(closedTabs)
  const writeQueue = useRef(Promise.resolve())
  const [activeTabId, setActiveTabId] = useState(initialActiveId)
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameDraft, setRenameDraft] = useState('')
  const [tool, setTool] = useState<EditTool>('move')
  const [preview, setPreview] = useState(false)
  const [focusMode, setFocusMode] = useState(false)
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('transform')
  const [uploading, setUploading] = useState(false)
  const [fontOptions, setFonts] = useState<FontOption[]>(initialFonts)
  const [notice, setNotice] = useState({ text: '', error: false })
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'error'>('saved')

  const activeTab = tabs.find(tab => tab.id === activeTabId) ?? tabs[0]
  const layers = activeTab.present
  const selected = activeTab.selected
  const active = layers.find(layer => layer.id === selected) ?? layers[0]
  const [pureBlack, setPureBlack] = useState(() => measurePureBlack(profile, layers, initialTime))

  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const projectInput = useRef<HTMLInputElement>(null)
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
    if (!list || !row || list.scrollWidth <= list.clientWidth) return
    const rail = list.getBoundingClientRect()
    const item = row.getBoundingClientRect()
    if (item.left < rail.left || item.right > rail.right) {
      list.scrollLeft += item.left - rail.left - (rail.width - item.width) / 2
    }
  }, [selected, activeTab.id, focusMode])

  useEffect(() => {
    const urls = assetUrls.current
    return () => { for (const url of urls) URL.revokeObjectURL(url) }
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setPureBlack(measurePureBlack(profile, layers, initialTime))
    }, 150)
    return () => window.clearTimeout(timer)
  }, [profile, layers])

  const persistWorkspace = useCallback(() => {
    const write = writeQueue.current.then(async () => {
      await checkedResponse(await fetch('/api/projects/workspace', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          activeId: activeTabIdRef.current,
          tabs: [
            ...tabsRef.current.map(({ id, name }) => ({ id, name })),
            ...closedTabsRef.current.map(({ id, name }) => ({ id, name, closed: true })),
          ],
        }),
      }))
    })
    writeQueue.current = write.catch(() => { setSaveState('error') })
    return writeQueue.current
  }, [])

  const persistTab = useCallback((id: string) => {
    const write = writeQueue.current.then(async () => {
      const revision = dirtyTabsRef.current.get(id)
      if (!revision) return
      const tab = tabsRef.current.find(item => item.id === id)
      if (!tab) return
      await checkedResponse(await fetch('/api/projects/' + encodeURIComponent(id), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: serializeProject(tab.present, fontsRef.current, tab.name),
      }))
      if (dirtyTabsRef.current.get(id) === revision) dirtyTabsRef.current.delete(id)
      if (!dirtyTabsRef.current.size) setSaveState('saved')
    })
    writeQueue.current = write.catch(() => { setSaveState('error') })
    return writeQueue.current
  }, [])

  const flushDirty = useCallback(async () => {
    window.clearTimeout(saveTimerRef.current)
    saveTimerRef.current = undefined
    const ids = Array.from(dirtyTabsRef.current.keys())
    if (ids.length) setSaveState('saving')
    await Promise.all(ids.map(persistTab))
    await persistWorkspace()
  }, [persistTab, persistWorkspace])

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
      window.removeEventListener('beforeunload', onBeforeUnload)
      document.removeEventListener('visibilitychange', onVisibility)
      window.clearTimeout(saveTimerRef.current)
    }
  }, [flushDirty])

  const commitLayers = useCallback((update: (previous: Layer[]) => Layer[], coalesceKey?: string, tabId = activeTabIdRef.current) => {
    setTabs(previousTabs => previousTabs.map(tab => {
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
    }))
    scheduleSave(tabId)
  }, [scheduleSave])

  const undo = useCallback(() => {
    const tabId = activeTabIdRef.current
    coalesceRef.current = { key: '', at: 0 }
    setNotice(prev => prev.error ? prev : { text: '', error: false })
    setTabs(previousTabs => previousTabs.map(tab => {
      if (tab.id !== tabId || !tab.past.length) return tab
      const previous = tab.past[tab.past.length - 1]
      return { ...tab, past: tab.past.slice(0, -1), present: previous, future: [tab.present, ...tab.future] }
    }))
    scheduleSave(tabId)
  }, [scheduleSave])

  const redo = useCallback(() => {
    const tabId = activeTabIdRef.current
    coalesceRef.current = { key: '', at: 0 }
    setNotice(prev => prev.error ? prev : { text: '', error: false })
    setTabs(previousTabs => previousTabs.map(tab => {
      if (tab.id !== tabId || !tab.future.length) return tab
      const next = tab.future[0]
      return { ...tab, past: [...tab.past, tab.present], present: next, future: tab.future.slice(1) }
    }))
    scheduleSave(tabId)
  }, [scheduleSave])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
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
    commitLayers(previous => previous.map(layer => layer.id === id ? update(layer) : layer), coalesceKey, tabId)
  }

  function edit(id: LayerId, update: Partial<Transform>) {
    setNotice(prev => prev.error ? prev : { text: '', error: false })
    const key = 'transform:' + activeTabIdRef.current + ':' + id + ':' + Object.keys(update).sort().join(',')
    changeLayer(id, layer => ({ ...layer, transform: { ...layer.transform, ...update } }), key)
  }

  function editDial(id: LayerId, update: Partial<DialStyle>, tabId = activeTabIdRef.current) {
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
    setNotice(prev => prev.error ? prev : { text: '', error: false })
    const key = 'data:' + tabId + ':' + id + ':' + Object.keys(update).sort().join(',')
    changeLayer(id, layer => layer.data ? { ...layer, data: { ...layer.data, ...update } } : layer, key, tabId)
  }

  function chooseMode(mode: EditTool) {
    setTool(mode)
    if (mode !== 'move') setInspectorTab('transform')
    setPreview(false)
  }

  function switchTab(id: string) {
    if (id === activeTab.id) return
    coalesceRef.current = { key: '', at: 0 }
    setRenamingId(null)
    activeTabIdRef.current = id
    setActiveTabId(id)
    setNotice(prev => prev.error ? prev : { text: '', error: false })
    void flushDirty()
  }

  async function addTab(kind: 'blank' | 'template') {
    if (busy.current) return
    busy.current = true
    setUploading(true)
    try {
      const nextLayers = kind === 'blank' ? await createBlankLayers(profile) : sampleLayersRef.current
      const name = nextTabName(kind === 'blank' ? 'Lienzo' : 'Orbita', tabsRef.current)
      const newTab: TabDoc = { id: makeTabId(), name, selected: 'background', past: [], present: nextLayers, future: [] }
      const nextTabs = [...tabsRef.current, newTab]
      tabsRef.current = nextTabs
      activeTabIdRef.current = newTab.id
      setTabs(nextTabs)
      setActiveTabId(newTab.id)
      setPreview(false)
      setTool('move')
      scheduleSave(newTab.id)
      await flushDirty()
      setNotice({ text: (kind === 'blank' ? 'Nuevo lienzo en blanco: ' : 'Nueva plantilla: ') + name, error: false })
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
      const closed = tabsRef.current.find(tab => tab.id === id)
      if (!closed) return
      const remaining = tabsRef.current.filter(tab => tab.id !== id)
      if (replacement) {
        remaining.push(replacement)
        scheduleSave(replacement.id)
      }
      const nextActiveId = activeTabIdRef.current === id ? remaining[remaining.length - 1].id : activeTabIdRef.current
      closedTabsRef.current = [...closedTabsRef.current, { id, name: closed.name, layers: closed.present, closed: true }]
      setClosedTabs(closedTabsRef.current)
      tabsRef.current = remaining
      activeTabIdRef.current = nextActiveId
      setTabs(remaining)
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

  function reopenTab(id: string) {
    const closed = closedTabsRef.current.find(tab => tab.id === id)
    if (!closed || busy.current) return
    closedTabsRef.current = closedTabsRef.current.filter(tab => tab.id !== id)
    setClosedTabs(closedTabsRef.current)
    tabsRef.current = [...tabsRef.current, { id, name: closed.name, present: closed.layers,
      selected: 'background', past: [], future: [] }]
    setTabs(tabsRef.current)
    switchTab(id)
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
  }

  async function importImages(slot: string, files: File[]) {
    if (busy.current || !files.length || isData(active.id)) return
    const target = active
    const tabId = activeTabIdRef.current
    busy.current = true
    setUploading(true)
    setNotice({ text: 'Importando en ' + target.label.toLowerCase() + '…', error: false })
    const imported = new Map<string, Art[]>()
    let count = 0
    const errors: string[] = []
    try {
      for (const file of files) {
        let url: string | undefined
        try {
          const destination = slot === 'number-set' ? hourImageSlot(file.name) : slot
          if (!destination) throw new Error('Usa un nombre del 1 al 12, por ejemplo 04.png.')
          if (slot === 'number-set' && imported.has(destination)) throw new Error('Ya hay una imagen para esta hora.')
          if (file.size > profile.maxUpload) throw new Error('La imagen supera los 32 MB.')
          const response = await checkedResponse(await fetch('/api/import', {
            method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: file,
          }))
          url = URL.createObjectURL(await response.blob())
          const image = await decodeImage(url)
          assetUrls.current.add(url)
          const art = { id: 'asset-' + crypto.randomUUID(), name: file.name, image }
          imported.set(destination, [...(imported.get(destination) ?? []), art])
          count++
        } catch (reason) {
          if (url) URL.revokeObjectURL(url)
          errors.push(file.name + ': ' + (reason instanceof Error ? reason.message : 'No se pudo abrir la imagen.'))
        }
      }
      if (count) {
        changeLayer(target.id, layer => {
          let next = { ...layer, visible: true }
          for (const [destination, images] of imported) {
            const current = library(next, destination)
            next = selectVariant({ ...next, libraries: { ...next.libraries,
              [destination]: { ...current, entries: [...current.entries, ...images] } } },
            destination, images[0].id, profile)
          }
          if (slot === 'number-set' && next.dial) {
            const numbering = next.dial.numbering ?? {}
            const hours = { ...numbering.hours }
            for (const destination of imported.keys()) {
              const hour = Number(destination.slice('hour-'.length))
              hours[hour] = { ...hours[hour], mode: 'image' }
            }
            next = { ...next, dial: { ...next.dial, numbering: { ...numbering, hours } } }
          }
          return next
        }, undefined, tabId)
      }
      setNotice({ text: errors.length ? errors.join(' ') : count + (count === 1
        ? ' imagen añadida a ' : ' imágenes añadidas a ') + target.label.toLowerCase(), error: errors.length > 0 })
    } finally {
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
      const face = new FontFace(font.family, buffer, { weight: '600' })
      document.fonts.add(await face.load())
      setFonts(previous => [...previous, font])
      if (isData(target)) editData(target, { font: font.family }, tabId)
      else editDial(target, { font: font.family }, tabId)
      setNotice({ text: 'Fuente cargada: ' + file.name, error: false })
    } catch {
      setNotice({ text: 'No se pudo cargar la fuente. Usa un archivo TTF, OTF, WOFF o WOFF2 de hasta 8 MB.', error: true })
    } finally {
      busy.current = false
      setUploading(false)
    }
  }

  function saveProject() {
    try {
      const json = serializeProject(layers, fontOptions, activeTab.name)
      const filename = slugForTitle(activeTab.name) + '.esfera.json'
      const blob = new Blob([json], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = filename
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      dirtyTabsRef.current.set(activeTab.id, Symbol())
      void flushDirty()
      setNotice({ text: 'Proyecto guardado: ' + filename, error: false })
    } catch (reason) {
      setNotice({ text: reason instanceof Error ? reason.message : 'No se pudo guardar el proyecto.', error: true })
    }
  }

  async function openProject(file: File) {
    if (busy.current) return
    busy.current = true
    setUploading(true)
    try {
      if (file.size > MAX_PROJECT_BYTES) throw new Error('El proyecto supera los 32 MB.')
      const raw = await file.text()
      const loaded = await parseProject(raw, sampleLayersRef.current, profile)
      const mergedFonts = [...fontsRef.current]
      for (const font of loaded.fonts) {
        if (font.data && !mergedFonts.some(item => item.family === font.family)) mergedFonts.push(font)
      }
      setFonts(mergedFonts)
      fontsRef.current = mergedFonts
      const baseName = loaded.name || file.name.replace(/(\.esfera)?\.json$/i, '').trim() || 'Proyecto'
      const newTab: TabDoc = {
        id: makeTabId(),
        name: baseName.slice(0, 60),
        selected: 'background',
        past: [],
        present: loaded.layers,
        future: [],
      }
      const nextTabs = [...tabsRef.current, newTab]
      tabsRef.current = nextTabs
      activeTabIdRef.current = newTab.id
      setTabs(nextTabs)
      setActiveTabId(newTab.id)
      scheduleSave(newTab.id)
      await flushDirty()
      setNotice({ text: 'Proyecto abierto en nueva pestaña: ' + newTab.name, error: false })
    } catch (reason) {
      setNotice({ text: reason instanceof Error ? reason.message : 'No se pudo abrir el proyecto.', error: true })
    } finally {
      busy.current = false
      setUploading(false)
    }
  }

  const saveLabel = saveState === 'saving' ? 'Guardando…' : saveState === 'error' ? 'Error al guardar' : 'Guardado local'

  return <div className={focusMode ? "studio is-focused" : "studio"}>
    <header className="app-header">
      <div className="identity">
        <span className="brand-mark"><Watch size={22} strokeWidth={1.8} /></span>
        <strong>Esfera <span>Studio</span></strong>
      </div>
      <span className="device-profile"><Watch size={14} /> Redmi Watch 5 Lite</span>
      <div className="header-actions">
        <button className="icon-button" type="button" aria-label="Deshacer" title="Deshacer (Ctrl+Z)"
          disabled={!activeTab.past.length || uploading} onClick={undo}><Undo2 size={17} /></button>
        <button className="icon-button" type="button" aria-label="Rehacer" title="Rehacer (Ctrl+Y)"
          disabled={!activeTab.future.length || uploading} onClick={redo}><Redo2 size={17} /></button>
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
    <div className="tab-bar" role="navigation" aria-label="Pestañas de esferas">
      <div className="tab-list" role="tablist">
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
          onChange={event => reopenTab(event.currentTarget.value)}>
          <option value="">Reabrir…</option>
          {closedTabs.map(tab => <option key={tab.id} value={tab.id}>{tab.name}</option>)}
        </select>}
        <button type="button" className="secondary-button tab-new" disabled={uploading} onClick={() => void addTab('blank')}>
          <FilePlus2 size={14} /> En blanco
        </button>
        <button type="button" className="secondary-button tab-new" disabled={uploading} onClick={() => void addTab('template')}>
          <Sparkles size={14} /> Plantilla
        </button>
      </div>
    </div>
    <div className="editor-grid">
      <aside className="layers panel" aria-label="Capas de la esfera">
        <div className="panel-heading"><h2><Layers3 size={17} /> Capas <span className="layer-count">{layers.length}</span></h2>
          <button type="button" className="icon-button add-layer-art" title="Añadir imágenes a la capa activa"
            aria-label="Añadir imágenes a la capa activa" disabled={uploading || isData(active.id)} onClick={() => input.current?.click()}><ImagePlus size={17} /></button>
        </div>
        <ul className="layer-list" ref={layerList}>
          {[...layers].reverse().map(layer => <li key={layer.id}
            className={'layer-row' + (layer.id === selected ? ' selected' : '') + (layer.visible ? '' : ' hidden')}>
            <button type="button" className="layer-select" aria-label={layer.label}
              aria-pressed={layer.id === selected} onClick={() => select(layer.id)}>
              <span className="layer-icon"><LayerThumbnail layer={layer} complications={profile.complications} /></span>
              <span className="layer-label"><strong>{layer.label}</strong><small>{isData(layer.id) ? 'Indicadores' : customSize(layer.id) && layer.id !== 'center' ? 'Manecilla' : formatSize(layer.size)}</small></span>
            </button>
            <button type="button" className="icon-button visibility"
              aria-label={(layer.visible ? 'Ocultar ' : 'Mostrar ') + layer.label.toLowerCase()}
              title={layer.visible ? 'Ocultar capa' : 'Mostrar capa'}
              onClick={() => changeLayer(layer.id, item => ({ ...item, visible: !item.visible }))}>
              {layer.visible ? <Eye size={16} /> : <EyeOff size={16} />}
            </button>
          </li>)}
        </ul>
        <div className="import-area" onDragOver={event => event.preventDefault()} onDrop={event => {
          event.preventDefault()
          void importImages('main', Array.from(event.dataTransfer.files))
        }}>
          <ImagePlus size={18} />
          <button type="button" className="text-button" disabled={uploading || isData(active.id)} onClick={() => input.current?.click()}>
            {isData(active.id) ? 'Capa de indicadores' : 'Cargar en ' + active.label.toLowerCase()}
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
      <Stage key={activeTab.id} title={activeTab.name} focusMode={focusMode} onFocusMode={() => setFocusMode(value => !value)} profile={profile} layers={layers} selected={active} tool={tool} setTool={chooseMode} preview={preview}
        setPreview={setPreview} onGestureStart={() => { coalesceRef.current = { key: '', at: 0 } }} onSelect={select} onEdit={edit} onDrop={files => void importImages('main', files)} />
      <Inspector key={activeTab.id + ':' + active.id} tab={inspectorTab === 'dial' && !active.dial ? 'transform' : inspectorTab} setTab={setInspectorTab} layer={active} profile={profile} working={uploading} tool={tool} setTool={chooseMode}
        onEdit={update => edit(selected, update)} onSize={size => changeLayer(selected, layer => resizeLayer(layer, size, profile.center))}
        onReset={() => changeLayer(selected, layer => ({ ...layer, transform: defaultTransform(layer, activeArt(layer)?.image) }))}
        onDial={update => editDial(selected, update)} onData={update => editData(selected, update)}
        onToggleVisible={() => changeLayer(selected, item => ({ ...item, visible: !item.visible }))}
        onImport={(slot, files) => void importImages(slot, files)}
        onChoose={(slot, id) => changeLayer(selected, layer => selectVariant(layer, slot, id, profile))}
        fonts={fontOptions} onFont={file => void importFont(file)} />
    </div>
    <footer className="app-footer">
      <span className={notice.error ? 'error-text' : 'save-message'} role="status">{notice.text || saveLabel}</span>
      <span className="footer-meta">
        {notice.text && <span>{saveLabel}</span>}
        <span className="black-reading"><i aria-hidden="true" /> Negro puro <strong>{pureBlack.toFixed(1)} %</strong></span>
      </span>
    </footer>
    <ExportDialog key={activeTab.id} profile={profile} layers={layers} dialog={dialog} blocked={uploading}
      pureBlack={pureBlack} defaultTitle={asciiTitle(activeTab.name)}
      onSuccess={text => setNotice({ text, error: false })} />
  </div>
}
