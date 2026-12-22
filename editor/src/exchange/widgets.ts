import { clamp, handAngle } from '../model'
import type { Device, Sheet, Widget } from './project'

export type Images = Map<string, HTMLImageElement>
export const hands = [
  ['hour', 'HourHand_ImageName', 'HourImage'],
  ['minute', 'MinuteHand_Image', 'MinuteImage'],
  ['second', 'SecondHand_Image', 'SecondImage'],
] as const

export const kind = (w: Widget) => w.Shape || w.type
export const label = (w: Widget) => w.Name || w.id || kind(w) || 'Widget'
export const source = (w: Widget) => w.Value_Src || w.Index_Src || w.Range_Val_Src || w.dataSrc || '0'
export const num = (v: string | undefined, fallback = 0) => v !== undefined && Number.isFinite(+v) ? clamp(+v, -8192, 8192) : fallback
export const isLine = (w: Widget) => /^lineprogress_/i.test(w.Name)
const types: Record<string, string> = {
  27: 'Agujas', 29: 'Arco', 30: 'Imagen', 31: 'Lista', 32: 'Cifras', 34: 'Grupo',
  42: 'Arco', element: 'Imagen', widge_imagelist: 'Lista', widge_dignum: 'Cifras',
  widge_pointer: 'Aguja',
}
export const typeLabel = (w: Widget) => kind(w) === '42' && isLine(w) ? 'Barra'
  : Object.hasOwn(types, kind(w)) ? types[kind(w)] : 'Sin vista'
export function clockValue(code: string, time: string, progress: number) {
  const [h, m, s] = time.split(':').map(Number)
  const values: Record<number, number> = { 811: h, 1011: m, 1811: s || 0, 812: 2026, 1812: 18, 1012: 12,
    2012: 5, 821: 6421, 823: 318, 822: 72, 841: progress, 1021: progress, 1023: progress }
  return values[Number(code)] ?? progress
}

export function artwork(images: Images, name = '') {
  if (!name) return
  const key = /\.png$/i.test(name) ? name : name + '.png'
  return images.get(key) ?? [...images].find(([path]) => path.toLowerCase() === key.toLowerCase())?.[1]
}

function bitmapList(w: Widget) {
  if (w.BitmapList) return w.BitmapList.split('|').map((name, i) => {
    const group = /^\((\d+)\):(.+)$/.exec(name)
    return { index: group ? Number(group[1]) : i, name: group?.[2] ?? name }
  })
  if (w.imageList) {
    const names = JSON.parse(w.imageList)
    const indices = JSON.parse(w.imageIndexList ?? '[]')
    if (Array.isArray(names)) return names.map((name, i) => ({ index: Number(indices?.[i] ?? i), name: String(name) }))
  }
  return []
}

export function draw(canvas: HTMLCanvasElement, sheet: Sheet, device: Device, images: Images,
                     selected: number, time: string, progress: number) {
  const ctx = canvas.getContext('2d')!
  canvas.width = device.width
  canvas.height = device.height
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  const issues = new Set<string>()
  for (const [index, w] of sheet.widgets.entries()) {
    const x = num(w.X ?? w.x), y = num(w.Y ?? w.y)
    const width = num(w.Width ?? w.width), height = num(w.Height ?? w.height)
    const value = clockValue(source(w), time, progress)
    const image = (name: string, dx = 0, dy = 0, scaled = false) => {
      const art = artwork(images, name)
      if (!art) { issues.add('Falta ' + (name || 'una imagen de ' + label(w))); return }
      ctx.drawImage(art, dx, dy, scaled && width ? width : art.width, scaled && height ? height : art.height)
    }
    ctx.save()
    ctx.translate(x, y)
    ctx.globalAlpha = clamp(num(w.Alpha ?? w.alpha, 255) / 255, 0, 1)
    switch (kind(w)) {
      case '30': case 'element':
        image(w.Bitmap || w.image, 0, 0, true)
        break
      case '27':
        if (w.Background_ImageName) image(w.Background_ImageName)
        for (const [id, field, pivot] of hands) {
          if (!w[field]) continue
          ctx.save()
          ctx.translate(Math.floor(width / 2), Math.floor(height / 2))
          ctx.rotate(handAngle(id, time) * Math.PI / 180)
          image(w[field], -num(w[pivot + '_rotate_xc']), -num(w[pivot + '_rotate_yc']))
          ctx.restore()
        }
        break
      case 'widge_pointer': {
        const px = num(w.imageRotateX), py = num(w.imageRotateY)
        ctx.translate(px, py)
        ctx.rotate(value / Math.max(num(w.maxValue), 1) * num(w.allAngle) * Math.PI / 1800)
        image(w.image, -px, -py)
        break
      }
      case '32': case '31': case 'widge_dignum': case 'widge_imagelist': {
        const list = bitmapList(w)
        if (kind(w) === '31' || kind(w) === 'widge_imagelist') {
          image((list.find(item => item.index === value) ?? list[num(w.DefaultIndex)] ?? list[0])?.name)
        } else {
          const digits = clamp(num(w.Digits ?? w.showCount, 1), 1, 40)
          const text = String(value).padStart(w.Blanking === '1' || w.showZero === 'false' ? 1 : digits, '0').slice(-digits)
          const stride = (artwork(images, list[0]?.name)?.width ?? 0) + num(w.Spacing ?? w.spacing)
          const alignment = w.Alignment ? num(w.Alignment) : (num(w.align) + 2) % 3
          const offset = ((width || stride * digits) - stride * text.length) * alignment / 2
          for (const [i, d] of [...text].entries()) image(list[+d]?.name, offset + i * stride)
        }
        break
      }
      case '29': case '42': {
        if (w.Background_ImageName) image(w.Background_ImageName)
        const color = artwork(images, w.Foreground_ImageName)
        ctx.strokeStyle = (color && ctx.createPattern(color, 'repeat')) || '#efb662'
        ctx.lineWidth = clamp(num(w.Line_Width, 6), 1, 256)
        ctx.lineCap = w.Butt_cap_ending_style_En === '1' ? 'butt' : 'round'
        const t = clamp((value - num(w.Range_Min)) / Math.max(1, num(w.Range_Max, 100) - num(w.Range_Min)), 0, 1)
        const a = num(w.StartAngle), b = num(w.EndAngle), cx = num(w.Rotate_xc), cy = num(w.Rotate_yc)
        ctx.beginPath()
        if (isLine(w)) {
          ctx.moveTo(cx, cy)
          ctx.lineTo(cx + t * (a - cx), cy + t * (b - cy))
        } else ctx.arc(cx, cy, Math.max(1, num(w.Radius) - ctx.lineWidth / 2),
          (a - 90) * Math.PI / 180, (a + (b - a) * t - 90) * Math.PI / 180, b < a)
        ctx.stroke()
        break
      }
      default: issues.add('Sin vista para ' + label(w))
    }
    ctx.restore()
    if (selected === index && width && height) {
      ctx.save()
      ctx.strokeStyle = '#f6bd63'
      ctx.setLineDash([5, 4])
      ctx.strokeRect(x + .5, y + .5, width - 1, height - 1)
      ctx.restore()
    }
  }
  return [...issues]
}

