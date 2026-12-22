import { useCallback, useEffect, useRef, useState, type MutableRefObject, type RefObject } from 'react'
import { flushSync } from 'react-dom'
import { checkedResponse, type FontOption } from './model'
import { projectBlob } from './projectFile'
import type { InitialTab, TabDoc } from './tabs'
import {
  mergeWorkspace,
  projectUrl,
  readWorkspace,
  responseRevision,
  type WorkspaceIndex,
  type WorkspaceVersion,
} from './workspace'

interface UseWorkspaceSyncOptions {
  initialTabs: InitialTab[]
  initialActiveId: string
  restored: boolean
  initialWorkspace?: WorkspaceVersion
  activeTabId: string
  fontOptions: FontOption[]
  maxProjectBytes: number
  tabsRef: MutableRefObject<TabDoc[]>
  activeTabIdRef: MutableRefObject<string>
  fontsRef: MutableRefObject<FontOption[]>
  closedTabsRef: MutableRefObject<{ id: string; name: string }[]>
  busyRef: MutableRefObject<boolean>
  exportDialogRef: RefObject<HTMLDialogElement | null>
  setNotice: (notice: { text: string; error: boolean }) => void
}

export function useWorkspaceSync({
  initialTabs,
  initialActiveId,
  restored,
  initialWorkspace,
  activeTabId,
  fontOptions,
  maxProjectBytes,
  tabsRef,
  activeTabIdRef,
  fontsRef,
  closedTabsRef,
  busyRef,
  exportDialogRef,
  setNotice,
}: UseWorkspaceSyncOptions) {
  const writeQueue = useRef(Promise.resolve())
  const lastWriteFailed = useRef(false)
  const projectRevisions = useRef(new Map(initialTabs.flatMap(tab => tab.etag ? [[tab.id, tab.etag]] : [])))
  const workspaceVersion = useRef(initialWorkspace)
  const workspaceBaseline = useRef<WorkspaceIndex>({
    activeId: restored ? initialActiveId : null,
    tabs: initialTabs.filter(tab => tab.etag || tab.closed).map(({ id, name, closed }) => ({ id, name, closed })),
  })
  const conflicts = useRef(new Set<string>())
  const dirtyTabsRef = useRef(new Map<string, symbol>(restored ? [] : [[initialActiveId, Symbol()]]))
  const saveTimerRef = useRef<number | undefined>(undefined)

  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'error' | 'conflict'>(restored ? 'saved' : 'saving')
  const [saveError, setSaveError] = useState('')
  const [projectBytes, setProjectBytes] = useState<number>()

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const currentTab = tabsRef.current.find(tab => tab.id === activeTabId)
        if (currentTab) setProjectBytes(projectBlob(currentTab.present, fontOptions, currentTab.name).size)
      } catch {
        setProjectBytes(undefined)
      }
    }, 250)
    return () => window.clearTimeout(timer)
  }, [activeTabId, fontOptions, tabsRef])

  const persistWorkspace = useCallback(async () => {
    const previous = workspaceBaseline.current
    const dirty = dirtyTabsRef.current
    const currentActiveId = activeTabIdRef.current
    const current: WorkspaceIndex = {
      activeId: dirty.has(currentActiveId) ? previous.activeId : currentActiveId,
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
  }, [activeTabIdRef, closedTabsRef, tabsRef])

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
          const blob = projectBlob(tab.present, fontsRef.current, tab.name, maxProjectBytes)
          if (id === activeTabIdRef.current) setProjectBytes(blob.size)
          const response = await fetch(projectUrl(id), {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(etag ? { 'If-Match': etag } : { 'If-None-Match': '*' }),
            },
            body: blob,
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
  }, [activeTabIdRef, fontsRef, maxProjectBytes, persistWorkspace, tabsRef])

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
      const exchange = document.querySelector<HTMLDialogElement>('dialog.exchange[open]')
      if (exchange) {
        exchange.requestClose()
        return 'busy'
      }
      if (busyRef.current || exportDialogRef.current?.querySelector('fieldset:disabled') ||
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
  }, [busyRef, exportDialogRef, flushDirty, setNotice])

  const saveLabel = saveState === 'saving' ? 'Guardando…' : saveState === 'error' ? 'Error al guardar'
    : saveState === 'conflict' ? 'Cambios pendientes por conflicto' : 'Guardado local'

  return {
    persistWorkspace,
    flushDirty,
    scheduleSave,
    saveState,
    saveError,
    saveLabel,
    projectBytes,
    conflicts,
    projectRevisions,
    dirtyTabsRef,
    workspaceBaseline,
  }
}
