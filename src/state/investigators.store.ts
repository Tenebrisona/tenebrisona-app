import { create } from 'zustand'
import { createMind, sanityReducer } from './sanity-rules'
import { groupSanity } from './group-sanity'
import type { Investigator } from '../shared/types/investigation.types'
import type { SanityThreshold } from '../shared/types/audio.types'
import type { GroupSanityMode, Mind, SanityEvent } from '../shared/types/sanity.types'

export interface SessionInvestigator extends Investigator {
  mind: Mind
}

interface InvestigatorsState {
  investigators: SessionInvestigator[]
  groupMode: GroupSanityMode
  /** Null when nobody counts. */
  groupSanity: number | null
  groupThreshold: SanityThreshold

  setInvestigators: (list: Investigator[]) => void
  upsertInvestigator: (investigator: Investigator) => void
  removeInvestigator: (id: number) => void
  setGroupMode: (mode: GroupSanityMode) => void
  dispatchSanity: (id: number, event: SanityEvent) => void
}

/** `mind` is the source of truth; the row's `sanity` and `status` mirror it. Only 'dead' comes from the row. */
function withMind(row: Investigator, mind: Mind): SessionInvestigator {
  const insane = 'insanity' in mind.phase || mind.phase.name === 'permanent'
  const status = row.status === 'dead' ? 'dead' : insane ? 'insane' : 'alive'
  return { ...row, mind, sanity: mind.sanity, status }
}

function load(row: Investigator): SessionInvestigator {
  const mind = createMind(row.sanity)
  // The database does not say which kind of insanity; a temporary one only lasts hours.
  if (row.status === 'insane' && mind.phase.name === 'sane') {
    return withMind(row, { ...mind, phase: { name: 'latent', insanity: { type: 'indefinite' } } })
  }
  return withMind(row, mind)
}

function withGroup(investigators: SessionInvestigator[], mode: GroupSanityMode) {
  const minds = investigators.filter((i) => i.status !== 'dead').map((i) => i.mind)
  const group = groupSanity(minds, mode)
  return { investigators, groupMode: mode, groupSanity: group.sanity, groupThreshold: group.threshold }
}

export const useInvestigatorsStore = create<InvestigatorsState>((set) => ({
  investigators: [],
  groupMode: 'average',
  groupSanity: null,
  groupThreshold: 'normal',

  setInvestigators: (list) => set((state) => withGroup(list.map(load), state.groupMode)),

  upsertInvestigator: (investigator) =>
    set((state) => {
      const current = state.investigators.find((i) => i.id === investigator.id)
      if (!current) return withGroup([...state.investigators, load(investigator)], state.groupMode)

      const mind =
        investigator.sanity === current.mind.sanity
          ? current.mind
          : sanityReducer(current.mind, { type: 'sanity_corrected', sanity: investigator.sanity })
      const next = withMind(investigator, mind)
      return withGroup(
        state.investigators.map((i) => (i.id === next.id ? next : i)),
        state.groupMode
      )
    }),

  removeInvestigator: (id) =>
    set((state) => withGroup(state.investigators.filter((i) => i.id !== id), state.groupMode)),

  setGroupMode: (mode) => set((state) => withGroup(state.investigators, mode)),

  dispatchSanity: (id, event) =>
    set((state) => {
      const current = state.investigators.find((i) => i.id === id)
      if (!current || current.status === 'dead') return state

      const mind = sanityReducer(current.mind, event)
      if (mind === current.mind) return state

      return withGroup(
        state.investigators.map((i) => (i.id === id ? withMind(i, mind) : i)),
        state.groupMode
      )
    })
}))
