import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { PiBrainFill, PiCheckBold, PiDiceFiveFill } from 'react-icons/pi'
import { useInvestigatorsStore } from '../../state/investigators.store'
import {
  ANALYST_SKILL, DEFAULT_OPTIONS, INSTITUTION_ODDS, REWARD_BONUS, REWARD_COUNT, REWARD_SIDES, canPractice, closingEvents, isRolled, outcomeOf, rollMissing, rollsFor
} from '../../state/epilogue-rules'
import type { Dice, DiceRoll, Outcome, PracticeOptions } from '../../state/epilogue-rules'
import { hasSonicScar } from '../../state/sanity-rules'
import { describePhase } from '../../shared/game-labels'
import { readTimeline } from '../../shared/timeline'
import type { TimelineEvent } from '../../shared/timeline'
import { CHAPTER_NAME_MAX_LENGTH, PRACTICES } from '../../shared/types/epilogue.types'
import type { Practice } from '../../shared/types/epilogue.types'
import type { Investigator } from '../../shared/types/investigation.types'
import Modal from '../../shared/ui/modal/modal'
import { t, tn } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import { useSessionLogStore } from '../investigations/session-log.store'
import { recordOf } from './chapter'
import type { ChapterRecord } from './chapter'
import './epilogue.css'

/** EpilogueModal: the investigator development phase, what happens to the mind between two chapters. */
export default function EpilogueModal({ investigationId, onClose }: { investigationId: number; onClose: () => void }) {
  useLocale()
  const everyone = useInvestigatorsStore((s) => s.investigators)
  const dispatchSanity = useInvestigatorsStore((s) => s.dispatchSanity)
  const dispatchVital = useInvestigatorsStore((s) => s.dispatchVital)
  const addEntry = useSessionLogStore((s) => s.addEntry)
  const { events, hasFailed } = useChapterEvents(investigationId)
  // The dice of the reward are the same for the whole table
  const [options, setOptions] = useState(DEFAULT_OPTIONS)
  const [chosenId, setChosenId] = useState<number | null>(null)
  const [chapter, setChapter] = useState('')
  const [applied, setApplied] = useState('')
  const [isClosing, setIsClosing] = useState(false)
  const people = everyone.filter(({ status }) => status !== 'dead')
  const chosen = people.find(({ id }) => id === chosenId) ?? people.at(0)

  const apply = (investigator: Investigator, practice: Practice, outcome: Outcome) => {
    const { id, character_name: name } = investigator
    if (outcome.events.length > 0) dispatchSanity(id, outcome.events)
    const { from, to, isCured, hasLostConnection } = outcome
    addEntry(investigationId, 'epilogue_step', { investigatorId: id, name, practice, from, to, isCured, hasLostConnection })
    setApplied(t('epilogue.applied', { name, outcome: describeOutcome(investigator, practice, outcome) }))
  }

  const closeChapter = (e: FormEvent) => {
    e.preventDefault()
    for (const { id, mind } of people) {
      dispatchVital(id, { type: 'cleared' })
      dispatchSanity(id, closingEvents(mind))
    }
    addEntry(investigationId, 'chapter_closed', { name: chapter.trim() })
    onClose()
  }

  if (isClosing) {
    return (
      <Modal key="closing" title={t('epilogue.closeTitle')} onClose={() => setIsClosing(false)}>
        <form className="epilogue-closing" onSubmit={closeChapter}>
          <label className="field">
            {t('epilogue.chapterName')}
            <input type="text" value={chapter} maxLength={CHAPTER_NAME_MAX_LENGTH} placeholder={t('epilogue.chapterPlaceholder')} autoComplete="off" onChange={(e) => setChapter(e.target.value)} />
          </label>
          <p>{t('epilogue.closing')}</p>
          <div className="actions">
            <button type="button" data-ui-sound="small" onClick={() => setIsClosing(false)}>{t('epilogue.back')}</button>
            <button type="submit" data-ui-sound="small" className="is-primary">{t('epilogue.closeConfirm')}</button>
          </div>
        </form>
      </Modal>
    )
  }

  return (
    <Modal key="epilogue" title={t('epilogue.title')} className="epilogue" onClose={onClose}>
      {hasFailed && <p className="message is-error" role="alert">{t('epilogue.readFailed')}</p>}
      {people.length === 0 && (
        <div className="empty-state">
          <p>{t('epilogue.noSurvivors')}</p>
          <p className="hint">{t('epilogue.noSurvivorsHint')}</p>
        </div>
      )}
      {people.length > 0 && <ul className="epilogue-people" aria-label={t('epilogue.people')}>
        {people.map(({ id, character_name: name, sanity, mind }) => (
          <li key={id}>
            <button
              type="button"
              data-ui-sound="small"
              aria-pressed={id === chosen?.id}
              onClick={() => {
                setChosenId(id)
                setApplied('')
              }}
            >
              <span className="epilogue-name">{name}</span>{' '}
              <span className="numeric">{sanity}</span>
              {hasSonicScar(mind) && <Mark text={t('game.indefinite')}><PiBrainFill aria-hidden="true" /></Mark>}
              {events && recordOf(events, id).practices.length > 0 && <Mark text={t('epilogue.done')}><PiCheckBold aria-hidden="true" /></Mark>}
            </button>
          </li>
        ))}
      </ul>}
      {chosen && (
        <Life key={chosen.id} investigator={chosen} record={events && recordOf(events, chosen.id)} options={options} onOptions={setOptions} onApply={(...step) => apply(chosen, ...step)} />
      )}
      <p className="epilogue-applied" role="status">{applied && <><PiCheckBold aria-hidden="true" />{applied}</>}</p>
      <div className="actions">
        <button type="button" data-ui-sound="small" onClick={onClose}>{t('epilogue.later')}</button>
        <button type="button" data-ui-sound="small" className="is-primary" onClick={() => setIsClosing(true)}>{t('epilogue.close')}</button>
      </div>
    </Modal>
  )
}

