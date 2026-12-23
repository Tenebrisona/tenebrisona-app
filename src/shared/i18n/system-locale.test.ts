import { expect, it } from 'vitest'
import { localeForSystem } from './system-locale'

it.each(['pt', 'pt-BR', 'pt-PT'])('speaks Portuguese on a %s computer', (tag) => {
  expect(localeForSystem(tag)).toBe('pt-BR')
})

it.each(['en-US', 'en-GB', 'es-ES', ''])('speaks English on a "%s" computer', (tag) => {
  expect(localeForSystem(tag)).toBe('en-US')
})
