import { expect, it } from 'vitest'
import { computeOptimalJobs, nextThatFits, orderByLength, parseArguments, selectSuites, weightOf } from './schedule.mjs'

const GB = 1024 ** 3
const machine = (change) => computeOptimalJobs({ threads: 8, total: 32 * GB, free: 12 * GB, isSoftwareGl: false, ...change })

it('goes by the processor when there is memory, and by the memory when there is not', () => {
  expect(machine()).toBe(4)
  expect(machine({ threads: 16 })).toBe(8)
  expect(machine({ threads: 32 })).toBe(10)
  expect(machine({ threads: 16, total: 8 * GB, free: 2 * GB })).toBe(2)
  expect(machine({ total: 2 * GB, free: GB })).toBe(1)
})

it('spares a small computer and one without a GPU', () => {
  expect(machine({ threads: 2 })).toBe(1)
  expect(machine({ threads: 4, isSoftwareGl: true })).toBe(2)
  expect(machine({ threads: 2, isSoftwareGl: true })).toBe(1)
})

it('runs the longest first, by what was measured here', () => {
  expect(orderByLength(['files', 'loops', 'horror'])).toEqual(['horror', 'loops', 'files'])
  expect(orderByLength(['files', 'loops', 'horror'], { files: 900 })).toEqual(['files', 'horror', 'loops'])
  expect(orderByLength(['files', 'brand-new', 'horror'])).toEqual(['horror', 'brand-new', 'files'])
})

it('gives two places to a suite that counts frames, and lets a light one pass while they are not free', () => {
  expect(nextThatFits(['navigation', 'files'], 2, 4)).toBe('navigation')
  expect(nextThatFits(['navigation', 'files'], 1, 4)).toBe('files')
  expect(nextThatFits(['navigation'], 1, 4)).toBeUndefined()
  // The joints of the loops are measured with the computer to themselves
  expect(nextThatFits(['long-loops', 'files'], 3, 4)).toBe('files')
  expect(nextThatFits(['long-loops', 'files'], 4, 4)).toBe('long-loops')
  // With one place in all, it still runs
  expect(weightOf('navigation', 1)).toBe(1)
})

it('reads the options, also those that npm kept', () => {
  expect(parseArguments(['cockpit', '--jobs=3', 'voice', '--bail'])).toMatchObject({ filters: ['cockpit', 'voice'], jobs: 3, isFailFast: true })
  expect(parseArguments(['--jobs', '2', '--retries', '1'])).toMatchObject({ jobs: 2, retries: 1, filters: [] })
  expect(parseArguments(['--serial'], { E2E_JOBS: '6' }).jobs).toBe(1)
  expect(parseArguments([], { E2E_JOBS: '6' }).jobs).toBe(6)
  expect(parseArguments([], { npm_config_serial: 'true' }).jobs).toBe(1)
  expect(parseArguments([])).toMatchObject({ jobs: null, retries: 0, isFailFast: false })
  for (const wrong of [['--jobs=0'], ['--jobs=x'], ['--jobs'], ['--fast']]) expect(() => parseArguments(wrong)).toThrow()
})

it('chooses by an exact name, a part of it or the path of the file', () => {
  const names = ['undo', 'undo-ctrl-z', 'voice', 'voice-studio']
  expect(selectSuites(names, [])).toEqual(names)
  expect(selectSuites(names, ['undo'])).toEqual(['undo'])
  expect(selectSuites(names, ['stud', 'ctrl'])).toEqual(['undo-ctrl-z', 'voice-studio'])
  expect(selectSuites(names, ['e2e\\voice.e2e.mjs'])).toEqual(['voice'])
  expect(() => selectSuites(names, ['nothing'])).toThrow('No suite matches')
})
