import { afterEach, expect, it } from 'vitest'
import { boutLabel, boutShortLabel, describePhase } from './game-labels'
import { setLocale } from './i18n'
import { readTimeline } from './timeline'

afterEach(() => setLocale('pt-BR'))

it('names the bouts as the English edition of the table does, with a short form', () => {
  setLocale('en-US')
  expect(boutLabel('hysteria')).toBe('Physical Hysterics or Emotional Outburst')
  expect(boutShortLabel('hysteria')).toBe('Hysterics')
})

it('describes the state of a mind in the language of the moment', () => {
  const latent = { name: 'latent', insanity: { type: 'temporary', hours: 1 } } as const
  expect(describePhase(latent)).toBe('Insanidade temporária, 1 hora')
  setLocale('en-US')
  expect(describePhase(latent)).toBe('Temporary Insanity, 1 hour')
})

it('reads the same stored event in either language', () => {
  const log = [{
    id: 1, investigation_id: 1, timestamp: '2026-12-22 20:00:00', event_type: 'sanity_change' as const,
    payload_json: JSON.stringify({ name: 'Harvey', from: 80, to: 70 })
  }]
  expect(readTimeline(log)[0].text).toBe('Harvey perdeu 10 de Sanidade (80 → 70)')
  setLocale('en-US')
  expect(readTimeline(log)[0].text).toBe('Harvey lost 10 Sanity (80 → 70)')
})
