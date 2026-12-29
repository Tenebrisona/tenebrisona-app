import type { NativeSoundId } from './native-sounds.js'
import type { SoundSourceId } from './sound-sources.js'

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
  'mythos.level1_bed': { volume: 1, sources: ['px-66708'] },
  'mythos.level2_drone': { volume: 1, sources: ['fs-871189'] },
  'mythos.level3_ambience': { volume: 1, sources: ['fs-553177', 'fs-807221', 'fs-378249'] },
  'mythos.level3_heartbeat': { volume: 1, sources: ['px-529663'] },
  'mythos.vacuum_hum': { volume: 1, sources: ['mixkit'] },
  'sanity.whispers_mid': { volume: 0.55, sources: ['fs-175944', 'fs-807221'] },
  'sanity.whispers_panic': { volume: 0.85, sources: ['fs-193817'] },
  'sanity.vinyl_glitch': { volume: 0.78, sources: ['fs-30974'] },
  'madness.paranoia_steps': { volume: 0.88, sources: ['fs-682772', 'fs-475499'] },
  'madness.sensory_tinnitus': { volume: 1, sources: ['fs-377208'] },
  'madness.violence_heartbeat': { volume: 1, sources: ['mixkit'] },
  'madness.amnesia_void': { volume: 0.82, sources: ['mixkit', 'fs-541812', 'fs-175944'] },
  'madness.phobia_sting': { volume: 1.05, sources: ['fs-725208'] },
  'madness.hysteria_voices': { volume: 0.78, sources: ['px-88083', 'fs-718345'] },
  'madness.scar_whisper': { volume: 1, sources: ['fs-175944'] },
  'madness.significant_sobs': { volume: 0.74, sources: ['fs-216488', 'fs-216487', 'mixkit'] },
  'madness.faint_collapse': { volume: 1.05, sources: ['fs-261295', 'mixkit'] },
  'madness.flee_breath': { volume: 0.88, sources: ['mixkit', 'fs-682772'] },
  'madness.mania_pulse': { volume: 0.84, sources: ['mixkit', 'fs-874974', 'fs-175944'] },
  'psych.loss_minor': { volume: 0.95, sources: ['mixkit'] },
  'psych.loss_major': { volume: 1.1, sources: ['mixkit', 'fs-456698'] },
  'psych.loss_tension': { volume: 0.72, sources: ['mixkit'] },
  'push.tension_loop': { volume: 1, sources: ['px-323052'] },
  'push.success_chord': { volume: 1, sources: ['px-186382'] },
  'push.fail_impact': { volume: 1, sources: ['mixkit', 'px-644161'] },
  'chase.pulse_loop': { volume: 1, sources: ['fs-521586', 'fs-345635', 'fs-867608', 'fs-662228'] },
  'chase.pursuer_loop': { volume: 1, sources: ['usc-r10-09', 'fs-221650', 'usc-r18-33', 'usc-werewolf', 'usc-panther'] },
  'chase.obstacle_crash': { volume: 1, sources: ['fs-115919', 'fs-673424', 'usc-ram', 'usc-g26-05', 'usc-wood-fall'] },
  'chase.maneuver_surge': { volume: 1, sources: ['usc-ram', 'usc-r26-27', 'usc-r26-10', 'fs-501015', 'fs-345635', 'usc-r27-05'] },
  'chase.escape_relief': { volume: 1, sources: ['usc-r15-33', 'fs-799579', 'fs-170672', 'usc-r05-02'] },
  'chase.caught_impact': { volume: 1, sources: ['fs-441593', 'fs-209480', 'usc-ram', 'fs-278135', 'fs-840330', 'fs-805599', 'fs-460042', 'usc-r05-02'] }
}
