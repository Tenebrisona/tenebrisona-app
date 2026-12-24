import type { ComponentProps, ReactNode } from 'react'
import Seal from '../seal/seal'
import './plaque-button.css'

type PlaqueButtonProps = Omit<ComponentProps<'button'>, 'type'> & {
  icon: ReactNode
  /** What comes after the plaque, as a tip. */
  after?: ReactNode
}

/** A small medallion with its name on a plaque of leather, for what floats around the screens and never inside one. */
export default function PlaqueButton({ icon, after, className = '', children, ...button }: PlaqueButtonProps) {
  return (
    <button type="button" className={`seal-button plaque-button ${className}`} data-ui-sound="small" {...button}>
      <Seal icon={icon} isSmall />
      <span className="plaque">{children}</span>
      {after}
    </button>
  )
}