/** A sign beside a name, with its words for the mouse and for a screen reader. */
function Mark({ text, children }: { text: string; children: ReactNode }) {
  return (
    <span className="epilogue-mark" title={text}>
      {children}
      <span className="visually-hidden"> {text}</span>
    </span>
  )
}

/** The timeline, with what is still waiting to be saved. Null while it is read. */
function useChapterEvents(investigationId: number) {
  const [events, setEvents] = useState<TimelineEvent[] | null>(null)
  const [hasFailed, setHasFailed] = useState(false)
  const pendingCount = useSessionLogStore((s) => s.pending.length)
  useEffect(() => {
    let isCurrent = true
    const load = async () => {
      // Saving empties the queue, which runs this effect again
      if (pendingCount > 0 && (await useSessionLogStore.getState().flush())) return
      const rows = await window.api.getSessionLog(investigationId)
      if (!isCurrent) return
      setEvents(readTimeline(rows))
      setHasFailed(false)
    }
    load().catch((cause: unknown) => {
      console.error('[Epilogue]', cause)
      if (isCurrent) setHasFailed(true)
    })
    return () => {
      isCurrent = false
    }
  }, [investigationId, pendingCount])
  return { events, hasFailed }
}

function describeRecord({ lost, gained, bouts, falls }: ChapterRecord, name: string): string {
  const facts = [
    lost > 0 && tn('epilogue.lost', lost),
    gained > 0 && tn('epilogue.gained', gained),
    bouts > 0 && tn('epilogue.bouts', bouts),
    falls > 0 && tn('epilogue.falls', falls)
  ].filter((fact) => fact !== false)
  return facts.length > 0 ? t('epilogue.chapterSoFar', { facts: facts.join(', ') }) : t('epilogue.quiet', { name })
}

function describeOutcome({ mind }: Investigator, practice: Practice, { from, to, isCured, hasLostConnection, isSetback }: Outcome): string {
  const isTreatment = practice === 'private_care' || practice === 'institution'
  return [
    to > from ? tn('epilogue.outcomeGain', to - from) : to < from ? tn('epilogue.outcomeLoss', from - to) : practice !== 'let_go' && t('epilogue.outcomeSame'),
    to === 0 && t('epilogue.outcomePermanent'),
    isCured ? t('epilogue.outcomeCured') : isTreatment && mind.phase.name !== 'permanent' && to > 0 && t('epilogue.outcomeStill'),
    isSetback && t('epilogue.outcomeSetback'),
    hasLostConnection && t('epilogue.outcomeConnection')
  ].filter((text) => text !== false).join(' ')
}

