import type { Pair } from './model'

export function Rulers({ origin, zoom, cursor, viewport }: {
  origin: Pair; zoom: number; cursor?: Pair; viewport: Pair
}) {
  const ratio = zoom / 100
  return <div className="rulers" aria-hidden="true">
    {origin.map((start, axis) => {
      const span = viewport[axis]
      const step = zoom < 50 ? 40 : zoom < 90 ? 20 : zoom > 220 ? 5 : 10
      const first = Math.floor(-start / ratio / step)
      const count = Math.ceil(span / ratio / step) + 2
      return <svg key={axis} className={axis ? 'vertical' : 'horizontal'} width={axis ? 22 : span} height={axis ? span : 22}>
        <g transform={axis ? 'translate(22 0) rotate(90)' : undefined}>
          {Array.from({ length: count }, (_, index) => {
            const n = first + index
            const position = Math.round(start + n * step * ratio) + .5
            return <g key={n} transform={'translate(' + position + ' 0)'}>
              <path d={n % 5 ? 'M0 15 V22' : 'M0 7 V22'} stroke="#43454b" />
              {n % 5 === 0 && <text x="3" y="10" fill="#a1a6b1">{n * step}</text>}
            </g>
          })}
          {cursor && <path d={'M' + cursor[axis] + ' 0 v22'} stroke="#f2bc6b" />}
        </g>
      </svg>
    })}
    <span>px</span>
  </div>
}
