import { create } from 'zustand'
import { sanityReducer, statusOf } from './sanity-rules'
import { countsTonight, groupSanity, isInPlay } from './group-sanity'
import { createInvestigatorSaver } from './investigator-saver'
import { vitalReducer } from './vital-rules'
import { forgetLosses, mindWithoutLoss, trackEvent } from './loss-history'
import type { SanityLoss } from './loss-history'
import { DEFAULT_SETTINGS } from '../shared/types/settings.types'
import type { Investigator } from '../shared/types/investigation.types'
import type { SanityThreshold } from '../shared/types/audio.types'
import type { VitalEvent } from '../shared/types/vital.types'
import type { GroupSanityMode, Mind, SanityEvent } from '../shared/types/sanity.types'

export interface InvestigatorEdit {
  player_name: string
  character_name: string
  isDead: boolean
  /** Corrections to apply to the mind, in order. They reach the dead too. */
  events: SanityEvent[]
}

export interface UndoneLoss {
  loss: SanityLoss
  /** Sanity right before and right after the correction. */
  from: number
  to: number
}

interface InvestigatorsState {
  investigators: Investigator[]
  groupMode: GroupSanityMode
  /** False until it is read or chosen. */
  isGroupModeKnown: boolean
  /** Null when nobody counts. */
  groupSanity: number | null
  groupThreshold: SanityThreshold
  /** Who takes the next loss, by investigation. Read it with `chosenInvestigator`. */
  chosenIds: Readonly<Record<number, number>>
  /** Set while a change is not in the database. Called when shown, in the language of then. */
  saveError: (() => string) | null
  /** What can be undone since the investigation was opened, oldest first. */
  losses: readonly SanityLoss[]
  lastUndone: UndoneLoss | null

  /** Replaces the list with rows that came from the database. */
  setInvestigators: (list: Investigator[]) => void
  addInvestigator: (investigator: Investigator) => void
  removeInvestigator: (id: number) => void
  setGroupMode: (mode: GroupSanityMode) => void
  chooseInvestigator: (id: number) => void
  /** These save the investigator right away. */
  editInvestigator: (id: number, edit: InvestigatorEdit) => void
  /** Whoever is away leaves Ao Vivo and the Sanity of the group, and comes back as they were. */
  setInSession: (id: number, isPresent: boolean) => void
  /** Several events are a single change: nobody hears what is in between. */
  dispatchSanity: (id: number, event: SanityEvent | readonly SanityEvent[]) => void
  /** Who fails the roll while dying is dead, and dying again if the Keeper brings them back. */
  dispatchVital: (id: number, event: VitalEvent) => void
  /** The mind stays as it was, for when they come back. */
  setDead: (id: number, isDead: boolean) => void
  /** Pairs with an actor of the virtual tabletop. Whoever had it before loses it. */
  linkExternal: (id: number, externalId: string) => void
  /** Gives back the newest loss of the group, with the insanity that it caused. */
  undoLastLoss: () => void
}

const saver = createInvestigatorSaver({
  save: ({ id, player_name, character_name, status, mind, in_session, external_id, vital, held_rounds }) =>
    window.api.updateInvestigator(id, { player_name, character_name, status, mind, in_session, external_id, vital, held_rounds }),
  onError: (saveError) => {
    if (useInvestigatorsStore.getState().saveError !== saveError) useInvestigatorsStore.setState({ saveError })
  }
})

/** Waits for pending changes. Resolves to false if some could not be saved. */
export const flushInvestigators = saver.flush

/**
 * Reads the group of an investigation. Resolves to false, and reads nothing, while
 * a change is not saved: the database would bring the old value back.
 */
export async function openInvestigators(investigationId: number): Promise<boolean> {
  if (!(await flushInvestigators())) return false
  const [investigators] = await Promise.all([window.api.getInvestigators(investigationId), loadGroupMode()])
  useInvestigatorsStore.getState().setInvestigators(investigators)
  return true
}

/** Only once: a mode that could not be saved is still the one in use. */
async function loadGroupMode(): Promise<void> {
  if (useInvestigatorsStore.getState().isGroupModeKnown) return
  try {
    useInvestigatorsStore.getState().setGroupMode((await window.api.getSettings()).groupSanityMode)
  } catch (error) {
    console.error('Could not load what the sound follows', error)
  }
}

/** It is heard at once, and stays in use even if it cannot be saved. */
export async function saveGroupMode(mode: GroupSanityMode): Promise<void> {
  useInvestigatorsStore.getState().setGroupMode(mode)
  await window.api.updateSettings({ groupSanityMode: mode })
}

/**
 * Whoever was chosen stays, even out of play: the next click must not take Sanity
 * from somebody else. Before any choice, or if they are away today, it is the first one in play.
 */
export function chosenInvestigator(
  { investigators, chosenIds }: Pick<InvestigatorsState, 'investigators' | 'chosenIds'>
): Investigator | undefined {
  return investigators.find((i) => i.id === chosenIds[i.investigation_id] && i.in_session !== 0) ?? investigators.find(isInPlay)
}

