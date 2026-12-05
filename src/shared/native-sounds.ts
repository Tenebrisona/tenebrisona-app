import { t } from './i18n/index.js'
import type { AssetCredit } from './types/investigation.types.js'
import { AUDIO_MIME_TYPES } from './local-audio.js'
import { isValidTrim, MAX_TRIM_MS } from './trim.js'

/** Every sound that comes with the app. A file of the Keeper can take the place of each one. */
export const NATIVE_SOUND_IDS = [
  'mythos.level1_bed',
  'mythos.level2_drone',
  'mythos.level3_ambience',
  'mythos.level3_heartbeat',
  'mythos.vacuum_hum',
  'sanity.whispers_mid',
  'sanity.whispers_panic',
  'sanity.vinyl_glitch',
  'madness.paranoia_steps',
  'madness.sensory_tinnitus',
  'madness.violence_heartbeat',
  'madness.amnesia_void',
  'madness.phobia_sting',
  'madness.hysteria_voices',
  'madness.scar_whisper',
  'madness.significant_sobs',
  'madness.faint_collapse',
  'madness.flee_breath',
  'madness.mania_pulse',
  'psych.loss_minor',
  'psych.loss_major',
  'psych.loss_tension',
  'push.tension_loop',
  'push.success_chord',
  'push.fail_impact',
  'chase.pulse_loop',
  'chase.pursuer_loop',
  'chase.obstacle_crash',
  'chase.maneuver_surge',
  'chase.escape_relief',
  'chase.caught_impact'
] as const
export type NativeSoundId = (typeof NATIVE_SOUND_IDS)[number]

export const isNativeSoundId = (value: unknown): value is NativeSoundId => NATIVE_SOUND_IDS.includes(value as NativeSoundId)

export const NATIVE_SOUND_MODES = ['synthetic', 'custom'] as const
export type NativeSoundMode = (typeof NATIVE_SOUND_MODES)[number]

type ParamLabelKey =
  | 'echo' | 'bpm' | 'drive' | 'droneHz' | 'humHz' | 'mouths' | 'maxSilence' | 'skipLength' | 'skipPause' | 'walk' | 'run'
  | 'orbit' | 'startBpm' | 'topBpm' | 'rise' | 'startVolume' | 'transpose' | 'length' | 'silence' | 'wobble' | 'farBpm' | 'nearBpm'

/** A number that the synthesizer of the slot obeys. */
export interface NativeSoundParam {
  id: string
  /** Its name on the screen is `nativeSounds.param.<labelKey>`. */
  labelKey: ParamLabelKey
  min: number
  max: number
  step: number
  default: number
  /** Empty when the number has no unit. */
  unit: 's' | 'bpm' | 'Hz' | 'st' | ''
  /** The slot obeys it with a file too. The others only change the synthesizer. */
  worksWithFile?: true
  /** The same for the recording that comes with the app. What works with a file works with it too. */
  worksWithRecording?: true
}

/** What the main process needs to check a configuration. The rest is in src/audio/native-sound-slots.ts. */
export interface NativeSoundRules {
  /** A file in this slot repeats until the sound ends; otherwise it plays once. */
  isLoop: boolean
  /** Linear gain: 1 leaves the sound as it is. */
  volume: number
  enabled: boolean
  params: readonly NativeSoundParam[]
}

/** Linear gain, about +6 dB. */
export const MAX_NATIVE_VOLUME = 2

/** Eco do Mito: how long a layer takes to go away when its level is left. */
const echo: NativeSoundParam = { id: 'echo_seconds', labelKey: 'echo', min: 0.2, max: 90, step: 0.1, default: 3, unit: 's', worksWithFile: true }
const bpm = (value: number): NativeSoundParam =>
  ({ id: 'bpm', labelKey: 'bpm', min: 30, max: 240, step: 1, default: value, unit: 'bpm' })
const drive = (value: number): NativeSoundParam =>
  ({ id: 'drive', labelKey: 'drive', min: 0, max: 1, step: 0.05, default: value, unit: '' })

