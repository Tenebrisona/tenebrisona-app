type ParamSliderProps = {
  label: string
  min: number
  max: number
  step: number
  value: number
  /** The value as it is read, with its unit. */
  text: string
  isLocked: boolean
  onChange: (value: number) => void
}

export default function ParamSlider({ label, text, isLocked, onChange, ...range }: ParamSliderProps) {
  return (
    <label className="native-param">
      <span>{label}</span>
      <output className="numeric" aria-hidden="true">{text}</output>
      <input
        type="range"
        {...range}
        disabled={isLocked}
        aria-label={label}
        aria-valuetext={text}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  )
}
