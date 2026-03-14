import type { DatabaseFailure } from '../../types/ipc'
import './database-alert.css'

const EXPLANATIONS: Record<DatabaseFailure['reason'], string> = {
  unreadable:
    'O arquivo está ilegível ou em uso. Ele não foi alterado. Feche o app e, na mesma pasta, restaure uma cópia ".bak" com o nome do arquivo, ou renomeie o arquivo para começar do zero.',
  backup:
    'O banco precisa ser atualizado, mas não foi possível criar a cópia de segurança. Nada foi alterado. Confira se há espaço no disco.',
  migration: 'A atualização do banco falhou no meio, e o app não vai usá-lo assim.'
}

type DatabaseAlertProps = {
  failure: DatabaseFailure
  onRetry: () => void
}

export default function DatabaseAlert({ failure, onRetry }: DatabaseAlertProps) {
  return (
    <div className="database-alert" role="alert" onClick={(e) => e.stopPropagation()}>
      <h2>Não foi possível abrir o banco de dados</h2>
      <p>{EXPLANATIONS[failure.reason]} Enquanto isso, nada será salvo.</p>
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
      <button type="button" onClick={onRetry}>Tentar de novo</button>
    </div>
  )
}