interface LifeProps {
  investigator: Investigator
  record: ChapterRecord | null
  options: PracticeOptions
  onOptions: (options: PracticeOptions) => void
  onApply: (practice: Practice, outcome: Outcome) => void
}

/** One investigator, and one practice at a time. Nothing counts before it is applied. */
function Life({ investigator, record, options, onOptions, onApply }: LifeProps) {
  useLocale()
  const { character_name: name, mind } = investigator
  const available = PRACTICES.filter((practice) => canPractice(practice, mind))
  const [picked, setPicked] = useState<Practice | null>(null)
  const [dice, setDice] = useState<Dice>({})
  const first = useRef<HTMLHeadingElement>(null)
  const practice = picked && available.includes(picked) ? picked : available.at(0)

  const pick = (next: Practice) => {
    setPicked(next)
    setDice({})
  }
  const change = (next: Partial<PracticeOptions>) => {
    onOptions({ ...options, ...next })
    setDice({})
  }

  const heading = (
    <div className="epilogue-heading">
      <h4 ref={first} tabIndex={-1}>{name}</h4>
      <p>{describePhase(mind.phase)}</p>
      {record && <p className="hint">{describeRecord(record, name)}</p>}
    </div>
  )
  if (!practice) {
    return (
      <section className="epilogue-life">
        {heading}
        <p className="epilogue-none">{t(mind.phase.name === 'permanent' ? 'epilogue.permanent' : 'epilogue.nothing', { name })}</p>
      </section>
    )
  }

  const rolls = rollsFor(practice, mind, options, dice)
  const outcome = outcomeOf(practice, mind, options, dice)
  const isFull = rolls.every((roll) => isRolled(roll, dice[roll.use]))

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!outcome) return
    onApply(practice, outcome)
    setDice({})
    // The button is off now, and would take the focus with it
    first.current?.focus({ preventScroll: true })
  }

  return (
    <section className="epilogue-life">
      {heading}
      <ul className="epilogue-practices" aria-label={t('epilogue.practices', { name })}>
        {available.map((candidate) => (
          <li key={candidate}>
            <button type="button" data-ui-sound="small" aria-pressed={candidate === practice} onClick={() => pick(candidate)}>
              {t(`epilogue.practice_${candidate}`)}
              {record?.practices.includes(candidate) && <span className="epilogue-done"><PiCheckBold aria-hidden="true" />{t('epilogue.done')}</span>}
            </button>
          </li>
        ))}
      </ul>
      <form className="epilogue-form" onSubmit={submit}>
        <p>{t(`epilogue.hint_${practice}`)}</p>
        <Choices practice={practice} options={options} onChange={change} />
        {rolls.length > 0 && (
          <div className="epilogue-dice" role="group" aria-label={t('epilogue.dice')}>
            <div className="epilogue-dice-heading">
              <p>{t('epilogue.diceHint')}</p>
              <button type="button" data-ui-sound="small" disabled={isFull} onClick={() => setDice(rollMissing(practice, mind, options, dice))}>
                <PiDiceFiveFill aria-hidden="true" />{t('epilogue.rollAll')}
              </button>
            </div>
            {rolls.map((roll) => (
              <Die key={roll.use} roll={roll} value={dice[roll.use]} onChange={(value) => setDice(cut(rolls, roll, dice, value))} />
            ))}
          </div>
        )}
        <div className="epilogue-outcome">
          <p className="epilogue-numbers numeric" aria-hidden="true">
            {outcome && <span>{mind.sanity}</span>}
            <span className={!outcome ? 'is-unknown' : outcome.to < outcome.from ? 'is-loss' : ''}>{outcome ? outcome.to : mind.sanity}</span>
          </p>
          <p aria-live="polite">{outcome ? describeOutcome(investigator, practice, outcome) : t('epilogue.waiting')}</p>
          <button type="submit" data-ui-sound="small" aria-label={t('epilogue.applyNamed', { name })} disabled={!outcome}>{t('epilogue.apply')}</button>
        </div>
      </form>
    </section>
  )
}

