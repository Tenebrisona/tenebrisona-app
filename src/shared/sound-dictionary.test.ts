import { expect, it } from 'vitest'
import { singularsOf, SOUND_TERMS, termKey } from './sound-dictionary'

it('has only lowercase words without accents, and each pair once', () => {
  for (const term of SOUND_TERMS) {
    for (const words of term) if (words !== undefined) expect(words).toBe(termKey(words).trim())
  }
  expect(new Set(SOUND_TERMS.map(([pt, en]) => `${pt}|${en}`)).size).toBe(SOUND_TERMS.length)
  expect(SOUND_TERMS.length).toBeGreaterThan(200)
})

it.each([
  ['portas', 'porta'], ['trovoes', 'trovao'], ['vozes', 'voz'], ['caes', 'cao'], ['canais', 'canal'], ['sons', 'som'],
  ['doors', 'door'], ['wolves', 'wolf'], ['churches', 'church'], ['voices', 'voice'], ['bodies', 'body']
])('knows that "%s" may be the plural of "%s"', (plural, singular) => {
  expect(singularsOf(plural)).toContain(singular)
})

it('leaves a short word alone, and takes the accents out of the others', () => {
  expect(singularsOf('gas')).toEqual(['gas'])
  expect(termKey('Trovões')).toBe('trovoes')
})
