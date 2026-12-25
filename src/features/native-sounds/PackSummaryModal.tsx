import { useEffect, useRef } from 'react'
import type { FileProblem, ProblemKey } from '../../audio/NativeSounds'
import { slotOf } from '../../audio/native-sound-slots'
import { isNativeSoundId } from '../../shared/native-sounds'
import type { PackProblem } from '../../shared/native-sounds'
import { SHOCK_KINDS, SHOCK_SLOTS } from '../../shared/psychological'
import type { ShockKind } from '../../shared/psychological'
import { boutLabel } from '../../shared/game-labels'
import { BOUT_KINDS } from '../../shared/types/sanity.types'
import type { BoutKind } from '../../shared/types/sanity.types'
import type { PackImportResult } from '../../shared/types/ipc'
import { t, tn } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import Modal from '../../shared/ui/modal/modal'
import Credit from './Credit'
import { NATIVE_TAB_SLOTS, problemText, PSYCHOLOGICAL_TAB_SLOTS, tabOf } from './labels'

type PackSummaryModalProps = {
  result: PackImportResult
  /** Found when the files are read, a moment after the import. */
  problems: ReadonlyMap<ProblemKey, FileProblem>
  onClose: () => void
}

/** Each tab has its own slots, so a long list says where to look for each one. */
const TABS = [NATIVE_TAB_SLOTS, PSYCHOLOGICAL_TAB_SLOTS]

/** Of a slot, of a bout or of a shock. */
function nameOf(id: string): string {
  if (isNativeSoundId(id)) return slotOf(id).name
  if (BOUT_KINDS.includes(id as BoutKind)) return boutLabel(id as BoutKind)
  return SHOCK_KINDS.includes(id as ShockKind) ? slotOf(SHOCK_SLOTS[id as ShockKind]).name : id
}

/** The place of a refused item in the manifest, with its name. */
function placeOf({ list, index, slot_id }: PackProblem): string | null {
  if (index === null) return null
  const number = index + 1
  if (!list) return slot_id === null ? t('nativeSounds.item', { number }) : t('nativeSounds.itemNamed', { number, name: nameOf(slot_id) })
  const place = t(`nativeSounds.list.${list}`, { number })
  return slot_id === null ? place : `${place}, ${nameOf(slot_id)}`
}

export default function PackSummaryModal({ result: { pack_name, mapped, refused, synthetic, adjusted, bouts, stingers, voices }, problems, onClose }: PackSummaryModalProps) {
  useLocale()
  const summary = useRef<HTMLParagraphElement>(null)
  // The dialog opens on its only button, at the end of a long list. After its
  // layout effect: what was read first is the summary, with the title above it
  useEffect(() => {
    summary.current?.focus()
    const dialog = summary.current?.closest('dialog')
    if (dialog) dialog.scrollTop = 0
  }, [])

  const others = adjusted + bouts + stingers + voices
  const outcome = () => {
    if (mapped.length > 0) return tn('nativeSounds.entered', mapped.length)
    if (others > 0) return t('nativeSounds.settingsEntered')
    return t(pack_name === null || refused.length > 0 ? 'nativeSounds.noneEntered' : 'nativeSounds.nothingNew')
  }

  return (
    <Modal title={pack_name === null ? t('nativeSounds.packRefused') : t('nativeSounds.packTitle', { name: pack_name })} onClose={onClose}>
      <div className="native-summary">
        <p ref={summary} role="status" tabIndex={-1}>
          {outcome()}
          {refused.length > 0 && ` ${tn('nativeSounds.refusedCount', refused.length)}`}
        </p>

        {refused.length > 0 && (
          <section>
            <h4>{t('nativeSounds.refusedTitle')}</h4>
            <ul>
              {refused.map((problem, i) => (
                <li key={i}>
                  {problem.index !== null && <strong>{placeOf(problem)}: </strong>}
                  {problem.reason}
                </li>
              ))}
            </ul>
          </section>
        )}

        {others > 0 && (
          <section>
            <h4>{t('nativeSounds.alsoTitle')}</h4>
            <ul>
              {adjusted > 0 && <li>{tn('nativeSounds.adjusted', adjusted)}</li>}
              {bouts > 0 && <li>{tn('nativeSounds.boutsChanged', bouts)}</li>}
              {stingers > 0 && <li>{tn('nativeSounds.stingersAdded', stingers)}</li>}
              {voices > 0 && <li>{tn('nativeSounds.voicesAdded', voices)}</li>}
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
          <button type="button" data-ui-sound="small" className="is-primary" onClick={onClose}>{t('common.close')}</button>
        </div>
      </div>
    </Modal>
  )
}
