import {
  playCollapse, playFuneralBell, playGlassShard, playImpact, playLostTune, playReliefChord, playScare, playShiver, playSobbingWind,
  playTrauma, startDrone, startFootsteps, startGrowl, startHeartbeat, startIndustrialPulse, startLaughter, startResidualHum,
  startRoomTone, startRunning, startSpiral, startSuspense, startTinnitus, startWhispers
} from './sounds'
import type { SoundHandle } from './sounds'
import type { NativeSoundId } from '../shared/native-sounds'

export interface SynthOptions {
  /** A parameter of the slot. */
  param: (id: string) => number
  /** How long the sound is needed, for the ones that have an end. */
  seconds: number
  /** Seconds since the sound began, when it starts again with other parameters. */
  elapsed: number
  onEnded: () => void
}

type Synth = (ctx: BaseAudioContext, to: AudioNode, options: SynthOptions) => SoundHandle

/** Several sounds as one. It ends with the last of them. */
function together(onEnded: () => void, ...starts: ((onEnded: () => void) => SoundHandle)[]): SoundHandle {
  let left = starts.length
  const sounds = starts.map((start) => start(() => {
    left--
    if (left === 0) onEnded()
  }))
  return { stop: (fadeSeconds) => sounds.forEach((sound) => sound.stop(fadeSeconds)) }
}

const whispers = (param: SynthOptions['param']) => ({ mouths: param('mouths'), maxPause: param('max_pause_seconds') })

/** The slots that are a sound of their own. The scratched record is an effect on the music: see RecordSkips. */
export type SoundSlotId = Exclude<NativeSoundId, 'sanity.vinyl_glitch'>

/** What each slot plays without a file. */
export const NATIVE_SYNTHS: Record<SoundSlotId, Synth> = {
  'mythos.level1_bed': startRoomTone,
  'mythos.level2_drone': (ctx, to, { param }) => startDrone(ctx, to, { pitch: param('pitch_hz') }),
  'mythos.level3_heartbeat': (ctx, to, { param }) => startHeartbeat(ctx, to, { bpm: param('bpm'), drive: param('drive') }),
  'mythos.level3_industrial': (ctx, to, { param }) => startIndustrialPulse(ctx, to, { bpm: param('bpm') }),
  'mythos.vacuum_hum': (ctx, to, { param }) => startResidualHum(ctx, to, { pitch: param('pitch_hz') }),
  'sanity.whispers_mid': (ctx, to, { param }) => startWhispers(ctx, to, { sparse: true, ...whispers(param) }),
  'sanity.whispers_panic': (ctx, to, { param }) => startWhispers(ctx, to, { sharp: true, ...whispers(param) }),
  'madness.paranoia_steps': (ctx, to, { param, seconds, onEnded }) => startFootsteps(ctx, to, {
    seconds, onEnded, walkInterval: param('walk_seconds'), runInterval: param('run_seconds'), orbitSeconds: param('orbit_seconds')
  }),
  'madness.sensory_tinnitus': (ctx, to, { param }) => startTinnitus(ctx, to, { pitch: param('pitch_hz') }),
  'madness.violence_heartbeat': (ctx, to, { param, onEnded }) => together(onEnded,
    () => startHeartbeat(ctx, to, { bpm: param('bpm'), drive: param('drive') }),
    () => startGrowl(ctx, to)
  ),
  'madness.amnesia_void': (ctx, to, { param, onEnded }) => together(onEnded,
    () => startResidualHum(ctx, to, { pitch: param('pitch_hz') }),
    (onEnded) => playLostTune(ctx, to, { onEnded }),
    () => startWhispers(ctx, to, { sparse: true, ...whispers(param) })
  ),
  'madness.phobia_sting': (ctx, to, { param, onEnded }) => together(onEnded,
    (onEnded) => playScare(ctx, to, { onEnded }),
    () => startHeartbeat(ctx, to, { bpm: param('bpm'), breath: true }),
    () => startWhispers(ctx, to, { sharp: true })
  ),
  'madness.hysteria_voices': (ctx, to, { param, seconds, onEnded }) => together(onEnded,
    (onEnded) => playGlassShard(ctx, to, { onEnded }),
    (onEnded) => playSobbingWind(ctx, to, { seconds, onEnded }),
    () => startLaughter(ctx, to),
    () => startWhispers(ctx, to, { sharp: true, ...whispers(param) })
  ),
  'madness.scar_whisper': (ctx, to, { param }) => startWhispers(ctx, to, whispers(param)),
  'madness.significant_sobs': (ctx, to, { param, seconds, onEnded }) => together(onEnded,
    (onEnded) => playSobbingWind(ctx, to, { seconds, onEnded }),
    () => startWhispers(ctx, to, { sparse: true, ...whispers(param) })
  ),
  'madness.faint_collapse': (ctx, to, { param, onEnded }) => together(onEnded,
    (onEnded) => playCollapse(ctx, to, { onEnded }),
    () => startHeartbeat(ctx, to, { bpm: param('bpm') })
  ),
  'madness.flee_breath': (ctx, to, { param, onEnded }) => together(onEnded,
    () => startHeartbeat(ctx, to, { bpm: param('bpm'), drive: param('drive'), breath: true }),
    () => startRunning(ctx, to)
  ),
  'madness.mania_pulse': (ctx, to, { param, onEnded }) => together(onEnded,
    () => startIndustrialPulse(ctx, to, { bpm: param('bpm') }),
    () => startSpiral(ctx, to, { bpm: param('bpm') }),
    () => startWhispers(ctx, to, { sharp: true, ...whispers(param) })
  ),
  'psych.loss_minor': (ctx, to, { onEnded }) => playShiver(ctx, to, { onEnded }),
  'psych.loss_major': (ctx, to, { onEnded }) => playTrauma(ctx, to, { onEnded }),
  'psych.loss_tension': (ctx, to, { param }) => startSuspense(ctx, to, { bpm: param('bpm') }),
  'push.tension_loop': (ctx, to, { param, elapsed }) => {
    const [start, top, rise] = [param('start_bpm'), param('top_bpm'), param('rise_seconds')]
    const heart = startHeartbeat(ctx, to, { bpm: start + (top - start) * Math.min(1, elapsed / rise), breath: true })
    heart.setRate(top, Math.max(0, rise - elapsed))
    return heart
  },
  'push.success_chord': (ctx, to, { param, onEnded }) =>
    playReliefChord(ctx, to, { onEnded, transpose: param('transpose'), seconds: param('length_seconds') }),
  'push.fail_impact': (ctx, to, { onEnded }) => together(onEnded,
    (onEnded) => playImpact(ctx, to, { onEnded }),
    (onEnded) => playFuneralBell(ctx, to, { onEnded })
  )
}
