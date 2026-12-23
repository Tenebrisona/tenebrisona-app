import type { RelinkFolderResult, UnresolvedReason } from '../../shared/types/ipc'
import Modal from '../../shared/ui/modal/modal'
import { countSounds, listNames } from './sounds'

/** More than this, and the list is no longer read: the rows of the library have the same button. */
const SHOWN = 50

const REASONS: Record<UnresolvedReason, string> = {
  not_found: 'Sem arquivo com o mesmo nome na pasta. Se mudou de nome, escolha-o com “Localizar arquivo”.',
  different_size: 'Há arquivo com o mesmo nome, mas de outro tamanho. Se for o certo, escolha-o com “Localizar arquivo”.',
  ambiguous: 'Mais de um arquivo pode ser este som. Diga qual com “Localizar arquivo”.',
  unknown_size:
    'Sumiu antes de o app anotar o tamanho do arquivo, e só o nome não basta para ter certeza. Escolha-o com “Localizar arquivo”.',
  in_use: 'O arquivo achado já é outro som da biblioteca.'
}

type RelinkSummaryModalProps = {
  summary: RelinkFolderResult
  /** The sounds that are still missing, as some may be found one by one from here. */
  missingIds: ReadonlySet<number>
  isBusy: boolean
  error: string | null
  onRelink: (id: number) => void
  onClose: () => void
}

export default function RelinkSummaryModal({ summary, missingIds, isBusy, error, onRelink, onClose }: RelinkSummaryModalProps) {
  const { relinked, unresolved } = summary
  const left = unresolved.filter(({ asset_id }) => missingIds.has(asset_id))
  const groups = (Object.keys(REASONS) as UnresolvedReason[])
    .map((reason) => ({ reason, items: left.filter((item) => item.reason === reason) }))
    .filter(({ items }) => items.length > 0)

  return (
    <Modal title="Procura concluída" onClose={onClose}>
      <div className="relink-summary">
        <p role="status">
          {relinked.length === 0
            ? 'Nenhum som foi religado.'
            : `${countSounds(relinked.length)} de volta: ${listNames(relinked.map(({ title }) => title))}. Corte, volume, tags, playlists e cenas continuam.`}
        </p>
        {groups.map(({ reason, items }) => (
          <section key={reason}>
            <p className="hint">{REASONS[reason]}</p>
            <ul>
              {items.slice(0, SHOWN).map(({ asset_id, title }) => (
                <li key={asset_id}>
                  <span>{title}</span>
                  <button type="button" disabled={isBusy} aria-label={`Localizar arquivo de ${title}`} onClick={() => onRelink(asset_id)}>
                    Localizar arquivo
                  </button>
                </li>
              ))}
            </ul>
            {items.length > SHOWN && <p className="hint">E mais {items.length - SHOWN}, marcados na lista.</p>}
          </section>
        ))}
        {error && <p className="message is-error" role="alert">{error}</p>}
        <div className="actions">
          <button type="button" className="is-primary" onClick={onClose}>Fechar</button>
        </div>
      </div>
    </Modal>
  )
}
