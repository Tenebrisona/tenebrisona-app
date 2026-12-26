import { useState } from 'react'
import type { FormEvent } from 'react'
import { PiCheckCircleFill, PiCopyBold, PiExportBold, PiHourglassMediumFill, PiKeyFill, PiPowerBold, PiWarningFill } from 'react-icons/pi'
import { useVttStore } from '../../state/vtt.store'
import { t } from '../../shared/i18n'
import type { MessageKey } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import type { VttBridgeStatus } from '../../shared/types/vtt.types'
import Modal from '../../shared/ui/modal/modal'
import Check from './Check'

const PORTS = { min: 1024, max: 65535 }

type Note = { kind: 'success' | 'error'; text: () => string }

/** The bridge with the virtual tabletop. The token is never shown: it only goes to the clipboard. */
export default function VttSettings() {
  useLocale()
  const { status, autoCombatMythos, autoChase, configure, rotateToken } = useVttStore()
  /** What is being typed, or null while the field shows the port in use. */
  const [draft, setDraft] = useState<string | null>(null)
  const [isPortInvalid, setIsPortInvalid] = useState(false)
  const [note, setNote] = useState<Note | null>(null)
  const [isRotating, setIsRotating] = useState(false)

  const attempt = (doing: Promise<unknown>, failed: MessageKey & `vtt.${string}`, done?: () => string) => {
    setNote(null)
    doing.then(
      () => done && setNote({ kind: 'success', text: done }),
      (cause: unknown) => {
        console.error('[Settings]', cause)
        setNote({ kind: 'error', text: () => t(failed as 'vtt.notSaved') })
      }
    )
  }

  const applyPort = () => {
    if (draft === null) return
    const port = /^\d+$/.test(draft) ? Number(draft) : 0
    if (port < PORTS.min || port > PORTS.max) return setIsPortInvalid(true)
    setIsPortInvalid(false)
    setDraft(null)
    if (port !== status.port) attempt(configure({ port }), 'vtt.notSaved')
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    applyPort()
  }

  const exportModule = async () => {
    setNote(null)
    try {
      const result = await window.api.exportVttModule()
      if (result.status === 'exported') setNote({ kind: 'success', text: () => t('vtt.exported', { folder: result.folder }) })
      if (result.status === 'refused') setNote({ kind: 'error', text: () => result.message })
    } catch (cause) {
      console.error('[Settings]', cause)
      setNote({ kind: 'error', text: () => t('vtt.exportFailed') })
    }
  }

  return (
    <section aria-labelledby="settings-vtt" className="settings-vtt">
      <h3 id="settings-vtt">{t('vtt.title')}</h3>
      <Check
        id="settings-vtt-enabled"
        label={t('vtt.enable')}
        description={t('vtt.enableHint')}
        checked={status.state !== 'off'}
        onChange={(enabled) => attempt(configure({ enabled }), 'vtt.notSaved')}
      />
      <Indicator status={status} />
      {status.hasOutdatedModule && (
        <p className="message settings-vtt-outdated" role="status">
          <PiWarningFill aria-hidden="true" /> {t('vtt.outdated')}
        </p>
      )}
      <form className="field settings-port" onSubmit={submit} noValidate>
        <label htmlFor="settings-vtt-port">{t('vtt.port')}</label>
        <input
          id="settings-vtt-port"
          className="numeric"
          type="text"
          inputMode="numeric"
          maxLength={5}
          value={draft ?? String(status.port)}
          aria-invalid={isPortInvalid}
          aria-describedby={isPortInvalid ? 'settings-vtt-port-error' : undefined}
          onChange={(e) => setDraft(e.target.value.trim())}
          onBlur={applyPort}
        />
        {isPortInvalid && (
          <p id="settings-vtt-port-error" className="message is-error" role="alert">{t('vtt.portInvalid', PORTS)}</p>
        )}
      </form>
      <Check
        id="settings-vtt-combat"
        label={t('vtt.combat')}
        description={t('vtt.combatHint')}
        checked={autoCombatMythos}
        onChange={(autoCombatMythos) => attempt(configure({ autoCombatMythos }), 'vtt.notSaved')}
      />
      <Check
        id="settings-vtt-chase"
        label={t('vtt.chase')}
        description={t('vtt.chaseHint')}
        checked={autoChase}
        onChange={(autoChase) => attempt(configure({ autoChase }), 'vtt.notSaved')}
      />
      <div className="settings-buttons">
        <button type="button" onClick={() => attempt(window.api.copyVttToken(), 'vtt.copyFailed', () => t('vtt.copied'))}>
          <PiCopyBold aria-hidden="true" />{t('vtt.copyToken')}
        </button>
        <button type="button" data-ui-sound="small" onClick={() => setIsRotating(true)}>
          <PiKeyFill aria-hidden="true" />{t('vtt.newToken')}
        </button>
        <button type="button" onClick={() => void exportModule()}>
          <PiExportBold aria-hidden="true" />{t('vtt.export')}
        </button>
      </div>
      {note && (
        <p className={`message is-${note.kind}`} role={note.kind === 'error' ? 'alert' : 'status'}>{note.text()}</p>
      )}
      {isRotating && (
        <Modal title={t('vtt.newTokenTitle')} onClose={() => setIsRotating(false)}>
          <p>{t('vtt.newTokenText')}</p>
          <div className="actions">
            <button type="button" data-ui-sound="small" onClick={() => setIsRotating(false)}>{t('common.cancel')}</button>
            <button
              type="button"
              data-ui-sound="small"
              className="is-primary"
              onClick={() => {
                setIsRotating(false)
                attempt(rotateToken(), 'vtt.rotateFailed', () => t('vtt.rotated'))
              }}
            >
              {t('vtt.newTokenConfirm')}
            </button>
          </div>
        </Modal>
      )}
    </section>
  )
}

/** Each state has its icon and its words. */
function Indicator({ status: { state, failure, clients } }: { status: VttBridgeStatus }) {
  const [Icon, text] = {
    off: [PiPowerBold, t('vtt.stateOff')],
    waiting: [PiHourglassMediumFill, t('vtt.stateWaiting')],
    connected: [PiCheckCircleFill, t('vtt.stateConnected', { names: clients.join(', ') })],
    failed: [PiWarningFill, t(failure === 'port_in_use' ? 'vtt.statePortInUse' : 'vtt.stateFailed')]
  }[state] as [typeof PiPowerBold, string]
  return (
    <p className={`settings-indicator is-${state}`} role="status">
      <Icon aria-hidden="true" /><span>{text}</span>
    </p>
  )
}
