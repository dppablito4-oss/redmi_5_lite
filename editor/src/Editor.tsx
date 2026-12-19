import { ArrowDownToLine, Eye, EyeOff, ImagePlus, Layers3, Watch } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { sprite, type EditTool } from './canvas'
import { dataPreviewSprite } from './data'
import { ExportDialog } from './ExportDialog'
import { Inspector } from './Inspector'
import { Stage } from './Stage'
import { activeArt, checkedResponse, customSize, decodeImage, defaultTransform, fonts, formatSize, isData,
  library, resizeLayer, type Art, type ComplicationsSpec, type DataStyle, type DialStyle, type Layer,
  type LayerId, type Profile, type Rect, type Transform } from './model'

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

export function Editor({ profile, initialLayers }: { profile: Profile; initialLayers: Layer[] }) {
  const [layers, setLayers] = useState(initialLayers)
  const [selected, select] = useState<LayerId>('background')
  const [tool, setTool] = useState<EditTool>('move')
  const [preview, setPreview] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [fontOptions, setFonts] = useState(fonts)
  const [notice, setNotice] = useState({ text: '', error: false })
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const busy = useRef(false)
  const assetUrls = useRef(new Set<string>())
  const active = layers.find(layer => layer.id === selected)!

  useEffect(() => {
    const urls = assetUrls.current
    return () => { for (const url of urls) URL.revokeObjectURL(url) }
  }, [])

  function changeLayer(id: LayerId, update: (layer: Layer) => Layer) {
    setLayers(previous => previous.map(layer => layer.id === id ? update(layer) : layer))
  }

  function edit(id: LayerId, update: Partial<Transform>) {
    changeLayer(id, layer => ({ ...layer, transform: { ...layer.transform, ...update } }))
  }

  function editDial(id: LayerId, update: Partial<DialStyle>) {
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
    })
  }

  function editData(id: LayerId, update: Partial<DataStyle>) {
    changeLayer(id, layer => layer.data ? { ...layer, data: { ...layer.data, ...update } } : layer)
  }

  function chooseMode(mode: EditTool) {
    setTool(mode)
    setPreview(false)
  }

  async function importImages(slot: string, files: File[]) {
    if (busy.current || !files.length || isData(active.id)) return
    const target = active
    busy.current = true
    setUploading(true)
    setNotice({ text: 'Importando en ' + target.label.toLowerCase() + '…', error: false })
    const imported: Art[] = []
    const errors: string[] = []
    try {
      for (const file of files) {
        let url: string | undefined
        try {
          if (file.size > profile.maxUpload) throw new Error('La imagen supera los 32 MB.')
          const response = await checkedResponse(await fetch('/api/import', {
            method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: file,
          }))
          url = URL.createObjectURL(await response.blob())
          const image = await decodeImage(url)
          assetUrls.current.add(url)
          imported.push({ id: url, name: file.name, image })
        } catch (reason) {
          if (url) URL.revokeObjectURL(url)
          errors.push(file.name + ': ' + (reason instanceof Error ? reason.message : 'No se pudo abrir la imagen.'))
        }
      }
      if (imported.length) {
        changeLayer(target.id, layer => {
          const current = library(layer, slot)
          const withImages = { ...layer, visible: true, libraries: { ...layer.libraries,
            [slot]: { ...current, entries: [...current.entries, ...imported] } } }
          return selectVariant(withImages, slot, imported[0].id, profile)
        })
      }
      setNotice({ text: errors.length ? errors.join(' ') : imported.length + (imported.length === 1
        ? ' imagen añadida a ' : ' imágenes añadidas a ') + target.label.toLowerCase(), error: errors.length > 0 })
    } finally {
      busy.current = false
      setUploading(false)
    }
  }

  async function importFont(file: File) {
    if (busy.current) return
    const target = active.id
    const font = { family: 'esfera-font-' + crypto.randomUUID(), label: file.name }
    busy.current = true
    setUploading(true)
    try {
      if (file.size > 8 * 1024 * 1024) throw new Error('La fuente supera los 8 MB.')
      const face = new FontFace(font.family, await file.arrayBuffer(), { weight: '600' })
      document.fonts.add(await face.load())
      setFonts(previous => [...previous, font])
      if (isData(target)) editData(target, { font: font.family })
      else editDial(target, { font: font.family })
      setNotice({ text: 'Fuente cargada: ' + file.name, error: false })
    } catch {
      setNotice({ text: 'No se pudo cargar la fuente. Usa un archivo TTF, OTF, WOFF o WOFF2 de hasta 8 MB.', error: true })
    } finally {
      busy.current = false
      setUploading(false)
    }
  }

  return <div className="studio">
    <header className="app-header">
      <div className="identity">
        <span className="brand-mark"><Watch size={22} strokeWidth={1.8} /></span>
        <span><strong>Esfera Studio</strong><small>Editor de esferas</small></span>
      </div>
      <span className="device-profile">Redmi Watch 5 Lite <span>3652</span></span>
      <div className="header-actions">
        <button className="primary-button" type="button" disabled={uploading} onClick={() => dialog.current?.showModal()}>
          <ArrowDownToLine size={17} /> Exportar
        </button>
      </div>
    </header>
    <div className="editor-grid">
      <aside className="layers panel" aria-label="Capas de la esfera">
        <div className="panel-heading"><h2><Layers3 size={17} /> Capas</h2>
          <button type="button" className="icon-button add-layer-art" title="Añadir imágenes a la capa activa"
            aria-label="Añadir imágenes a la capa activa" disabled={uploading || isData(active.id)} onClick={() => input.current?.click()}><ImagePlus size={17} /></button>
        </div>
        <ul className="layer-list">
          {[...layers].reverse().map(layer => <li key={layer.id}
            className={'layer-row' + (layer.id === selected ? ' selected' : '') + (layer.visible ? '' : ' hidden')}>
            <button type="button" className="layer-select" aria-label={layer.label}
              aria-pressed={layer.id === selected} onClick={() => select(layer.id)}>
              <span className="layer-icon"><LayerThumbnail layer={layer} complications={profile.complications} /></span>
              <span className="layer-label"><strong>{layer.label}</strong><small>{isData(layer.id) ? 'Fecha · Pasos · Kcal' : formatSize(layer.size)}</small></span>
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
          <input ref={input} type="file" hidden multiple aria-label="Imágenes para la capa activa" accept=".png,.jpeg,.jpg,.webp"
            onChange={event => {
              const files = Array.from(event.currentTarget.files ?? [])
              event.currentTarget.value = ''
              void importImages('main', files)
            }} />
        </div>
      </aside>
      <Stage profile={profile} layers={layers} selected={active} tool={tool} setTool={setTool} preview={preview}
        setPreview={setPreview} onSelect={select} onEdit={edit} onDrop={files => void importImages('main', files)} />
      <Inspector key={active.id} layer={active} profile={profile} working={uploading} tool={tool} setTool={chooseMode}
        onEdit={update => edit(selected, update)} onSize={size => changeLayer(selected, layer => resizeLayer(layer, size, profile.center))}
        onReset={() => changeLayer(selected, layer => ({ ...layer, transform: defaultTransform(layer, activeArt(layer)?.image) }))}
        onDial={update => editDial(selected, update)} onData={update => editData(selected, update)}
        onToggleVisible={() => changeLayer(selected, item => ({ ...item, visible: !item.visible }))}
        onImport={(slot, files) => void importImages(slot, files)}
        onChoose={(slot, id) => changeLayer(selected, layer => selectVariant(layer, slot, id, profile))}
        fonts={fontOptions} onFont={file => void importFont(file)} />
    </div>
    <footer className="app-footer">
      <span className={notice.error ? 'error-text' : ''} role="status">{notice.text || 'Editor local'}</span>
      <span>Firmware de referencia 5.2.154</span>
    </footer>
    <ExportDialog profile={profile} layers={layers} dialog={dialog} blocked={uploading}
      onSuccess={text => setNotice({ text, error: false })} />
  </div>
}
