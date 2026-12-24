import { expect, it } from 'vitest'
import { EXTERNAL_LINKS, isAllowedLink } from './external-links'

it('opens its own links and nothing else', () => {
  expect(Object.values(EXTERNAL_LINKS).filter((link) => new URL(link).protocol !== 'https:')).toEqual([])
  expect(Object.values(EXTERNAL_LINKS).filter((link) => !isAllowedLink(link))).toEqual([])
  for (const link of [
    'https://github.com/someone/else/releases/download/x/y.exe', 'https://open.spotify.com/', 'http://open.spotify.com/', 'https://open.spotify.com.evil.test/', 'https://evil.test/?u=https://open.spotify.com', 'https://user:pass@github.com/',
    'https://github.com:8443/', 'file:///C:/Windows/System32/calc.exe', 'javascript:alert(1)', 'ms-settings:', '', null, {}
  ]) expect(isAllowedLink(link), String(link)).toBe(false)
})
