import type { StingerPoolId, StingMoment } from './psychological.js'
import type { SoundSourceId } from './sound-sources.js'

export interface AppStinger {
  pool_id: StingerPoolId
  /** When it plays in its bout. Left out, at any moment. */
  moment?: StingMoment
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
 * Keeper has none, in turn with the native slot of the pool. What happens once in a bout, such as a fall, only opens it.
 */
export const APP_STINGERS = {
  amnesia_01: { pool_id: 'amnesia', moment: 'opening', sources: ['fs-346181', 'fs-504641'] },
  amnesia_02: { pool_id: 'amnesia', moment: 'after', sources: ['fs-539880', 'fs-877023'] },
  amnesia_03: { pool_id: 'amnesia', moment: 'after', sources: ['fs-541812', 'fs-175944'] },
  psychosomatic_disability_01: { pool_id: 'psychosomatic_disability', moment: 'opening', sources: ['fs-377208', 'mixkit'] },
  psychosomatic_disability_02: { pool_id: 'psychosomatic_disability', moment: 'after', sources: ['usc-wheezing', 'fs-667164', 'usc-heartbeat'] },
  psychosomatic_disability_03: { pool_id: 'psychosomatic_disability', moment: 'after', sources: ['fs-554906', 'usc-r15-45'] },
  violence_01: { pool_id: 'violence', moment: 'opening', sources: ['fs-115919', 'usc-r22-45'] },
  violence_02: { pool_id: 'violence', sources: ['usc-r15-34', 'usc-r15-33', 'usc-heartbeat-fast', 'usc-r17-49', 'usc-ram'] },
  violence_03: { pool_id: 'violence', moment: 'after', sources: ['usc-r17-49', 'usc-ram', 'usc-r19-16', 'usc-r15-33'] },
  paranoia_01: { pool_id: 'paranoia', moment: 'after', sources: ['usc-r10-09', 'usc-r22-45'] },
  paranoia_02: { pool_id: 'paranoia', moment: 'opening', sources: ['fs-509108', 'fs-862613'] },
  paranoia_03: { pool_id: 'paranoia', moment: 'after', sources: ['fs-175944'] },
  significant_person_01: { pool_id: 'significant_person', moment: 'opening', sources: ['usc-r15-43'] },
  significant_person_02: { pool_id: 'significant_person', moment: 'after', sources: ['fs-518568'] },
  significant_person_03: { pool_id: 'significant_person', moment: 'after', sources: ['usc-r22-12', 'usc-r15-43', 'fs-554906'] },
  faint_01: { pool_id: 'faint', moment: 'opening', sources: ['fs-483234', 'fs-417994', 'fs-504641'] },
  faint_02: { pool_id: 'faint', moment: 'opening', sources: ['fs-710369', 'fs-504641', 'fs-667164', 'usc-heartbeat', 'fs-658410', 'fs-673424', 'fs-456698'] },
  faint_03: { pool_id: 'faint', moment: 'after', sources: ['fs-710369', 'mixkit'] },
  faint_04: { pool_id: 'faint', moment: 'after', sources: ['fs-667164', 'usc-heartbeat', 'fs-504641'] },
  faint_05: { pool_id: 'faint', moment: 'after', sources: ['fs-432331', 'fs-667164', 'usc-heartbeat', 'fs-504641', 'usc-r15-52'] },
  flee_01: { pool_id: 'flee', moment: 'after', sources: ['fs-51163'] },
  flee_02: { pool_id: 'flee', moment: 'after', sources: ['fs-534473', 'usc-heartbeat-fast', 'fs-667164'] },
  flee_03: { pool_id: 'flee', moment: 'opening', sources: ['fs-389811', 'usc-r09-12', 'fs-51163'] },
  hysteria_01: { pool_id: 'hysteria', moment: 'after', sources: ['fs-462251'] },
  hysteria_02: { pool_id: 'hysteria', moment: 'opening', sources: ['fs-465946', 'fs-763616', 'usc-g51-09'] },
  hysteria_03: { pool_id: 'hysteria', moment: 'after', sources: ['usc-r15-43', 'usc-woman-screams'] },
  phobia_01: { pool_id: 'phobia', moment: 'opening', sources: ['fs-805599', 'fs-725208', 'fs-867608'] },
  phobia_02: { pool_id: 'phobia', moment: 'after', sources: ['usc-r29-31', 'usc-r15-55', 'usc-r15-47'] },
  phobia_03: { pool_id: 'phobia', sources: ['fs-460042', 'usc-r15-55', 'usc-heartbeat', 'fs-867608'] },
  mania_01: { pool_id: 'mania', moment: 'after', sources: ['fs-337087', 'fs-134059'] },
  mania_02: { pool_id: 'mania', moment: 'after', sources: ['fs-874974', 'fs-521586', 'usc-r28-22'] },
  mania_03: { pool_id: 'mania', sources: ['fs-175944', 'fs-874974'] },
  loss_minor_01: { pool_id: 'loss_minor', sources: ['fs-867608'] },
  loss_minor_02: { pool_id: 'loss_minor', sources: ['fs-662225'] },
  loss_minor_03: { pool_id: 'loss_minor', sources: ['fs-423171', 'fs-554906'] },
  loss_major_01: { pool_id: 'loss_major', sources: ['fs-371194', 'usc-ram', 'usc-r29-34', 'fs-441593'] },
  loss_major_02: { pool_id: 'loss_major', sources: ['fs-805634', 'fs-673424'] },
  loss_major_03: { pool_id: 'loss_major', sources: ['usc-ram', 'fs-441593', 'fs-460042', 'fs-805634', 'fs-554307', 'fs-456698'] }
} as const satisfies Record<string, AppStinger>

export type AppStingerId = keyof typeof APP_STINGERS
export const APP_STINGER_IDS = Object.keys(APP_STINGERS) as AppStingerId[]
export const isAppStingerId = (value: string): value is AppStingerId => Object.hasOwn(APP_STINGERS, value)
