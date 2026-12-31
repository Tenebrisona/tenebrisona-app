import type { Mind, SanityEvent } from '../shared/types/sanity.types'
import type { Practice } from '../shared/types/epilogue.types'
import { canGainSanity, hasSonicScar, maxSanity, sanityReducer } from './sanity-rules'

export const REWARD_SIDES = [3, 4, 6, 8, 10, 20] as const

/** The dice that the Keeper gives to the whole table. Each player rolls their own. */
export interface RewardDice {
  count: number
  sides: number
  bonus: number
}

export interface PracticeOptions {
  reward: RewardDice
  /** 1D100 up to this is progress in the institution. The Keeper moves it from 5 to 95. */
  institutionOdds: number
  /** Psychoanalysis of who treats. */
  analystSkill: number
  /** The investigator turns to their key connection. */
  hasConnection: boolean
}

export const DEFAULT_OPTIONS: PracticeOptions = {
  reward: { count: 1, sides: 6, bonus: 0 },
  institutionOdds: 50,
  analystSkill: 50,
  hasConnection: false
}

export const REWARD_COUNT = { min: 1, max: 10 } as const
export const REWARD_BONUS = { min: 0, max: 20 } as const
export const INSTITUTION_ODDS = { min: 5, max: 95 } as const
export const ANALYST_SKILL = { min: 1, max: 99 } as const

/** What each roll of a practice is for. */
export type DieUse = 'reward' | 'mastery' | 'treatment' | 'analyst' | 'gain' | 'loss' | 'sanity'

export interface DiceRoll {
  use: DieUse
  count: number
  sides: number
  /** Added to the dice after they fall. */
  bonus: number
  /** The app rolls the tens twice and keeps the lower one. */
  hasBonusDie?: boolean
  /** What 1D100 must not go over, when the roll is a test. */
  target?: number
}

export type Dice = Partial<Record<DieUse, number>>

export interface Outcome {
  /** In the order in which they happen. Empty when nothing changes. */
  events: SanityEvent[]
  from: number
  to: number
  isCured: boolean
  hasLostConnection: boolean
  /** 96 to 100: no other attempt in the next month. */
  isSetback: boolean
}

const ONLY_INDEFINITE: Practice[] = ['private_care', 'institution', 'let_go']

export function canPractice(practice: Practice, mind: Mind): boolean {
  if (mind.phase.name === 'permanent') return false
  if (ONLY_INDEFINITE.includes(practice)) return hasSonicScar(mind)
  // Sanity at the maximum has nothing to win, but a treatment can still cure
  return canGainSanity(mind) || (hasSonicScar(mind) && practice === 'self_help')
}

const d = (use: DieUse, count: number, sides: number, more: Partial<DiceRoll> = {}): DiceRoll => ({ use, count, sides, bonus: 0, ...more })

export const isRolled = ({ count, sides }: DiceRoll, value: number | undefined): value is number =>
  value !== undefined && Number.isInteger(value) && value >= count && value <= count * sides

/** 100 always fails, and 1 never does. */
const isSuccess = (roll: number, target: number) => roll === 1 || (roll !== 100 && roll <= target)
/** 96 to 100 for who has less than 50. */
const isFumble = (roll: number, target: number) => roll >= (target < 50 ? 96 : 100)

const withGain = (mind: Mind, amount: number) => Math.min(maxSanity(mind.mythos), mind.sanity + amount)

/** The rolls of a practice that the dice so far ask for, in order. The last ones appear as the first ones fall. */
export function rollsFor(practice: Practice, mind: Mind, options: PracticeOptions, dice: Dice): DiceRoll[] {
  switch (practice) {
    case 'reward':
      return [d('reward', options.reward.count, options.reward.sides, { bonus: options.reward.bonus })]
    case 'mastery':
      return [d('mastery', 2, 6)]
    case 'let_go':
      return []
    case 'private_care':
    case 'institution': {
      const first = d('treatment', 1, 100)
      if (!isRolled(first, dice.treatment)) return [first]
      if (dice.treatment > 95) return [first, d('loss', 1, 6)]
      if (dice.treatment > (practice === 'institution' ? options.institutionOdds : 95)) return [first]
      const gain = d('gain', 1, 3)
      if (!isRolled(gain, dice.gain)) return [first, gain]
      return [first, gain, d('sanity', 1, 100, { target: withGain(mind, dice.gain) })]
    }
    case 'psychotherapy': {
      const first = d('analyst', 1, 100, { target: options.analystSkill })
      if (!isRolled(first, dice.analyst)) return [first]
      if (isSuccess(dice.analyst, options.analystSkill)) return [first, d('gain', 1, 3)]
      return isFumble(dice.analyst, options.analystSkill) ? [first, d('loss', 1, 6)] : [first]
    }
    case 'self_help': {
      const first = d('sanity', 1, 100, { target: mind.sanity, hasBonusDie: options.hasConnection })
      return isRolled(first, dice.sanity) && isSuccess(dice.sanity, mind.sanity) ? [first, d('gain', 1, 6)] : [first]
    }
  }
}

