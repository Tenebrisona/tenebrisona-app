import { useRef, useState } from 'react'
import { PiBookOpenTextFill, PiHeartbeatFill, PiPlusBold, PiUserMinusFill, PiUsersThreeFill, PiWarningFill } from 'react-icons/pi'
import { saveGroupMode, useInvestigatorsStore } from '../../state/investigators.store'
import { useVttStore } from '../../state/vtt.store'
import { strangersOf } from '../../state/vtt-rules'
import { countsTonight } from '../../state/group-sanity'
import { canGainSanity, maxSanity, needsDecision } from '../../state/sanity-rules'
import { canBeShaken } from '../../state/vital-rules'
import { describePhase } from '../../shared/game-labels'
import type { Investigator } from '../../shared/types/investigation.types'
import type { InvestigatorData } from '../../shared/types/ipc'
import type { GroupSanityMode } from '../../shared/types/sanity.types'
import type { SanityEvent } from '../../shared/types/sanity.types'
import Modal from '../../shared/ui/modal/modal'
import BoutControls from '../madness'
import UndoLoss from '../sanity/UndoLoss'
import SeatRow from '../whispers/SeatRow'
import { VitalRolls, VitalToggle } from '../vital'
import WhisperRoom from '../whispers/WhisperRoom'
import EpilogueModal from '../epilogue'
import DeleteInvestigatorModal from './DeleteInvestigatorModal'
import ImportPartyModal from './ImportPartyModal'
import InvestigatorFormModal from './InvestigatorFormModal'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import './investigators.css'

type OpenModal = { kind: 'create' | 'end-day' | 'import' | 'epilogue' } | { kind: 'edit' | 'delete'; investigator: Investigator }

/** InvestigatorsPanel — as fichas do grupo, no modo Preparo. */
export default function InvestigatorsPanel({ investigationId }: { investigationId: number }) {
  useLocale()
  const { investigators, groupMode, addInvestigator, removeInvestigator, editInvestigator, dispatchSanity } =
    useInvestigatorsStore()
  const party = useVttStore((state) => state.party)
  const strangers = strangersOf(party, investigators)
  const [isModeSaved, setIsModeSaved] = useState(true)
  const [modal, setModal] = useState<OpenModal | null>(null)
  const addButton = useRef<HTMLButtonElement>(null)
  const close = () => setModal(null)
  const addInvestigatorButton = (
    <button ref={addButton} type="button" className="is-primary" data-ui-sound="small" onClick={() => setModal({ kind: 'create' })}>
      <PiPlusBold aria-hidden="true" />{t('investigations.newInvestigator')}
    </button>
  )

  const importButton = strangers.length > 0 && (
    <button type="button" data-ui-sound="small" onClick={() => setModal({ kind: 'import' })}>
      <PiUsersThreeFill aria-hidden="true" />{t('investigations.importParty', { count: strangers.length })}
    </button>
  )

  const changeMode = (mode: GroupSanityMode) => {
    saveGroupMode(mode).then(
      () => setIsModeSaved(true),
      (cause: unknown) => {
        console.error('[InvestigatorsPanel]', cause)
        setIsModeSaved(false)
      }
    )
  }

  const create = async (data: InvestigatorData) =>
    addInvestigator(await window.api.createInvestigator({ investigation_id: investigationId, ...data }))

  const remove = async (id: number) => {
    await window.api.deleteInvestigator(id)
    removeInvestigator(id)
  }

  return (
    <div className="investigators">
      {investigators.length > 0 && (
        <div className="investigators-bar">
          {addInvestigatorButton}
          {importButton}
          <label>
            {t('investigations.soundFollows')}{' '}
            <select value={groupMode} onChange={(e) => changeMode(e.target.value as GroupSanityMode)}>
              <option value="average">{t('investigations.followAverage')}</option>
              <option value="worst">{t('investigations.followWorst')}</option>
            </select>
          </label>
          <UndoLoss mode="prep" />
          <button type="button" className="end-day" onClick={() => setModal({ kind: 'end-day' })}>{t('investigations.endDay')}</button>
          <button type="button" data-ui-sound="small" onClick={() => setModal({ kind: 'epilogue' })}><PiBookOpenTextFill aria-hidden="true" />{t('epilogue.title')}</button>
          <WhisperRoom investigationId={investigationId} />
        </div>
      )}

      {!isModeSaved && (
        <p className="message is-error" role="alert">{t('investigations.modeNotSaved')}</p>
      )}

      {investigators.length === 0 ? (
        <div className="empty-state">
          <p>{t('investigations.groupEmpty')}</p>
          {addInvestigatorButton}
          {importButton}
        </div>
      ) : (
        <ul className="sheets">
          {investigators.map((investigator) => (
            <InvestigatorSheet
              key={investigator.id}
              investigator={investigator}
              onEdit={() => setModal({ kind: 'edit', investigator })}
              onDelete={() => setModal({ kind: 'delete', investigator })}
            />
          ))}
        </ul>
      )}

      {modal?.kind === 'create' && <InvestigatorFormModal onCreate={create} onClose={close} />}
      {modal?.kind === 'import' && <ImportPartyModal strangers={strangers} onCreate={create} onClose={close} />}
      {modal?.kind === 'epilogue' && <EpilogueModal investigationId={investigationId} onClose={close} />}
      {modal?.kind === 'end-day' && (
        <Modal title={t('investigations.endDayTitle')} onClose={close}>
          <p>{t('investigations.endDayText')}</p>
          <p>{t('investigations.endDayNoUndo')}</p>
          <div className="actions">
            <button type="button" data-ui-sound="small" onClick={close}>{t('common.cancel')}</button>
            <button
              type="button"
              data-ui-sound="small"
              className="is-primary"
              onClick={() => {
                investigators.filter(countsTonight).forEach(({ id }) => dispatchSanity(id, { type: 'day_ended' }))
                close()
              }}
            >
              {t('investigations.endDayConfirm')}
            </button>
          </div>
        </Modal>
      )}
      {modal?.kind === 'edit' && (
        <InvestigatorFormModal
          investigator={modal.investigator}
          onEdit={(edit) => editInvestigator(modal.investigator.id, edit)}
          onClose={close}
        />
      )}
      {modal?.kind === 'delete' && (
        <DeleteInvestigatorModal
          investigator={modal.investigator}
          onConfirm={() => remove(modal.investigator.id)}
          onDeleted={() => addButton.current?.focus()}
          onClose={close}
        />
      )}
    </div>
  )
}

