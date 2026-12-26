import {
  playCaughtImpact, playCollapse, playEscapeRelief, playFuneralBell, playGlassShard, playImpact, playLostTune, playManeuverSurge, playObstacleCrash, playReliefChord, playScare, playShiver, playSobbingWind,
  playTrauma, startChasePulse, startChasePursuer, startDrone, startFootsteps, startGrowl, startHeartbeat, startIndustrialPulse, startLaughter, startResidualHum,
  startRoomTone, startRunning, startSpiral, startSuspense, startTinnitus, startWhispers
} from './sounds'
import type { PacedHandle, SoundHandle } from './sounds'
import type { NativeSoundId } from '../shared/native-sounds'
import type { ChaseStyle } from '../shared/types/chase.types'

export interface SynthOptions {
  /** A parameter of the slot. */
  param: (id: string) => number
  /** How long the sound is needed, for the ones that have an end. */
  seconds: number
  /** Seconds since the sound began, when it starts again with other parameters. */
  elapsed: number
  /** Left out when the Keeper listens to the slot alone. */
  chase?: { style: ChaseStyle; pace: number }
  onEnded: () => void
}

type Synth = (ctx: BaseAudioContext, to: AudioNode, options: SynthOptions) => SoundHandle & Partial<PacedHandle>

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

/** The heart over the drone: with this, their sum stays under the limiter. */
const ENCOUNTER = 0.75
/** Brings the blow of a failed roll to the top of the tension. */
const BLOW = 0.6
/** A little drive gives the strokes a body that small speakers play too, and the panting is heard from the first breath. */
const SUSPENSE = { drive: 0.2, level: 0.82, breath: true, breathLevel: 2 }

/** A slot of a chase, heard alone. */
const HALFWAY = { style: 'foot', pace: 0.5 } as const

/** What each slot plays without a file nor a recording. */
export const NATIVE_SYNTHS: Record<SoundSlotId, Synth> = {
  'mythos.level1_bed': startRoomTone,
  'mythos.level2_drone': (ctx, to, { param }) => startDrone(ctx, to, { pitch: param('pitch_hz') }),
  'mythos.level3_ambience': (ctx, to, { param }) => startDrone(ctx, to, { pitch: param('pitch_hz') }),
  'mythos.level3_heartbeat': (ctx, to, { param }) => startHeartbeat(ctx, to, { bpm: param('bpm'), drive: param('drive'), level: ENCOUNTER }),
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
    const heart = startHeartbeat(ctx, to, { bpm: start + (top - start) * Math.min(1, elapsed / rise), ...SUSPENSE })
    heart.setRate(top, Math.max(0, rise - elapsed))
    return heart
  },
  'push.success_chord': (ctx, to, { param, onEnded }) =>
    playReliefChord(ctx, to, { onEnded, transpose: param('transpose'), seconds: param('length_seconds') }),
  'push.fail_impact': (ctx, to, { onEnded }) => together(onEnded,
    (onEnded) => playImpact(ctx, to, { onEnded, level: BLOW }),
    (onEnded) => playFuneralBell(ctx, to, { onEnded, level: BLOW })
  ),
  'chase.pulse_loop': (ctx, to, { param, chase = HALFWAY }) =>
    startChasePulse(ctx, to, { ...chase, farBpm: param('far_bpm'), nearBpm: param('near_bpm') }),
  'chase.pursuer_loop': (ctx, to, { chase = HALFWAY }) => startChasePursuer(ctx, to, chase),
  'chase.obstacle_crash': (ctx, to, { chase = HALFWAY, onEnded }) => playObstacleCrash(ctx, to, { style: chase.style, onEnded }),
  'chase.maneuver_surge': (ctx, to, { chase = HALFWAY, onEnded }) => playManeuverSurge(ctx, to, { style: chase.style, onEnded }),
  'chase.escape_relief': (ctx, to, { param, onEnded }) => playEscapeRelief(ctx, to, { onEnded, seconds: param('length_seconds') }),
  'chase.caught_impact': (ctx, to, { onEnded }) => playCaughtImpact(ctx, to, { onEnded })
}
