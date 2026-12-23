import { create } from 'zustand'
import { sanityReducer, statusOf } from './sanity-rules'
import { groupSanity } from './group-sanity'
import { createInvestigatorSaver } from './investigator-saver'
import type { Investigator } from '../shared/types/investigation.types'
import type { SanityThreshold } from '../shared/types/audio.types'
import type { GroupSanityMode, SanityEvent } from '../shared/types/sanity.types'

export interface InvestigatorEdit {
  player_name: string
  character_name: string
  isDead: boolean
  /** Corrections to apply to the mind, in order. They reach the dead too. */
  events: SanityEvent[]
}

interface InvestigatorsState {
  investigators: Investigator[]
  groupMode: GroupSanityMode
  /** Null when nobody counts. */
  groupSanity: number | null
  groupThreshold: SanityThreshold
  /** Set while a change is not in the database. */
  saveError: string | null

  /** Replaces the list with rows that came from the database. */
  setInvestigators: (list: Investigator[]) => void
  addInvestigator: (investigator: Investigator) => void
  removeInvestigator: (id: number) => void
  setGroupMode: (mode: GroupSanityMode) => void
  /** These two save the investigator right away. */
  editInvestigator: (id: number, edit: InvestigatorEdit) => void
  dispatchSanity: (id: number, event: SanityEvent) => void
}

const saver = createInvestigatorSaver({
  save: ({ id, player_name, character_name, status, mind }) =>
    window.api.updateInvestigator(id, { player_name, character_name, status, mind }),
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
  useInvestigatorsStore.getState().setInvestigators(await window.api.getInvestigators(investigationId))
  return true
}

function withGroup(investigators: Investigator[], mode: GroupSanityMode) {
  const minds = investigators.filter((i) => i.status !== 'dead').map((i) => i.mind)
  const group = groupSanity(minds, mode)
  return { investigators, groupMode: mode, groupSanity: group.sanity, groupThreshold: group.threshold }
}

export const useInvestigatorsStore = create<InvestigatorsState>((set, get) => {
  const replace = (next: Investigator) => {
    set((state) => withGroup(state.investigators.map((i) => (i.id === next.id ? next : i)), state.groupMode))
    saver.push(next)
  }

  return {
    investigators: [],
    groupMode: 'average',
    groupSanity: null,
    groupThreshold: 'normal',
    saveError: null,

    setInvestigators: (list) => set((state) => withGroup(list, state.groupMode)),

    addInvestigator: (investigator) =>
      set((state) => withGroup([...state.investigators, investigator], state.groupMode)),

    removeInvestigator: (id) => {
      saver.forget(id)
      set((state) => withGroup(state.investigators.filter((i) => i.id !== id), state.groupMode))
    },

    setGroupMode: (mode) => set((state) => withGroup(state.investigators, mode)),

    editInvestigator: (id, { player_name, character_name, isDead, events }) => {
      const current = get().investigators.find((i) => i.id === id)
      if (!current) return
      const mind = events.reduce(sanityReducer, current.mind)
      // A single change: nobody hears or records a step in between
      replace({ ...current, player_name, character_name, mind, sanity: mind.sanity, status: statusOf(mind, isDead) })
    },

    dispatchSanity: (id, event) => {
      const current = get().investigators.find((i) => i.id === id)
      if (!current || current.status === 'dead') return
      const mind = sanityReducer(current.mind, event)
      // `mind` is the source of truth; `sanity` and `status` mirror it
      if (mind !== current.mind) replace({ ...current, mind, sanity: mind.sanity, status: statusOf(mind, false) })
    }
  }
})
