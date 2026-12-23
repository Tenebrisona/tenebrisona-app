import type { SanityThreshold } from './types/audio.types.js'
import type { BoutKind, MindPhase } from './types/sanity.types.js'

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
      return `Em surto: ${BOUT_LABELS[phase.bout.kind]}, ${plural(phase.bout.rounds, 'rodada', 'rodadas')}`
    case 'latent':
      return phase.insanity.type === 'temporary'
        ? `Insanidade temporária, ${plural(phase.insanity.hours, 'hora', 'horas')}`
        : 'Insanidade indefinida'
    case 'permanent':
      return 'Insanidade permanente'
  }
}
