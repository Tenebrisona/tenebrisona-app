import type { MythosLevel, SanityThreshold } from './types/audio.types.js'
import type { Bout, BoutKind, MindPhase } from './types/sanity.types.js'

export const BOUT_LABELS: Record<BoutKind, string> = {
  amnesia: 'Amnésia',
  psychosomatic_disability: 'Deficiência psicossomática',
  violence: 'Violência',
  paranoia: 'Paranoia',
  significant_person: 'Pessoa significativa',
  faint: 'Desmaio',
  flee: 'Fuga em pânico',
  hysteria: 'Histeria',
  phobia: 'Fobia',
  mania: 'Mania'
}

/** What each threshold does to the sound of the group. */
export const THRESHOLD_LABELS: Record<SanityThreshold, string> = {
  normal: 'som limpo',
  stressed: 'som abalado',
  broken: 'som quebrado',
  abyss: 'no abismo'
}

export const MYTHOS_LABELS: Record<MythosLevel, { numeral: string; name: string }> = {
  1: { numeral: 'I', name: 'Investigação' },
  2: { numeral: 'II', name: 'Presságio' },
  3: { numeral: 'III', name: 'Encontro' }
}

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`

export function describePhase(phase: MindPhase): string {
  switch (phase.name) {
    case 'sane':
      return 'Mente estável'
    case 'int_check':
      return 'Falta o teste de INT'
    case 'bout_due':
      return phase.insanity.type === 'temporary' ? 'Insanidade temporária: surto agora' : 'Insanidade indefinida: surto agora'
    case 'bout':
      return `Em surto: ${describeBout(phase.bout)}`
    case 'latent':
      return phase.insanity.type === 'temporary'
        ? `Insanidade temporária, ${plural(phase.insanity.hours, 'hora', 'horas')}`
        : 'Insanidade indefinida'
    case 'permanent':
      return 'Insanidade permanente'
  }
}

export const describeBout = ({ kind, rounds }: Bout): string => `${BOUT_LABELS[kind]}, ${plural(rounds, 'rodada', 'rodadas')}`

/** The same as `describePhase`, for where there is room for two words. */
export function describePhaseBriefly(phase: MindPhase): string {
  switch (phase.name) {
    case 'sane':
      return 'Estável'
    case 'int_check':
      return 'Teste de INT'
    case 'bout_due':
      return 'Surto agora'
    case 'bout':
      return 'Em surto'
    case 'latent':
      return phase.insanity.type === 'temporary' ? `Insano, ${phase.insanity.hours} h` : 'Indefinida'
    case 'permanent':
      return 'Permanente'
  }
}
