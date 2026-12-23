import { strToU8, zipSync, type Zippable } from 'fflate'
import { base64ToBytes, bytesToBase64 } from '../projectFile'
import { checkedResponse, decodeImage } from '../model'

// Files are text descriptors or base64 PNGs. The server checks every uploaded archive.
export type Files = Record<string, string>
export type Widget = Record<string, string>
export interface Device {
  key: string; name: string; width: number; height: number; radius: number; sources: Record<string, string>
}
export interface Catalog { embedded: boolean; devices: Record<string, Device> }
export interface Sheet {
  path: string; gmf: boolean; aod: boolean; title: string; device: string; folder: string; widgets: Widget[]
  projectId?: string
  update: (index: number, patch: Widget, action?: 'remove' | 'add' | 'up' | 'down') => string
}

export const png = (name: string) => /\.png$/i.test(name)
const descriptor = (name: string) => /(?:\.fprj$|(?:^|\/)wfDef\.json$)/i.test(name)
const directory = (name: string) => name.slice(0, name.lastIndexOf('/') + 1)
export const descriptorNames = (files: Files) => Object.keys(files).filter(descriptor)
  .sort((a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b))

export async function readFiles(items: File[], limit: number) {
  const entries: Zippable = Object.create(null)
  let total = 0
  const folder = items.some(file => file.webkitRelativePath)
  for (const file of items) {
    if (!descriptor(file.name) && !png(file.name)) continue
    const name = folder ? file.webkitRelativePath.replace(/^[^/]+\//, '') : (png(file.name) ? 'images/' : '') + file.name
    if (folder && /^(output|previews|capas)\//i.test(name)) continue
    if (Object.hasOwn(entries, name)) throw Error('Archivo repetido: ' + name)
    total += file.size
    if (total > limit || Object.keys(entries).length >= 512) throw Error('El proyecto supera 32 MiB o 512 entradas.')
    entries[name] = new Uint8Array(await file.arrayBuffer())
  }
  if (!Object.keys(entries).some(descriptor)) throw Error('Selecciona el FPRJ o wfDef.json junto con sus PNG.')
  return new File([new Uint8Array(zipSync(entries, { level: 0 }))], 'proyecto.zip')
}

export async function readBundle(file: Blob): Promise<Files> {
  const response = await checkedResponse(await fetch('/api/import-pack', {
    method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: file,
  }))
  const { bundle } = await response.json()
  if (!bundle) throw Error('Falta el archivo de proyecto.')
  return bundle
}

export async function downloadProject(files: Files, filename: string) {
  const entries: Zippable = Object.create(null)
  let total = 0
  for (const [name, data] of Object.entries(files)) {
    const bytes = png(name) ? base64ToBytes(data) : strToU8(data)
    total += bytes.length
    if (total > 32 * 1024 ** 2 || (!png(name) && bytes.length > 1024 ** 2) || Object.keys(entries).length >= 512)
      throw Error('El proyecto excede los límites de intercambio.')
    entries[name] = bytes
  }
  const blob = new Blob([new Uint8Array(zipSync(entries, { level: 1 }))], { type: 'application/zip' })
  // Keep the archive within the same path, pixel and size constraints used on import.
  await readBundle(blob)
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename + '.zip'
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 2000)
}

function parseXml(source: string) {
  if (/<!DOCTYPE|<!ENTITY/i.test(source)) throw Error('El FPRJ no admite DTD ni entidades.')
  const xml = new DOMParser().parseFromString(source, 'application/xml')
  const root = xml.documentElement
  const screen = root.querySelector(':scope > Screen')
  if (root.tagName !== 'FaceProject' || !screen || xml.querySelector('parsererror') ||
      root.querySelectorAll(':scope > Screen').length !== 1) throw Error('FPRJ inválido o con varias pantallas.')
  return { xml, root, screen }
}

export function sheet(files: Files, path: string, aod = false): Sheet {
  if (!path) throw Error('No se encontró un FPRJ o wfDef.json.')
  const source = files[path]
  const dir = directory(path)
  if (/\.json$/i.test(path)) {
    const body = JSON.parse(source)
    if (!aod && body?.elementsAod !== undefined) sheet(files, path, true)
    const key = aod ? 'elementsAod' : 'elementsNormal'
    const rows = body?.[key]
    if (!Array.isArray(rows) || rows.length > 256 || !rows.every(item =>
      item && typeof item.type === 'string' && Object.keys(item).length <= 128))
      throw Error('Se esperaba una pantalla GMF con hasta 256 elementos.')
    const widgets = rows.map(item => Object.fromEntries(Object.entries(item).map(
      ([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)])))
    return { path, aod, gmf: true, device: String(body.deviceType ?? ''), title: String(body.name ?? 'GMF'),
      folder: dir + (aod ? 'images_aod/' : 'images/'), widgets,
      update(index, patch, action) {
        const result = JSON.parse(source)
        result.elementsAod ??= []
        const list = result[key]
        if (action === 'remove') list.splice(index, 1)
        else if (action === 'add') list.push(JSON.parse(JSON.stringify(list[index])))
        else if (action) list.splice(index + (action === 'up' ? 1 : -1), 0, ...list.splice(index, 1))
        else for (const [k, v] of Object.entries(patch)) {
          const old = list[index][k]
          const next = typeof old === 'string' ? v : JSON.parse(v)
          if (typeof old !== typeof next || (old === null) !== (next === null) || Array.isArray(old) !== Array.isArray(next)) throw Error('Tipo de dato GMF incorrecto.')
          list[index][k] = next
        }
        return JSON.stringify(result, null, 2)
      } }
  }
  const { root, screen } = parseXml(source)
  const nodes = Array.from(screen.querySelectorAll(':scope > Widget'))
  if (nodes.some(n => n.attributes.length > 128)) throw Error('Demasiadas propiedades de widget.')
  if (nodes.length > 256) throw Error('Máximo 256 widgets por pantalla.')
  return { path, gmf: false, aod: /(^|\/)AOD\//i.test(path), title: screen.getAttribute('Title') || 'FPRJ',
    projectId: root.getAttribute('Id') || '', device: root.getAttribute('DeviceType') || '', folder: dir + 'images/',
    widgets: nodes.map(row => Object.fromEntries(Array.from(row.attributes).map(a => [a.name, a.value]))),
    update(index, patch, action) {
      const { xml, screen } = parseXml(source)
      const rows = screen.querySelectorAll(':scope > Widget')
      const node = rows[index]
      if (action === 'remove') node.remove()
      else if (action === 'up') rows[index + 1].after(node)
      else if (action === 'down') rows[index - 1].before(node)
      else {
        if (patch.Name !== undefined && (!patch.Name.trim() || Array.from(rows).some(row =>
          (action === 'add' || row !== node) && row.getAttribute('Name') === patch.Name)))
          throw Error('Usa un nombre de widget único.')
        const target = action === 'add' ? screen.appendChild(xml.createElement('Widget')) : node
        for (const [k, v] of Object.entries(patch)) target.setAttribute(k, v)
      }
      return new XMLSerializer().serializeToString(xml)
    } }
}

export function metadata(text: string, field: 'Title' | 'Id', value: string) {
  const { xml, root, screen } = parseXml(text)
  if (field === 'Id' && !/^\d{9}$/.test(value)) throw Error('Usa nueve dígitos para el ID.')
  if (field === 'Title' && (!value.trim() || value.length > 80)) throw Error('Usa un título de 1 a 80 caracteres.')
  const target = field === 'Id' ? root : screen
  target.setAttribute(field, value)
  return new XMLSerializer().serializeToString(xml)
}

export function addAod(files: Files, active: Sheet): Files {
  const dir = directory(active.path)
  const result = { ...files }
  if (active.gmf) {
    const json = JSON.parse(files[active.path])
    if (json.elementsAod?.length) throw Error('Ya hay una pantalla AOD.')
    json.elementsAod = json.elementsNormal
    result[active.path] = JSON.stringify(json, null, 2)
  } else {
    const path = dir + 'AOD/AOD.fprj'
    if (Object.keys(files).some(name => name.toLowerCase().startsWith((dir + 'AOD/').toLowerCase())))
      throw Error('El proyecto ya contiene una carpeta AOD.')
    result[path] = files[active.path]
  }
  for (const [name, data] of Object.entries(files)) {
    if (name.startsWith(active.folder)) result[dir + (active.gmf ? 'images_aod/' : 'AOD/images/') + name.slice(active.folder.length)] = data
  }
  return result
}

export async function resources(files: Files, folder: string) {
  const images = new Map<string, HTMLImageElement>()
  for (const [path, data] of Object.entries(files)) {
    if (png(path) && path.toLowerCase().startsWith(folder.toLowerCase())) {
      images.set(path.slice(folder.length), await decodeImage('data:image/png;base64,' + data))
    }
  }
  return images
}

export function generatedPng(width: number, height: number, color: string) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const c = canvas.getContext('2d')!
  c.fillStyle = color
  c.fillRect(0, 0, width, height)
  return canvas.toDataURL().split(',')[1]
}

export async function importResource(file: File, limit: number) {
  if (file.size > limit) throw Error('Imagen demasiado grande.')
  const response = await checkedResponse(await fetch('/api/import', {
    method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: file,
  }))
  return bytesToBase64(await response.arrayBuffer())
}

// A component is a single FPRJ widget and just the PNGs it references.
export function component(files: Files, active: Sheet, index: number) {
  const { xml, screen } = parseXml(files[active.path])
  const widget = active.widgets[index]
  const node = screen.querySelectorAll(':scope > Widget')[index]
  if (!node || node.children.length) throw Error('Selecciona un widget FPRJ individual.')
  screen.replaceChildren(node)
  screen.setAttribute('Bitmap', '')
  const result: Files = { 'widget.fprj': new XMLSerializer().serializeToString(xml) }
  const refs = Object.values(widget).flatMap(v => v.split('|')).map(v => v.replace(/^\(\d+\):/, '').toLowerCase())
  const wanted = new Set(refs)
  for (const [name, data] of Object.entries(files)) {
    if (!name.toLowerCase().startsWith(active.folder.toLowerCase())) continue
    const file = name.slice(active.folder.length)
    if (wanted.has(file.toLowerCase())) result['images/' + file] = data
  }
  return result
}
