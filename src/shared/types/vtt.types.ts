import type { SanityThreshold, MythosLevel } from './audio.types.js'
import type { ChaseDistance, ChaseOutcome, ChaseRole, ChaseStyle } from './chase.types.js'
import type { Investigation, SceneKind } from './investigation.types.js'
import type { Bout, BoutKind, Insanity, MindPhase } from './sanity.types.js'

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
  /** The Sanity lost since the day began. */
  dayLoss?: number
  isTemporary?: boolean
  isIndefinite?: boolean
}

export const VTT_CHANNELS = ['music', 'ambience', 'sfx'] as const
export type VttChannel = (typeof VTT_CHANNELS)[number]
/** From 0 to 1. */
type Volume = number

/** `auto`: from the chase tracker of the tabletop, which the Keeper may turn off in the settings. A macro always counts. */
interface FromTracker {
  auto?: boolean
}

export type VttIncomingEvent =
  /** The only one that needs no session: it opens one, in place of any other. */
  | { type: 'investigation.open'; id: number }
  /**
   * Pairs who is already in the investigation, and brings the day and the insanities that the app does not know. The
   * Sanity stays as it is. The Keeper may then import the others.
   */
  | { type: 'party.sync'; members: VttPartyMember[] }
  /** Creates who the last `party.sync` had and the investigation does not, except namesakes and who has no Sanity. */
  | { type: 'party.import_strangers' }
  | ({ type: 'investigator.upsert' } & Required<VttTarget>)
  /** The Keeper chose who this character is, whatever the names are. `id` is the one of the investigator. */
  | ({ type: 'investigator.link'; id: number } & Required<VttTarget>)
  /** The Keeper asked for the values of the sheet, the Sanity too. */
  | ({ type: 'investigator.sync' } & Omit<VttPartyMember, 'isDead' | 'playerName' | keyof VttTarget> & VttTarget)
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
  /** The Keeper marked the condition in the sheet. It brings a bout, unless one already came. */
  | ({ type: 'sanity.temporary_start' } & VttTarget)
  | ({ type: 'sanity.indefinite_start' } & VttTarget)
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
  /** Only that scene, if it is on. Without an id, the sequence and the atmosphere. */
  | { type: 'scene.stop'; id?: number }
  /** Without a sound, the atmosphere draws one of its own. */
  | { type: 'scene.sting'; assetId?: number }
  | { type: 'playlist.toggle'; id: number }
  | { type: 'playlist.next' }
  | { type: 'loop.toggle'; id: number }
  | { type: 'loop.volume'; id: number; volume: Volume }
  | { type: 'effect.fire'; id: number }
  /** Without the new value, these two change to the other one. */
  | { type: 'submix.dialogue'; active?: boolean }
  | { type: 'submix.mute'; channel: VttChannel; muted?: boolean }
  | { type: 'submix.volume'; channel: VttChannel | 'master'; volume: Volume }
  /** Only for who plays the investigator. When nobody listens, nothing plays. Without a bout, the one of now. */
  | ({ type: 'whisper.cue' } & VttTarget & ({ kind: 'bout'; bout?: BoutKind } | { kind: 'asset'; assetId: number }))
  | { type: 'audio.stop_all' }
  /** Only the clock of the session stops, as with the button of Ao Vivo. */
  | { type: 'session.pause'; paused: boolean }

export interface VttInvestigation {
  id: number
  title: string
}

/** What a tabletop sees also without a session on the screen, to open one. */
export interface VttLobby {
  /** Open in the app. Its session may still be behind the menu. */
  activeInvestigation: VttInvestigation | null
  /** Without the archived ones. */
  investigations: (VttInvestigation & Pick<Investigation, 'type'>)[]
}

export interface VttSubmix {
  master: Volume
  music: Volume
  ambience: Volume
  sfx: Volume
  musicMuted: boolean
  ambienceMuted: boolean
  sfxMuted: boolean
  dialogueMode: boolean
}

/** What is on the stage. The lists have an end, and what plays comes before what does not fit. */
export interface VttStage {
  investigation: VttInvestigation
  /** In Ao Vivo, the only place where the clock may be paused. */
  isLive: boolean
  isPaused: boolean
  /** Of the investigation, in its order. */
  scenes: { id: number; name: string; kind: SceneKind; isActive: boolean; hasStings: boolean }[]
  playlists: { id: number; name: string; isPlaying: boolean; currentTrack: string | null }[]
  /** The repertoire, and any other loop that is playing. */
  loops: { id: number; title: string; type: 'music' | 'ambience'; isPlaying: boolean; volume: Volume }[]
  /** The repertoire: the first nine have the keys. */
  effects: { id: number; title: string; type: 'sfx' | 'voice'; isPlaying: boolean }[]
  submix: VttSubmix
}

/** What a tabletop sees of the session. */
export interface VttStateSnapshot extends VttStage {
  investigators: {
    id: number
    externalId: string | null
    characterName: string
    sanity: number
    maxSanity: number
    mythos: number
    /** Sanity when the day began, and what was lost since then. */
    dayStart: number
    dayLoss: number
    isDead: boolean
    phase: MindPhase['name']
    insanity: Insanity['type'] | null
    /** The indefinite insanity that the table hears. */
    hasScar: boolean
    bout: Bout | null
    /** A private sound reaches the player now. */
    hasWhisperListener: boolean
  }[]
  groupSanity: number | null
  groupThreshold: SanityThreshold
  mythosLevel: MythosLevel
  isVacuum: boolean
  isPushing: boolean
  /** `round` is 0 while there is no chase. */
  chase: { isActive: boolean; role: ChaseRole; style: ChaseStyle; distance: ChaseDistance; round: number }
}
