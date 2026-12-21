import { useState } from 'react'
import { clamp } from './model'

function fieldName(label: string): string {
  return label.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}

export function NumberField({ label, value, min, max, unit = 'px', onChange }: {
  label: string; value: number; min: number; max: number; unit?: string; onChange: (value: number) => void
}) {
  const [draft, setDraft] = useState<string>()
  return <label className="number-field">
    <span>{label}</span>
    <span className="number-value">
      <input name={fieldName(label)} type="number" min={min} max={max} value={draft ?? value}
        onChange={event => {
          const input = event.currentTarget
          setDraft(input.value)
          if (input.validity.valid && input.value !== '') onChange(input.valueAsNumber)
        }}
        onBlur={() => {
          if (draft && Number.isFinite(Number(draft))) onChange(clamp(Math.round(Number(draft)), min, max))
          setDraft(undefined)
        }}
        onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }} />
      <span aria-hidden="true">{unit}</span>
    </span>
  </label>
}

export function ColorField({ label, color, onChange }: { label: string; color: string; onChange: (value: string) => void }) {
  return <label className="color-field"><span>{label}</span><input name={fieldName(label)} type="color" value={color}
    onChange={event => onChange(event.currentTarget.value)} /><code>{color.toUpperCase()}</code></label>
}
