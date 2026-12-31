import type { NativeSoundId } from './native-sounds.js'
import type { SoundSourceId } from './sound-sources.js'
import type { ChaseStyle } from './types/chase.types.js'
import type { WhisperSynth } from './types/whisper.types.js'

export interface NativeRecording {
  /** Linear gain that puts the file level with the other sounds. The limits of the slot come after it. */
  volume: number
  /** Everything that is in the file. */
  sources: readonly SoundSourceId[]
}

/**
 * The sound of the app in each of these slots is a recording, `<slot>.ogg` in resources/audio/native.
 * A copy of the app without the file plays the synthesizer,
 * and so do the slots that are not here. What the files must be is in
 * the README of that folder.
 */
export const NATIVE_RECORDINGS: Readonly<Partial<Record<NativeSoundId, NativeRecording>>> = {
  'mythos.level1_bed': { volume: 1, sources: ['fs-868503', 'fs-170672', 'fs-751315', 'fs-716907', 'fs-372830', 'fs-372829', 'usc-r22-45'] },
  'mythos.level2_drone': { volume: 1, sources: ['fs-871189'] },
  'mythos.level3_ambience': { volume: 1, sources: ['fs-553177', 'fs-807221', 'fs-378249'] },
  'mythos.level3_heartbeat': { volume: 1, sources: ['fs-667164', 'usc-heartbeat', 'fs-22416'] },
  'mythos.vacuum_hum': { volume: 1, sources: ['fs-712093', 'fs-504641', 'fs-541812'] },
  'sanity.whispers_mid': { volume: 0.55, sources: ['fs-175944', 'fs-807221'] },
  'sanity.whispers_panic': { volume: 0.85, sources: ['fs-193817'] },
  'sanity.vinyl_glitch': { volume: 0.78, sources: ['fs-30974'] },
  'madness.paranoia_steps': { volume: 0.88, sources: ['fs-682772', 'fs-475499'] },
  'madness.sensory_tinnitus': { volume: 1, sources: ['fs-377208'] },
  'madness.violence_heartbeat': { volume: 1, sources: ['usc-heartbeat-fast', 'fs-667164'] },
  'madness.amnesia_void': { volume: 0.82, sources: ['fs-504641', 'fs-541812', 'fs-175944', 'fs-716907'] },
  'madness.phobia_sting': { volume: 1.05, sources: ['fs-725208'] },
  'madness.hysteria_voices': { volume: 0.78, sources: ['usc-g51-09', 'fs-718345', 'usc-r15-58', 'fs-462251'] },
  'madness.scar_whisper': { volume: 1, sources: ['fs-175944'] },
  'madness.significant_sobs': { volume: 0.74, sources: ['usc-r15-43', 'fs-576970'] },
  'madness.faint_collapse': { volume: 1.05, sources: ['fs-261295', 'mixkit'] },
  'madness.flee_breath': { volume: 0.88, sources: ['fs-554307', 'fs-682772', 'usc-heartbeat-fast', 'fs-667164'] },
  'madness.mania_pulse': { volume: 0.84, sources: ['fs-874974', 'usc-heartbeat-fast', 'fs-667164', 'fs-175944'] },
  'psych.loss_minor': { volume: 0.95, sources: ['fs-554906', 'fs-667164', 'usc-heartbeat', 'fs-662225'] },
  'psych.loss_major': { volume: 1.1, sources: ['fs-460042', 'usc-ram', 'fs-441593', 'fs-456698', 'usc-r21-46'] },
  'psych.loss_tension': { volume: 0.72, sources: ['fs-667164', 'usc-heartbeat', 'fs-867608', 'fs-554906'] },
  'push.tension_loop': { volume: 1, sources: ['fs-874974', 'fs-667164', 'usc-heartbeat', 'fs-867608', 'fs-554906'] },
  'push.success_chord': { volume: 1, sources: ['fs-372826', 'fs-372824', 'fs-372829', 'fs-372831', 'fs-372823', 'fs-373559', 'fs-373563', 'fs-373568', 'fs-710369'] },
  'push.fail_impact': { volume: 1, sources: ['fs-209480', 'usc-ram', 'fs-441593', 'fs-329324'] },
  'chase.pulse_loop': { volume: 1, sources: ['fs-521586', 'fs-345635', 'fs-867608', 'fs-662228'] },
  'chase.pursuer_loop': { volume: 1, sources: ['usc-r10-09', 'fs-221650', 'usc-r18-33', 'usc-werewolf', 'usc-panther'] },
  'chase.obstacle_crash': { volume: 1, sources: ['fs-115919', 'fs-673424', 'usc-ram', 'usc-g26-05', 'usc-wood-fall'] },
  'chase.maneuver_surge': { volume: 1, sources: ['usc-ram', 'usc-r26-27', 'usc-r26-10', 'fs-501015', 'fs-345635', 'usc-r27-05'] },
  'chase.escape_relief': { volume: 1, sources: ['usc-r15-33', 'usc-r15-52', 'fs-667164', 'usc-heartbeat', 'fs-372831', 'fs-372826', 'fs-372823'] },
  'chase.caught_impact': { volume: 1, sources: ['fs-441593', 'fs-209480', 'usc-ram', 'fs-278135', 'fs-840330', 'fs-805599', 'fs-460042', 'usc-r05-02'] }
}

