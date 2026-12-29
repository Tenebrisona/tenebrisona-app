import type { Investigator } from '../shared/types/investigation.types'
import type { Insanity, Mind, MindPhase, SanityEvent } from '../shared/types/sanity.types'

const MAX_SANITY = 99
const INT_CHECK_LOSS = 5

export function maxSanity(mythos: number): number {
  return MAX_SANITY - mythos
}

function clampInteger(value: number, max: number): number {
  return Number.isNaN(value) ? 0 : Math.trunc(Math.min(Math.max(value, 0), max))
}

const isAmount = (value: number) => Number.isInteger(value) && value > 0
const isD10 = (value: number) => Number.isInteger(value) && value >= 1 && value <= 10

export function createMind(sanity: number, mythos = 0): Mind {
  const clampedMythos = clampInteger(mythos, MAX_SANITY)
  const points = clampInteger(sanity, maxSanity(clampedMythos))
  return {
    sanity: points,
    mythos: clampedMythos,
    dayStart: points,
    dayLoss: 0,
    phase: { name: points === 0 ? 'permanent' : 'sane' }
  }
}

function insanityOf(phase: MindPhase): Insanity | undefined {
  return 'insanity' in phase ? phase.insanity : undefined
}

/** A fifth of the day's Sanity, compared in integers to avoid rounding. */
const hasLostFifthOfDay = ({ dayStart, dayLoss }: Pick<Mind, 'dayStart' | 'dayLoss'>) => dayLoss > 0 && dayLoss * 5 >= dayStart

/** 5 or more at once, the loss that completes a fifth of the day, or the one that takes the last point. */
export function isTraumaticLoss(before: Mind, amount: number): boolean {
  const after = { dayStart: before.dayStart, dayLoss: before.dayLoss + amount }
  return amount >= INT_CHECK_LOSS || amount >= before.sanity || (hasLostFifthOfDay(after) && !hasLostFifthOfDay(before))
}

function phaseAfterLoss(mind: Mind, sanity: number, dayLoss: number, amount: number): MindPhase {
  if (sanity === 0) return { name: 'permanent' }
  if (hasLostFifthOfDay({ dayStart: mind.dayStart, dayLoss })) {
    return { name: 'bout_due', insanity: { type: 'indefinite' } }
  }
  if (mind.phase.name === 'latent') return { name: 'bout_due', insanity: mind.phase.insanity }
  return amount >= INT_CHECK_LOSS ? { name: 'int_check' } : mind.phase
}

