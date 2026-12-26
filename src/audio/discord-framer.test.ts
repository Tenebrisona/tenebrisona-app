import { expect, it } from 'vitest'
import { DiscordFramer } from './discord-framer'

const QUANTUM = 128
const frame = (sampleRate = 48000) => {
  const blocks: Float32Array[] = []
  const framer = new DiscordFramer(sampleRate, (block) => blocks.push(block))
  /** `seconds` of sound where each channel has always the same value. No channel at all is what a silent graph gives. */
  const play = (seconds: number, ...levels: number[]) => {
    const input = levels.map((level) => new Float32Array(QUANTUM).fill(level))
    for (let done = 0; done < seconds * sampleRate; done += QUANTUM) framer.process(input, QUANTUM)
  }
  return { blocks, framer, play }
}

it.each([[48000, 960], [44100, 882], [96000, 1920]])('makes blocks of 20 ms at %i Hz, the left channel and then the right one', (sampleRate, size) => {
  const { blocks, play } = frame(sampleRate)
  play(0.2, 0.25, -0.5)
  expect(blocks.length).toBeGreaterThanOrEqual(10)
  for (const block of blocks) {
    expect(block).toHaveLength(size * 2)
    expect(block.subarray(0, size).every((sample) => sample === 0.25)).toBe(true)
    expect(block.subarray(size).every((sample) => sample === -0.5)).toBe(true)
  }
  // Each one has its own memory, because the page takes it away
  expect(new Set(blocks.map(({ buffer }) => buffer)).size).toBe(blocks.length)
})

it('puts a sound of one channel in both ears', () => {
  const { blocks, play } = frame()
  play(0.02, 0.5)
  play(0.02, 0.5)
  expect([blocks[0][0], blocks[0][960]]).toEqual([0.5, 0.5])
})

it('gives nothing while nothing plays, and one more second after a sound', () => {
  const { blocks, play } = frame()
  play(3)
  expect(blocks).toHaveLength(0)
  play(0.1, 0.5, 0.5)
  const loud = blocks.length
  play(5)
  expect(blocks.length - loud).toBeGreaterThanOrEqual(50)
  expect(blocks.length - loud).toBeLessThanOrEqual(52)
  play(0.1, 0, 0.001)
  expect(blocks.length - loud).toBeGreaterThan(53)
})
