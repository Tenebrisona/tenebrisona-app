import { describe, expect, it } from 'vitest'
import { checkManifest, defaultNativeSound, MAX_MANIFEST_LENGTH, packVolume, parseManifest } from './native-sounds'

const ENTRY = { slot_id: 'mythos.level2_drone', file: 'sons/drone.ogg', license: 'CC0', source_url: 'https://freesound.org/s/1', author: 'Ana' }
const pack = (...entries: unknown[]) => ({ version: 1, pack_name: 'Noite', entries })
/** The reason why an entry with these changes is refused; empty when it is not. */
const reasonOf = (change: object) => {
  const { entries, problems } = checkManifest(pack({ ...ENTRY, ...change }))
  expect(entries.length + problems.length).toBe(1)
  return problems[0]?.reason ?? ''
}

describe('checkManifest', () => {
  it('fills in what was omitted', () => {
    expect(checkManifest(pack(ENTRY))).toEqual({
      pack_name: 'Noite',
      entries: [{ index: 0, ...ENTRY, gain_db: 0, loop: true, start_ms: 0, end_ms: null }],
      problems: []
    })
  })

  it('reads the cut in seconds, and keeps gain and loop', () => {
    const entry = { ...ENTRY, gain_db: -6.5, loop: false, trim_start: 1.5, trim_end: 4.25 }
    expect(checkManifest(pack(entry)).entries[0]).toMatchObject({ gain_db: -6.5, loop: false, start_ms: 1500, end_ms: 4250 })
  })

  it('refuses a file outside the folder, however it is written', () => {
    for (const file of ['/etc/a.mp3', '\\\\server\\a.mp3', '\\a.mp3', 'C:\\a.mp3', 'c:a.mp3', 'a.mp3:x.mp3']) {
      expect(reasonOf({ file }), file).toContain('relativo')
    }
    for (const file of ['../a.mp3', '..\\a.mp3', 'x/../../a.mp3', 'x\\..\\..\\a.mp3', 'x/.. /a.mp3', 'x/../a.mp3']) {
      expect(reasonOf({ file }), file).toContain('sai da pasta')
    }
    for (const file of ['a\u0000.mp3', 'x./a.mp3']) expect(reasonOf({ file }), file).toContain('não é válido')
  })

  it('accepts the separator of Windows inside the folder', () => {
    expect(checkManifest(pack({ ...ENTRY, file: '.\\sons\\a..b.MP3' })).entries[0].file).toBe('sons/a..b.MP3')
  })

  it('refuses what the app cannot open', () => {
    for (const file of ['a.exe', 'a', 'mp3', 'a.mp3.txt', '.', 'x/', 'a.constructor']) expect(reasonOf({ file }), file).not.toBe('')
    for (const file of ['', '  ', 5, null, undefined]) expect(reasonOf({ file })).toContain('file')
  })

  it('refuses an empty credit and an address that is not of the web', () => {
    expect(reasonOf({ license: ' ' })).toContain('license')
    expect(reasonOf({ author: undefined })).toContain('author')
    for (const source_url of ['javascript:alert(1)', 'file:///c:/a', 'freesound.org', 'ftp://a.b/c']) {
      expect(reasonOf({ source_url }), source_url).toContain('http')
    }
  })

  it('refuses numbers out of range', () => {
    for (const gain_db of [7, -61, NaN, '3', null]) expect(reasonOf({ gain_db })).toContain('gain_db')
    expect(reasonOf({ trim_start: -1 })).toContain('trim_start')
    expect(reasonOf({ trim_end: 1e9 })).toContain('trim_end')
    expect(reasonOf({ trim_start: 4, trim_end: 4.05 })).toContain('trim_end')
    expect(reasonOf({ loop: 'sim' })).toContain('loop')
  })

  it('keeps the good entries, and tells which ones are bad', () => {
    const { entries, problems } = checkManifest(pack(ENTRY, null, { ...ENTRY, slot_id: 'mythos.level9' }, { ...ENTRY, file: 'b.mp3' }))
    expect(entries).toHaveLength(1)
    expect(problems).toMatchObject([
      { index: 1, slot_id: null },
      { index: 2, slot_id: 'mythos.level9', reason: expect.stringContaining('não existe') },
      { index: 3, slot_id: 'mythos.level2_drone', reason: expect.stringContaining('já recebeu') }
    ])
  })

  it('accepts one file in two slots only when both use it in the same way', () => {
    const other = { ...ENTRY, slot_id: 'mythos.level1_bed', gain_db: -3 }
    expect(checkManifest(pack(ENTRY, other)).entries).toHaveLength(2)
    expect(checkManifest(pack(ENTRY, { ...other, trim_start: 1 })).problems[0].reason).toContain('mythos.level2_drone')
  })

  it('refuses the whole manifest when it is not one', () => {
    for (const value of [null, [], 'x', {}, { ...pack(), version: 2 }, { ...pack(), entries: {} }, { ...pack(), pack_name: '' }, pack(...Array(201).fill(ENTRY))]) {
      const { pack_name, entries, problems } = checkManifest(value)
      expect([pack_name, entries, problems.map(({ index }) => index)]).toEqual([null, [], [null]])
    }
  })
})

describe('parseManifest', () => {
  it('reads the text of the file, even with the mark of a Windows editor', () => {
    expect(parseManifest(`\uFEFF${JSON.stringify(pack(ENTRY))}`).entries).toHaveLength(1)
  })

  it('refuses broken JSON and a text that is too long', () => {
    expect(parseManifest('{').problems[0].reason).toContain('JSON')
    expect(parseManifest(' '.repeat(MAX_MANIFEST_LENGTH + 1)).problems[0].reason).toContain('grande demais')
  })
})

it('applies the gain of a pack over the volume of the slot', () => {
  expect(packVolume({ slot_id: 'mythos.level2_drone', gain_db: 6 })).toBeCloseTo(1.995, 2)
  expect(packVolume({ slot_id: 'madness.scar_whisper', gain_db: -20 })).toBeCloseTo(0.001)
})

it('starts from the defaults of the slot', () => {
  expect(defaultNativeSound('mythos.level3_heartbeat')).toEqual({
    slot_id: 'mythos.level3_heartbeat', mode: 'synthetic', custom_asset_id: null, volume: 1, enabled: true,
    dsp_params: { bpm: 84, drive: 0, echo_seconds: 3 }
  })
})
