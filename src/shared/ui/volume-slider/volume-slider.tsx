import type { ReactNode } from 'react'
import './volume-slider.css'

type VolumeSliderProps = {
  /** Accessible name; `caption` is the visible one, if any. */
  label: string
  caption?: ReactNode
  /** From 0 to `max`. 1 is 100%. */
  value: number
  max?: number
  disabled?: boolean
  onChange: (value: number) => void
}

export default function VolumeSlider({ label, caption, value, max = 1, disabled, onChange }: VolumeSliderProps) {
  const percent = `${Math.round(value * 100)}%`
  return (
    <label className="volume-slider" title={`${label}: ${percent}`}>
      {caption}
      <input
        type="range"
        aria-label={label}
        aria-valuetext={percent}
        min={0}
        max={max}
        step={0.01}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <output className="numeric" aria-hidden="true">{percent}</output>
    </label>
  )
}
