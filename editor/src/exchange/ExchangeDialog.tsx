import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Copy, Download, Moon, Trash2, X } from 'lucide-react'
import { checkedResponse, slugForTitle, type Profile, type Layer } from '../model'
import { addAod, component, descriptorNames, downloadProject, generatedPng, importResource, metadata, readBundle, resources, sheet,
  type Catalog, type Files, type Sheet, type Widget } from './project'
import { draw, label, makeIndicator, makeProgress, typeLabel, type Images } from './widgets'
import { nativeLayers } from './layers'
import './exchange.css'

type Props = {
  files: Files; catalog: Catalog; profile: Profile; close: () => void
  transfer: (name: string, layers: Layer[]) => Promise<void>
}
type Action = Parameters<Sheet['update']>[2]
const message = (e: unknown) => e instanceof Error ? e.message : String(e)
const empty: Images = new Map()
const inputLabels: Record<string, string> = { Title: 'Título', Id: 'ID de esfera', Name: 'Nombre', Width: 'Ancho', Height: 'Alto', Alpha: 'Opacidad (0–255)',
  Radius: 'Radio', Line_Width: 'Grosor', StartAngle: 'Inicio', EndAngle: 'Fin', Digits: 'Cifras', Bitmap: 'Imagen',
  Range_Val_Src: 'Fuente de progreso', Index_Src: 'Fuente de índice', Value_Src: 'Fuente de datos' }

function Property({ name, value, images, sources, save }: {
  name: string; value: string; images: Images; sources: Record<string, string>; save: (value: string) => void
}) {
  const data = /_Src$|^dataSrc$/.test(name)
  const image = /^(Bitmap|image)$|_Image(Name)?$/.test(name)
  const list = image ? 'exchange-images' : data ? 'exchange-sources' : undefined
  const [draft, setDraft] = useState(value)
  useEffect(() => setDraft(value), [value])
  const title = Object.hasOwn(inputLabels, name) ? inputLabels[name] : name
  const sourceId = Object.hasOwn(sources, value) ? value : value.padStart(4, '0')
  return <label title={name} className={title.length > 13 || name === 'BitmapList' ? 'wide' : ''}>{title}
    <input value={draft} list={list} data-modified={draft !== value} onChange={e => setDraft(e.target.value)}
      onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }}
      onBlur={() => { if (draft !== value) { setDraft(value); save(draft) } }} />
    {data && <small>{Object.hasOwn(sources, sourceId) ? sources[sourceId] : (value === '0' ? 'Sin fuente' : 'Sin registrar')}</small>}
    {image && images.has(value) && <small>{images.get(value)!.width} × {images.get(value)!.height}</small>}
  </label>
}