const hertz = (labelKey: ParamLabelKey, min: number, max: number, value: number, step = 1): NativeSoundParam =>
  ({ id: 'pitch_hz', labelKey, min, max, step, default: value, unit: 'Hz' })
/** The two that make whispers more or less intense. */
const whispers = (mouths: number, minPause: number, maxPause: number, pause: number): NativeSoundParam[] => [
  { id: 'mouths', labelKey: 'mouths', min: 1, max: 5, step: 1, default: mouths, unit: '' },
  { id: 'max_pause_seconds', labelKey: 'maxSilence', min: minPause, max: maxPause, step: 0.1, default: pause, unit: 's' }
]

/** How long the music is unsteady after a loss. Bigger losses make it longer. */
const wobble = (value: number): NativeSoundParam =>
  ({ id: 'wobble_seconds', labelKey: 'wobble', min: 0, max: 10, step: 0.1, default: value, unit: 's', worksWithFile: true })

const loop = (params: readonly NativeSoundParam[] = []): NativeSoundRules => ({ isLoop: true, volume: 1, enabled: true, params })
const once = (params: readonly NativeSoundParam[] = []): NativeSoundRules => ({ ...loop(params), isLoop: false })

export const NATIVE_SOUND_RULES: Readonly<Record<NativeSoundId, NativeSoundRules>> = {
  // Level 1 was always silent, so its sound only plays after the Keeper turns it on
  'mythos.level1_bed': { ...loop([echo]), enabled: false },
  'mythos.level2_drone': loop([hertz('droneHz', 25, 80, 38), echo]),
  'mythos.level3_ambience': loop([hertz('droneHz', 25, 80, 38), echo]),
  'mythos.level3_heartbeat': loop([bpm(84), drive(0), echo]),
  'mythos.vacuum_hum': loop([hertz('humHz', 40, 120, 60)]),
  'sanity.whispers_mid': loop(whispers(1, 4.5, 30, 12)),
  'sanity.whispers_panic': loop(whispers(2, 0.2, 10, 0.9)),
  'sanity.vinyl_glitch': once([
    { id: 'skip_seconds', labelKey: 'skipLength', min: 0.05, max: 0.3, step: 0.01, default: 0.11, unit: 's', worksWithRecording: true },
    { id: 'max_pause_seconds', labelKey: 'skipPause', min: 2, max: 30, step: 0.5, default: 6, unit: 's', worksWithFile: true }
  ]),
  'madness.paranoia_steps': loop([
    { id: 'walk_seconds', labelKey: 'walk', min: 0.2, max: 0.8, step: 0.01, default: 0.3, unit: 's' },
    { id: 'run_seconds', labelKey: 'run', min: 0.12, max: 0.2, step: 0.01, default: 0.17, unit: 's' },
    { id: 'orbit_seconds', labelKey: 'orbit', min: 1.5, max: 12, step: 0.1, default: 3.6, unit: 's' }
  ]),
  'madness.sensory_tinnitus': loop([hertz('humHz', 3000, 9000, 6730, 10)]),
  'madness.violence_heartbeat': loop([bpm(180), drive(1)]),
  'madness.amnesia_void': loop([hertz('humHz', 40, 120, 60), ...whispers(1, 4.5, 30, 12)]),
  'madness.phobia_sting': once([bpm(140)]),
  'madness.hysteria_voices': loop(whispers(2, 0.2, 10, 0.9)),
  // Cicatriz Sonora: whispers at 1%
  'madness.scar_whisper': { ...loop(whispers(2, 0.2, 10, 0.9)), volume: 0.01 },
  'madness.significant_sobs': loop(whispers(1, 4.5, 30, 12)),
  'madness.faint_collapse': once([bpm(44)]),
  'madness.flee_breath': loop([bpm(180), drive(0.7)]),
  'madness.mania_pulse': loop([bpm(150), ...whispers(2, 0.2, 10, 0.9)]),
  'psych.loss_minor': once([wobble(2)]),
  'psych.loss_major': once([wobble(4)]),
  // From a traumatic loss until the Keeper decides what comes of it
  'psych.loss_tension': loop([bpm(56)]),
  // The two ranges of speed do not meet, so the heart always speeds up
  'push.tension_loop': loop([
    { id: 'start_bpm', labelKey: 'startBpm', min: 40, max: 100, step: 1, default: 62, unit: 'bpm' },
    { id: 'top_bpm', labelKey: 'topBpm', min: 110, max: 240, step: 1, default: 170, unit: 'bpm' },
    { id: 'rise_seconds', labelKey: 'rise', min: 3, max: 120, step: 1, default: 13, unit: 's', worksWithFile: true },
    { id: 'start_volume', labelKey: 'startVolume', min: 0, max: 1, step: 0.05, default: 0.7, unit: '', worksWithFile: true }
  ]),
  // The two endings are level with the top of the tension
  'push.success_chord': { ...once([
    { id: 'transpose', labelKey: 'transpose', min: -12, max: 12, step: 1, default: 0, unit: 'st' },
    { id: 'length_seconds', labelKey: 'length', min: 2, max: 12, step: 0.5, default: 5, unit: 's' }
  ]), volume: 0.65 },
  'push.fail_impact': { ...once([
    { id: 'silence_seconds', labelKey: 'silence', min: 0, max: 5, step: 0.1, default: 0.9, unit: 's', worksWithFile: true }
  ]), volume: 0.65 },
  // The two ranges of speed do not meet, so the chase always speeds up as they get closer
  'chase.pulse_loop': loop([
    { id: 'far_bpm', labelKey: 'farBpm', min: 80, max: 125, step: 1, default: 108, unit: 'bpm' },
    { id: 'near_bpm', labelKey: 'nearBpm', min: 135, max: 200, step: 1, default: 172, unit: 'bpm' }
  ]),
  'chase.pursuer_loop': loop([
    { id: 'orbit_seconds', labelKey: 'orbit', min: 1.5, max: 12, step: 0.1, default: 3.2, unit: 's', worksWithFile: true }
  ]),
  'chase.obstacle_crash': once(),
  'chase.maneuver_surge': once(),
  'chase.escape_relief': once([
    { id: 'length_seconds', labelKey: 'length', min: 3, max: 12, step: 0.5, default: 6, unit: 's' }
  ]),
  'chase.caught_impact': once()
}

