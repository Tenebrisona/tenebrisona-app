import type { AppStingerId } from '../app-stingers.js'
import type { Draw } from '../asset-shape.js'
import type { SpatialMotion } from '../spatial.js'
import type { SanityThreshold } from './audio.types.js'
import type { BoutKind, Insanity, MindPhase } from './sanity.types.js'

/** Where the hallucinations of one investigator are heard, while a phone of theirs is connected. */
export const WHISPER_ROUTINGS = ['private', 'both', 'table'] as const
export type WhisperRouting = (typeof WHISPER_ROUTINGS)[number]

/** Made by the phone itself, without a file. */
export const WHISPER_SYNTHS = ['steps', 'whisper', 'breath', 'heartbeat', 'abyss'] as const
export type WhisperSynth = (typeof WHISPER_SYNTHS)[number]

export const MAX_WHISPER_SECONDS = 60

export type WhisperCue =
  | { kind: 'synth'; synth: WhisperSynth }
  /** A burst of a bout. The draw gives a side to its motion. */
  | { kind: 'bout'; bout: BoutKind; seconds: number; motion?: SpatialMotion; draw?: Draw }
  /**
   * A sound of the library, with its own cut and everything that the app does to it. A bout has a volume for it that
   * takes the place of its own, and a motion for a sound that has none. Without a draw, the phone gets one of its own.
   */
  | { kind: 'asset'; assetId: number; volume?: number; draw?: Draw; motion?: SpatialMotion }
  /** A sting of the app. A phone that cannot read it plays the burst of its bout, for `seconds`. */
  | { kind: 'app_stinger'; stingerId: AppStingerId; seconds: number; volume?: number; draw?: Draw; motion?: SpatialMotion }
  /** A short and gentle sound, to check the headphones. */
  | { kind: 'test' }

export interface WhisperReceipt {
  /** To stop it, and to know when it is lost. Null when nobody confirmed. */
  cueId: string | null
  /** The Keeper stopped it before anybody confirmed. Nobody else plays it then. */
  wasStopped?: true
}

export interface WhisperLoss {
  investigatorId: number
  cueId: string
}

/** What the page of a phone shows of its investigator. The rules are already applied: the phone knows none. */
export interface PhoneSheet {
  investigatorId: number
  playerName: string
  sanity: number
  maxSanity: number
  /** The Cthulhu Mythos skill. */
  mythos: number
  /** Of this investigator, and not of the group. */
  threshold: SanityThreshold
  phase: MindPhase['name']
  insanity: Insanity['type'] | null
  /**
   * In the language of the app. Null without a bout. The omen is the number of the bout in its table: the page has one
   * way to go mad for each, and no name of them before one comes.
   */
  bout: { label: string; line: string; rounds: number; omen: number } | null
  isDead: boolean
  /** At the edge of death, with the beats of the heart in a minute. Null for who is well. */
  vital: { isDying: boolean; heldRounds: number; bpm: number } | null
  canLose: boolean
  canGain: boolean
  /** The Keeper lets the players change their own sheets. */
  canEdit: boolean
  /** A letter would reach the Keeper now. */
  canWrite: boolean
}

/** Of a letter, from the Keeper or to them. */
export const LETTER_MAX_LENGTH = 200

/** What a player does in the page of their phone. */
export type PhoneAct =
  /** Lost when negative, and never 0. */
  | { kind: 'sanity'; change: number }
  | { kind: 'int_check'; passed: boolean }
  /** Failed while dying, it is the end. */
  | { kind: 'con_check'; passed: boolean }
  | { kind: 'letter'; text: string }

export interface PhoneActMessage {
  investigatorId: number
  /** To answer it. */
  actId: string
  act: PhoneAct
}

/** The place of one investigator. */
export interface WhisperSeatState {
  investigatorId: number
  /** Phones with the sound on. */
  connectedCount: number
  /** All of them answer late, or not at all. */
  isWeak: boolean
  /** One of them is playing something. */
  isPlaying: boolean
  routingMode: WhisperRouting
  joinUrl: string
  /** Rows of the QR code of `joinUrl`, from encodeQr. */
  qrSvgMatrix: readonly string[]
}

export interface LanAddress {
  address: string
  /** Of the network interface, as the system calls it. */
  name: string
}

/** The room on the local network. */
export interface WhisperRoomStatus {
  state: 'off' | 'on' | 'failed'
  /** Null unless it failed. */
  failure: 'port_in_use' | 'no_network' | 'other' | null
  investigationId: number | null
  /** The one in the links. */
  address: string | null
  port: number | null
  /** The ones that a phone most likely reaches come first. */
  addresses: LanAddress[]
  seats: WhisperSeatState[]
}

/** An investigator whose player listens in the browser of the virtual tabletop. */
export interface WhisperOnlineState {
  investigatorId: number
  isPlaying: boolean
  routingMode: WhisperRouting
}

export interface WhisperServerStatus extends WhisperRoomStatus {
  /** They do not need the room. A phone of the same investigator goes first. */
  online: WhisperOnlineState[]
}

export const WHISPER_ROOM_OFF: WhisperRoomStatus = {
  state: 'off', failure: null, investigationId: null, address: null, port: null, addresses: [], seats: []
}
export const WHISPER_OFF: WhisperServerStatus = { ...WHISPER_ROOM_OFF, online: [] }
