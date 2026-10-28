/**
 * QR code (ISO/IEC 18004) in byte mode, from version 1 to 10: up to 213 bytes with
 * correction M, more than any link of the app. The same text always gives the same code.
 */

export type QrCorrection = 'L' | 'M'

/** One text for each row, with '1' for a dark module and '0' for a light one, without the quiet zone. */
export type QrMatrix = readonly string[]

/** Light modules that a reader needs around the code. */
export const QUIET_ZONE = 4
const MAX_VERSION = 10

/** By version, from 1. */
const TABLES: Record<QrCorrection, { formatBits: number; correctionPerBlock: number[]; blocks: number[] }> = {
  L: { formatBits: 1, correctionPerBlock: [7, 10, 15, 20, 26, 18, 20, 24, 30, 18], blocks: [1, 1, 1, 1, 1, 2, 2, 2, 2, 4] },
  M: { formatBits: 0, correctionPerBlock: [10, 16, 26, 18, 24, 16, 18, 22, 22, 26], blocks: [1, 1, 1, 2, 2, 4, 4, 4, 5, 5] }
}

const sizeOf = (version: number) => 17 + 4 * version

/** Bits left for data and correction, once the fixed patterns took their place. */
function rawBits(version: number): number {
  const alignments = version === 1 ? 0 : Math.floor(version / 7) + 2
  let bits = (16 * version + 128) * version + 64
  if (version > 1) bits -= (25 * alignments - 10) * alignments - 55
  if (version >= 7) bits -= 36
  return bits
}

const totalCodewords = (version: number) => Math.floor(rawBits(version) / 8)

function dataCodewords(version: number, correction: QrCorrection): number {
  const { correctionPerBlock, blocks } = TABLES[correction]
  return totalCodewords(version) - correctionPerBlock[version - 1] * blocks[version - 1]
}

/** Product in the field GF(2^8) of the standard. */
function multiply(a: number, b: number): number {
  let product = 0
  for (let bit = 7; bit >= 0; bit--) {
    product = (product << 1) ^ ((product >>> 7) * 0x11d)
    product ^= ((b >>> bit) & 1) * a
  }
  return product
}

/** Coefficients of the Reed-Solomon generator, without the first, which is always 1. */
function generator(degree: number): number[] {
  const result = [...Array<number>(degree - 1).fill(0), 1]
  let root = 1
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < degree; j++) result[j] = multiply(result[j], root) ^ (result[j + 1] ?? 0)
    root = multiply(root, 2)
  }
  return result
}

function correctionOf(data: readonly number[], divisor: readonly number[]): number[] {
  const rest = divisor.map(() => 0)
  for (const byte of data) {
    const factor = byte ^ rest.shift()!
    rest.push(0)
    divisor.forEach((coefficient, i) => (rest[i] ^= multiply(coefficient, factor)))
  }
  return rest
}

function toCodewords(bytes: Uint8Array, version: number, correction: QrCorrection): number[] {
  const capacity = dataCodewords(version, correction) * 8
  const bits: number[] = []
  const push = (value: number, length: number) => {
    for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1)
  }
  push(0b0100, 4)
  push(bytes.length, version < 10 ? 8 : 16)
  for (const byte of bytes) push(byte, 8)
  push(0, Math.min(4, capacity - bits.length))
  push(0, (8 - (bits.length % 8)) % 8)
  for (let pad = 0xec; bits.length < capacity; pad ^= 0xec ^ 0x11) push(pad, 8)
  return Array.from({ length: bits.length / 8 }, (_, i) => bits.slice(i * 8, i * 8 + 8).reduce((byte, bit) => (byte << 1) | bit, 0))
}

