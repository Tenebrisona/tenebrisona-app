import './volume-slider.css'

type VolumeSliderProps = {
  /** Accessible name; `caption` is the visible one, if any. */
  label: string
  caption?: string
  /** From 0 to 1. */
  value: number
  onChange: (value: number) => void
}

export default function VolumeSlider({ label, caption, value, onChange }: VolumeSliderProps) {
  const percent = `${Math.round(value * 100)}%`
  return (
    <label className="volume-slider">
      {caption && <span>{caption}</span>}
      <input
        type="range"
        aria-label={label}
        aria-valuetext={percent}
        min={0}
        max={1}
        step={0.01}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <output aria-hidden="true">{percent}</output>
    </label>
  )
}
