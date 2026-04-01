import { useState } from 'react'
import { saveMotionPreference, selectIsReduced, useMotionStore } from '../../state/motion.store'
import type { MotionPreference } from '../../shared/types/settings.types'
import './settings.css'

const MOTION_OPTIONS: { value: MotionPreference; label: string; description: string }[] = [
  { value: 'auto', label: 'Automático (sistema)', description: 'Segue os efeitos de animação do sistema.' },
  { value: 'full', label: 'Completas', description: 'Liga todas as animações, mesmo se o sistema pedir menos.' },
  { value: 'reduced', label: 'Reduzidas', description: 'Deixa a tela parada e nítida.' }
]

export default function Settings() {
  const preference = useMotionStore((s) => s.preference)
  const [error, setError] = useState<string | null>(null)

  const handleChange = async (value: MotionPreference) => {
    setError(null)
    try {
      await saveMotionPreference(value)
    } catch (e) {
      console.error(e)
      setError('Não foi possível salvar a escolha, e a anterior continua valendo. Tente de novo.')
    }
  }

  return (
    <div className="feature-settings">
      <h2>Configurações</h2>
      <fieldset className="settings-motion">
        <legend>Movimento</legend>
        {MOTION_OPTIONS.map(({ value, label, description }) => (
          <label key={value}>
            <input
              type="radio"
              name="motion"
              value={value}
              checked={preference === value}
              onChange={() => handleChange(value)}
            />
            <span>
              {label}
              <small>{description}</small>
            </span>
          </label>
        ))}
      </fieldset>
      {error && <p className="message is-error" role="alert">{error}</p>}
      <GraphicsStatus />
    </div>
  )
}

function GraphicsStatus() {
  const engine = useMotionStore((s) => s.engine)
  const detail = useMotionStore((s) => s.engineDetail)
  const fps = useMotionStore((s) => s.fps)
  const isReduced = useMotionStore(selectIsReduced)
  const isReducedBySystem = useMotionStore((s) => s.preference === 'auto' && s.systemReduced)

  const engineLabel = engine === 'webgl' ? 'WebGL ativo' : 'Fallback 2D'
  const motionLabel = isReducedBySystem ? 'Reduzido pelo sistema' : isReduced ? 'Reduzido por você' : 'Em movimento'

  return (
    <dl className="settings-status">
      <div>
        <dt>Motor gráfico</dt>
        <dd>{engineLabel}{detail && <small>{detail}</small>}</dd>
      </div>
      <div>
        <dt>Movimento</dt>
        <dd>
          {motionLabel}
          {!isReduced && fps !== null && <small>{fps} quadros por segundo</small>}
          {isReducedBySystem && (
            <small>Os efeitos de animação estão desligados no sistema. Escolha Completas para ligar aqui.</small>
          )}
        </dd>
      </div>
    </dl>
  )
}
