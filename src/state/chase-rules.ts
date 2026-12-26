import type { MythosLevel } from '../shared/types/audio.types'
import type { ChaseDistance, ChaseOutcome, ChaseRole, ChaseStyle } from '../shared/types/chase.types'

/** What was heard before the chase, to go back to when they escape. */
export interface ChaseMemory {
  level: MythosLevel
  /** The continuous scene, to tell whether the Keeper went to another one meanwhile. */
  sceneId: number | null
  /** The only thing that a chase takes the place of. The ambiences go on through it. */
  playlist: { id: number; itemId: number; gain: number } | null
  music: readonly { id: number; gain: number }[]
  /** The music of the scenes was in layers, which only their player can start again in step. */
  hasStems: boolean
}

export type ChaseHappening = 'obstacle_failed' | 'obstacle_cleared' | 'escaped' | 'caught'

export interface ChaseState {
  isActive: boolean
  role: ChaseRole
  style: ChaseStyle
  distance: ChaseDistance
  /** 0 while there is no chase. */
  round: number
  lastEvent: ChaseHappening | null
  /** Grows with each `lastEvent`, so that two stumbles in a row are two. */
  happenings: number
  memory: ChaseMemory | null
  /** What happens to the distance at a barrier or a hazard, unless the event says it. */
  obstaclesMove: boolean
}

export type ChaseEvent =
  /** What is left out stays as it was chosen. */
  | { type: 'chase_started'; role?: ChaseRole; style?: ChaseStyle; distance?: ChaseDistance; memory?: ChaseMemory }
  | ({ type: 'distance_changed' } & ({ delta: -1 | 1 } | { distance: ChaseDistance }))
  | { type: 'round_advanced' }
  | { type: 'style_set'; style: ChaseStyle }
  | { type: 'role_set'; role: ChaseRole }
  /** `movesDistance`: the investigators also lose a location. */
  | { type: 'obstacle_failed'; movesDistance?: boolean }
  /** `movesDistance`: the investigators also gain a location, as by a shortcut. */
  | { type: 'obstacle_cleared'; movesDistance?: boolean }
  | { type: 'obstacles_move_set'; obstaclesMove: boolean }
  | { type: 'chase_ended'; outcome: ChaseOutcome }
  /** The session screen closed. */
  | { type: 'screen_left' }
  /** Another investigation was opened. */
  | { type: 'reset' }

export const START_DISTANCE: ChaseDistance = 3
const MIN_DISTANCE = 1
const MAX_DISTANCE = 5
const MAX_ROUND = 99
/** Being caught brings the Mythos Meter here. */
const CAUGHT_LEVEL: MythosLevel = 3

export const NO_CHASE: ChaseState = {
  isActive: false, role: 'flee', style: 'foot', distance: START_DISTANCE, round: 0, lastEvent: null, happenings: 0, memory: null,
  obstaclesMove: false
}

export const moveBy = (distance: ChaseDistance, delta: number): ChaseDistance =>
  Math.min(MAX_DISTANCE, Math.max(MIN_DISTANCE, distance + delta)) as ChaseDistance

/** Whether the distance can still change to this side. */
export const canMove = ({ distance }: Pick<ChaseState, 'distance'>, delta: -1 | 1): boolean => moveBy(distance, delta) !== distance

/** How close the end is: the screen and the sound change at the same steps. */
export type ChaseDanger = 'far' | 'near' | 'reach'
export const dangerOf = (distance: ChaseDistance): ChaseDanger => (distance === 1 ? 'reach' : distance <= 3 ? 'near' : 'far')

/** Who flees loses ground when the distance falls, and who hunts when it grows. */
const loss = (role: ChaseRole): -1 | 1 => (role === 'flee' ? -1 : 1)

/** The level of the Mythos Meter that the end of the chase brings, or null to leave it. */
export function levelAfter({ isActive, memory }: ChaseState, event: ChaseEvent): MythosLevel | null {
  if (!isActive || event.type !== 'chase_ended') return null
  if (event.outcome === 'caught') return CAUGHT_LEVEL
  return event.outcome === 'escaped' ? (memory?.level ?? null) : null
}

const over = (state: ChaseState): ChaseState => ({ ...state, isActive: false, distance: START_DISTANCE, round: 0, lastEvent: null, memory: null })

export function chaseReducer(state: ChaseState, event: ChaseEvent): ChaseState {
  const happen = (lastEvent: ChaseHappening, steps: number, movesDistance = state.obstaclesMove): ChaseState => ({
    ...state, lastEvent, happenings: state.happenings + 1, distance: movesDistance ? moveBy(state.distance, steps) : state.distance
  })
  switch (event.type) {
    case 'chase_started': {
      if (state.isActive) return state
      const { role = state.role, style = state.style, distance = state.distance, memory = null } = event
      return { ...state, isActive: true, role, style, distance, memory, round: 1, lastEvent: null }
    }
    case 'distance_changed': {
      // Also before the start: that is where the chase will begin
      const distance = 'delta' in event ? moveBy(state.distance, event.delta) : event.distance
      return distance === state.distance ? state : { ...state, distance }
    }
    case 'round_advanced':
      return state.isActive && state.round < MAX_ROUND ? { ...state, round: state.round + 1 } : state
    case 'style_set':
      return event.style === state.style ? state : { ...state, style: event.style }
    case 'role_set':
      return event.role === state.role ? state : { ...state, role: event.role }
    case 'obstacle_failed':
      return state.isActive ? happen('obstacle_failed', loss(state.role), event.movesDistance) : state
    case 'obstacle_cleared':
      return state.isActive ? happen('obstacle_cleared', -loss(state.role), event.movesDistance) : state
    case 'obstacles_move_set':
      return event.obstaclesMove === state.obstaclesMove ? state : { ...state, obstaclesMove: event.obstaclesMove }
    case 'chase_ended':
      if (!state.isActive) return state
      return event.outcome === 'aborted' ? over(state) : { ...over(state), lastEvent: event.outcome, happenings: state.happenings + 1 }
    case 'screen_left':
      return state.isActive ? over(state) : state
    case 'reset':
      return NO_CHASE
  }
}
