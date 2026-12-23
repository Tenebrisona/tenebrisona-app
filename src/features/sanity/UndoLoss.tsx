import { PiArrowCounterClockwiseBold } from 'react-icons/pi'
import { useInvestigatorsStore } from '../../state/investigators.store'
import type { SessionMode } from '../../state/audio.store'
import type { SanityLoss } from '../../state/loss-history'
import { useHotkeys } from '../../shared/ui/use-hotkeys'
import { t, tn } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import './undo-loss.css'

const points = ({ from, to }: SanityLoss) => tn('sanity.points', from - to)

/**
 * UndoLoss — takes back the newest loss of the group, whoever is chosen, with
 * the insanity that it caused. It says whose loss it is, and keeps its place
 * and the focus when there is nothing left to undo.
 */
export default function UndoLoss({ mode }: { mode: SessionMode }) {
  useLocale()
  const loss = useInvestigatorsStore((s) => s.losses.at(-1))
  const lastUndone = useInvestigatorsStore((s) => s.lastUndone)
  const investigators = useInvestigatorsStore((s) => s.investigators)
  const undo = useInvestigatorsStore((s) => s.undoLastLoss)
  // Not a single key, so the choice about those does not apply
  useHotkeys({ 'ctrl+z': undo }, 'on')

  const nameOf = (id?: number) => investigators.find((i) => i.id === id)?.character_name
  const name = nameOf(loss?.investigatorId)
  const undoneName = nameOf(lastUndone?.loss.investigatorId)
  const what = loss ? t('sanity.lossOf', { points: points(loss), name: String(name) }) : t('sanity.nothingToUndo')
  const label = t('sanity.undoLabel', { what })

  return (
    <div className={`undo-loss is-${mode}`}>
      <button
        type="button"
        aria-label={label}
        aria-disabled={!loss}
        aria-keyshortcuts="Control+Z"
        title={`${label} (Ctrl+Z)`}
        // Each click undoes another loss: a double click would take one more than was seen
        onClick={(e) => {
          if (e.detail <= 1) undo()
        }}
      >
        <PiArrowCounterClockwiseBold aria-hidden="true" />
        {/* In Ao Vivo it shares a row with other buttons */}
        {mode === 'live' ? (
          <>
            <span className="numeric"><span className="undo-word">{t('sanity.undoWord')}</span>{loss && loss.from - loss.to}</span>
            {name && <small>{name}</small>}
          </>
        ) : (
          <span>{t('sanity.undoLast')} <small className="numeric">{what}</small></span>
        )}
      </button>
      <p className="visually-hidden" role="status">
        {undoneName && lastUndone && t('sanity.undone', { points: points(lastUndone.loss), name: undoneName, sanity: lastUndone.to })}
      </p>
    </div>
  )
}