/**
 * What a slot of the chase plays instead in each of the other terrains, `<slot>.<terrain>.ogg` in the same folder.
 * The recording of the slot is the one on foot.
 */
export const CHASE_RECORDINGS = {
  'chase.pulse_loop.vehicle': { volume: 1, sources: ['fs-521586', 'usc-r03-12', 'usc-r27-05', 'usc-model-t', 'fs-867608'] },
  'chase.pursuer_loop.vehicle': { volume: 1, sources: ['usc-r03-32', 'usc-r04-20', 'usc-model-t', 'usc-r03-12', 'fs-521586'] },
  'chase.obstacle_crash.vehicle': { volume: 1, sources: ['usc-r03-19', 'usc-auto-crash', 'usc-ram', 'fs-465946', 'usc-r27-05'] },
  'chase.maneuver_surge.vehicle': { volume: 1, sources: ['usc-r04-14', 'usc-r03-19', 'fs-345635', 'usc-r27-05', 'usc-r03-12'] },
  'chase.caught_impact.vehicle': { volume: 1, sources: ['fs-441593', 'usc-car-crash', 'usc-auto-crash', 'fs-278135', 'usc-r12-41'] },
  'chase.pulse_loop.underground': { volume: 1, sources: ['fs-521586', 'usc-stone-on-stone', 'usc-g53-16', 'fs-867608', 'fs-667164', 'usc-heartbeat'] },
  'chase.pursuer_loop.underground': { volume: 1, sources: ['usc-landslide', 'usc-falling-debris', 'usc-r10-10', 'usc-stone-on-stone', 'usc-werewolf'] },
  'chase.obstacle_crash.underground': { volume: 1, sources: ['usc-stone-on-stone', 'usc-ram', 'usc-mine-collapse', 'usc-rocks-falling'] },
  'chase.maneuver_surge.underground': { volume: 1, sources: ['usc-r26-27', 'usc-r10-10', 'fs-345635', 'usc-stone-on-stone', 'usc-falling-debris'] },
  'chase.caught_impact.underground': { volume: 1, sources: ['fs-441593', 'usc-stone-on-stone', 'usc-rocks-falling', 'usc-mine-collapse', 'fs-460042'] },
  'chase.pulse_loop.cosmic': { volume: 1, sources: ['fs-521586', 'fs-378249', 'fs-867608', 'fs-651505'] },
  'chase.pursuer_loop.cosmic': { volume: 1, sources: ['usc-bees', 'fs-814734', 'fs-221089', 'fs-651505', 'usc-slow-elephant', 'usc-mutant'] },
  'chase.obstacle_crash.cosmic': { volume: 1, sources: ['fs-651505', 'fs-441593', 'fs-378249', 'usc-ram', 'fs-814734'] },
  'chase.maneuver_surge.cosmic': { volume: 1, sources: ['usc-ghost-wind', 'usc-r26-27', 'fs-345635', 'fs-651505', 'fs-378249'] },
  'chase.caught_impact.cosmic': { volume: 1, sources: ['fs-441593', 'fs-651505', 'usc-slow-big-cat', 'fs-814734', 'fs-378249', 'usc-mutant'] }
} as const satisfies Readonly<Partial<Record<`${NativeSoundId}.${ChaseStyle}`, NativeRecording>>>

/** What the Keeper sends by hand to a phone, `phone/<id>.ogg` in the same folder. Without the file, the phone makes the sound itself. */
export const PHONE_RECORDINGS: Readonly<Record<WhisperSynth, NativeRecording>> = {
  steps: { volume: 1, sources: ['usc-r30-17', 'usc-r29-31', 'usc-r15-47'] },
  whisper: { volume: 1, sources: ['usc-r21-27'] },
  breath: { volume: 1, sources: ['usc-r15-47'] },
  heartbeat: { volume: 1, sources: ['usc-heartbeat'] },
  abyss: { volume: 1, sources: ['usc-r27-29', 'fs-867608', 'usc-g27-12'] }
}

export type ChaseRecordingId = keyof typeof CHASE_RECORDINGS
export type RecordingId = NativeSoundId | ChaseRecordingId

export const CHASE_RECORDING_IDS = Object.keys(CHASE_RECORDINGS) as ChaseRecordingId[]

export const isChaseRecordingId = (id: string): id is ChaseRecordingId => Object.hasOwn(CHASE_RECORDINGS, id)

/** The recording that a slot has for a terrain. Null when it plays the same one everywhere. */
export function chaseRecording(id: NativeSoundId, style?: ChaseStyle): ChaseRecordingId | null {
  const name = `${id}.${style}`
  return isChaseRecordingId(name) ? name : null
}

export const slotOfRecording = (id: RecordingId): NativeSoundId =>
  (isChaseRecordingId(id) ? id.slice(0, id.lastIndexOf('.')) : id) as NativeSoundId