/** Another first roll asks for other rolls after it: what was there does not count anymore. */
function cut(rolls: DiceRoll[], changed: DiceRoll, dice: Dice, value: number | undefined): Dice {
  const kept = rolls.slice(0, rolls.indexOf(changed)).map(({ use }) => [use, dice[use]] as const)
  return Object.fromEntries(value === undefined ? kept : [...kept, [changed.use, value]])
}

function Choices({ practice, options, onChange }: { practice: Practice; options: PracticeOptions; onChange: (next: Partial<PracticeOptions>) => void }) {
  useLocale()
  const { reward } = options
  switch (practice) {
    case 'reward':
      return (
        <div className="epilogue-choices">
          <NumberField label={t('epilogue.rewardCount')} value={reward.count} {...REWARD_COUNT} onChange={(count) => onChange({ reward: { ...reward, count } })} />
          <label className="field">
            {t('epilogue.rewardSides')}
            <select value={reward.sides} onChange={(e) => onChange({ reward: { ...reward, sides: Number(e.target.value) } })}>
              {REWARD_SIDES.map((sides) => <option key={sides} value={sides}>D{sides}</option>)}
            </select>
          </label>
          <NumberField label={t('epilogue.rewardBonus')} value={reward.bonus} {...REWARD_BONUS} onChange={(bonus) => onChange({ reward: { ...reward, bonus } })} />
        </div>
      )
    case 'institution':
      return <div className="epilogue-choices"><NumberField label={t('epilogue.institutionOdds')} value={options.institutionOdds} {...INSTITUTION_ODDS} onChange={(institutionOdds) => onChange({ institutionOdds })} /></div>
    case 'psychotherapy':
      return <div className="epilogue-choices"><NumberField label={t('epilogue.analystSkill')} value={options.analystSkill} {...ANALYST_SKILL} onChange={(analystSkill) => onChange({ analystSkill })} /></div>
    case 'self_help':
      return (
        <div>
          <label className="epilogue-check">
            <input type="checkbox" checked={options.hasConnection} onChange={(e) => onChange({ hasConnection: e.target.checked })} />
            {t('epilogue.hasConnection')}
          </label>
          <p className="hint">{t('epilogue.connectionHint')}</p>
        </div>
      )
    default:
      return null
  }
}

interface NumberFieldProps {
  label: string
  value: number
  min: number
  max: number
  onChange: (value: number) => void
}

/** Keeps what is being typed, and tells only the values that count. */
function NumberField({ label, value, min, max, onChange }: NumberFieldProps) {
  const [draft, setDraft] = useState(String(value))
  return (
    <label className="field">
      {label}
      <input
        type="number"
        className="numeric"
        value={draft}
        min={min}
        max={max}
        onChange={(e) => {
          setDraft(e.target.value)
          const next = e.target.valueAsNumber
          if (Number.isInteger(next) && next >= min && next <= max) onChange(next)
        }}
        onBlur={() => setDraft(String(value))}
      />
    </label>
  )
}

function Die({ roll, value, onChange }: { roll: DiceRoll; value: number | undefined; onChange: (value: number | undefined) => void }) {
  const { use, count, sides, bonus, target } = roll
  const isWrong = value !== undefined && !isRolled(roll, value)
  const range = t('epilogue.range', { min: count, max: count * sides })
  return (
    <label className="field">
      <span>{t(`epilogue.die_${use}`, { target: target ?? '' })}</span>
      <span className="epilogue-die">
        <input
          type="number"
          className="numeric"
          value={value ?? ''}
          min={count}
          max={count * sides}
          title={range}
          aria-invalid={isWrong || undefined}
          onChange={(e) => onChange(Number.isNaN(e.target.valueAsNumber) ? undefined : e.target.valueAsNumber)}
        />
        <span className="numeric">{`${count}D${sides}${bonus > 0 ? ` + ${bonus}` : ''}`}</span>
      </span>
      {isWrong && <span className="epilogue-wrong" role="alert">{range}</span>}
    </label>
  )
}
