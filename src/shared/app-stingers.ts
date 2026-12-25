import type { StingerPoolId } from './psychological.js'
import type { SoundSourceId } from './sound-sources.js'

export interface AppStinger {
  pool_id: StingerPoolId
  /** Everything that is in the file. */
  sources: readonly SoundSourceId[]
}

/** The files of a pool are level with each other, and this puts them level with the other sounds. */
export const APP_STINGER_VOLUME: Readonly<Record<StingerPoolId, number>> = {
  amnesia: 0.72,
  psychosomatic_disability: 0.7,
  violence: 0.9,
  paranoia: 0.75,
  significant_person: 0.75,
  faint: 0.8,
  flee: 0.88,
  hysteria: 0.82,
  phobia: 0.85,
  mania: 0.85,
  loss_minor: 0.82,
  loss_major: 0.95
}

/**
 * The stings of the app, `stingers/<id>.ogg` in resources/audio/native. They play in the pools where the
 * Keeper has none, in turn with the native slot of the pool.
 */
export const APP_STINGERS = {
  amnesia_01: { pool_id: 'amnesia', sources: ['fs-346181', 'mixkit'] },
  amnesia_02: { pool_id: 'amnesia', sources: ['fs-539880', 'fs-877023'] },
  amnesia_03: { pool_id: 'amnesia', sources: ['fs-541812', 'fs-175944'] },
  psychosomatic_disability_01: { pool_id: 'psychosomatic_disability', sources: ['fs-377208', 'mixkit'] },
  psychosomatic_disability_02: { pool_id: 'psychosomatic_disability', sources: ['fs-860375'] },
  psychosomatic_disability_03: { pool_id: 'psychosomatic_disability', sources: ['fs-482826', 'fs-2415'] },
  violence_01: { pool_id: 'violence', sources: ['fs-115919'] },
  violence_02: { pool_id: 'violence', sources: ['fs-370036', 'mixkit'] },
  violence_03: { pool_id: 'violence', sources: ['fs-842169', 'fs-844098'] },
  paranoia_01: { pool_id: 'paranoia', sources: ['fs-485421', 'fs-506665'] },
  paranoia_02: { pool_id: 'paranoia', sources: ['fs-509108', 'fs-862613'] },
  paranoia_03: { pool_id: 'paranoia', sources: ['fs-175944'] },
  significant_person_01: { pool_id: 'significant_person', sources: ['fs-468074'] },
  significant_person_02: { pool_id: 'significant_person', sources: ['fs-518568'] },
  significant_person_03: { pool_id: 'significant_person', sources: ['fs-651545', 'fs-650064'] },
  faint_01: { pool_id: 'faint', sources: ['fs-483234', 'mixkit'] },
  faint_02: { pool_id: 'faint', sources: ['mixkit'] },
  faint_03: { pool_id: 'faint', sources: ['fs-710369', 'mixkit'] },
  flee_01: { pool_id: 'flee', sources: ['fs-51163'] },
  flee_02: { pool_id: 'flee', sources: ['fs-534473', 'mixkit'] },
  flee_03: { pool_id: 'flee', sources: ['fs-389811', 'mixkit'] },
  hysteria_01: { pool_id: 'hysteria', sources: ['fs-462251'] },
  hysteria_02: { pool_id: 'hysteria', sources: ['fs-465946', 'fs-763616', 'mixkit'] },
  hysteria_03: { pool_id: 'hysteria', sources: ['fs-482807', 'fs-570725'] },
  phobia_01: { pool_id: 'phobia', sources: ['fs-237282'] },
  phobia_02: { pool_id: 'phobia', sources: ['fs-830466'] },
  phobia_03: { pool_id: 'phobia', sources: ['mixkit', 'fs-460042'] },
  mania_01: { pool_id: 'mania', sources: ['fs-337087', 'fs-134059'] },
  mania_02: { pool_id: 'mania', sources: ['fs-874974', 'fs-260780'] },
  mania_03: { pool_id: 'mania', sources: ['fs-175944', 'mixkit'] },
  loss_minor_01: { pool_id: 'loss_minor', sources: ['fs-867608'] },
  loss_minor_02: { pool_id: 'loss_minor', sources: ['fs-662225'] },
  loss_minor_03: { pool_id: 'loss_minor', sources: ['mixkit', 'fs-423171'] },
  loss_major_01: { pool_id: 'loss_major', sources: ['fs-371194', 'mixkit'] },
  loss_major_02: { pool_id: 'loss_major', sources: ['fs-805634', 'fs-673424'] },
  loss_major_03: { pool_id: 'loss_major', sources: ['fs-570725', 'fs-860375', 'fs-456698'] }
} as const satisfies Record<string, AppStinger>

export type AppStingerId = keyof typeof APP_STINGERS
export const APP_STINGER_IDS = Object.keys(APP_STINGERS) as AppStingerId[]
export const isAppStingerId = (value: string): value is AppStingerId => Object.hasOwn(APP_STINGERS, value)
