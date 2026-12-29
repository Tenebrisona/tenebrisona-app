import { expect, it } from 'vitest'
import { EFFECT_SHORTCUT_IDS, GLOBAL_SHORTCUT_IDS, globalLabel } from './global-shortcuts'

it('gives each command its own combination, with the key it has in the app', () => {
  for (const mode of ['alt-shift', 'ctrl-alt-shift'] as const) {
    const labels = GLOBAL_SHORTCUT_IDS.map((id) => globalLabel(id, mode))
    expect(new Set(labels).size).toBe(labels.length)
  }
  expect(globalLabel('vacuum', 'alt-shift')).toBe('Alt+Shift+V')
  expect(EFFECT_SHORTCUT_IDS.map((id) => globalLabel(id, 'ctrl-alt-shift').at(-1)).join('')).toBe('123456789')
})
