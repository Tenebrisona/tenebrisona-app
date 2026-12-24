import type { NativeSoundId } from './native-sounds.js'

const PIXABAY = 'Pixabay Content License'
const CC0 = 'CC0 1.0'

export interface NativeRecording {
  /** Where the part that repeats starts, in seconds. What comes before it is heard once. */
  loop_start?: number
  /** Everyone whose sound is in the file. */
  credits: readonly { author: string; license: string }[]
}

/**
 * The slots whose sound of the app is a recording, `<slot>.ogg` in resources/audio/native.
 * A copy of the app without the file plays the synthesizer. How the files are made is in
 * the README of that folder.
 */
export const NATIVE_RECORDINGS: Readonly<Partial<Record<NativeSoundId, NativeRecording>>> = {
  'mythos.level1_bed': { credits: [{ author: 'freesound_community', license: PIXABAY }] },
  'mythos.level2_drone': { credits: [{ author: 'kkenny101', license: CC0 }] },
  'mythos.level3_ambience': { credits: [{ author: 'Resaural', license: CC0 }] },
  'mythos.level3_heartbeat': { credits: [{ author: 'Tomas_Herudek', license: PIXABAY }] },
  'mythos.vacuum_hum': { credits: [{ author: 'AudioPapkin', license: PIXABAY }] },
  'sanity.whispers_mid': { credits: [{ author: 'helamangile', license: PIXABAY }] },
  'sanity.whispers_panic': { credits: [{ author: 'unfa', license: CC0 }, { author: 'geoneo0', license: CC0 }] },
  'sanity.vinyl_glitch': { credits: [{ author: 'freesound_community', license: PIXABAY }] },
  'madness.paranoia_steps': { credits: [{ author: 'thomasanthony321', license: CC0 }] },
  'madness.sensory_tinnitus': { credits: [{ author: 'deleted_user_9482149', license: CC0 }] },
  'madness.violence_heartbeat': { credits: [{ author: 'izafi_', license: PIXABAY }, { author: 'craigsmith', license: CC0 }] },
  // The blow under water is heard once
  'madness.amnesia_void': {
    loop_start: 5,
    credits: [{ author: 'SoundReality', license: PIXABAY }, { author: 'AudioPapkin', license: PIXABAY }, { author: 'PappaBert', license: CC0 }]
  },
  'madness.phobia_sting': { credits: [{ author: 'zombieallen', license: CC0 }] },
  'madness.hysteria_voices': { credits: [{ author: 'freesound_community', license: PIXABAY }, { author: 'rydra_wong', license: CC0 }] },
  'madness.scar_whisper': { credits: [{ author: 'PappaBert', license: CC0 }] },
  // The heart speeds up once, and then stays at its fastest
  'push.tension_loop': {
    loop_start: 13.11717,
    credits: [{ author: 'Tomas_Herudek', license: PIXABAY }, { author: 'Yarzur_ofc', license: PIXABAY }, { author: 'craigsmith', license: CC0 }]
  },
  'push.success_chord': { credits: [{ author: 'freesound_community', license: PIXABAY }] },
  'push.fail_impact': { credits: [{ author: 'SoundReality', license: PIXABAY }] }
}
