import { t, tn } from './i18n/index.js'
import type { MythosLevel, SanityThreshold } from './types/audio.types.js'
import type { Bout, BoutKind, MindPhase } from './types/sanity.types.js'

export const boutLabel = (kind: BoutKind): string => t(`game.bout_${kind}`)

/** What the page of the player says of it, in the phone. */
export const boutOmen = (kind: BoutKind): string => t(`game.boutOmen_${kind}`)

/** For where the whole name of the table does not fit. */
export const boutShortLabel = (kind: BoutKind): string => t(`game.boutShort_${kind}`)

/** What each threshold does to the sound of the group. */
export const thresholdLabel = (threshold: SanityThreshold): string => t(`game.threshold_${threshold}`)

export const MYTHOS_NUMERALS: Record<MythosLevel, string> = { 1: 'I', 2: 'II', 3: 'III' }

export const mythosName = (level: MythosLevel): string => t(`game.mythos${level}`)

export function describePhase(phase: MindPhase): string {
  switch (phase.name) {
    case 'sane':
      return t('game.mindStable')
    case 'int_check':
      return t('game.intPending')
    case 'bout_due':
      return t(phase.insanity.type === 'temporary' ? 'game.temporaryBoutDue' : 'game.indefiniteBoutDue')
    case 'bout':
      return t('game.inBout', { bout: describeBout(phase.bout) })
    case 'latent':
      return phase.insanity.type === 'temporary' ? tn('game.temporaryFor', phase.insanity.hours) : t('game.indefinite')
    case 'permanent':
      return t('game.permanent')
  }
}

export const describeBout = ({ kind, rounds }: Bout): string => tn('game.boutRounds', rounds, { bout: boutShortLabel(kind) })

/** The same as `describePhase`, for where there is room for two words. */
export function describePhaseBriefly(phase: MindPhase): string {
  switch (phase.name) {
    case 'sane':
      return t('game.briefStable')
    case 'int_check':
      return t('game.briefIntCheck')
    case 'bout_due':
      return t('game.briefBoutDue')
    case 'bout':
      return t('game.briefInBout')
    case 'latent':
      return phase.insanity.type === 'temporary'
        ? t('game.briefTemporary', { hours: phase.insanity.hours })
        : t('game.briefIndefinite')
    case 'permanent':
      return t('game.briefPermanent')
  }
}
