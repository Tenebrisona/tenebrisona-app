import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import packageJson from '../../package.json' with { type: 'json' }
import { changelogSection, planRelease, releaseNotes } from './release-plan.mjs'

describe('planRelease', () => {
  it('leaves the first release to a person', () => {
    expect(planRelease('0.1.0', []).publish).toBe(false)
    expect(planRelease('0.2.0', []).publish).toBe(false)
  })
  it('publishes a version only once', () => {
    expect(planRelease('0.1.0', ['v0.1.0']).publish).toBe(false)
    expect(planRelease('0.2.0', ['v0.1.0'])).toMatchObject({ tag: 'v0.2.0', publish: true })
  })
})

describe('the notes', () => {
  const text = '# Title\r\n\r\n## [0.2.0] - 2027-01-01\r\n\r\n### Added\r\n- Two\r\n\r\n## [0.1.0]\r\n- One\r\n'
  it('have only the text of the version', () => {
    expect(changelogSection(text, '0.2.0')).toBe('### Added\n- Two')
    expect(changelogSection(text, '0.1.0')).toBe('- One')
  })
  it('do not come out empty', () => {
    expect(() => changelogSection(text, '0.3.0')).toThrow('0.3.0')
    expect(() => changelogSection('## [0.3.0]\n\n## [0.2.0]\n- Two', '0.3.0')).toThrow('0.3.0')
  })
  it('exist for the current version in both languages', () => {
    const [en, pt] = ['CHANGELOG.md', 'CHANGELOG.pt-BR.md'].map((path) => readFileSync(path, 'utf8'))
    const notes = releaseNotes(packageJson.version, en, pt)
    expect(notes).toContain(changelogSection(en, packageJson.version))
    expect(notes).toContain(changelogSection(pt, packageJson.version))
  })
})
