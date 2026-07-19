type CheckProps = {
  id: string
  label: string
  description: string
  checked: boolean
  disabled?: boolean
  onChange: (checked: boolean) => void
}

/** A choice that is on or off, with what it changes under its name. */
export default function Check({ id, label, description, checked, disabled, onChange }: CheckProps) {
  return (
    <label className="settings-toggle">
      <input
        id={id}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        aria-labelledby={`${id}-label`}
        aria-describedby={`${id}-description`}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>
        <span id={`${id}-label`}>{label}</span>
        <small id={`${id}-description`}>{description}</small>
      </span>
    </label>
  )
}
