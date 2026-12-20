import { customSize, decodeImage, fonts as builtInFonts, resizeLayer, type DataStyle, type DialStyle,
  type FontOption, type Layer, type LayerId, type Library, type Pair, type Profile, type Transform } from './model'

interface SavedArt {
  id: string
  name: string
  png?: string
}

interface SavedLibrary {
  entries: SavedArt[]
  active: string | null
  placements?: Record<string, { size: Pair; transform: Transform }>
}

interface SavedLayer {
  id: LayerId
  visible: boolean
  size: Pair
  transform: Transform
  dial?: DialStyle
  data?: DataStyle
  libraries: Record<string, SavedLibrary>
}

interface ProjectFile {
  version: 1
  name?: string
  fonts: { family: string; label: string; data: string }[]
  layers: SavedLayer[]
}

function imageToBase64Png(image: HTMLImageElement): string {
  const canvas = document.createElement('canvas')
  canvas.width = image.naturalWidth || image.width
  canvas.height = image.naturalHeight || image.height
  canvas.getContext('2d')!.drawImage(image, 0, 0)
  return canvas.toDataURL('image/png').split(',')[1]
}

export function bytesToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer)
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}

function base64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64)
  const buffer = new ArrayBuffer(binary.length)
  const bytes = new Uint8Array(buffer)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

export function serializeProject(layers: Layer[], fontOptions: FontOption[], name?: string): string {
  const savedFonts = fontOptions
    .filter((font): font is { family: string; label: string; data: string } => Boolean(font.data))
    .map(({ family, label, data }) => ({ family, label, data }))

  const savedLayers: SavedLayer[] = layers.map(layer => {
    const libraries: Record<string, SavedLibrary> = {}
    for (const [slot, lib] of Object.entries(layer.libraries)) {
      libraries[slot] = {
        active: lib.active,
        placements: lib.placements,
        entries: lib.entries.map(art => art.id === 'sample'
          ? { id: art.id, name: art.name }
          : { id: art.id, name: art.name, png: imageToBase64Png(art.image) }),
      }
    }
    return {
      id: layer.id,
      visible: layer.visible,
      size: layer.size,
      transform: layer.transform,
      dial: layer.dial,
      data: layer.data,
      libraries,
    }
  })

  const payload: ProjectFile = { version: 1, name, fonts: savedFonts, layers: savedLayers }
  return JSON.stringify(payload)
}

export async function parseProject(
  raw: string, baseLayers: Layer[], profile: Profile,
): Promise<{ name?: string; layers: Layer[]; fonts: FontOption[]; assetUrls: string[] }> {
  let parsed: ProjectFile
  try {
    parsed = JSON.parse(raw) as ProjectFile
  } catch {
    throw new Error('El archivo no es un proyecto JSON válido.')
  }
  if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.layers)) {
    throw new Error('Formato de proyecto no compatible (se esperaba version: 1).')
  }

  const nextFonts: FontOption[] = [...builtInFonts]
  if (Array.isArray(parsed.fonts)) {
    for (const font of parsed.fonts) {
      if (!font?.family || !font?.label || !font?.data) continue
      const face = new FontFace(font.family, base64ToBytes(font.data), { weight: '600' })
      document.fonts.add(await face.load())
      if (!nextFonts.some(item => item.family === font.family)) {
        nextFonts.push({ family: font.family, label: font.label, data: font.data })
      }
    }
  }

  const savedById = new Map<LayerId, SavedLayer>()
  for (const item of parsed.layers) {
    if (item && typeof item.id === 'string') savedById.set(item.id, item)
  }

  const assetUrls: string[] = []
  const layers: Layer[] = []
  for (const base of baseLayers) {
    const saved = savedById.get(base.id)
    if (!saved) {
      layers.push(base)
      continue
    }
    const sampleArt = base.libraries.main?.entries.find(art => art.id === 'sample')
    const libraries: Record<string, Library> = {}
    for (const [slot, savedLib] of Object.entries(saved.libraries ?? {})) {
      if (!savedLib || !Array.isArray(savedLib.entries)) continue
      const entries = []
      const idMap = new Map<string, string>()
      for (const art of savedLib.entries) {
        if (art.id === 'sample' && sampleArt) {
          entries.push(sampleArt)
          idMap.set('sample', 'sample')
        } else if (art.png) {
          const image = await decodeImage('data:image/png;base64,' + art.png)
          const id = 'saved-' + crypto.randomUUID()
          entries.push({ id, name: art.name || 'Imagen', image })
          idMap.set(art.id, id)
        }
      }
      const mappedActive = savedLib.active ? (idMap.get(savedLib.active) ?? null) : null
      let placements: Library['placements']
      if (savedLib.placements) {
        placements = {}
        for (const [key, value] of Object.entries(savedLib.placements)) {
          const mappedKey = key === 'generated' ? 'generated' : (idMap.get(key) ?? key)
          placements[mappedKey] = value
        }
      }
      libraries[slot] = { entries, active: mappedActive, placements }
    }

    const resized = customSize(base.id) && Array.isArray(saved.size) && saved.size.length === 2
      ? resizeLayer(base, [saved.size[0], saved.size[1]], profile.center)
      : base
    layers.push({
      ...resized,
      visible: typeof saved.visible === 'boolean' ? saved.visible : base.visible,
      transform: saved.transform ?? base.transform,
      dial: saved.dial ? { ...base.dial, ...saved.dial } : base.dial,
      data: saved.data ? { ...base.data, ...saved.data } : base.data,
      libraries: Object.keys(libraries).length ? libraries : base.libraries,
    })
  }
  return { name: typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name.trim() : undefined,
    layers, fonts: nextFonts, assetUrls }
}
