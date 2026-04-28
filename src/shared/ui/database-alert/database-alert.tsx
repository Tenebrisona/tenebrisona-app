import { useId, useState } from 'react'
import { PiCaretDownBold, PiCaretUpBold, PiWarningFill } from 'react-icons/pi'
import type { DatabaseFailure } from '../../types/ipc'
import './database-alert.css'

const EXPLANATIONS: Record<DatabaseFailure['reason'], string> = {
  unreadable:
    'O arquivo em que o app guarda tudo está danificado ou em uso por outro programa. Ele não foi alterado. Feche os outros programas e tente de novo. Se não resolver, feche o Tenebrisona, abra a pasta do arquivo e ponha no lugar dele uma cópia terminada em ".bak", com o mesmo nome. Sem cópia, renomeie o arquivo para começar do zero.',
  backup:
    'O arquivo precisa ser atualizado, mas não foi possível criar a cópia de segurança antes. Nada foi alterado. Libere espaço no disco e tente de novo.',
  migration:
    'A atualização do arquivo falhou no meio, e o app não vai usá-lo assim. Tente de novo.'
}

/** Always another text, or a second failure would not be announced. */
const TITLES = {
  none: 'Não foi possível abrir o banco de dados.',
  running: 'Abrindo o banco de dados…',
  failed: 'O banco de dados ainda não abriu.'
}

type DatabaseAlertProps = {
  failure: DatabaseFailure
  /** Without a choice of the user: the instructions fit in the main menu, but would squeeze a module. */
  isOpenByDefault: boolean
  /** Resolves after the new attempt; if it worked, the alert is gone. */
  onRetry: () => Promise<void>
}

/** Takes its own strip of the window, so that it never covers what is below. */
export default function DatabaseAlert({ failure, isOpenByDefault, onRetry }: DatabaseAlertProps) {
  const bodyId = useId()
  const [choice, setChoice] = useState<boolean | null>(null)
  const [attempt, setAttempt] = useState<keyof typeof TITLES>('none')
  const isOpen = choice ?? isOpenByDefault

  const retry = async () => {
    if (attempt === 'running') return
    setAttempt('running')
    await onRetry()
    setAttempt('failed')
  }

  return (
    <section className="database-alert" aria-label="Problema no banco de dados">
      <div className="database-alert-line">
        <PiWarningFill aria-hidden="true" />
        <p role="alert">
          <strong>{TITLES[attempt]}</strong> Nada será salvo.
        </p>
        <button type="button" className="database-alert-retry" aria-disabled={attempt === 'running'} onClick={() => void retry()}>
          {attempt === 'running' ? 'Tentando…' : 'Tentar de novo'}
        </button>
        <button type="button" className="is-quiet" aria-expanded={isOpen} aria-controls={bodyId} onClick={() => setChoice(!isOpen)}>
          {isOpen ? <PiCaretUpBold aria-hidden="true" /> : <PiCaretDownBold aria-hidden="true" />}
          O que fazer
        </button>
      </div>
      <div id={bodyId} className="database-alert-body" hidden={!isOpen}>
        <p>{EXPLANATIONS[failure.reason]}</p>
        <details>
          <summary>Pasta do arquivo e detalhes técnicos</summary>
          <dl>
            <dt>Arquivo</dt>
            <dd>{failure.path}</dd>
            {failure.backup && (
              <>
                <dt>Cópia de segurança</dt>
                <dd>{failure.backup}</dd>
              </>
            )}
            <dt>Erro</dt>
            <dd>{failure.detail}</dd>
          </dl>
        </details>
      </div>
    </section>
  )
}
