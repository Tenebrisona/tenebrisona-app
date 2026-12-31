import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { createLogFile, hideHome } from './log-file.js'

let dir: string
const now = () => new Date('2026-12-31T20:00:00Z')
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'tenebrisona-log-')) })
afterEach(() => rmSync(dir, { recursive: true, force: true }))

it('writes each failure with its time and its stack, without the name of the user', () => {
  const log = createLogFile(join(dir, 'logs'), { now })
  expect(log.tail()).toBe('')
  log.add('main', 'Could not read', new Error(`ENOENT ${join(homedir(), 'x.mp3')}`))
  log.add('page', '[Library] failed')
  const text = readFileSync(join(dir, 'logs', 'tenebrisona.log'), 'utf8')
  expect(text).toMatch(/^2026-12-31T20:00:00.000Z \[main\] Could not read Error: ENOENT ~/)
  expect(text).toContain('log-file.test.ts')
  expect(text).not.toContain(homedir())
  expect(log.tail()).toBe(text)
})

it('hides the folder of the user however the bars are written', () => {
  const home = 'C:\\Users\\Ana Maria'
  for (const path of ['C:\\Users\\Ana Maria\\a', 'file:///C:/Users/Ana%20Maria/a', 'C:/Users/Ana Maria/a', '"C:\\\\Users\\\\Ana Maria\\\\a"', 'file:///c:/users/Ana%20Maria/a', 'c:\\Users\\Ana Maria\\a']) {
    expect(hideHome(path, home)).not.toMatch(/Ana/)
  }
  expect(hideHome('/a/b', '/')).toBe('/a/b')
  // Outside Windows the case is another folder, and a dot is only a dot
  expect(hideHome('/home/ana.b/x /home/ANA.b/x /home/ana-b/x', '/home/ana.b')).toBe('~/x /home/ANA.b/x /home/ana-b/x')
})

it('counts what repeats instead of writing it again', () => {
  const log = createLogFile(dir, { now })
  for (let i = 0; i < 500; i++) log.add('page', 'same')
  log.add('page', 'other')
  expect(log.tail().split('\n').map((line) => line.slice(25))).toEqual(['[page] same', '[main] (the last one came 499 more times)', '[page] other', ''])
})

it('keeps two files at most, and gives only whole lines of the end', () => {
  const log = createLogFile(dir, { now, maxBytes: 30_000 })
  for (let i = 0; i < 2000; i++) log.add('main', `failure ${i} ${'x'.repeat(40)}`)
  expect(readdirSync(dir).sort()).toEqual(['tenebrisona.log', 'tenebrisona.old.log'])
  const tail = log.tail()
  expect(tail.length).toBeLessThanOrEqual(20_000)
  expect(tail).toMatch(/^2026/)
  expect(tail).toContain('failure 1999')
})

it('does not throw when nothing can be written', () => {
  writeFileSync(join(dir, 'file'), '')
  const log = createLogFile(join(dir, 'file'))
  expect(() => log.add('main', 'x')).not.toThrow()
  expect(log.tail()).toBe('')
})
