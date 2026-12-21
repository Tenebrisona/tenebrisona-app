import type { SanityThreshold, MythosLevel } from './audio.types.js'
import type { ChaseDistance, ChaseOutcome, ChaseRole, ChaseStyle } from './chase.types.js'
import type { SceneKind } from './investigation.types.js'
import type { BoutKind, MindPhase } from './sanity.types.js'

export const VTT_DEFAULT_PORT = 6768

export interface VttBridgeStatus {
  /** `waiting`: the socket is open, and no tabletop is connected. */
  state: 'off' | 'waiting' | 'connected' | 'failed'
  port: number
  /** Null unless it failed. */
  failure: 'port_in_use' | 'other' | null
  /** What each connected tabletop calls itself, such as "Foundry VTT". */
  clients: string[]
  /** One of them is a Foundry VTT with a module older than the one that this app writes. */
  hasOutdatedModule: boolean
}

export interface VttBridgeChange {
  enabled?: boolean
  port?: number
  autoCombatMythos?: boolean
  autoChase?: boolean
}

export type VttModuleExport =
  | { status: 'exported'; folder: string }
  | { status: 'canceled' }
  /** `message` is in the language of the interface, for the screen. */
  | { status: 'refused'; message: string }

/** Who an event is about: the stable id of the actor, the name of the character, or both. */
export interface VttTarget {
  externalId?: string
  characterName?: string
}

/** A character of a player, as the sheet of the tabletop has it. What it does not tell is absent. */
export interface VttPartyMember extends Required<VttTarget> {
  sanity?: number
  /** The Cthulhu Mythos skill. */
  mythos?: number
  isDead?: boolean
  playerName?: string
}

/** `auto`: from the chase tracker of the tabletop, which the Keeper may turn off in the settings. A macro always counts. */
interface FromTracker {
  auto?: boolean
}

export type VttIncomingEvent =
  /** Only pairs who is already in the investigation. The Keeper may then import the others. */
  | { type: 'party.sync'; members: VttPartyMember[] }
  | ({ type: 'investigator.upsert' } & Required<VttTarget>)
  | ({ type: 'sanity.loss'; points: number } & VttTarget)
  | ({ type: 'sanity.gain'; points: number } & VttTarget)
  | ({ type: 'sanity.int_check'; passed: boolean } & VttTarget)
  /** Without a kind or the rounds, the app rolls them. */
  | ({ type: 'sanity.bout'; kind?: BoutKind; rounds?: number } & VttTarget)
  | ({ type: 'sanity.bout_end' } & VttTarget)
  /** The Cthulhu Mythos skill, which also lowers the maximum Sanity. */
  | ({ type: 'sanity.mythos'; mythos: number } & VttTarget)
  /** The sheet no longer has the condition. */
  | ({ type: 'sanity.temporary_end' } & VttTarget)
  | ({ type: 'sanity.indefinite_end' } & VttTarget)
  /** The losses of the day went back to zero. */
  | ({ type: 'sanity.day_end' } & VttTarget)
  | ({ type: 'investigator.status'; isDead: boolean } & VttTarget)
  | { type: 'roll.push_start' }
  | { type: 'roll.push_end'; result: 'success' | 'fail' | null }
  | { type: 'mythos.level'; level: MythosLevel }
  | { type: 'mythos.vacuum'; active: boolean }
  /** These two only change the Meter when the Keeper allows it in the settings. */
  | { type: 'combat.start' }
  | { type: 'combat.end' }
  /** What is left out stays as the Keeper chose it. */
  | ({ type: 'chase.start'; role?: ChaseRole; style?: ChaseStyle; distance?: ChaseDistance } & FromTracker)
  | ({ type: 'chase.distance' } & FromTracker & ({ delta: -1 | 1 } | { distance: ChaseDistance }))
  /** Without `movesDistance`, the choice of the Keeper in the app counts. */
  | ({ type: 'chase.obstacle'; result: 'failed' | 'cleared'; movesDistance?: boolean } & FromTracker)
  | ({ type: 'chase.end'; outcome: ChaseOutcome } & FromTracker)
  | { type: 'scene.play'; nameOrId: string | number }
  | { type: 'audio.stop_all' }
  /** Only the clock of the session stops, as with the button of Ao Vivo. */
  | { type: 'session.pause'; paused: boolean }

/** What a tabletop sees of the session. */
export interface VttStateSnapshot {
  investigators: {
    id: number
    externalId: string | null
    characterName: string
    sanity: number
    maxSanity: number
    isDead: boolean
    phase: MindPhase['name']
  }[]
  groupSanity: number | null
  groupThreshold: SanityThreshold
  mythosLevel: MythosLevel
  isVacuum: boolean
  isPushing: boolean
  /** `round` is 0 while there is no chase. */
  chase: { isActive: boolean; role: ChaseRole; style: ChaseStyle; distance: ChaseDistance; round: number }
  /** Of the open investigation, in its order. */
  scenes: { id: number; name: string; kind: SceneKind }[]
}
