import type { FileProblem } from '../../audio/NativeSounds'
import { slotOf } from '../../audio/native-sound-slots'
import { formatNumber, t, tn } from '../../shared/i18n'
import { NATIVE_SOUND_IDS, NATIVE_SOUND_RULES } from '../../shared/native-sounds'
import type { NativeSoundConfig, NativeSoundId, NativeSoundParam } from '../../shared/native-sounds'

/** What Efeitos Nativos shows. The rest is in Efeitos Psicológicos. */
export const NATIVE_TAB_MODULES = ['mythos', 'push', 'chase'] as const
const isInNativeTab = (id: NativeSoundId) => (NATIVE_TAB_MODULES as readonly string[]).includes(slotOf(id).module)
export const NATIVE_TAB_SLOTS = NATIVE_SOUND_IDS.filter(isInNativeTab)
export const PSYCHOLOGICAL_TAB_SLOTS = NATIVE_SOUND_IDS.filter((id) => !isInNativeTab(id))
/** The name of the tab where the slot is. */
export const tabOf = (id: NativeSoundId): string => t(isInNativeTab(id) ? 'library.tabNative' : 'psychological.title')

/** What is wrong with a file, whatever plays it. */
export function fileProblemText(problem: FileProblem, isLoop: boolean): string {
  const limit = problem !== 'too_long' ? '' : t(isLoop ? 'nativeSounds.loopLimit' : 'nativeSounds.onceLimit')
  return `${t(`nativeSounds.problem.${problem}`)}${limit}`
}

/** What is wrong with the file of a slot, and what plays meanwhile. */
export const problemText = (id: NativeSoundId, problem: FileProblem): string =>
  `${fileProblemText(problem, NATIVE_SOUND_RULES[id].isLoop)}${t('nativeSounds.meanwhile')}`

export function paramText({ unit, step }: NativeSoundParam, value: number): string {
  const digits = step >= 1 ? 0 : step >= 0.1 ? 1 : 2
  const number = formatNumber(value, { minimumFractionDigits: digits, maximumFractionDigits: digits })
  if (unit === 'st') return tn('nativeSounds.semitones', Math.abs(value) === 1 ? 1 : 2, { value: number })
  return unit === '' ? number : `${number} ${unit === 'bpm' ? 'BPM' : unit}`
}

export function isDefault({ slot_id, mode, custom_asset_id, volume, enabled, dsp_params }: NativeSoundConfig): boolean {
  const rules = NATIVE_SOUND_RULES[slot_id]
  return mode === 'synthetic' && custom_asset_id === null && volume === rules.volume && enabled === rules.enabled &&
    rules.params.every((param) => dsp_params[param.id] === param.default)
}
