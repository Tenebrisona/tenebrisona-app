import { expect, it } from 'vitest'
import { NOTES_MAX_LENGTH } from '../../shared/types/investigation.types'
import { notesSections, withJot } from './notes-text'

it('splits the notes at the lines that start with #', () => {
  const notes = 'O farol.\n\n# Pistas\n- a chave\n\n  - do porão\n##Nomes\n#\n# Fim'
  const sections = notesSections(notes)
  expect(sections.map(({ title, body }) => [title, body])).toEqual([
    [null, 'O farol.'], ['Pistas', '- a chave\n\n  - do porão'], ['Nomes', '#'], ['Fim', '']
  ])
  expect(sections.slice(1).map(({ start }) => notes.slice(start).split('\n')[0])).toEqual(['# Pistas', '##Nomes', '# Fim'])
})

it('has no section without notes, and one without titles', () => {
  expect(notesSections(' \n')).toEqual([])
  expect(notesSections('Só #isto')).toHaveLength(1)
})

it('puts the quick notes under one title, at the end', () => {
  const first = withJot('O farol.\n', '[21:43] mentiu', 'Ao vivo')
  expect(first).toBe('O farol.\n\n# Ao vivo\n[21:43] mentiu')
  expect(withJot(first!, '[21:50] fugiu', 'Ao vivo')).toBe(`${first}\n[21:50] fugiu`)
  expect(withJot('', 'a', 'Ao vivo')).toBe('# Ao vivo\na')
  expect(withJot('# Ao vivo\na\n# Depois', 'b', 'Ao vivo')).toBe('# Ao vivo\na\n# Depois\n\n# Ao vivo\nb')
})

it('refuses a quick note that does not fit', () => {
  expect(withJot('x'.repeat(NOTES_MAX_LENGTH - 5), 'longa demais', 'Ao vivo')).toBeNull()
})
