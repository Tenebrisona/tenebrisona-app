import { useEffect, useRef } from 'react'
import type { FileProblem } from '../../audio/NativeSounds'
import { slotOf } from '../../audio/native-sound-slots'
import { isNativeSoundId } from '../../shared/native-sounds'
import type { NativeSoundId } from '../../shared/native-sounds'
import type { PackImportResult } from '../../shared/types/ipc'
import Modal from '../../shared/ui/modal/modal'
import Credit from './Credit'
import { problemText } from './labels'

type PackSummaryModalProps = {
  result: PackImportResult
  /** Found when the files are read, a moment after the import. */
  problems: ReadonlyMap<NativeSoundId, FileProblem>
  onClose: () => void
}

const nameOf = (id: string) => (isNativeSoundId(id) ? slotOf(id).name : id)

export default function PackSummaryModal({ result: { pack_name, mapped, refused, synthetic }, problems, onClose }: PackSummaryModalProps) {
  const summary = useRef<HTMLParagraphElement>(null)
  // The dialog opens on its only button, at the end of a long list. After its
  // layout effect: what was read first is the summary, with the title above it
  useEffect(() => {
    summary.current?.focus()
    const dialog = summary.current?.closest('dialog')
    if (dialog) dialog.scrollTop = 0
  }, [])

  return (
    <Modal title={pack_name === null ? 'O pacote foi recusado' : `Pacote “${pack_name}”`} onClose={onClose}>
      <div className="native-summary">
        <p ref={summary} role="status" tabIndex={-1}>
          {mapped.length === 0 ? 'Nenhum som entrou.' : mapped.length === 1 ? '1 som entrou.' : `${mapped.length} sons entraram.`}
          {refused.length > 0 && ` ${refused.length === 1 ? '1 item foi recusado' : `${refused.length} itens foram recusados`}.`}
        </p>

        {refused.length > 0 && (
          <section>
            <h4>Recusados</h4>
            <ul>
              {refused.map(({ index, slot_id, reason }, i) => (
                <li key={i}>
                  {index !== null && <strong>{slot_id === null ? `Item ${index + 1}` : `Item ${index + 1}, ${nameOf(slot_id)}`}: </strong>}
                  {reason}
                </li>
              ))}
            </ul>
          </section>
        )}

        {mapped.length > 0 && (
          <section>
            <h4>Entraram</h4>
            <ul>
              {mapped.map(({ slot_id, asset, isNew }) => {
                const problem = problems.get(slot_id)
                return (
                  <li key={slot_id}>
                    <strong>{nameOf(slot_id)}</strong>: {asset.title}
                    {!isNew && ' (já estava na biblioteca, com o corte e o volume de antes)'}
                    {problem && <p className="message is-warning">{problemText(slot_id, problem)}</p>}
                    {asset.credit && <Credit credit={asset.credit} />}
                  </li>
                )
              })}
            </ul>
          </section>
        )}

        <section>
          <h4>Continuam com o som do app</h4>
          <p>{synthetic.length === 0 ? 'Nenhum.' : `${synthetic.map(nameOf).join(', ')}.`}</p>
        </section>

        <div className="actions">
          <button type="button" className="is-primary" onClick={onClose}>Fechar</button>
        </div>
      </div>
    </Modal>
  )
}
