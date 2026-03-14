import { expect, it } from 'vitest'
import { hasTag, listTags, normalizeTags } from './tags'

it('removes blanks and repeats, ignoring case and extra spaces', () => {
  expect(normalizeTags([' Tiros ', 'tiros', '', '  ', 'Porta  velha', 'ÁGUA', 'água'])).toEqual(['Tiros', 'Porta velha', 'ÁGUA'])
})

it('keeps the spelling that is already in use', () => {
  expect(normalizeTags(['tiros', 'Novo'], ['Tiros'])).toEqual(['Tiros', 'Novo'])
})

it('lists each tag once, in Portuguese order', () => {
  expect(listTags([{ tags: ['Portas', 'água'] }, { tags: ['portas', 'Monstros'] }, { tags: [] }])).toEqual(['água', 'Monstros', 'Portas'])
})

it('finds a tag whatever its spelling', () => {
  expect(hasTag({ tags: ['Tiros'] }, 'tiros')).toBe(true)
  expect(hasTag({ tags: ['Tiros'] }, 'tiro')).toBe(false)
})