/** The configuration in use, with the defaults already filled in. */
export interface NativeSoundConfig {
  slot_id: NativeSoundId
  /**
   * 'synthetic' is the sound of the app: its recording or, in a copy without it, the synthesizer.
   * Only 'custom' while its file is in the library: a removed one gives the slot back to the app.
   */
  mode: NativeSoundMode
  /** Kept in 'synthetic' too, so that the Keeper can compare the two. */
  custom_asset_id: number | null
  /** Linear gain, from 0 to MAX_NATIVE_VOLUME. */
  volume: number
  enabled: boolean
  /** Every parameter of the slot, by id. */
  dsp_params: Record<string, number>
}

/** Omitted fields keep their value, and so do omitted parameters. */
export type NativeSoundUpdate = Partial<Omit<NativeSoundConfig, 'slot_id'>>

export function defaultNativeSound(slot_id: NativeSoundId): NativeSoundConfig {
  const { volume, enabled, params } = NATIVE_SOUND_RULES[slot_id]
  return {
    slot_id, mode: 'synthetic', custom_asset_id: null, volume, enabled,
    dsp_params: Object.fromEntries(params.map((param) => [param.id, param.default]))
  }
}

// --- Sound packs ---

/** A pack is a folder with audio files and this manifest, in JSON. */
export interface NativeSoundManifest {
  version: 1
  pack_name: string
  entries: {
    slot_id: NativeSoundId
    /** Relative to the folder of the manifest. */
    file: string
    /** Relative to the default volume of the slot. */
    gain_db?: number
    loop?: boolean
    /** In seconds. */
    trim_start?: number
    trim_end?: number
    license: string
    source_url: string
    author: string
  }[]
}

/** An entry that passed every check, with what was omitted filled in. `file` uses `/`. */
export interface PackEntry {
  /** Position in `entries` of the manifest, from 0. */
  index: number
  slot_id: NativeSoundId
  file: string
  gain_db: number
  loop: boolean
  start_ms: number
  end_ms: number | null
  license: string
  source_url: string
  author: string
}

