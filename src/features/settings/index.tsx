import { useState } from 'react'
import { saveMotionPreference, selectIsReduced, useMotionStore } from '../../state/motion.store'
import { saveMasterVolume, useVolumeStore } from '../../state/volume.store'
import VolumeSlider from '../../shared/ui/volume-slider/volume-slider'
import type { DatabaseFailure } from '../../shared/types/ipc'
import type { MotionPreference } from '../../shared/types/settings.types'
import { SHORTCUTS } from './shortcuts'
import LibrarySettings from './LibrarySettings'
import VoiceDuckingSettings from './VoiceDuckingSettings'
import './settings.css'

const MOTION_OPTIONS: { value: MotionPreference; label: string; description: string }[] = [
  { value: 'auto', label: 'Automáticas', description: 'Seguem os efeitos de animação do Windows.' },
  { value: 'full', label: 'Completas', description: 'Ligadas mesmo se o Windows pedir menos.' },
  { value: 'reduced', label: 'Reduzidas', description: 'A tela fica parada e nítida.' }
]

const DATABASE_LABELS: Record<DatabaseFailure['reason'], string> = {
  unreadable: 'Não abriu: arquivo danificado ou em uso',
  backup: 'Não abriu: falta a cópia de segurança',
  migration: 'Não abriu: a atualização falhou'
}

type SettingsProps = {
  /** Null while the database is working. */
  databaseFailure: DatabaseFailure | null
}

export default function Settings({ databaseFailure }: SettingsProps) {
  return (
    <div className="feature-settings">
      <h2>Configurações</h2>
      <div className="settings-columns">
        <div className="settings-choices">
          <SoundSettings />
          <VoiceDuckingSettings />
          <LibrarySettings />
          <MotionSettings />
          <Diagnostics databaseFailure={databaseFailure} />
        </div>
        <Shortcuts />
      </div>
    </div>
  )
}

function SoundSettings() {
  const master = useVolumeStore((s) => s.master)
  const [failed, setFailed] = useState(false)

  const change = (volume: number) => {
    saveMasterVolume(volume).then(
      () => setFailed(false),
      (cause: unknown) => {
        console.error('[Settings]', cause)
        setFailed(true)
      }
    )
  }

  return (
    <section aria-labelledby="settings-sound">
      <h3 id="settings-sound">Som</h3>
      <VolumeSlider label="Volume geral" caption="Volume geral" value={master} onChange={change} />
      <p className="hint">Vale para tudo o que o app toca. É o mesmo controle da sessão.</p>
      {failed && (
        <p className="message is-error" role="alert">O volume mudou, mas não foi salvo. Ao reabrir o app, volta o anterior.</p>
      )}
    </section>
  )
}

function MotionSettings() {
  const preference = useMotionStore((s) => s.preference)
  const [failed, setFailed] = useState(false)

  const change = async (value: MotionPreference) => {
    setFailed(false)
    try {
      await saveMotionPreference(value)
    } catch (cause) {
      console.error('[Settings]', cause)
      setFailed(true)
    }
  }

  return (
    <section>
      <fieldset className="settings-motion">
        <legend>Animações</legend>
        {MOTION_OPTIONS.map(({ value, label, description }) => (
          <label key={value}>
            <input
              type="radio"
              name="motion"
              value={value}
              checked={preference === value}
              aria-labelledby={`motion-${value}`}
              aria-describedby={`motion-${value}-description`}
              onChange={() => void change(value)}
            />
            <span>
              <span id={`motion-${value}`}>{label}</span>
              <small id={`motion-${value}-description`}>{description}</small>
            </span>
          </label>
        ))}
      </fieldset>
      {failed && (
        <p className="message is-error" role="alert">Não foi possível salvar a escolha, e a anterior continua valendo. Tente de novo.</p>
      )}
    </section>
  )
}

function Shortcuts() {
  return (
    <section aria-labelledby="settings-shortcuts">
      <h3 id="settings-shortcuts">Atalhos do teclado</h3>
      {SHORTCUTS.map(({ title, items }) => (
        <div key={title} className="settings-shortcuts">
          <h4>{title}</h4>
          <dl>
            {items.map(({ keys, action }) => (
              <div key={action}>
                <dt>{keys.map((key) => <kbd key={key}>{key}</kbd>)}</dt>
                <dd>{action}</dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
      <p className="hint">As teclas descansam enquanto você digita ou com uma janela aberta.</p>
    </section>
  )
}

/** The background rests under every module, so this shows what was seen before it stopped. */
function Diagnostics({ databaseFailure }: SettingsProps) {
  const engine = useMotionStore((s) => s.engine)
  const detail = useMotionStore((s) => s.engineDetail)
  const fps = useMotionStore((s) => s.fps)
  const isReduced = useMotionStore(selectIsReduced)
  const isReducedBySystem = useMotionStore((s) => s.preference === 'auto' && s.systemReduced)
  const isWebgl = engine === 'webgl'

  return (
    <section aria-labelledby="settings-diagnostics">
      <h3 id="settings-diagnostics">Diagnóstico</h3>
      <dl className="settings-status">
        <div>
          <dt>Fundo do menu</dt>
          <dd>
            {isWebgl ? 'WebGL ativo' : 'Modo simples (2D)'}
            {engine === 'canvas2d' && <small>{detail}</small>}
            <small>
              {isReduced
                ? 'Parado, porque as animações estão reduzidas.'
                : `Em pausa enquanto um módulo está aberto.${fps === null ? '' : ` Última medida no menu: ${fps} quadros por segundo.`}`}
            </small>
          </dd>
        </div>
        <div>
          <dt>Animações</dt>
          <dd>
            {isReducedBySystem ? 'Reduzidas pelo Windows' : isReduced ? 'Reduzidas por você' : 'Ligadas'}
            {isReducedBySystem && <small>Para ligar só neste app, escolha Completas.</small>}
          </dd>
        </div>
        <div>
          <dt>Banco de dados</dt>
          <dd>{databaseFailure ? DATABASE_LABELS[databaseFailure.reason] : 'Aberto'}</dd>
        </div>
      </dl>
      {isWebgl && (
        <details>
          <summary>Detalhes técnicos</summary>
          <p className="hint">Placa de vídeo: {detail}</p>
        </details>
      )}
    </section>
  )
}