export function makeProgress(line: boolean, name: string, file: string, device: Device): Widget {
  const span = Math.min(180, device.width - 20, device.height - 20)
  const center = Math.floor(span / 2)
  return {
    Name: name, Shape: '42', Width: String(span), Height: line ? '20' : String(span),
    X: String(Math.floor((device.width - span) / 2)), Y: String(Math.floor(device.height / 2) - (line ? 10 : center)),
    Alpha: '255', Visible_Src: '0', Background_ImageName: '', Foreground_ImageName: file,
    Range_Min: '0', Range_Max: '100', Range_MinStep: '0', Range_Step: '0', Range_Max_Src: '0',
    Range_Val_Src: device.key === 'redmi_watch_5_lite' ? '0841' : '0',
    Rotate_xc: String(line ? 5 : center), Rotate_yc: String(line ? 10 : center),
    Radius: String(center), Line_Width: '8', Butt_cap_ending_style_En: '0',
    StartAngle: line ? String(span - 5) : '-135', EndAngle: line ? '10' : '135',
  }
}

// Generate the image resources and FPRJ fields for either numeric data or an indexed list.
export function makeIndicator(weekday: boolean, device: Device, color: string, folder: string) {
  const id = crypto.randomUUID().slice(0, 8)
  const width = weekday ? 70 : 14
  const labels = weekday ? ['DOM', 'LUN', 'MAR', 'MIÉ', 'JUE', 'VIE', 'SÁB'] : [...'0123456789']
  const files: Record<string, string> = {}
  const names = labels.map((value, i) => {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = 24
    const ctx = canvas.getContext('2d')!
    ctx.font = 'bold 18px sans-serif'
    ctx.textAlign = 'center'
    ctx.fillStyle = color
    ctx.fillText(value, width / 2, 19, width)
    const name = 'indicator-' + id + '-' + i + '.png'
    files[folder + name] = canvas.toDataURL().split(',')[1]
    return name
  })
  const redmi = device.key === 'redmi_watch_5_lite'
  const widget: Widget = {
    Shape: weekday ? '31' : '32', Name: (weekday ? 'Weekday_' : 'Number_') + id, Width: '70', Height: '24',
    Visible_Src: '0', Alpha: '255', X: String(Math.floor((device.width - 70) / 2)),
    Y: String(Math.floor(device.height * (weekday ? .3 : .75))),
    ...weekday ? { Index_Src: redmi ? '2012' : '0', DefaultIndex: '0',
      BitmapList: names.map((name, i) => '(' + i + '):' + name).join('|') } :
      { Value_Src: redmi ? '0821' : '0', Digits: '5', Alignment: '1', Spacing: '0', Blanking: '1',
        BitmapList: [...names, names[0]].join('|') },
  }
  return { widget, files }
}
