import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { BOUT_KINDS } from '../../src/shared/types/sanity.types.js'
import { WHISPER_SYNTHS } from '../../src/shared/types/whisper.types.js'
import type { WhisperCue } from '../../src/shared/types/whisper.types.js'
import { renderWhisperPage } from './whisper-page.js'
import { codeOf, parseFromPhone } from './whisper-protocol.js'

const page = renderWhisperPage({ name: 'Harvey', locale: 'pt-BR', nonce: 'nonce' })

it('uses only the colors of the app', () => {
  const tokens = readFileSync(join(import.meta.dirname, '../../src/shared/assets/styles/tokens.css'), 'utf8')
  const style = /<style[^>]*>([^]*)<\/style>/.exec(page)![1]
  const colors = style.match(/#[0-9a-f]{3,8}\b/g)!
  expect(colors.length).toBeGreaterThan(10)
  expect(colors.filter((color) => !tokens.includes(color))).toEqual([])
})

it('has a script that stands alone, and knows every sound', () => {
  const script = /<script[^>]*>([^]*)<\/script>/.exec(page)![1]
  expect(() => new Function(script)).not.toThrow()
  const cues: Exclude<WhisperCue, { kind: 'asset' | 'app_stinger' }>[] = [
    ...WHISPER_SYNTHS.map((synth) => ({ kind: 'synth' as const, synth })),
    ...BOUT_KINDS.map((bout) => ({ kind: 'bout' as const, bout, seconds: 3 })),
    { kind: 'test' }
  ]
  const codes = cues.map(codeOf)
  expect(new Set(codes).size).toBe(16)
  for (const code of codes) expect(script).toMatch(new RegExp(`\\b${code}: \\(`))
})

it('takes from the phone only what the page says', () => {
  expect(parseFromPhone('{"type":"ready","more":1}')).toEqual({ type: 'ready' })
  expect(parseFromPhone('{"type":"ack","id":"a"}')).toEqual({ type: 'ack', id: 'a' })
  for (const text of ['', 'null', '[]', '{}', '{"type":"ack"}', '{"type":"ack","id":1}', `{"type":"ended","id":"${'x'.repeat(65)}"}`, '{"type":"cue"}']) {
    expect(parseFromPhone(text)).toBeNull()
  }
})

it('takes only the acts that a player can do', () => {
  const act = (value: unknown) => parseFromPhone(JSON.stringify({ type: 'act', id: 'a', act: value }))
  for (const good of [{ kind: 'sanity', change: -99 }, { kind: 'int_check', passed: false }, { kind: 'letter', text: 'Olá' }]) {
    expect(act(good)).toEqual({ type: 'act', id: 'a', act: good })
  }
  expect(act({ kind: 'letter', text: ' two\n\u202elines\u0000 ' })).toMatchObject({ act: { text: 'two lines' } })
  for (const bad of [null, {}, { kind: 'sanity', change: 0 }, { kind: 'sanity', change: 1.5 }, { kind: 'sanity', change: 100 }, { kind: 'sanity', change: '1' },
    { kind: 'int_check' }, { kind: 'letter', text: ' \n ' }, { kind: 'letter', text: 'x'.repeat(201) }, { kind: 'death' }]) {
    expect(act(bad)).toBeNull()
  }
})

it('has one way to go mad for each entry of the table', () => {
  const script = /<script[^>]*>([^]*)<\/script>/.exec(page)![1]
  const omens = /OMENS = \[([^\]]*)\]/.exec(script)![1].split(',').map((name) => name.trim()).filter(Boolean)
  expect(omens).toHaveLength(BOUT_KINDS.length)
  expect(new Set(omens).size).toBe(BOUT_KINDS.length)
})
