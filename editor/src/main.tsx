import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import './fonts.css'
import { reactor } from './presets'
import { Editor, type InitialTab } from './Editor'
import { checkedResponse, createDataLayer, fonts as builtInFonts, loadLayer, makeTabId,
  type FontOption, type Layer, type Profile } from './model'
import { createProgressLayer } from './progress'
import { parseProject } from './projectFile'
import { readProject, readWorkspace, type WorkspaceVersion } from './workspace'
import './style.css'
import './studio.css'

function App() {
  const [loaded, setLoaded] = useState<{
    profile: Profile
    sampleLayers: Layer[]
    tabs: InitialTab[]
    activeId: string
    fonts: FontOption[]
    restored: boolean
    workspace?: WorkspaceVersion
  }>()
  const [error, setError] = useState('')
  useEffect(() => {
    fetch('/api/editor').then(checkedResponse).then(response => response.json())
      .then(async (profile: Profile) => {
        await document.fonts.load('600 24px "Geist Variable"')
        await Promise.all([
          'italic 800 48px "Geist Variable"',
          '800 28px "Inter Variable"',
          '600 18px "JetBrains Mono Variable"',
        ].map(font => document.fonts.load(font)))
        const sampleLayers = await Promise.all(profile.layers.map(loadLayer))
        const lettersIndex = sampleLayers.findIndex(layer => layer.id === 'letters')
        const dataLayer = createDataLayer(profile.canvas)
        const progressLayer = createProgressLayer(profile.canvas)
        if (lettersIndex >= 0) sampleLayers.splice(lettersIndex + 1, 0, dataLayer, progressLayer)
        else sampleLayers.push(dataLayer, progressLayer)

        const mergedFonts: FontOption[] = [...builtInFonts]
        const tabs: InitialTab[] = []
        let activeId: string | null = null
        let workspace: WorkspaceVersion | undefined
        try {
          workspace = await readWorkspace()
          const listing = workspace.index
          activeId = listing.activeId
          for (const entry of listing.tabs ?? []) {
            if (entry.closed) {
              tabs.push({ id: entry.id, name: entry.name, layers: [], closed: true })
              continue
            }
            try {
              const { raw, etag } = await readProject(entry.id)
              const parsed = await parseProject(raw, sampleLayers, profile)
              for (const font of parsed.fonts) {
                if (font.data && !mergedFonts.some(item => item.family === font.family)) mergedFonts.push(font)
              }
              tabs.push({ id: entry.id, name: parsed.name || entry.name, layers: parsed.layers, aodLayers: parsed.aodLayers, closed: entry.closed, etag })
            } catch {
              // Skip unreadable project file so remaining tabs still open.
            }
          }
        } catch {
          // If workspace listing fails, start with a fresh default tab.
        }
        const restored = tabs.some(tab => !tab.closed)
        if (!tabs.some(tab => !tab.closed)) {
          const id = makeTabId()
          tabs.push({ id, name: 'Reactor', layers: await reactor(sampleLayers, profile) })
          activeId = id
        } else if (!activeId || !tabs.some(tab => !tab.closed && tab.id === activeId)) {
          activeId = tabs.find(tab => !tab.closed)!.id
        }
        setLoaded({ profile, sampleLayers, tabs, activeId, fonts: mergedFonts, restored, workspace })
      })
      .catch((reason: Error) => setError(reason.message))
  }, [])

  if (loaded) {
    return <Editor
      profile={loaded.profile}
      sampleLayers={loaded.sampleLayers}
      initialTabs={loaded.tabs}
      initialActiveId={loaded.activeId}
      initialFonts={loaded.fonts}
      restored={loaded.restored}
      initialWorkspace={loaded.workspace}
    />
  }
  return <main className="loading" role={error ? 'alert' : 'status'}>
    {error ? `No se pudo abrir el editor. ${error}` : 'Preparando el lienzo…'}
  </main>
}

createRoot(document.getElementById('root')!).render(<App />)