/** What a manifest of version 2 has. */
export type PackList = 'files' | 'slots' | 'bouts' | 'stingers' | 'voices'

export interface PackProblem {
  /** Only in version 2. */
  list?: PackList
  /** Position in `entries`, or in `list`, from 0. Null when the problem is in the manifest itself. */
  index: number | null
  /** As written in the manifest, when it is a text. In the other lists, what names the item there. */
  slot_id: string | null
  /** For the screen, in the language of when it was checked. */
  reason: string
}

export interface CheckedManifest {
  /** Null when the manifest itself was refused. */
  pack_name: string | null
  entries: PackEntry[]
  problems: PackProblem[]
}

/** In characters. A manifest with every slot filled takes less than 10 thousand. */
export const MAX_MANIFEST_LENGTH = 256 * 1024
export const MAX_MANIFEST_ENTRIES = 200
export const MIN_GAIN_DB = -60
export const MAX_GAIN_DB = 6
const MAX_TEXT = 300
const MAX_URL = 2000
const MAX_FILE = 500

/** What is wrong with one entry, for the screen. */
export class EntryError extends Error {}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function readText(value: unknown, name: string, maxLength = MAX_TEXT): string {
  const text = typeof value === 'string' ? value.trim() : ''
  if (text === '') throw new EntryError(t('nativeSounds.manifest.missingField', { field: name }))
  if (text.length > maxLength) throw new EntryError(t('nativeSounds.manifest.textTooLong', { field: name, max: maxLength }))
  return text
}

function readNumber(value: unknown, name: string, min: number, max: number, unit: string): number {
  if (typeof value !== 'number' || !(value >= min && value <= max)) {
    throw new EntryError(t('nativeSounds.manifest.number', { field: name, min, max, unit }))
  }
  return value
}

const hasControlCharacter = (text: string) => Array.from(text).some((char) => char < ' ')

/** The path cannot leave the folder on any system, whichever one wrote the manifest. */
export function readPackFile(value: unknown): string {
  const file = readText(value, 'file', MAX_FILE)
  // The colon is a drive letter, or a hidden stream of a file on Windows
  if (/^[\\/]/.test(file) || file.includes(':')) throw new EntryError(t('nativeSounds.manifest.relativePath'))
  const parts = file.split(/[\\/]+/).filter((part) => part !== '.' && part !== '')
  if (parts.some((part) => /^\.\.[. ]*$/.test(part))) throw new EntryError(t('nativeSounds.manifest.outside'))
  // Windows drops dots and spaces at the end of a name, and would open another file
  if (hasControlCharacter(file) || parts.some((part) => /[. ]$/.test(part))) throw new EntryError(t('nativeSounds.manifest.badName'))
  const extension = /\.[^.]+$/.exec(parts.at(-1) ?? '')?.[0].toLowerCase() ?? ''
  if (!Object.hasOwn(AUDIO_MIME_TYPES, extension)) {
    throw new EntryError(t('nativeSounds.fileType', { types: Object.keys(AUDIO_MIME_TYPES).join(', ') }))
  }
  return parts.join('/')
}

function readUrl(value: unknown): string {
  const url = readText(value, 'source_url', MAX_URL)
  if (!URL.canParse(url) || !['http:', 'https:'].includes(new URL(url).protocol)) {
    throw new EntryError(t('nativeSounds.manifest.url'))
  }
  return url
}

export const readPackName = (value: unknown): string => readText(value, 'pack_name')

const readSource = (value: Record<string, unknown>): Omit<AssetCredit, 'pack_name'> => ({
  license: readText(value.license, 'license'),
  source_url: readUrl(value.source_url),
  author: readText(value.author, 'author')
})
export const readCredit = (value: Record<string, unknown>): AssetCredit => ({ pack_name: readPackName(value.pack_name), ...readSource(value) })