function withGroup(investigators: Investigator[], mode: GroupSanityMode) {
  const minds = investigators.filter(countsTonight).map((i) => i.mind)
  const group = groupSanity(minds, mode)
  return { investigators, groupMode: mode, groupSanity: group.sanity, groupThreshold: group.threshold }
}

export const useInvestigatorsStore = create<InvestigatorsState>((set, get) => {
  /** A single change: nobody hears or records a step in between. */
  const replace = (next: Investigator, history: Partial<Pick<InvestigatorsState, 'losses' | 'lastUndone'>>) => {
    set((state) => ({
      ...withGroup(state.investigators.map((i) => (i.id === next.id ? next : i)), state.groupMode),
      ...history
    }))
    saver.push(next)
  }

  /** `mind` is the source of truth; `sanity` and `status` mirror it. */
  const withMind = (investigator: Investigator, mind: Mind, isDead: boolean): Investigator =>
    ({ ...investigator, mind, sanity: mind.sanity, status: statusOf(mind, isDead) })

  const applyEvents = ({ id, mind: before }: Investigator, events: readonly SanityEvent[]) => {
    const at = new Date().toISOString()
    return events.reduce(({ mind, losses }, event) => {
      const after = sanityReducer(mind, event)
      return { mind: after, losses: trackEvent(losses, { investigatorId: id, before: mind, after, event, at }) }
    }, { mind: before, losses: get().losses })
  }

  return {
    investigators: [],
    groupMode: DEFAULT_SETTINGS.groupSanityMode,
    isGroupModeKnown: false,
    groupSanity: null,
    groupThreshold: 'normal',
    chosenIds: {},
    saveError: null,
    losses: [],
    lastUndone: null,

    setInvestigators: (list) => set((state) => ({ ...withGroup(list, state.groupMode), losses: [], lastUndone: null })),

    addInvestigator: (investigator) =>
      set((state) => withGroup([...state.investigators, investigator], state.groupMode)),

    removeInvestigator: (id) => {
      saver.forget(id)
      set((state) => ({
        ...withGroup(state.investigators.filter((i) => i.id !== id), state.groupMode),
        losses: forgetLosses(state.losses, id)
      }))
    },

    setGroupMode: (mode) => set((state) => ({ ...withGroup(state.investigators, mode), isGroupModeKnown: true })),

    chooseInvestigator: (id) => {
      const investigator = get().investigators.find((i) => i.id === id)
      if (!investigator) return
      set(({ chosenIds }) => ({ chosenIds: { ...chosenIds, [investigator.investigation_id]: id } }))
    },

    editInvestigator: (id, { player_name, character_name, isDead, events }) => {
      const current = get().investigators.find((i) => i.id === id)
      if (!current) return
      const { mind, losses } = applyEvents(current, events)
      replace(withMind({ ...current, player_name, character_name }, mind, isDead), { losses })
    },

    setInSession: (id, isPresent) => {
      const current = get().investigators.find((i) => i.id === id)
      if (current) replace({ ...current, in_session: isPresent ? 1 : 0 }, {})
    },

    dispatchSanity: (id, event) => {
      const current = get().investigators.find((i) => i.id === id)
      if (!current || current.status === 'dead') return
      const { mind, losses } = applyEvents(current, 'type' in event ? [event] : event)
      if (mind !== current.mind) replace(withMind(current, mind, false), { losses })
    },

    dispatchVital: (id, event) => {
      const current = get().investigators.find((i) => i.id === id)
      if (!current || current.status === 'dead') return
      const now = { vital: current.vital, held_rounds: current.held_rounds }
      const next = vitalReducer(now, event)
      if (next === null) replace(withMind(current, current.mind, true), {})
      else if (next !== now) replace({ ...current, ...next }, {})
    },

    setDead: (id, isDead) => {
      const current = get().investigators.find((i) => i.id === id)
      if (current && (current.status === 'dead') !== isDead) replace(withMind(current, current.mind, isDead), {})
    },

    linkExternal: (id, externalId) => {
      const { investigators } = get()
      if (!investigators.some((i) => i.id === id)) return
      for (const other of investigators) {
        const external_id = other.id === id ? externalId : other.external_id === externalId ? null : other.external_id
        if (external_id !== other.external_id) replace({ ...other, external_id }, {})
      }
    },

    undoLastLoss: () => {
      const { losses, investigators } = get()
      const loss = losses.at(-1)
      const current = investigators.find((i) => i.id === loss?.investigatorId)
      if (!loss || !current) return
      const mind = mindWithoutLoss(loss)
      // Only the Keeper brings back the dead
      replace(withMind(current, mind, current.status === 'dead'), {
        losses: losses.slice(0, -1),
        lastUndone: { loss, from: current.sanity, to: mind.sanity }
      })
    }
  }
})
