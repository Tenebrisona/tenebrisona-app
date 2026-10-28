import { expect, it } from 'vitest'
import { classifySound } from './classify-sound'
import type { SoundClues } from './classify-sound'

const SECOND = 1000
const MINUTE = 60 * SECOND
const classify = (name: string, duration_ms: number | null, more: Partial<SoundClues> = {}) =>
  classifySound({ name, duration_ms, folder: 'C:\\Users\\ana\\Downloads', artist: null, album: null, ...more })

it.each([
  ['Porta rangendo.mp3', 3 * SECOND, 'sfx'],
  ['Gun Shot 01.wav', 2 * SECOND, 'sfx'],
  ['abc.wav', 4 * SECOND, 'sfx'],
  ['thunder_hit.ogg', 25 * SECOND, 'sfx'],
  ['Chuva forte.mp3', 3 * MINUTE, 'ambience'],
  ['HeavyRain_loop.wav', 40 * SECOND, 'ambience'],
  ['Tavern Ambience.mp3', 5 * MINUTE, 'ambience'],
  ['Nocturne in E flat.mp3', 4 * MINUTE, 'music'],
  ['Tema do Culto.mp3', 2 * MINUTE, 'music'],
  ['xyz.mp3', 4 * MINUTE, 'music'],
  ['Fala do cultista.wav', 8 * SECOND, 'voice'],
  ['Narração de abertura.mp3', 2 * MINUTE, 'voice']
] as const)('takes "%s" with %i ms for %s', (name, duration, type) => {
  expect(classify(name, duration)).toBe(type)
})

it('listens to the folder, and to the record', () => {
  expect(classify('001.wav', 30 * SECOND, { folder: '/sons/Vozes/NPC' })).toBe('voice')
  expect(classify('001.wav', 50 * SECOND, { folder: '/sons/Ambiências/noite' })).toBe('ambience')
  expect(classify('Rain', 4 * MINUTE, { artist: 'Ana', album: 'Noite' })).toBe('music')
  // The folder of Windows for music says little about a short sound
  expect(classify('abc.wav', 3 * SECOND, { folder: 'C:\\Users\\ana\\Music\\sfx' })).toBe('sfx')
  // Far from the file, a name is of something else
  expect(classify('abc.wav', 4 * MINUTE, { folder: '/voices/a/b/c' })).toBe('music')
})

it('never says that what is longer than 10 minutes, or was not measured, is an effect or a voice', () => {
  for (const name of ['Door slam.wav', 'Fala.mp3', 'sfx_voice_gunshot', 'abc']) {
    for (const duration of [10 * MINUTE + 1, 3 * 60 * MINUTE, null]) expect(['music', 'ambience'], name).toContain(classify(name, duration, { folder: '/sfx/voices' }))
  }
  expect(classify('Fala.mp3', 10 * MINUTE)).toBe('voice')
  expect(classify('10 hours of rain', 600 * MINUTE)).toBe('ambience')
})