export function ExchangeDialog({ files, catalog, profile, close, transfer }: Props) {
  const modal = useRef<HTMLDialogElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [versions, setVersions] = useState([files])
  const [variant, setVariant] = useState(0)
  const bundle = versions[variant]
  const names = descriptorNames(bundle)
  const [path, setPath] = useState(names[0])
  const [aod, setAod] = useState(false)
  const [index, setIndex] = useState(0)
  const [time, setTime] = useState('10:08:35')
  const [progress, setProgress] = useState(72)
  const [resourcesReady, setResources] = useState<{ key: string; images: Images }>()
  const [issues, setIssues] = useState<string[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [review, setReview] = useState<{ source: string; aod: boolean; result: string }>()
  const [dirty, setDirty] = useState<number[]>([])
  const [color, setColor] = useState('#e5a64b')
  const [clipboard, setClipboard] = useState<Files>()
  const active = useMemo(() => sheet(bundle, path, aod), [bundle, path, aod])
  const device = Object.hasOwn(catalog.devices, active.device) ? catalog.devices[active.device] : Object.values(catalog.devices).find(d => d.key === active.device)
  const w = active.widgets[index]
  const [imageRevision, setRevision] = useState(0)
  const key = variant + ':' + active.folder + ':' + imageRevision
  const images = resourcesReady?.key === key ? resourcesReady.images : empty
  const ready = resourcesReady?.key === key
  const hasAod = active.gmf ? !!JSON.parse(bundle[path]).elementsAod?.length :
    names.some(name => name.toLowerCase().startsWith((active.folder.slice(0, -7) + 'AOD/').toLowerCase()))
  const [selectedFile, setFile] = useState('')
  const file = images.has(selectedFile) ? selectedFile : images.keys().next().value ?? ''
  const [fallback, setFallback] = useState('3652')
  const view = device ?? catalog.devices[fallback]
  const [confirmClose, setConfirmClose] = useState(false)
  useEffect(() => {
    const list = modal.current?.querySelector<HTMLElement>('.exchange-rows')
    const row = list?.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (list && row) {
      const offset = row.getBoundingClientRect().top - list.getBoundingClientRect().top
      if (offset < 0) list.scrollTop += offset
      else if (offset + row.clientHeight > list.clientHeight) list.scrollTop += offset + row.offsetHeight - list.clientHeight
    }
  }, [index, variant, path])

  useEffect(() => { modal.current?.showModal() }, [])
  useEffect(() => {
    if (!dirty.length) return
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = true }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])
  useEffect(() => {
    let cancelled = false
    resources(bundle, active.folder).then(images => {
      if (!cancelled) setResources({ key, images })
    }).catch(e => { if (!cancelled) setError(message(e)) })
    return () => { cancelled = true }
  }, [key])
  useEffect(() => {
    try { setIssues(draw(canvas.current!, active, view, images, index, time, progress)) }
    catch { setIssues(['No se pudo representar un widget. Revisa las propiedades.']) }
  }, [active, view, images, index, time, progress])

  function change(update: Files, refresh = false) {
    setVersions(versions.map((v, i) => i === variant ? update : v))
    if (!dirty.includes(variant)) setDirty([...dirty, variant])
    if (refresh) setRevision(imageRevision + 1)
    setError('')
  }

  function edit(patch: Widget, action?: Action, extra?: Files) {
    try {
      if (action === 'add' && active.widgets.length >= 256) throw Error('Máximo 256 widgets.')
      const text = active.update(index, patch, action)
      const next = { ...bundle, ...extra, [path]: text }
      sheet(next, path, aod)
      change(next, !!extra)
      if (action === 'add') setIndex(active.widgets.length)
      if (action === 'up') setIndex(index + 1)
      if (action === 'down' || action === 'remove') setIndex(Math.max(0, index - 1))
    } catch (e) { setError(message(e)) }
  }

  function switchSheet(next: string, dim = false) {
    setPath(next); setAod(dim); setIndex(0); setError('')
  }

  function newAod() {
    try {
      const next = addAod(bundle, active)
      change(next, true)
      switchSheet(active.gmf ? path : descriptorNames(next).find(name => !names.includes(name))!, active.gmf)
    } catch (e) { setError(message(e)) }
  }

  function paste(files: Files) {
    const names = descriptorNames(files)
    const item = sheet(files, names[0])
    if (names.length !== 1 || item.widgets.length !== 1 || item.gmf || item.device !== active.device)
      return setError('Usa un componente ZIP del mismo perfil, con un solo widget FPRJ.')
    const widget = item.widgets[0]
    const copied: Files = {}
    for (const [name, data] of Object.entries(files)) {
      if (!name.startsWith(item.folder) || !/\.png$/i.test(name)) continue
      const target = active.folder + name.slice(item.folder.length)
      const existing = Object.keys(bundle).find(key => key.toLowerCase() === target.toLowerCase())
      if (!existing) copied[target] = data
      else if (bundle[existing] !== data) {
        setError('Hay otro recurso con el mismo nombre. Cambia su nombre antes de pegar.'); return
      }
    }
    edit({ ...widget, Name: label(widget) + '_' + crypto.randomUUID().slice(0, 6) }, 'add', copied)
  }

  function addIndicator(weekday: boolean) {
    const result = makeIndicator(weekday, view, color, active.folder)
    edit(result.widget, 'add', result.files)
  }

  function addProgress(line: boolean) {
    const id = crypto.randomUUID().slice(0, 6)
    const resource = 'progress-' + id + '.png'
    const row = makeProgress(line, (line ? 'LineProgress_' : 'Arc_') + id, resource, view)
    edit(row, 'add', { [active.folder + resource]: generatedPng(+row.Width, +row.Height, color) })
  }

  async function inspect() {
    const source = bundle[path]
    setBusy(true)
    setError('')
    setReview(undefined)
    try {
      const response = await checkedResponse(await fetch('/api/mi-create/inspect', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ format: active.gmf ? 'gmf' : 'fprj', source, aod }),
      }))
      const { widgets, types }: { widgets: number; types: string[] } = await response.json()
      const ignored = active.widgets.length - widgets
      const result = [
        `Mi Create leyó ${widgets} de ${active.widgets.length} widgets.`,
        ignored > 0 ? 'El parser omitió widgets con nombre duplicado.' : '',
        types.length ? 'Tipos desconocidos: ' + types.join(', ') : '',
      ].filter(Boolean).join(' ')
      setReview({ source, aod, result })
    } catch (e) { setError(message(e)) }
    finally { setBusy(false) }
  }

  async function toLayers() {
    setBusy(true)
    try {
      await transfer(active.title, await nativeLayers(active, images, profile))
      close()
    } catch (e) { setError(message(e)) }
    finally { setBusy(false) }
  }

  async function save(single = false) {
    setBusy(true)
    try {
      if (single) {
        await downloadProject(component(bundle, active, index), 'widget-' + slugForTitle(label(w)))
        setError('')
        return
      }
      await downloadProject(bundle, slugForTitle(active.title) + '-tema-' + (variant + 1))
      setDirty(dirty.filter(i => i !== variant))
      setError('')
    } catch (e) { setError(message(e)) }
    finally { setBusy(false) }
  }

  function requestClose() {
    if (busy) return
    const pending = modal.current?.querySelector<HTMLInputElement>('input[data-modified="true"]')
    pending?.blur()
    if (pending || dirty.length) setConfirmClose(true)
    else close()
  }

  return <dialog ref={modal} className="exchange" aria-label="Intercambio con Mi Create"
    aria-busy={busy} onCancel={e => { e.preventDefault(); requestClose() }}>
    <header><div><strong>Mi Create</strong> · {active.gmf ? 'GMF experimental' : 'FPRJ'}
      <small>{device?.name ?? 'Perfil ' + active.device} · {view.width} × {view.height} · Edición de proyecto</small></div>
      <button className="icon-button" aria-label="Cerrar intercambio" onClick={requestClose}><X size={18} /></button>
    </header>
    <div className="exchange-body" inert={busy}>
      <section className="exchange-list">
        <div className="exchange-actions">
          <select aria-label="Tema" value={variant} onChange={e => {
            const i = +e.target.value
            setVariant(i); switchSheet(descriptorNames(versions[i])[0])
          }}>{versions.map((_, i) => <option key={i} value={i}>Tema {i + 1}{dirty.includes(i) ? ' •' : ''}</option>)}</select>
          <button disabled={versions.length >= 8} onClick={() => {
            setVersions([...versions, bundle]); setVariant(versions.length); setDirty([...dirty, versions.length])
          }}>Duplicar tema</button>
        </div>
        <select aria-label="Pantalla" value={aod ? 'aod' : path} onChange={e => {
          const value = e.target.value
          value === 'aod' ? switchSheet(path, true) : switchSheet(value)
        }}>
          {names.map(name => <option key={name} value={name}>{name}</option>)}
          {active.gmf && (hasAod || aod) && <option value="aod">Pantalla AOD</option>}
        </select>
        {!active.aod && !hasAod && <button onClick={newAod}><Moon size={13} /> Crear AOD desde esta pantalla</button>}
        {!device && <label>Simular tamaño de<select value={fallback} onChange={e => setFallback(e.target.value)}>
          {Object.entries(catalog.devices).map(([id, d]) => <option value={id} key={id}>{d.name}</option>)}
        </select></label>}
        <h3>Widgets · {active.widgets.length}</h3>
        <div className="exchange-rows">{active.widgets.map((item, i) =>
          <button key={i} aria-pressed={i === index} onClick={() => setIndex(i)}>
            <span>{label(item)}</span><small>{typeLabel(item)}</small>
          </button>)}</div>
        <div className="exchange-actions">
          <button disabled={!w || index === 0} aria-label="Bajar widget" onClick={() => edit({}, 'down')}><ArrowDown size={14} /></button>
          <button disabled={!w || index >= active.widgets.length - 1} aria-label="Subir widget" onClick={() => edit({}, 'up')}><ArrowUp size={14} /></button>
          <button disabled={!w} aria-label="Duplicar widget" onClick={() => edit({ ...w, Name: label(w) + '_' + crypto.randomUUID().slice(0, 6) }, 'add')}><Copy size={14} /></button>
          <button disabled={!w} aria-label="Eliminar widget" onClick={() => edit({}, 'remove')}><Trash2 size={14} /></button>
        </div>
        {!active.gmf && <>
          <div className="exchange-actions">
            <input type="color" aria-label="Color del widget nuevo" value={color} onChange={e => setColor(e.target.value)} />
            <button onClick={() => addProgress(false)}>+ Arco</button>
            <button onClick={() => addProgress(true)}>+ Barra</button>
          </div>
          <div className="exchange-actions">
            <button onClick={() => addIndicator(false)}>+ Cifras</button>
            <button onClick={() => addIndicator(true)}>+ Lista</button>
          </div>
          <div className="exchange-actions">
            <button disabled={!w} onClick={() => {
              try { setClipboard(component(bundle, active, index)); setError('') }
              catch (e) { setError(message(e)) }
            }}>Copiar widget</button>
            <button disabled={!clipboard} onClick={() => { if (clipboard) paste(clipboard) }}>Pegar</button>
          </div>
          <div className="exchange-actions">
            <button disabled={!w} onClick={() => void save(true)}>Guardar widget</button>
            <label className="exchange-file">Cargar widget<input hidden type="file" accept=".zip" onChange={async e => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (!file) return
              setBusy(true)
              try { paste(await readBundle(file)) }
              catch (e) { setError(message(e)) }
              finally { setBusy(false) }
            }} /></label>
          </div>
        </>}
      </section>
      <section className="exchange-stage">
        <canvas ref={canvas} style={{ borderRadius: (100 * view.radius / view.width) + '% / ' + (100 * view.radius / view.height) + '%' }}
          aria-label="Vista previa del proyecto" />
        <div className="exchange-actions"><input type="time" aria-label="Hora de muestra" step={1} value={time}
          onChange={e => setTime(e.target.value || '00:00:00')} />
          <label>Muestra · {progress}%<input type="range" value={progress} onChange={e => setProgress(+e.target.value)} /></label></div>
        {catalog.embedded && <button disabled={busy} onClick={() => void inspect()}>Revisar con Mi Create</button>}
        {review?.source === bundle[path] && review.aod === aod && <small role="status">{review.result}</small>}
        <small>{active.aod ? 'AOD experimental. Reduce el brillo y elimina elementos innecesarios.' :
          'Simulación orientativa. Los valores de los sensores son ejemplos.'}</small>
        {ready && !!issues.length && <small className="exchange-warning">{issues.slice(0, 3).join(' · ')}{issues.length > 3 ? '…' : ''}</small>}
      </section>
      <section className="exchange-edit">
        {!active.gmf && <details>
          <summary>Proyecto · {active.title}</summary>
          <div className="exchange-fields">
            {(['Title', 'Id'] as const).map(field => <Property name={field} key={field}
              value={field === 'Title' ? active.title : active.projectId!} images={images} sources={view.sources}
              save={value => {
                try { change({ ...bundle, [path]: metadata(bundle[path], field, value) }) }
                catch (e) { setError(message(e)) }
              }} />)}
          </div>
        </details>}
        <h3>Recursos · {images.size} PNG</h3>
        <select aria-label="Recurso PNG" value={file} onChange={e => setFile(e.target.value)}>
          {[...images.keys()].map(name => <option key={name}>{name}</option>)}
        </select>
        <div className="exchange-actions">
          <label className="exchange-file">Añadir PNG<input hidden type="file" accept=".png" onChange={async e => {
            const item = e.target.files?.[0]
            e.target.value = ''
            if (!item) return
            setBusy(true)
            try {
              if (!/^[\w.-]+\.png$/i.test(item.name) || item.name.startsWith('.') ||
                  /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(item.name) ||
                  [...images.keys()].some(k => k.toLowerCase() === item.name.toLowerCase()))
                throw Error('Usa un nombre PNG válido y nuevo, con letras sin tildes, números, guion o punto.')
              const data = await importResource(item, profile.maxUpload)
              change({ ...bundle, [active.folder + item.name]: data }, true)
              setFile(item.name)
            } catch (e) { setError(message(e)) }
            finally { setBusy(false) }
          }} /></label>
          {!active.gmf && <button disabled={!file} onClick={() => {
            const art = images.get(file)!
            edit({ Shape: '30', Name: 'Image_' + crypto.randomUUID().slice(0, 6), Bitmap: file, Alpha: '255',
              Visible_Src: '0', X: '0', Y: '0', Width: String(art.width), Height: String(art.height) }, 'add')
          }}>+ Imagen</button>}
        </div>
        <datalist id="exchange-images">{[...images.keys()].map(name => <option key={name} value={name} />)}</datalist>
        <datalist id="exchange-sources">{Object.entries(view.sources).map(([id, title]) =>
          <option value={id} key={id}>{title}</option>)}</datalist>
        <h3>Propiedades · {w ? typeLabel(w) : 'Sin selección'}</h3>
        {w && <div className="exchange-fields" key={key + ':' + path + ':' + index}>
          {Object.entries(w).filter(([name]) => !['type','Shape'].includes(name)).map(([name, value]) =>
            <Property key={name} name={name} value={value} images={images} sources={view.sources} save={v => edit({ [name]: v })} />)}
        </div>}
      </section>
    </div>
    {error && <p role="alert">{error}</p>}
    <footer>
      {confirmClose ? <>
        <span>Los temas con • tienen cambios pendientes. Descarga cada ZIP para conservarlos.</span>
        <button onClick={() => setConfirmClose(false)}>Volver</button><button onClick={close}>Descartar cambios</button>
      </> : <>
        <div><small>Intercambio con Mi Create de ooflet y colaboradores · GPLv3 · <a href="/assets/creditos.txt" download>Créditos y licencias</a></small>
          <small>Guarda cada tema en su ZIP. Al convertir a capas se adaptan las cifras y las imágenes quedan bajo las agujas. Se excluye el AOD.</small></div>
        <button disabled={busy} onClick={() => void save()}><Download size={15} /> Guardar ZIP</button>
        <button className="primary-button" disabled={busy || !ready || dirty.length > 0 || active.aod || active.gmf || active.device !== '3652'}
          title={dirty.length ? 'Descarga primero los temas modificados' : 'Crear una pestaña independiente para el Watch 5 Lite'}
          onClick={toLayers}>Convertir a capas</button>
      </>}
    </footer>
  </dialog>
}
