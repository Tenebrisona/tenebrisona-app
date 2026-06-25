import { expect, it } from 'vitest'
import { isCtrlPress, isShortcutPress, keyLabel, SESSION_SHORTCUTS } from './shortcuts'

it('gives each key only one action', () => {
  const keys = Object.values(SESSION_SHORTCUTS).flatMap(({ keys }) => [...keys])
  expect(new Set(keys).size).toBe(keys.length)
})

const press = (key: string, held: { alt?: boolean; shift?: boolean; ctrl?: boolean; meta?: boolean; altGraph?: boolean } = {}) => ({
  key,
  altKey: held.alt ?? false,
  shiftKey: held.shift ?? false,
  ctrlKey: held.ctrl ?? false,
  metaKey: held.meta ?? false,
  getModifierState: (name: string) => name === 'AltGraph' && (held.altGraph ?? false)
})

it('takes a character key alone, only with Alt, or never', () => {
  for (const key of ['1', '9', 'q', 'W', 'e', 'v', 'r', 'n']) {
    expect([isShortcutPress(press(key), 'on'), isShortcutPress(press(key, { alt: true }), 'on')]).toEqual([true, false])
    expect([isShortcutPress(press(key), 'alt'), isShortcutPress(press(key, { alt: true }), 'alt')]).toEqual([false, true])
    expect([isShortcutPress(press(key), 'off'), isShortcutPress(press(key, { alt: true }), 'off')]).toEqual([false, false])
  }
})

it('never takes AltGr, Ctrl or Meta for Alt', () => {
  for (const held of [{ ctrl: true, alt: true }, { alt: true, altGraph: true }, { alt: true, meta: true }, { ctrl: true }]) {
    expect(isShortcutPress(press('q', held), 'alt')).toBe(false)
    expect(isShortcutPress(press('q', held), 'on')).toBe(false)
  }
})

it('takes Ctrl and a key only when nothing else is held', () => {
  expect(isCtrlPress(press('z', { ctrl: true }))).toBe(true)
  for (const held of [{}, { ctrl: true, shift: true }, { ctrl: true, alt: true }, { ctrl: true, meta: true }, { ctrl: true, altGraph: true }]) {
    expect(isCtrlPress(press('z', held))).toBe(false)
  }
})

it('leaves F keys and Esc alone, so that Alt+F4 stays with the window', () => {
  for (const mode of ['on', 'alt', 'off'] as const) {
    expect(isShortcutPress(press('F4'), mode)).toBe(true)
    expect(isShortcutPress(press('Escape'), mode)).toBe(true)
    expect(isShortcutPress(press('F4', { alt: true }), mode)).toBe(false)
    expect(keyLabel('F4', mode)).toBe('F4')
  }
})

it('lets an answer to a held key come with or without Alt', () => {
  expect(isShortcutPress(press('s'), 'alt', true)).toBe(true)
  expect(isShortcutPress(press('s', { alt: true }), 'alt', true)).toBe(true)
  expect(isShortcutPress(press('s'), 'off', true)).toBe(false)
})

it('names each key as the mode asks', () => {
  expect([keyLabel('Q', 'on'), keyLabel('Q', 'alt'), keyLabel('Q', 'off')]).toEqual(['Q', 'Alt+Q', undefined])
})
