import { expect, it } from 'vitest'
import { coverQuery } from './cover-query'

it.each([
  ['Chuva forte', 'Chuva forte'],
  ['01 - Thunder_Storm.mp3', 'Thunder Storm'],
  ['03. Porta rangendo (final) v2', 'Porta rangendo'],
  ['heavy-rain-loop-120bpm-128 kbps', 'heavy rain'],
  ['thunder 9f86d081884c7d65', 'thunder'],
  ['wind 123e4567-e89b-12d3-a456-426614174000', 'wind'],
  ['Church bell [www.sounds-free.com]', 'Church bell'],
  ['bell https://example.org/a?b=1 distant', 'bell distant'],
  ['12345__some_one__creaky-door.wav', 'creaky door'],
  ['Vento de alguem@example.com', 'Vento de'],
  ['Órgão d’água', 'Órgão d’água'],
  ['2 lobos', 'lobos']
])('keeps of "%s" only what is worth looking for', (title, query) => {
  expect(coverQuery(title)).toBe(query)
})

it.each(['', '   ', '001', 'final v2.wav', '7f3a9b2c1d', '— ! —'])('has nothing to look for in "%s"', (title) => {
  expect(coverQuery(title)).toBe('')
})

it.each(['C:\\Users\\maria\\sons\\rain.wav', '/home/maria/sons/rain.wav', '\\\\maria\\sons\\rain.wav', '~/maria/rain.wav'])(
  'leaves out the folders of %s', (title) => {
    expect(coverQuery(title)).toBe('rain')
  })

it('is never long', () => {
  expect(coverQuery('vento '.repeat(200)).split(' ')).toHaveLength(8)
  expect(coverQuery('a'.repeat(500)).length).toBeLessThanOrEqual(100)
})
