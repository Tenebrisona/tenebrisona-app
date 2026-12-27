import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import packageJson from '../../package.json' with { type: 'json' }
import { parseChangelog } from './changelog.js'

it('reads versions, groups and items that go on in the next line', () => {
  const text = '# Title\r\n\r\nIntro\r\n- not an item\r\n\r\n## [1.2.0] - 2026-01-31\r\n\r\n### Added\r\n- One\r\n  more\r\n- Two\r\n\r\n## [1.1.0]\r\n### Fixed\r\n- Three'
  expect(parseChangelog(text)).toEqual([
    { version: '1.2.0', date: '2026-01-31', groups: [{ title: 'Added', items: ['One more', 'Two'] }] },
    { version: '1.1.0', date: null, groups: [{ title: 'Fixed', items: ['Three'] }] }
  ])
  expect(parseChangelog('')).toEqual([])
})

it('has the version of the app in both languages, with the same shape', () => {
  const [pt, en] = ['CHANGELOG.pt-BR.md', 'CHANGELOG.md'].map((name) => parseChangelog(readFileSync(name, 'utf8')))
  const shape = (sections: typeof pt) => sections.map(({ version, date, groups }) => [version, date, groups.map(({ items }) => items.length)])
  expect(pt[0].version).toBe(packageJson.version)
  expect(shape(en)).toEqual(shape(pt))
})
