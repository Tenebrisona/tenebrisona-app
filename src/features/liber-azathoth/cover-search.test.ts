import { describe, expect, it } from 'vitest'
import { COVER_QUERY_MAX_LENGTH } from '../../shared/types/ipc'
import type { CoverCandidate } from '../../shared/types/ipc'
import { COVER_MOOD_WORDS, MAX_COVER_BYTES, addCandidates, coverSearchText, imageProblem } from './cover-search'

const candidate = (id: string) => ({ id }) as CoverCandidate

describe('coverSearchText', () => {
  it('adds the mood words only to a search that has words', () => {
    expect(coverSearchText(' old house ', false)).toBe('old house')
    expect(coverSearchText('old house', true)).toBe(`old house ${COVER_MOOD_WORDS}`)
    expect(coverSearchText('  ', true)).toBe('')
  })

  it('never goes over the limit of the search', () => {
    const text = coverSearchText('a'.repeat(COVER_QUERY_MAX_LENGTH), true)
    expect(text).toHaveLength(COVER_QUERY_MAX_LENGTH)
    expect(text.endsWith(COVER_MOOD_WORDS)).toBe(true)
  })
})

describe('addCandidates', () => {
  it('adds each image once', () => {
    expect(addCandidates([candidate('a')], [candidate('a'), candidate('b'), candidate('b')]).map(({ id }) => id)).toEqual(['a', 'b'])
  })
})

describe('imageProblem', () => {
  it('takes JPG, PNG and WebP up to 10 MB', () => {
    expect(imageProblem({ type: 'image/webp', size: MAX_COVER_BYTES })).toBeNull()
    expect(imageProblem({ type: 'image/gif', size: 1 })).toBe('type')
    expect(imageProblem({ type: 'image/png', size: MAX_COVER_BYTES + 1 })).toBe('size')
  })
})
