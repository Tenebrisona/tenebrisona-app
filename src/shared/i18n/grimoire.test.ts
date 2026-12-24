import { expect, it } from 'vitest'
import {
  COLOR_ACCENTS, DELIVERY_STYLES, ERAS, INTENSITIES, LAYER_ROLES, MOODS, MYTHOS_AFFINITIES, SFX_CATEGORIES, SPACE_KINDS, TIME_SIGNATURES,
  WEATHER_TIMES
} from '../asset-metadata'
import { ptBR } from './pt-BR/index'

const LISTS = {
  era: ERAS, intensity: INTENSITIES, mythos: MYTHOS_AFFINITIES, mood: MOODS, time: TIME_SIGNATURES, space: SPACE_KINDS,
  weather: WEATHER_TIMES, layer: LAYER_ROLES, sfx: SFX_CATEGORIES, color: COLOR_ACCENTS, delivery: DELIVERY_STYLES
}

it('has one label for each value of each list, and no other', () => {
  const keys = Object.entries(LISTS).flatMap(([group, values]) => values.map((value) => `${group}.${value}`))
  expect(Object.keys(ptBR.grimoire).sort()).toEqual(keys.sort())
})