function readCut(data: Record<string, unknown>): Pick<PackEntry, 'start_ms' | 'end_ms'> {
  const read = (key: 'trim_start' | 'trim_end') =>
    data[key] === undefined ? null : Math.round(readNumber(data[key], key, 0, MAX_TRIM_MS / 1000, t('nativeSounds.manifest.seconds')) * 1000)
  const cut = { start_ms: read('trim_start') ?? 0, end_ms: read('trim_end') }
  if (!isValidTrim(cut)) throw new EntryError(t('nativeSounds.manifest.cut'))
  return cut
}

function readEntry(value: unknown, index: number): PackEntry {
  if (!isRecord(value)) throw new EntryError(t('nativeSounds.manifest.entryObject'))
  const { slot_id } = value
  if (!isNativeSoundId(slot_id)) throw new EntryError(t('nativeSounds.manifest.noSlot'))
  if (value.loop !== undefined && typeof value.loop !== 'boolean') throw new EntryError(t('nativeSounds.manifest.loop'))
  return {
    index,
    slot_id,
    file: readPackFile(value.file),
    gain_db: value.gain_db === undefined ? 0 : readNumber(value.gain_db, 'gain_db', MIN_GAIN_DB, MAX_GAIN_DB, 'dB'),
    loop: value.loop ?? NATIVE_SOUND_RULES[slot_id].isLoop,
    ...readCut(value),
    ...readSource(value)
  }
}

/** The library has each file once, with one cut and one credit. */
const isSameUse = (a: PackEntry, b: PackEntry) =>
  (['loop', 'start_ms', 'end_ms', 'license', 'source_url', 'author'] as const).every((key) => a[key] === b[key])

const refuse = (reason: string): CheckedManifest => ({ pack_name: null, entries: [], problems: [{ index: null, slot_id: null, reason }] })

/** Takes what JSON.parse returned. One bad entry does not refuse the others. */
export function checkManifest(value: unknown): CheckedManifest {
  if (!isRecord(value)) return refuse(t('nativeSounds.manifest.object'))
  if (value.version !== 1) return refuse(t('nativeSounds.manifest.version'))
  if (!Array.isArray(value.entries)) return refuse(t('nativeSounds.manifest.entries'))
  if (value.entries.length > MAX_MANIFEST_ENTRIES) return refuse(t('nativeSounds.manifest.tooMany', { max: MAX_MANIFEST_ENTRIES }))
  let pack_name: string
  try {
    pack_name = readPackName(value.pack_name)
  } catch (error) {
    return refuse((error as Error).message)
  }

  const entries: PackEntry[] = []
  const problems: PackProblem[] = []
  value.entries.forEach((item: unknown, index) => {
    try {
      const entry = readEntry(item, index)
      if (entries.some(({ slot_id }) => slot_id === entry.slot_id)) throw new EntryError(t('nativeSounds.manifest.slotTaken'))
      const sameFile = entries.find(({ file }) => file.toLowerCase() === entry.file.toLowerCase())
      if (sameFile && !isSameUse(sameFile, entry)) {
        throw new EntryError(t('nativeSounds.manifest.sameFile', { slot: sameFile.slot_id }))
      }
      entries.push(entry)
    } catch (error) {
      if (!(error instanceof EntryError)) throw error
      const slot_id = isRecord(item) && typeof item.slot_id === 'string' ? item.slot_id.slice(0, 100) : null
      problems.push({ index, slot_id, reason: error.message })
    }
  })
  return { pack_name, entries, problems }
}

/** Takes the text of the file. Never throws. */
export function parseManifest(text: string): CheckedManifest {
  if (text.length > MAX_MANIFEST_LENGTH) return refuse(t('nativeSounds.manifest.tooLarge'))
  let value: unknown
  try {
    // Some Windows editors put a mark at the start of the file
    value = JSON.parse(text.replace(/^\uFEFF/, ''))
  } catch {
    return refuse(t('nativeSounds.manifest.invalidJson'))
  }
  return checkManifest(value)
}

/** The volume of a slot for the gain of a pack. */
export const packVolume = ({ slot_id, gain_db }: Pick<PackEntry, 'slot_id' | 'gain_db'>): number =>
  Math.min(MAX_NATIVE_VOLUME, NATIVE_SOUND_RULES[slot_id].volume * 10 ** (gain_db / 20))
