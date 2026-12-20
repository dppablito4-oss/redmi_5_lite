import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/geist'
import { Editor, type InitialTab } from './Editor'
import { checkedResponse, createDataLayer, fonts as builtInFonts, loadLayer, makeTabId,
  type FontOption, type Layer, type Profile } from './model'
import { parseProject } from './projectFile'
import './style.css'

interface WorkspaceListing {
  activeId: string | null
  tabs: { id: string; name: string; closed?: boolean }[]
}

function App() {
  const [loaded, setLoaded] = useState<{
    profile: Profile
    sampleLayers: Layer[]
    tabs: InitialTab[]
    activeId: string
    fonts: FontOption[]
    restored: boolean
  }>()
  const [error, setError] = useState('')
  useEffect(() => {
    fetch('/api/editor').then(checkedResponse).then(response => response.json())
      .then(async (profile: Profile) => {
        await document.fonts.load('600 24px "Geist Variable"')
        const sampleLayers = await Promise.all(profile.layers.map(loadLayer))
        const lettersIndex = sampleLayers.findIndex(layer => layer.id === 'letters')
        const dataLayer = createDataLayer(profile.canvas)
        if (lettersIndex >= 0) sampleLayers.splice(lettersIndex + 1, 0, dataLayer)
        else sampleLayers.push(dataLayer)

        const mergedFonts: FontOption[] = [...builtInFonts]
        const tabs: InitialTab[] = []
        let activeId: string | null = null
        try {
          const listing = await fetch('/api/projects').then(checkedResponse).then(r => r.json()) as WorkspaceListing
          activeId = listing.activeId
          for (const entry of listing.tabs ?? []) {
            try {
              const raw = await fetch('/api/projects/' + encodeURIComponent(entry.id)).then(checkedResponse).then(r => r.text())
              const parsed = await parseProject(raw, sampleLayers, profile)
              for (const font of parsed.fonts) {
                if (font.data && !mergedFonts.some(item => item.family === font.family)) mergedFonts.push(font)
              }
              tabs.push({ id: entry.id, name: entry.name || parsed.name || entry.id, layers: parsed.layers, closed: entry.closed })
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
          tabs.push({ id, name: 'Orbita', layers: sampleLayers })
          activeId = id
        } else if (!activeId || !tabs.some(tab => !tab.closed && tab.id === activeId)) {
          activeId = tabs.find(tab => !tab.closed)!.id
        }
        setLoaded({ profile, sampleLayers, tabs, activeId, fonts: mergedFonts, restored })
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
    />
  }
  return <main className="loading" role={error ? 'alert' : 'status'}>
    {error ? `No se pudo abrir el editor. ${error}` : 'Preparando el lienzo…'}
  </main>
}

createRoot(document.getElementById('root')!).render(<App />)