export function sanityReducer(mind: Mind, event: SanityEvent): Mind {
  const { phase } = mind

  switch (event.type) {
    case 'sanity_lost': {
      if (!isAmount(event.amount) || !canLoseSanity(mind)) return mind
      const sanity = Math.max(0, mind.sanity - event.amount)
      const dayLoss = mind.dayLoss + mind.sanity - sanity
      return { ...mind, sanity, dayLoss, phase: phaseAfterLoss(mind, sanity, dayLoss, event.amount) }
    }

    case 'sanity_gained': {
      if (!isAmount(event.amount) || !canGainSanity(mind)) return mind
      return { ...mind, sanity: Math.min(maxSanity(mind.mythos), mind.sanity + event.amount) }
    }

    case 'sanity_corrected': {
      if (!Number.isInteger(event.sanity)) return mind
      const sanity = clampInteger(event.sanity, maxSanity(mind.mythos))
      let next = phase
      if (sanity === 0) next = { name: 'permanent' }
      else if (phase.name === 'permanent') next = { name: 'sane' }
      const unchanged =
        sanity === mind.sanity && sanity === mind.dayStart && mind.dayLoss === 0 && next === phase
      return unchanged ? mind : { ...mind, sanity, dayStart: sanity, dayLoss: 0, phase: next }
    }

    case 'mythos_changed': {
      if (!Number.isInteger(event.mythos)) return mind
      const mythos = clampInteger(event.mythos, MAX_SANITY)
      if (mythos === mind.mythos) return mind
      const sanity = Math.min(mind.sanity, maxSanity(mythos))
      return { ...mind, mythos, sanity, phase: sanity === 0 ? { name: 'permanent' } : phase }
    }

    case 'int_check_passed':
      if (phase.name !== 'int_check' || !isD10(event.hours)) return mind
      return {
        ...mind,
        phase: { name: 'bout_due', insanity: { type: 'temporary', hours: event.hours } }
      }

    case 'int_check_failed':
      return phase.name === 'int_check' ? { ...mind, phase: { name: 'sane' } } : mind

    case 'bout_started': {
      if (phase.name !== 'bout_due' && phase.name !== 'latent') return mind
      if (!isD10(event.rounds)) return mind
      const bout = { kind: event.kind, rounds: event.rounds }
      return { ...mind, phase: { name: 'bout', insanity: phase.insanity, bout } }
    }

    case 'bout_forced': {
      if (phase.name !== 'sane' || !isD10(event.rounds) || !isD10(event.hours)) return mind
      const bout = { kind: event.kind, rounds: event.rounds }
      return { ...mind, phase: { name: 'bout', insanity: { type: 'temporary', hours: event.hours }, bout } }
    }

    case 'bout_ended':
      return phase.name === 'bout'
        ? { ...mind, phase: { name: 'latent', insanity: phase.insanity } }
        : mind

    case 'day_ended':
      if (phase.name === 'permanent') return mind
      if (mind.dayStart === mind.sanity && mind.dayLoss === 0) return mind
      return { ...mind, dayStart: mind.sanity, dayLoss: 0 }

    case 'temporary_insanity_ended':
      return insanityOf(phase)?.type === 'temporary' ? { ...mind, phase: { name: 'sane' } } : mind

    case 'indefinite_insanity_cured':
      // Restarts the day count, so that an old loss does not trigger it again.
      return insanityOf(phase)?.type === 'indefinite'
        ? { ...mind, dayStart: mind.sanity, dayLoss: 0, phase: { name: 'sane' } }
        : mind

    case 'temporary_insanity_set':
      return (phase.name === 'sane' || phase.name === 'int_check') && isD10(event.hours)
        ? { ...mind, phase: { name: 'latent', insanity: { type: 'temporary', hours: event.hours } } }
        : mind

    case 'indefinite_insanity_set': {
      if (phase.name === 'permanent' || insanityOf(phase)?.type === 'indefinite') return mind
      const insanity = { type: 'indefinite' } as const
      return { ...mind, phase: 'insanity' in phase ? { ...phase, insanity } : { name: 'latent', insanity } }
    }

    case 'day_loss_set': {
      if (!Number.isInteger(event.dayLoss) || phase.name === 'permanent') return mind
      const dayLoss = clampInteger(event.dayLoss, MAX_SANITY)
      // The day began with what is left and what was lost
      return dayLoss === mind.dayLoss ? mind : { ...mind, dayLoss, dayStart: Math.min(MAX_SANITY, mind.sanity + dayLoss) }
    }
  }
}

/** Only death does not come from the mind. */
export function statusOf(mind: Mind, isDead: boolean): Investigator['status'] {
  if (isDead) return 'dead'
  return insanityOf(mind.phase) || mind.phase.name === 'permanent' ? 'insane' : 'alive'
}

/** False while a bout protects the investigator, and after permanent insanity. */
export function canLoseSanity(mind: Mind): boolean {
  const { name } = mind.phase
  return name !== 'bout_due' && name !== 'bout' && name !== 'permanent'
}

/** False at the maximum that the Mythos skill allows, and after permanent insanity. */
export function canGainSanity(mind: Mind): boolean {
  return mind.phase.name !== 'permanent' && mind.sanity < maxSanity(mind.mythos)
}

/** Indefinite insanity leaves a sonic scar until it is cured. */
export function hasSonicScar(mind: Mind): boolean {
  return insanityOf(mind.phase)?.type === 'indefinite'
}

/** The Keeper has something to decide: the INT roll, or the bout that has not started. */
export function needsDecision(mind: Mind): boolean {
  return mind.phase.name === 'int_check' || mind.phase.name === 'bout_due'
}