/** Splits the data in blocks, adds the correction of each one, and mixes them as the standard asks. */
function interleave(data: number[], version: number, correction: QrCorrection): number[] {
  const blockCount = TABLES[correction].blocks[version - 1]
  const correctionLength = TABLES[correction].correctionPerBlock[version - 1]
  const total = totalCodewords(version)
  const shortBlocks = blockCount - (total % blockCount)
  const shortLength = Math.floor(total / blockCount) - correctionLength
  const divisor = generator(correctionLength)

  let start = 0
  const blocks = Array.from({ length: blockCount }, (_, i) => {
    const block = data.slice(start, (start += shortLength + (i < shortBlocks ? 0 : 1)))
    return { block, check: correctionOf(block, divisor) }
  })
  const columns = (length: number, pick: (block: (typeof blocks)[number]) => number[]) =>
    Array.from({ length }, (_, i) => blocks.flatMap((block) => pick(block)[i] ?? [])).flat()
  return [...columns(shortLength + 1, ({ block }) => block), ...columns(correctionLength, ({ check }) => check)]
}

function alignmentCenters(version: number): number[] {
  if (version === 1) return []
  const count = Math.floor(version / 7) + 2
  const step = Math.ceil((version * 4 + 4) / (count * 2 - 2)) * 2
  const last = sizeOf(version) - 7
  return [6, ...Array.from({ length: count - 1 }, (_, i) => last - (count - 2 - i) * step)]
}

const MASKS: ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0,
  (_x, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0
]

/** Of a sequence of bits, by the polynomial of the standard. */
function withRemainder(value: number, polynomial: number, degree: number): number {
  let rest = value
  for (let i = 0; i < degree; i++) rest = (rest << 1) ^ ((rest >>> (degree - 1)) * polynomial)
  return (value << degree) | rest
}

class Drawing {
  readonly size: number
  readonly dark: boolean[][]
  /** Fixed patterns, which no mask changes. */
  private readonly isFixed: boolean[][]
  private readonly version: number
  private readonly correction: QrCorrection

  constructor(version: number, correction: QrCorrection, codewords: number[]) {
    this.version = version
    this.correction = correction
    this.size = sizeOf(version)
    const grid = () => Array.from({ length: this.size }, () => Array<boolean>(this.size).fill(false))
    this.dark = grid()
    this.isFixed = grid()
    this.drawPatterns()
    this.drawCodewords(codewords)
  }

  private fix(x: number, y: number, isDark: boolean): void {
    this.dark[y][x] = isDark
    this.isFixed[y][x] = true
  }

  private drawPatterns(): void {
    const { size, version } = this
    for (let i = 0; i < size; i++) {
      this.fix(6, i, i % 2 === 0)
      this.fix(i, 6, i % 2 === 0)
    }
    for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
      for (let dy = -4; dy <= 4; dy++) {
        for (let dx = -4; dx <= 4; dx++) {
          const [x, y] = [cx + dx, cy + dy]
          const ring = Math.max(Math.abs(dx), Math.abs(dy))
          if (x >= 0 && x < size && y >= 0 && y < size) this.fix(x, y, ring !== 2 && ring !== 4)
        }
      }
    }
    const centers = alignmentCenters(version)
    const last = centers.length - 1
    centers.forEach((cx, i) => centers.forEach((cy, j) => {
      // The corners belong to the finder patterns
      if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) return
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) this.fix(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1)
      }
    }))
    // Keeps the place, before the mask is known
    this.drawFormat(0)
    if (version < 7) return
    const bits = withRemainder(version, 0x1f25, 12)
    for (let i = 0; i < 18; i++) {
      const isDark = ((bits >>> i) & 1) === 1
      const [a, b] = [size - 11 + (i % 3), Math.floor(i / 3)]
      this.fix(a, b, isDark)
      this.fix(b, a, isDark)
    }
  }

  drawFormat(mask: number): void {
    const { size } = this
    const bits = withRemainder((TABLES[this.correction].formatBits << 3) | mask, 0x537, 10) ^ 0x5412
    const isDark = (i: number) => ((bits >>> i) & 1) === 1
    for (let i = 0; i <= 5; i++) this.fix(8, i, isDark(i))
    this.fix(8, 7, isDark(6))
    this.fix(8, 8, isDark(7))
    this.fix(7, 8, isDark(8))
    for (let i = 9; i < 15; i++) this.fix(14 - i, 8, isDark(i))
    for (let i = 0; i < 8; i++) this.fix(size - 1 - i, 8, isDark(i))
    for (let i = 8; i < 15; i++) this.fix(8, size - 15 + i, isDark(i))
    this.fix(8, size - 8, true)
  }

  /** In pairs of columns, from the right, up and down in turns. */
  private drawCodewords(codewords: number[]): void {
    const { size } = this
    let i = 0
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5
      for (let step = 0; step < size; step++) {
        const y = ((right + 1) & 2) === 0 ? size - 1 - step : step
        for (const x of [right, right - 1]) {
          if (this.isFixed[y][x] || i >= codewords.length * 8) continue
          this.dark[y][x] = ((codewords[i >>> 3] >>> (7 - (i & 7))) & 1) === 1
          i++
        }
      }
    }
  }

  /** The same mask again takes it away. */
  applyMask(mask: number): void {
    for (let y = 0; y < this.size; y++) {
      for (let x = 0; x < this.size; x++) if (!this.isFixed[y][x] && MASKS[mask](x, y)) this.dark[y][x] = !this.dark[y][x]
    }
  }

  rows(): string[] {
    return this.dark.map((row) => row.map(Number).join(''))
  }
}

