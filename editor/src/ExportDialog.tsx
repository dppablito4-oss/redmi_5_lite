import { ArrowDownToLine, X } from 'lucide-react'
import { useState, type FormEvent, type RefObject } from 'react'
import { AOD_DATE_MODULES, moduleExportPayload, positions } from './modules'
import { progressExportPayload, renderProgressSprites, renderProgressTracksCanvas } from './progress'
import { clippedEffect } from './effects'
import { sprite } from './canvas'
import { complicationGlyphOpacity, renderComplicationGlyphs, renderDataPanelsCanvas } from './data'
import { digitalGlyphs } from './digital'
import { decorative, checkedResponse, customSize, faceIdForTitle, formatSize, isData, isExtra, isProgress, slugForTitle, type Geometry, type Layer, type Profile } from './model'

type ExportMode = 'bin' | 'project' | 'png'

export function ExportDialog({ profile, layers, aodLayers, dialog, blocked, pureBlack, defaultTitle, onSuccess }: {
  profile: Profile; layers: Layer[]; aodLayers?: Layer[]; dialog: RefObject<HTMLDialogElement | null>; blocked: boolean
  pureBlack: number; defaultTitle: string; onSuccess: (message: string) => void
}) {
  const compilerReady = profile.compiler.available
  const [mode, setMode] = useState<ExportMode>(compilerReady ? 'bin' : 'project')
  const effectiveMode: ExportMode = mode === 'bin' && !compilerReady ? 'project' : mode
  const [geometry, setGeometry] = useState<Geometry | undefined>()
  const [customTitle, setCustomTitle] = useState<string | null>(null)
  const title = customTitle ?? defaultTitle
  const [customId, setCustomId] = useState<string | null>(null)
  const [experimentalStress, setStress] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [error, setError] = useState('')
  const faceId = customId ?? faceIdForTitle(title)
  const dataLayer = layers.find(layer => isData(layer.id))
  const progressLayer = layers.find(layer => isProgress(layer.id))
  const clock = layers.find(layer => layer.digital)
  const modules = dataLayer?.visible && dataLayer.data ? positions(dataLayer.data, profile.complications).filter(m => m.visible) : []
  const enabled = profile.complications.modules.filter(s => modules.some(m => m.id === s.id))
  const progressItems = progressLayer?.visible && progressLayer.progress ? progressLayer.progress.items : []
  const complications = modules.length > 0
  const hasAod = Boolean(aodLayers?.length)
  const needsStress = effectiveMode !== 'png' && (modules.some(m => m.id === 'stress') || progressItems.some(p => p.source === '0826'))
  const wantsWide = layers.some(layer => profile.geometries.standard[layer.id]?.some((value, index) => layer.size[index] > value))
  const selected = geometry ?? (wantsWide ? 'wide' : 'standard')
  const sizes = profile.geometries[selected]
  const translucentParts = effectiveMode === 'png' ? [] : layers.filter(layer =>
    customSize(layer.id) && (layer.transform.opacity ?? 100) !== 100)
  const flattenDecorations = effectiveMode === 'bin' ||
    (effectiveMode === 'project' && layers.filter(layer => isExtra(layer.id)).length > 32)

  async function save(event: FormEvent) {
    event.preventDefault()
    if (blocked || exporting || translucentParts.length) return
    setExporting(true)
    setError('')
    try {
      if (effectiveMode !== 'png') {
        const cut = layers.find(l => l.visible && customSize(l.id) && clippedEffect(sprite(l)))
        if (cut) throw new Error(cut.label + ' recorta el efecto. Reduce el contorno o el resplandor, o aumenta el área del recurso.')
        const unsupported = enabled.find(m => m.previewOnly)
        if (unsupported) throw new Error(unsupported.title + ' solo admite vista previa. ' + unsupported.previewOnly + '.')
      }
      const cleanTitle = title.trim()
      const slug = slugForTitle(cleanTitle)
      const png = (canvas: HTMLCanvasElement) => canvas.toDataURL('image/png').split(',')[1]
      const body: Record<string, unknown> = { mode: effectiveMode, title: cleanTitle, faceId }
      if (clock?.digital) {
        const background = layers.find(layer => layer.id === 'background')!
        if (effectiveMode !== 'png' && !background.visible) throw new Error('Activa el fondo para exportar el perfil digital.')
        const merged = document.createElement('canvas')
        ;[merged.width, merged.height] = profile.canvas
        const ctx = merged.getContext('2d')!
        for (const item of layers) {
          if (decorative(item.id) && item.visible) ctx.drawImage(sprite(item), 0, 0)
        }
        Object.assign(body, {
          faceType: 'digital', clock: clock.digital, clockVisible: clock.visible, background: png(merged),
          clockGlyphs: Object.fromEntries(Object.entries(digitalGlyphs(clock.digital, clock.transform)).map(([name, canvas]) => [name, png(canvas)])),
        })
      } else if (flattenDecorations) {
        const merged = document.createElement('canvas')
        ;[merged.width, merged.height] = profile.canvas
        const ctx = merged.getContext('2d')!
        ctx.fillStyle = '#000000'
        ctx.fillRect(0, 0, merged.width, merged.height)
        for (const item of layers) {
          if (decorative(item.id) && item.visible) ctx.drawImage(sprite(item), 0, 0)
        }
        const nativeLayers = Object.fromEntries(
          layers.filter(layer => !isData(layer.id) && !isProgress(layer.id) && !decorative(layer.id)).map(layer => [layer.id, png(sprite(layer))]),
        )
        nativeLayers.background = png(merged)
        Object.assign(body, {
          geometry: selected,
          decorationOrder: ['background'],
          layers: nativeLayers,
          hidden: layers.filter(layer => !layer.visible && !isData(layer.id) && !isProgress(layer.id) && !decorative(layer.id)).map(layer => layer.id),
        })
      } else {
        Object.assign(body, {
          geometry: selected,
          decorationOrder: layers.filter(layer => decorative(layer.id)).map(layer => layer.id),
          layers: Object.fromEntries(layers.filter(layer => !isData(layer.id) && !isProgress(layer.id)).map(layer => [layer.id, png(sprite(layer))])),
          hidden: layers.filter(layer => !layer.visible && !isData(layer.id) && !isProgress(layer.id)).map(layer => layer.id),
        })
      }
      if (complications && dataLayer?.data) {
        body.complications = true
        if (needsStress) body.experimentalStress = experimentalStress
        body.dataModules = moduleExportPayload(dataLayer.data, profile.complications)
        body.dataAboveHands = dataLayer.data.aboveHands
        body.dataPanels = renderDataPanelsCanvas(dataLayer, profile.complications).toDataURL('image/png').split(',')[1]
        body.glyphs = renderComplicationGlyphs(dataLayer, profile.complications)
        body.glyphOpacity = complicationGlyphOpacity(dataLayer, profile.complications)
      }
      if (progressItems.length && progressLayer) {
        if (needsStress) body.experimentalStress = experimentalStress
        body.progressWidgets = progressExportPayload(progressLayer)
        body.progressTracks = renderProgressTracksCanvas(progressLayer).toDataURL('image/png').split(',')[1]
        body.progressImages = renderProgressSprites(progressLayer)
      }
      if (effectiveMode !== 'png' && aodLayers?.length) {
        const aodMerged = document.createElement('canvas')
        ;[aodMerged.width, aodMerged.height] = profile.canvas
        const aodCtx = aodMerged.getContext('2d')!
        aodCtx.fillStyle = '#000000'
        aodCtx.fillRect(0, 0, aodMerged.width, aodMerged.height)
        for (const item of aodLayers) {
          if (decorative(item.id) && item.visible) aodCtx.drawImage(sprite(item), 0, 0)
        }
        const aodClock = aodLayers.find(l => l.digital)
        const aodData = aodLayers.find(l => l.id === 'data' && l.visible)
        const aodModules = aodData?.data ? positions(aodData.data, profile.complications).filter(item => item.visible) : []
        const aodProgress = aodLayers.find(l => l.id === 'progress' && l.visible)
        if (aodProgress?.progress?.items.length || aodModules.some(item => !aodClock || !AOD_DATE_MODULES.has(item.id))) {
          throw new Error(aodClock ? 'En AOD digital, deja visibles únicamente los indicadores de calendario.'
            : 'En AOD analógico, oculta Datos y Progreso para exportar.')
        }
        if (aodClock?.digital) {
          body.aod = {
            background: png(aodMerged),
            clock: aodClock.digital,
            clockGlyphs: Object.fromEntries(Object.entries(digitalGlyphs(aodClock.digital, aodClock.transform)).map(([name, canvas]) => [name, png(canvas)])),
            ...(aodModules.length && aodData?.data ? {
              complications: true,
              dataModules: moduleExportPayload(aodData.data, profile.complications),
              dataPanels: png(renderDataPanelsCanvas(aodData, profile.complications)),
              glyphs: renderComplicationGlyphs(aodData, profile.complications),
              glyphOpacity: complicationGlyphOpacity(aodData, profile.complications),
            } : {}),
          }
        } else {
          const getAod = (id: Layer['id']) => aodLayers.find(l => l.id === id)
          const hour = getAod('hour'), minute = getAod('minute'), center = getAod('center')
          if (hour && minute && center) {
            body.aod = {
              background: png(aodMerged),
              hour: png(sprite(hour)),
              minute: png(sprite(minute)),
              center: png(sprite(center)),
            }
          }
        }
      }
      const response = await checkedResponse(await fetch('/api/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }))
      const sha = response.headers.get('X-Watchface-Sha256')
      const url = URL.createObjectURL(await response.blob())
      const link = document.createElement('a')
      link.href = url
      link.download = effectiveMode === 'bin'
        ? slug + '-' + faceId + '.bin'
        : effectiveMode === 'project' ? slug + '-' + faceId + '.zip' : 'capas-' + slug + '.zip'
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      dialog.current?.close()
      onSuccess(effectiveMode === 'bin'
        ? 'VALIDATION_OK · BIN preparado' + (sha ? ' · SHA-256 ' + sha.slice(0, 12) : '')
        : effectiveMode === 'project' ? 'PROJECT_OK · FPRJ preparado' : 'Capas PNG preparadas')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo preparar la descarga.')
    } finally {
      setExporting(false)
    }
  }

  return <dialog ref={dialog} className="export-dialog" onClose={() => { setError(''); setStress(false); setGeometry(undefined); setCustomTitle(null); setCustomId(null) }}
    onCancel={event => { if (exporting) event.preventDefault() }} aria-labelledby="export-title">
    <form onSubmit={save}>
      <div className="dialog-heading"><h2 id="export-title">Exportar esfera</h2>
        <button className="icon-button" type="button" aria-label="Cerrar" disabled={exporting}
          onClick={() => dialog.current?.close()}><X size={19} /></button>
      </div>
      <fieldset disabled={exporting || blocked}>
        <legend>Formato</legend>
        <label className="export-choice"><input type="radio" name="format" checked={effectiveMode === 'bin'}
          disabled={!compilerReady} onChange={() => { setMode('bin'); setError('') }} />
          <span><strong>BIN para reloj (.bin)</strong>
            <small>{compilerReady
              ? 'Compila con EasyFace 4.51 y valida (VALIDATION_OK)'
              : 'No disponible: ' + (profile.compiler.reason ?? 'faltan herramientas locales')}</small></span>
        </label>
        <label className="export-choice"><input type="radio" name="format" checked={effectiveMode === 'project'}
          onChange={() => { setMode('project'); setError('') }} />
          <span><strong>Proyecto FPRJ (.zip)</strong><small>Proyecto nativo, recursos y vistas previas (PROJECT_OK)</small></span>
        </label>
        <label className="export-choice"><input type="radio" name="format" checked={effectiveMode === 'png'}
          onChange={() => { setMode('png'); setError('') }} />
          <span><strong>Capas PNG (.zip)</strong><small>{clock ? 'Fondo y glifos de la hora e indicadores activos' : 'Incluye las capas ocultas y sus tamaños de edición'}</small></span>
        </label>
        {effectiveMode !== 'png' && <>
          {clock ? <p className="export-advice">Perfil digital experimental · HH:MM nativa · Prueba física pendiente.</p> : <>
          <label className="wide-field export-profile"><span>Perfil de agujas</span>
            <select name="geometry" value={selected} onChange={event => { setGeometry(event.currentTarget.value as Geometry); setError('') }}>
              <option value="standard">Estándar</option><option value="wide">Ancho</option>
            </select></label>
          <dl className="export-sizes">
            {(['hour', 'minute', 'second', 'center'] as const).map((id, index) => <div key={id}>
              <dt>{['Horario', 'Minutero', 'Segundero', 'Tapa'][index]}</dt><dd>{formatSize(sizes[id]!)}</dd>
            </div>)}
          </dl>
          </>}
          <p className="export-advice">
            Negro puro (AMOLED): {pureBlack.toFixed(1)} %.
          </p>
          <p className="export-advice">
            {effectiveMode === 'bin'
              ? window.pywebview ? 'Consulta los registros y validation.json en Ajustes de escritorio → Abrir carpeta de datos → compilaciones.'
                : 'Compila y valida el BIN localmente. Los logs y validation.json se guardan en out/editor-builds/.'
              : clock ? 'El proyecto contiene los glifos editables y sus fuentes de hora y minuto.'
                : 'El FPRJ comprueba que todo el arte cabe en este perfil. Las marcas, números y letras se integran al fondo.'}
          </p>
          {complications && dataLayer?.data && (
            <p className="export-advice">Indicadores incluidos: {enabled.map(m => m.title).join(', ')}{!clock && (dataLayer.data.aboveHands ? ' (sobre las agujas)' : ' (bajo las agujas)')}.</p>
          )}
          {(progressItems.length > 0 || hasAod) && (
            <p className="export-advice">
              Incluye {[progressItems.length ? `${progressItems.length} barra(s)/arco(s) nativo(s)` : '', hasAod ? 'pantalla AOD' : ''].filter(Boolean).join(' y ')}.
              Estado: <strong>VALIDATION_OK</strong> en escritorio (pendiente de prueba física en tu reloj).
            </p>
          )}
          {needsStress && <label className="checkbox-field">
            <input name="experimental-stress" type="checkbox" required checked={experimentalStress} onChange={e => setStress(e.target.checked)} />
            <span>Exportar estrés solo para ensayos. El perfil indica formato 102. Compatibilidad física sin verificar.</span>
          </label>}
          <div className="export-fields">
            <label>Nombre sin tildes<input name="title" value={title} required maxLength={23} pattern="[ -~]{1,23}"
              onChange={event => { setCustomTitle(event.currentTarget.value); setCustomId(null) }} /></label>
            <label>ID de la esfera (auto)<input name="faceId" required inputMode="numeric" pattern="[0-9]{9}" maxLength={9}
              value={faceId} onChange={event => setCustomId(event.currentTarget.value)}
              onBlur={() => { if (!customId?.trim()) setCustomId(null) }} /></label>
          </div>
        </>}
      </fieldset>
      {translucentParts.length > 0 && <p className="export-advice">
        Para FPRJ o BIN, restablece la opacidad al 100 % en {translucentParts.map(layer => layer.label).join(', ')}.
        Puedes guardar la opacidad actual en Capas PNG.
      </p>}
      {error && <p role="alert" className="error-text">{error}</p>}
      <div className="export-actions">
        <button className="secondary-button" type="button" disabled={exporting} onClick={() => dialog.current?.close()}>
          Cancelar
        </button>
        <button className="primary-button" type="submit" disabled={exporting || blocked || translucentParts.length > 0}>
          <ArrowDownToLine size={17} /> {effectiveMode === 'bin'
            ? (exporting ? 'Compilando BIN…' : 'Compilar y descargar BIN')
            : (exporting ? 'Preparando descarga…' : 'Descargar ZIP')}
        </button>
      </div>
    </form>
  </dialog>
}