/** What the practice does to the mind. Null while a roll is missing, or is not possible with those dice. */
export function outcomeOf(practice: Practice, mind: Mind, options: PracticeOptions, dice: Dice): Outcome | null {
  if (!canPractice(practice, mind)) return null
  const rolls = rollsFor(practice, mind, options, dice)
  if (!rolls.every((roll) => isRolled(roll, dice[roll.use]))) return null
  const total = (...uses: DieUse[]) =>
    rolls.filter(({ use }) => uses.includes(use)).reduce((sum, { use, bonus }) => sum + (dice[use] ?? 0) + bonus, 0)

  const passed = (use: DieUse) => {
    const roll = rolls.find((candidate) => candidate.use === use)
    return roll?.target !== undefined && isSuccess(dice[use] ?? 100, roll.target)
  }
  const isTreatment = practice === 'private_care' || practice === 'institution'
  const hasFailedAlone = practice === 'self_help' && !passed('sanity')
  const gain = total('reward', 'mastery', 'gain')
  const loss = hasFailedAlone ? 1 : total('loss')
  const isCured = hasSonicScar(mind) && (
    practice === 'let_go' ||
    (isTreatment && passed('sanity')) ||
    (practice === 'self_help' && options.hasConnection && passed('sanity'))
  )

  const events: SanityEvent[] = []
  if (gain > 0 && canGainSanity(mind)) events.push({ type: 'sanity_gained', amount: gain })
  // Between two chapters nobody has a bout: a correction never brings one
  if (loss > 0) events.push({ type: 'sanity_corrected', sanity: Math.max(0, mind.sanity - loss) })
  if (isCured) events.push({ type: 'indefinite_insanity_cured' })
  return {
    events,
    from: mind.sanity,
    to: events.reduce(sanityReducer, mind).sanity,
    isCured,
    hasLostConnection: hasFailedAlone && options.hasConnection,
    isSetback: isTreatment && loss > 0
  }
}

const roll = (sides: number, random: () => number) => 1 + Math.floor(random() * sides)

function rollD100(hasBonusDie: boolean, random: () => number): number {
  const units = Math.floor(random() * 10)
  const withTens = () => (Math.floor(random() * 10) * 10 + units) || 100
  return hasBonusDie ? Math.min(withTens(), withTens()) : withTens()
}

/** Rolls all that is missing. What somebody already typed stays. */
export function rollMissing(
  practice: Practice, mind: Mind, options: PracticeOptions, dice: Dice, random: () => number = Math.random
): Dice {
  const next = { ...dice }
  for (;;) {
    const missing = rollsFor(practice, mind, options, next).find((candidate) => !isRolled(candidate, next[candidate.use]))
    if (!missing) return next
    next[missing.use] = missing.sides === 100
      ? rollD100(missing.hasBonusDie === true, random)
      : Array.from({ length: missing.count }, () => roll(missing.sides, random)).reduce((sum, value) => sum + value, 0)
  }
}

/** The end of a chapter: a good sleep, and no roll or bout left to answer. An indefinite insanity goes on. */
export function closingEvents(mind: Mind): SanityEvent[] {
  const { phase } = mind
  const events: SanityEvent[] = []
  if (phase.name === 'int_check') events.push({ type: 'int_check_failed' })
  if ('insanity' in phase) {
    if (phase.insanity.type === 'temporary') events.push({ type: 'temporary_insanity_ended' })
    else if (phase.name === 'bout_due') events.push({ type: 'bout_started', kind: 'amnesia', rounds: 1 }, { type: 'bout_ended' })
    else if (phase.name === 'bout') events.push({ type: 'bout_ended' })
  }
  events.push({ type: 'day_ended' })
  return events
}
