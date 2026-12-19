import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/geist'
import { Editor } from './Editor'
import { checkedResponse, loadLayer, type Layer, type Profile } from './model'
import './style.css'

function App() {
  const [loaded, setLoaded] = useState<{ profile: Profile; layers: Layer[] }>()
  const [error, setError] = useState('')
  useEffect(() => {
    fetch('/api/editor').then(checkedResponse).then(response => response.json())
      .then(async (profile: Profile) => {
        await document.fonts.load('600 24px "Geist Variable"')
        setLoaded({ profile, layers: await Promise.all(profile.layers.map(loadLayer)) })
      })
      .catch((reason: Error) => setError(reason.message))
  }, [])

  if (loaded) return <Editor profile={loaded.profile} initialLayers={loaded.layers} />
  return <main className="loading" role={error ? 'alert' : 'status'}>
    {error ? `No se pudo abrir el editor. ${error}` : 'Preparando el lienzo…'}
  </main>
}

createRoot(document.getElementById('root')!).render(<App />)
