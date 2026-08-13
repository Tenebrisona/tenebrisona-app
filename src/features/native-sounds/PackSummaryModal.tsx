import { useEffect, useRef } from 'react'
import type { FileProblem } from '../../audio/NativeSounds'
import { slotOf } from '../../audio/native-sound-slots'
import { isNativeSoundId } from '../../shared/native-sounds'
import type { NativeSoundId } from '../../shared/native-sounds'
import type { PackImportResult } from '../../shared/types/ipc'
import { t, tn } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import Modal from '../../shared/ui/modal/modal'
import Credit from './Credit'
import { NATIVE_TAB_SLOTS, problemText, PSYCHOLOGICAL_TAB_SLOTS, tabOf } from './labels'

type PackSummaryModalProps = {
  result: PackImportResult
  /** Found when the files are read, a moment after the import. */
  problems: ReadonlyMap<NativeSoundId, FileProblem>
  onClose: () => void
}

/** Each tab has its own slots, so a long list says where to look for each one. */
const TABS = [NATIVE_TAB_SLOTS, PSYCHOLOGICAL_TAB_SLOTS]

const nameOf = (id: string) => (isNativeSoundId(id) ? slotOf(id).name : id)

export default function PackSummaryModal({ result: { pack_name, mapped, refused, synthetic }, problems, onClose }: PackSummaryModalProps) {
  useLocale()
  const summary = useRef<HTMLParagraphElement>(null)
  // The dialog opens on its only button, at the end of a long list. After its
  // layout effect: what was read first is the summary, with the title above it
  useEffect(() => {
    summary.current?.focus()
    const dialog = summary.current?.closest('dialog')
    if (dialog) dialog.scrollTop = 0
  }, [])

  return (
    <Modal title={pack_name === null ? t('nativeSounds.packRefused') : t('nativeSounds.packTitle', { name: pack_name })} onClose={onClose}>
      <div className="native-summary">
        <p ref={summary} role="status" tabIndex={-1}>
          {mapped.length === 0 ? t('nativeSounds.noneEntered') : tn('nativeSounds.entered', mapped.length)}
          {refused.length > 0 && ` ${tn('nativeSounds.refusedCount', refused.length)}`}
        </p>

        {refused.length > 0 && (
          <section>
            <h4>{t('nativeSounds.refusedTitle')}</h4>
            <ul>
              {refused.map(({ index, slot_id, reason }, i) => (
                <li key={i}>
                  {index !== null && <strong>{slot_id === null ? t('nativeSounds.item', { number: index + 1 }) : t('nativeSounds.itemNamed', { number: index + 1, name: nameOf(slot_id) })}: </strong>}
                  {reason}
                </li>
              ))}
            </ul>
          </section>
        )}

        {mapped.length > 0 && (
          <section>
            <h4>{t('nativeSounds.enteredTitle')}</h4>
            <ul>
              {mapped.map(({ slot_id, asset, isNew }) => {
                const problem = problems.get(slot_id)
                return (
                  <li key={slot_id}>
                    <strong>{nameOf(slot_id)}</strong>: {asset.title} <span className="badge">{tabOf(slot_id)}</span>
                    {!isNew && ` ${t('nativeSounds.alreadyThere')}`}
                    {problem && <p className="message is-warning">{problemText(slot_id, problem)}</p>}
                    {asset.credit && <Credit credit={asset.credit} />}
                  </li>
                )
              })}
            </ul>
          </section>
        )}

        <section>
          <h4>{t('nativeSounds.syntheticTitle')}</h4>
          {synthetic.length === 0 && <p>{t('nativeSounds.none')}</p>}
          {TABS.map((slots) => slots.filter((id) => synthetic.includes(id))).map((slots) => slots.length > 0 && (
            <p key={slots[0]}><strong>{tabOf(slots[0])}</strong>: {slots.map(nameOf).join(', ')}.</p>
          ))}
        </section>

        <div className="actions">
          <button type="button" className="is-primary" onClick={onClose}>{t('common.close')}</button>
        </div>
      </div>
    </Modal>
  )
}
