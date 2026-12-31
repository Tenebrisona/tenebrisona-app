import { create } from 'zustand'
import { boutLabel, boutOmen } from '../shared/game-labels'
import type { Investigator } from '../shared/types/investigation.types'
import type { PhoneAct, PhoneActMessage, PhoneSheet } from '../shared/types/whisper.types'
import { BOUT_KINDS } from '../shared/types/sanity.types'
import { rollD10 } from './bout-table'
import { countsTonight, thresholdFromSanity } from './group-sanity'
import { useInvestigatorsStore } from './investigators.store'
import { canGainSanity, maxSanity } from './sanity-rules'
import { canBeShaken, heartOf } from './vital-rules'
import { useWhisperStore } from './whisper.store'

/** What the page of the phone may do, besides being read. */
export interface PhonePowers {
  /** The players change their own investigators. */
  canEdit: boolean
  /** A session is on the screen, and hears them. */
  isListening: boolean
}

export function toPhoneSheet({ id, player_name, mind, status, vital, held_rounds, in_session }: Investigator, { canEdit, isListening }: PhonePowers): PhoneSheet {
  const { phase } = mind
  const isDead = status === 'dead'
  return {
    investigatorId: id,
    playerName: player_name,
    sanity: mind.sanity,
    maxSanity: maxSanity(mind.mythos),
    mythos: mind.mythos,
    threshold: thresholdFromSanity(mind.sanity),
    phase: phase.name,
    insanity: 'insanity' in phase ? phase.insanity.type : null,
    bout: phase.name === 'bout' ? { label: boutLabel(phase.bout.kind), line: boutOmen(phase.bout.kind), rounds: phase.bout.rounds, omen: BOUT_KINDS.indexOf(phase.bout.kind) + 1 } : null,
    isDead,
    vital: isDead || vital === 'well' ? null : { isDying: vital === 'dying', heldRounds: held_rounds, bpm: heartOf(held_rounds).bpm },
    canLose: !isDead && canBeShaken({ mind, vital }),
    canGain: !isDead && canGainSanity(mind),
    canEdit: canEdit && isListening && countsTonight({ status, in_session }),
    canWrite: isListening
  }
}

/** Something that a player did in their phone, for the Keeper to know. */
type News =
  | Exclude<PhoneAct, { kind: 'con_check' }>
  | { kind: 'con_check'; passed: true; heldRounds: number }
  | { kind: 'con_check'; passed: false }
  | { kind: 'death' }
export type PhoneNews = { id: string; investigatorId: number; name: string } & News

/** A letter and a death wait for the Keeper. The rest is also on the screen, and only says where it came from. */
export const isPassing = ({ kind }: News): boolean => kind !== 'letter' && kind !== 'death'

const MAX_NEWS = 20

/** The newest last, until the Keeper puts each one away. */
export const usePhoneNewsStore = create<{ news: readonly PhoneNews[]; dismiss: (id: string) => void }>((set) => ({
  news: [],
  dismiss: (id) => set(({ news }) => ({ news: news.filter((item) => item.id !== id) }))
}))

/** Takes what a player did to the stores that the buttons use. False when the rules or the Keeper do not allow it. */
export function applyPhoneAct({ investigatorId: id, actId, act }: PhoneActMessage, canEdit: boolean): boolean {
  const { investigators, dispatchSanity, dispatchVital } = useInvestigatorsStore.getState()
  const before = investigators.find((investigator) => investigator.id === id)
  if (!before || (act.kind !== 'letter' && !(canEdit && countsTonight(before)))) return false
  const tell = (news: News) =>
    usePhoneNewsStore.setState((state) => ({
      // The last change of each one is enough: the timeline has them all
      news: [...state.news.filter((old) => !isPassing(old) || news.kind === 'letter' || old.investigatorId !== id), { id: actId, investigatorId: id, name: before.character_name, ...news }].slice(-MAX_NEWS)
    }))
  if (act.kind === 'letter') {
    tell(act)
    return true
  }
  const after = () => useInvestigatorsStore.getState().investigators.find((investigator) => investigator.id === id) ?? before
  if (act.kind === 'con_check') {
    dispatchVital(id, { type: act.passed ? 'con_passed' : 'con_failed' })
    const now = after()
    if (now === before) return false
    if (now.status === 'dead') tell({ kind: 'death' })
    else tell(act.passed ? { kind: 'con_check', passed: true, heldRounds: now.held_rounds } : { kind: 'con_check', passed: false })
    return true
  }
  if (act.kind === 'sanity' && act.change < 0 && !canBeShaken(before)) return false
  dispatchSanity(id, act.kind === 'sanity'
    ? { type: act.change < 0 ? 'sanity_lost' : 'sanity_gained', amount: Math.abs(act.change) }
    : act.passed ? { type: 'int_check_passed', hours: rollD10() } : { type: 'int_check_failed' })
  const { mind, sanity } = after()
  if (mind === before.mind) return false
  // What really changed: nobody goes below 0, nor above their maximum
  if (act.kind === 'sanity') tell({ kind: 'sanity', change: sanity - before.sanity })
  else tell(act)
  return true
}

const failed = (error: unknown) => console.error('[Phones]', error)

/** While a session is on the screen, the phones show their investigators and may change them. After it, they only show. */
export function followPhones(onLetter: (investigator: { id: number; name: string }, text: string) => void): () => void {
  let isQueued = false
  let isListening = true
  const publish = () => {
    isQueued = false
    const powers = { canEdit: useWhisperStore.getState().canPlayersEdit, isListening }
    window.api.publishWhisperSheets(useInvestigatorsStore.getState().investigators.map((investigator) => toPhoneSheet(investigator, powers))).catch(failed)
  }
  const queue = () => {
    if (isQueued || !isListening) return
    isQueued = true
    queueMicrotask(publish)
  }
  const unsubscribe = [
    useInvestigatorsStore.subscribe((state, previous) => {
      if (state.investigators !== previous.investigators) queue()
    }),
    useWhisperStore.subscribe((state, previous) => {
      if (state.canPlayersEdit !== previous.canPlayersEdit) queue()
    }),
    window.api.onWhisperAct((message) => {
      const { investigatorId: id, actId, act } = message
      const isAccepted = applyPhoneAct(message, useWhisperStore.getState().canPlayersEdit)
      // The sheet goes before the answer, so that the page has the new number when it stops waiting
      if (isAccepted && act.kind !== 'letter') publish()
      window.api.answerWhisperAct(id, actId, isAccepted).catch(failed)
      if (!isAccepted || act.kind !== 'letter') return
      const name = useInvestigatorsStore.getState().investigators.find((investigator) => investigator.id === id)?.character_name ?? ''
      onLetter({ id, name }, act.text)
    })
  ]
  window.api.getSettings().then(({ whisperPlayersEdit }) => useWhisperStore.setState({ canPlayersEdit: whisperPlayersEdit }), failed)
  publish()
  return () => {
    unsubscribe.forEach((stop) => stop())
    isListening = false
    publish()
    usePhoneNewsStore.setState({ news: [] })
  }
}
