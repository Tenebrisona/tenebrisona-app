import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { expect, it } from 'vitest'

// Instructions for agents and the original documents exist only in Portuguese; GitHub reads a single PR template
const singleLanguage = /^(\.claude\/|docs\/archive\/|CLAUDE\.md$|\.github\/pull_request_template\.md$)/

const documents = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '*.md'], { encoding: 'utf8' })
  .split('\0')
  .filter((path) => path && existsSync(path))
const read = (path: string) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n')
const withoutCode = (text: string) => text.replace(/^```[\s\S]*?^```/gm, '').replace(/`[^`\n]*`/g, '')

/** The anchor that GitHub gives to a heading. */
const anchor = (heading: string) =>
  heading.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-')
const anchors = (path: string) => [...read(path).replace(/^```[\s\S]*?^```/gm, '').matchAll(/^#{1,6} (.+)$/gm)].map(([, heading]) => anchor(heading))
const headingLevels = (path: string) => [...read(path).replace(/^```[\s\S]*?^```/gm, '').matchAll(/^(#{1,6}) /gm)].map(([, level]) => level.length)

it('has every document in English and in Portuguese, with the same sections', () => {
  const problems = documents
    .filter((path) => !singleLanguage.test(path))
    .flatMap((path) => {
      const isPortuguese = path.endsWith('.pt-BR.md')
      const other = isPortuguese ? path.replace(/\.pt-BR\.md$/, '.md') : path.replace(/\.md$/, '.pt-BR.md')
      if (!existsSync(other)) return [`${path}: ${other} is missing`]
      const name = other.split('/').at(-1)
      if (!read(path).includes(`](${name})`)) return [`${path}: no link to ${name}`]
      return headingLevels(path).join() === headingLevels(other).join() ? [] : [`${path}: the sections differ from ${other}`]
    })
  expect(problems).toEqual([])
})

it('has no broken link between documents, pictures and sections', () => {
  const problems = documents.flatMap((path) => {
    const text = withoutCode(read(path))
    const targets = [...text.matchAll(/\]\(([^)\s]+)\)/g), ...text.matchAll(/<img[^>]*\ssrc="([^"]+)"/g)].map(([, target]) => target)
    return targets
      .filter((target) => !/^[a-z]+:/i.test(target))
      .filter((target) => {
        const [file, section] = decodeURIComponent(target).split('#')
        const destination = file ? join(dirname(path), file) : path
        return !existsSync(destination) || (section && destination.endsWith('.md') && !anchors(destination).includes(section))
      })
      .map((target) => `${path}: ${target}`)
  })
  expect(problems).toEqual([])
})