type InvestigatorSheetProps = {
  investigator: Investigator
  onEdit: () => void
  onDelete: () => void
}

function InvestigatorSheet({ investigator, onEdit, onDelete }: InvestigatorSheetProps) {
  useLocale()
  const dispatch = useInvestigatorsStore((s) => s.dispatchSanity)
  const setInSession = useInvestigatorsStore((s) => s.setInSession)
  const { id, character_name: name, player_name: player, sanity, status, mind } = investigator
  const sheet = useRef<HTMLLIElement>(null)
  const isDead = status === 'dead'
  const isAway = investigator.in_session === 0
  const isUrgent = !isDead && !isAway && (needsDecision(mind) || investigator.vital === 'dying')
  const max = maxSanity(mind.mythos)

  const change = (event: SanityEvent) => {
    dispatch(id, event)
    // The button may be off now, and would take the focus with it
    setTimeout(() => {
      if (document.activeElement === document.body) sheet.current?.querySelector<HTMLElement>('.bout-controls')?.focus()
    })
  }

  return (
    <li ref={sheet} className={`sheet ${isDead ? 'is-dead' : ''} ${isAway ? 'is-away' : ''}`}>
      <div className="sheet-heading">
        <div>
          <h3>{name}</h3>
          <div className="sheet-player">
            <p title={player}>{t('investigations.playerOf', { name: player })}</p>
            <label className="sheet-present">
              <input type="checkbox" checked={!isAway} aria-label={t('investigations.presentNamed', { name })} onChange={(e) => setInSession(id, e.target.checked)} />
              {t('investigations.present')}
            </label>
          </div>
        </div>
        <p className="sheet-sanity numeric">
          <strong>{sanity}</strong> {t('investigations.sanityMax', { max })}
        </p>
      </div>
      <meter min={0} max={99} value={sanity} aria-label={t('investigations.sanityOf', { name })} />
      <dl className="sheet-facts numeric">
        <div><dt>{t('investigations.mythosSkill')}</dt><dd>{mind.mythos}</dd></div>
        <div><dt>{t('investigations.dayStart')}</dt><dd>{mind.dayStart}</dd></div>
        <div><dt>{t('investigations.dayLoss')}</dt><dd>{mind.dayLoss}</dd></div>
      </dl>
      <div className="sheet-buttons">
        <button type="button" aria-label={t('investigations.loses', { name, amount: 1 })} disabled={isDead || !canBeShaken(investigator)} onClick={() => change({ type: 'sanity_lost', amount: 1 })}>−1</button>
        <button type="button" aria-label={t('investigations.loses', { name, amount: 5 })} disabled={isDead || !canBeShaken(investigator)} onClick={() => change({ type: 'sanity_lost', amount: 5 })}>−5</button>
        <button type="button" aria-label={t('investigations.gains', { name, amount: 1 })} disabled={isDead || !canGainSanity(mind)} onClick={() => change({ type: 'sanity_gained', amount: 1 })}>+1</button>
        <VitalToggle investigator={investigator} isOff={isDead} />
        <button type="button" className="sheet-edit" aria-label={t('investigations.editNamed', { name })} onClick={onEdit}>{t('investigations.edit')}</button>
        <button type="button" className="is-quiet is-danger" aria-label={t('investigations.deleteNamed', { name })} onClick={onDelete}>{t('investigations.delete')}</button>
      </div>
      <div className={`sheet-mind ${isUrgent ? 'is-urgent' : ''}`}>
        <p>
          {isUrgent && <PiWarningFill aria-hidden="true" />}
          {isAway && <span className="badge"><PiUserMinusFill aria-hidden="true" />{t('investigations.awayToday')}</span>}
          {isDead ? t('game.dead') : describePhase(mind.phase)}
          {!isDead && investigator.vital !== 'well' && <span className="badge"><PiHeartbeatFill aria-hidden="true" />{t(investigator.vital === 'dying' ? 'vital.dying' : 'vital.stable')}</span>}
        </p>
        {!isDead && <VitalRolls investigator={investigator} />}
        <BoutControls investigator={investigator} mode="prep" />
      </div>
      <SeatRow investigator={investigator} />
    </li>
  )
}
