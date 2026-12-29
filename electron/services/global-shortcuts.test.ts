import { beforeEach, expect, it, vi } from 'vitest'
import { createGlobalShortcuts } from './global-shortcuts.js'

const keys = new Map<string, () => void>()
const taken = new Set<string>()
const onPress = vi.fn()
let time = 0
const shortcuts = createGlobalShortcuts({
  register: (accelerator, callback) => {
    if (taken.has(accelerator)) return false
    keys.set(accelerator, callback)
    return true
  },
  unregister: (accelerator) => void keys.delete(accelerator)
}, onPress, () => time)
const pressAt = (accelerator: string, at: number) => {
  time = at
  keys.get(accelerator)!()
}

beforeEach(() => {
  taken.clear()
  shortcuts.release()
  onPress.mockReset()
})

it('holds the keys of one mode at a time, and none when it is off', () => {
  expect(shortcuts.claim('alt-shift')).toEqual([])
  expect(keys.size).toBe(17)
  shortcuts.claim('ctrl-alt-shift')
  expect([...keys.keys()].every((key) => key.startsWith('Ctrl+Alt+Shift+'))).toBe(true)
  expect(keys.size).toBe(17)
  expect(shortcuts.claim('off')).toEqual([])
  expect(keys.size).toBe(0)
})

it('tells which keys another program has, and keeps the others', () => {
  taken.add('Alt+Shift+V')
  expect(shortcuts.claim('alt-shift')).toEqual(['vacuum'])
  pressAt('Alt+Shift+L', 0)
  expect(onPress).toHaveBeenCalledExactlyOnceWith('dialogue')
})

it('takes a held key once, and a new press again', () => {
  shortcuts.claim('alt-shift')
  pressAt('Alt+Shift+V', 0)
  // The longest wait before the first repeat
  for (let at = 1000; at < 3000; at += 33) pressAt('Alt+Shift+V', at)
  expect(onPress).toHaveBeenCalledTimes(1)
  pressAt('Alt+Shift+V', 3500)
  expect(onPress).toHaveBeenCalledTimes(2)
  // Pressing again and again, too soon, still gets through
  for (const at of [4000, 4500, 5000]) pressAt('Alt+Shift+V', at)
  expect(onPress).toHaveBeenCalledTimes(3)
})

it('lets an effect be fired again quickly', () => {
  shortcuts.claim('alt-shift')
  for (const at of [0, 200, 400]) pressAt('Alt+Shift+1', at)
  expect(onPress).toHaveBeenCalledTimes(3)
  pressAt('Alt+Shift+1', 430)
  expect(onPress).toHaveBeenCalledTimes(3)
})