/** How hard the code is to read, by the four rules of the standard. */
function penaltyOf(rows: string[]): number {
  const size = rows.length
  const columns = rows.map((_, x) => rows.map((row) => row[x]).join(''))
  let penalty = 0
  for (const line of [...rows, ...columns]) {
    for (const [run] of line.matchAll(/0{5,}|1{5,}/g)) penalty += run.length - 2
    // Something that looks like a finder pattern, with light modules on one side
    for (const pattern of ['10111010000', '00001011101']) {
      for (let at = line.indexOf(pattern); at !== -1; at = line.indexOf(pattern, at + 1)) penalty += 40
    }
  }
  for (let y = 1; y < size; y++) {
    for (let x = 1; x < size; x++) {
      const module = rows[y][x]
      if (rows[y][x - 1] === module && rows[y - 1][x] === module && rows[y - 1][x - 1] === module) penalty += 3
    }
  }
  const dark = rows.join('').replaceAll('0', '').length
  return penalty + Math.floor(Math.abs(dark / size ** 2 - 0.5) * 20) * 10
}

/** Throws a RangeError when the text does not fit. */
export function encodeQr(text: string, correction: QrCorrection = 'M'): QrMatrix {
  const bytes = new TextEncoder().encode(text)
  let version = 1
  const fits = () => 4 + (version < 10 ? 8 : 16) + bytes.length * 8 <= dataCodewords(version, correction) * 8
  while (!fits()) if (++version > MAX_VERSION) throw new RangeError(`${bytes.length} bytes do not fit in the QR code`)

  const drawing = new Drawing(version, correction, interleave(toCodewords(bytes, version, correction), version, correction))
  const masked = MASKS.map((_, mask) => {
    drawing.applyMask(mask)
    drawing.drawFormat(mask)
    const rows = drawing.rows()
    drawing.applyMask(mask)
    return rows
  })
  const penalties = masked.map(penaltyOf)
  return masked[penalties.indexOf(Math.min(...penalties))]
}

/** For the `d` of an SVG path, in modules: the code and its quiet zone take `qrViewSize` on each side. */
export function qrPath(matrix: QrMatrix): string {
  return matrix.flatMap((row, y) =>
    [...row.matchAll(/1+/g)].map(({ 0: run, index }) => `M${index + QUIET_ZONE} ${y + QUIET_ZONE}h${run.length}v1h-${run.length}z`)
  ).join('')
}

export const qrViewSize = (matrix: QrMatrix): number => matrix.length + 2 * QUIET_ZONE
