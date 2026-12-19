import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/geist'
import { Editor } from './Editor'
import { checkedResponse, createDataLayer, loadLayer, type Layer, type Profile } from './model'
import './style.css'

function App() {
  const [loaded, setLoaded] = useState<{ profile: Profile; layers: Layer[] }>()
  const [error, setError] = useState('')
  useEffect(() => {
    fetch('/api/editor').then(checkedResponse).then(response => response.json())
      .then(async (profile: Profile) => {
        await document.fonts.load('600 24px "Geist Variable"')
        const layers = await Promise.all(profile.layers.map(loadLayer))
        const lettersIndex = layers.findIndex(layer => layer.id === 'letters')
        const dataLayer = createDataLayer(profile.canvas)
        if (lettersIndex >= 0) layers.splice(lettersIndex + 1, 0, dataLayer)
        else layers.push(dataLayer)
        setLoaded({ profile, layers })
      })
      .catch((reason: Error) => setError(reason.message))
  }, [])

  if (loaded) return <Editor profile={loaded.profile} initialLayers={loaded.layers} />
  return <main className="loading" role={error ? 'alert' : 'status'}>
    {error ? `No se pudo abrir el editor. ${error}` : 'Preparando el lienzo…'}
  </main>
}

createRoot(document.getElementById('root')!).render(<App />)
