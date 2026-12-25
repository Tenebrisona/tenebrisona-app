import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { encodeQr, qrPath, qrViewSize, QUIET_ZONE } from './qr'

/** Read back by jsQR 1.4, outside the project, when this file was written. So were all the sizes from 1 to 213 bytes. */
const HELLO = [
  '111111101011101111111', '100000100011001000001', '101110101101001011101', '101110101100101011101', '101110101001001011101',
  '100000100111101000001', '111111101010101111111', '000000000001100000000', '111100101111110011101', '110101011001111001100',
  '001011100001000000011', '110101001101001111010', '100111101000100100101', '000000001001001000101', '111111100001100100000',
  '100000100110000111110', '101110100010111111011', '101110101101001011110', '101110101000101100100', '100000101000010110001',
  '111111101100010100000'
]
const FINDER = ['1111111', '1000001', '1011101', '1011101', '1011101', '1000001', '1111111']
const url = 'http://192.168.100.200:51234/s/'.padEnd(63, 'aB3_-')

describe('encodeQr', () => {
  it('draws a code that a reader understands', () => {
    expect(encodeQr('HELLO', 'L')).toEqual(HELLO)
  })

  it('always draws the same code for the same link', () => {
    expect(encodeQr(url)).toEqual(encodeQr(url))
    expect(encodeQr(url)).not.toEqual(encodeQr(`${url}x`))
  })

  it.each([['', 21], ['a'.repeat(14), 21], ['a'.repeat(15), 25], [url, 37], ['é'.repeat(53), 41], ['é'.repeat(54), 45], ['a'.repeat(213), 57]])(
    'takes the smallest size with room for %s', (text, size) => {
      const matrix = encodeQr(text, 'M')
      expect(matrix).toHaveLength(size)
      expect(matrix.every((row) => row.length === size && /^[01]+$/.test(row))).toBe(true)
      const corner = (x: number, y: number) => matrix.slice(y, y + 7).map((row) => row.slice(x, x + 7))
      expect([corner(0, 0), corner(size - 7, 0), corner(0, size - 7)]).toEqual([FINDER, FINDER, FINDER])
      expect(matrix[6].slice(8, size - 8)).toMatch(/^1(01)*$/)
      expect(matrix[size - 8][8]).toBe('1')
    }
  )

  it('refuses a text that does not fit', () => {
    expect(() => encodeQr('a'.repeat(214), 'M')).toThrow(RangeError)
    expect(encodeQr('a'.repeat(214), 'L')).toHaveLength(53)
  })

  it('keeps every size as it was when a reader checked it', () => {
    const all = (['L', 'M'] as const).flatMap((level) => Array.from({ length: 213 }, (_, i) => encodeQr('b'.repeat(i + 1), level).join('\n')))
    expect(createHash('sha256').update(all.join('\n\n')).digest('hex')).toMatchInlineSnapshot(`"2c0fc22c4e918f68a18c1f902f5027ffda36a571cc7ab7387e898b0df42429d8"`)
  })
})

it('draws each dark module once, inside the quiet zone', () => {
  const path = qrPath(HELLO)
  const drawn = [...path.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)].flatMap(([, x, y, run]) =>
    Array.from({ length: Number(run) }, (_, i) => `${Number(x) + i - QUIET_ZONE},${Number(y) - QUIET_ZONE}`))
  const dark = HELLO.flatMap((row, y) => [...row].flatMap((module, x) => (module === '1' ? `${x},${y}` : [])))
  expect(drawn).toEqual(dark)
  expect(qrViewSize(HELLO)).toBe(29)
})
