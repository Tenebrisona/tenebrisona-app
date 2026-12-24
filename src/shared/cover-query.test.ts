import { expect, it } from 'vitest'
import { coverQueries, coverQuery, typedQueries } from './cover-query'

it.each([
  ['Chuva forte', 'Chuva forte'],
  ['01 - Thunder_Storm.mp3', 'Thunder Storm'],
  ['03. Porta rangendo (final) v2', 'Porta rangendo'],
  ['heavy-rain-loop-120bpm-128 kbps', 'heavy rain'],
  ['thunder 9f86d081884c7d65', 'thunder'],
  ['wind 123e4567-e89b-12d3-a456-426614174000', 'wind'],
  ['Church bell [www.sounds-free.com]', 'Church bell'],
  ['bell https://example.org/a?b=1 distant', 'bell'],
  ['12345__some_one__creaky-door.wav', 'creaky door'],
  ['Vento de alguem@example.com', 'Vento'],
  ['Órgão d’água', 'Órgão d’água'],
  ['2 lobos', 'lobos'],
  ['HeavyRain02', 'Heavy Rain'],
  ['oldDoor_01', 'old Door'],
  ['heavy_rain_take3_alt', 'heavy rain'],
  ['OSTHeavyRain', 'Heavy Rain'],
  ['Wind Sound Effect 03', 'Wind'],
  ['Som de fundo - chuva ambiente', 'chuva'],
  ['Gun Shot 01', 'Gun Shot'],
  ['Gunshot close dry', 'Gunshot'],
  ['Door one-shot', 'Door'],
  ['Shot 2', 'Shot']
])('keeps of "%s" only what is worth looking for', (title, query) => {
  expect(coverQuery(title)).toBe(query)
})

it.each(['', '   ', '001', 'final v2.wav', 'sfx_01', 'Track 05', '7f3a9b2c1d', '— ! —'])('has nothing to look for in "%s"', (title) => {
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

it.each([
  ['Porta rangendo', ['old wooden door', 'Porta rangendo', 'door']],
  ['PassosNoCorredor_02', ['footsteps corridor', 'Passos No Corredor']],
  ['Trovões', ['lightning storm', 'Trovões', 'thunder']],
  ['Máquina de escrever', ['vintage typewriter', 'Máquina de escrever', 'typewriter']],
  ['wolves howling', ['wolf night', 'wolves howling', 'wolf']],
  ['gun shot', ['old revolver', 'gun shot']],
  ['Yog-Sothoth', ['Yog Sothoth']],
  ['', []]
])('looks for "%s" in English, as an image, before anything else', (title, queries) => {
  expect(coverQueries(title).slice(0, queries.length)).toEqual(queries)
})

it('keeps the two main words for the last try, and never repeats a query', () => {
  expect(coverQueries('igreja castelo floresta noite')).toEqual(['church castle forest night', 'igreja castelo floresta noite', 'church castle'])
  expect(coverQueries('nebula')).toEqual(['nebula'])
})

it('uses plain words for a museum, and the mood when the title says nothing', () => {
  expect(coverQueries('Porta', { style: 'art' })).toEqual(['door', 'Porta'])
  expect(coverQueries('Track 05', { style: 'art', mood: 'tense' })).toEqual(['dark storm'])
  expect(coverQueries('Zyx', { mood: 'sacred' })).toEqual(['cathedral', 'Zyx'])
})

it('respects what the Keeper wrote, and translates only what it knows by heart', () => {
  expect(typedQueries('red door', 'all')[0]).toBe('red door')
  expect(typedQueries('doors', 'all')[0]).toBe('doors')
  expect(typedQueries('porta vermelha', 'all')[0]).toBe('porta vermelha')
  expect(typedQueries('Porta rangendo', 'photo')).toEqual(['old wooden door', 'Porta rangendo', 'door'])
})
