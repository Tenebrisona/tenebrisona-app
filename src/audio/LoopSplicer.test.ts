import { beforeEach, describe, expect, it } from 'vitest'
import { LoopSplicer } from './LoopSplicer'
import type { PassOptions, SplicerEvent } from './LoopSplicer'

const RATE = 8000
const BLOCK = 128
const LENGTH = 40_000 // more than the splicer records

let splicer: LoopSplicer
let events: SplicerEvent[]
let frame: number
let heard: number[]
/** What each element plays: the file, and the frame at which its first sample arrives. */
let elements: ({ file: Float32Array; at: number } | null)[]
/** What the clock of the audio thread says, when it is wrong. */
let clockAt: (frame: number) => number

beforeEach(() => {
  events = []
  frame = 0
  heard = []
  elements = [null, null]
  clockAt = (at) => at
  splicer = new LoopSplicer(RATE, (event) => {
    if (event.type !== 'armed') events.push(event)
  })
  splicer.handle({ type: 'reset', run: 1 })
})

/** Every sample tells its position, and none is zero. */
const counting = (length: number) => Float32Array.from({ length }, (_, i) => (i + 1) / 65_536)
const position = (sample: number) => Math.round(sample * 65_536) - 1

/** The first sample arrives after `late` frames; the page is wrong by `error` about when. */
function play(input: number, file: Float32Array, changes: Partial<PassOptions> = {}, { late = 50, error = 20 } = {}) {
  const at = frame + late
  elements[input] = { file, at }
  splicer.handle({ type: 'arm', input })
  splicer.handle({
    type: 'play', input, frame: at - error, length: file.length, tolerance: 40, preroll: 0,
    fromStart: true, toFileEnd: true, padding: 0, once: false, ...changes
  })
}

function run(frames: number) {
  for (const end = frame + frames; frame < end; frame += BLOCK) {
    const inputs = elements.map((element) => {
      const block = new Float32Array(BLOCK)
      if (element) for (let i = 0; i < BLOCK; i++) block[i] = element.file[frame + i - element.at] ?? 0
      return [block, block]
    })
    const output = [new Float32Array(BLOCK), new Float32Array(BLOCK)]
    splicer.process(inputs, output, clockAt(frame))
    heard.push(...output[0])
  }
}
const types = () => events.map(({ type }) => type)
/** What was heard, from the first sound on. */
const sound = () => heard.slice(heard.findIndex((sample) => sample !== 0))

describe('the clock', () => {
  const file = counting(LENGTH)
  /** What is heard of the first pass and of the start of the next. */
  const hear = () => {
    play(0, file)
    run(LENGTH - 5000)
    play(1, file)
    run(10_000)
    return sound().slice(0, LENGTH + 4000)
  }

  it('loses nothing when it gives the frame of the block before, once or for some blocks', () => {
    const right = hear()
    for (const isLate of [(block: number) => block % 40 === 7, (block: number) => block % 40 > 36]) {
      frame = 0
      heard = []
      splicer.handle({ type: 'reset', run: 1 })
      let last = 0
      clockAt = (at) => (isLate(at / BLOCK) ? last : (last = at))
      expect(hear()).toEqual(right)
    }
  })

  it('is followed again after the splicer was not running', () => {
    run(1024)
    frame += 100 * BLOCK
    play(0, file)
    run(4096)
    const [pass] = events
    expect(pass.type === 'pass' && pass.frame).toBeGreaterThan(100 * BLOCK)
  })
})

describe('a first reading of the clocks that is wrong', () => {
  /** The same loop with every reading right, and with the first one of each pass wrong until it is corrected. */
  const hear = (file: Float32Array, error: number, first: Partial<PassOptions> = {}) => {
    frame = 0
    heard = []
    splicer.handle({ type: 'reset', run: 1 })
    const start = (input: number, changes: Partial<PassOptions> = {}) => {
      const right = frame + 50
      play(input, file, changes, { error })
      run(3000)
      splicer.handle({ type: 'arrival', input, frame: right })
    }
    start(0, first)
    run(LENGTH - 8000)
    start(1)
    run(LENGTH - 3000)
    start(0)
    run(10_000)
    // Up to where the first pass begins, a wrong reading may only change how much silence comes before it
    return sound().slice(0, 2 * LENGTH + 4000)
  }
  const silent = counting(LENGTH).fill(0, 0, 700)

  it.each([['early', 512], ['late', -512]])('does not put it in the joints, nor take sound from them: %s', (_, error) => {
    expect(hear(counting(LENGTH), error)).toEqual(hear(counting(LENGTH), 0))
    // The silence that the file does have stays as it is
    expect(hear(silent, error)).toEqual(hear(silent, 0))
  })

  it('is corrected in the second pass when the first starts in the middle', () => {
    const middle = { fromStart: false, tolerance: 1000 }
    expect(hear(counting(LENGTH), 512, middle)).toEqual(hear(counting(LENGTH), 0, middle))
  })

  it('is corrected in a loop that is already held', () => {
    const turns = [512, 0].map((error) => {
      frame = 1024
      events = []
      splicer.handle({ type: 'reset', run: 1 })
      const right = frame + 50
      play(0, counting(2000), {}, { error })
      run(5120)
      expect(types()).toContain('held')
      splicer.handle({ type: 'arrival', input: 0, frame: right })
      run(4096)
      heard = []
      run(8192)
      // From the end of a turn on, with the slope that hides the jump
      const end = heard.findIndex((sample) => position(sample) === 1999)
      return heard.slice(end, end + 6000)
    })
    expect(turns[0]).toHaveLength(6000)
    expect(turns[0]).toEqual(turns[1])
  })
})

describe('the joint', () => {
  it('starts the next pass on the sample after the last one, whenever its element started', () => {
    const file = counting(LENGTH)
    play(0, file)
    run(LENGTH - 5000)
    play(1, file, {}, { late: 777, error: -31 })
    run(LENGTH - 2000)
    play(0, file, {}, { late: 3, error: 38 })
    run(20_000)
    const around = (at: number) => sound().slice(at - 1, at + 1)
    // The end of the slope that hides the jump is far below one step of the count
    expect(position(around(LENGTH)[0])).toBe(LENGTH - 1)
    expect(sound().slice(LENGTH + 50, LENGTH + 60).map(position)).toEqual(Array.from({ length: 10 }, (_, i) => i + 50))
    expect(sound().slice(2 * LENGTH + 50, 2 * LENGTH + 60).map(position)).toEqual(Array.from({ length: 10 }, (_, i) => i + 50))
    expect(types()).toEqual(['pass', 'pass', 'pass'])
  })

  it('turns a jump into a slope', () => {
    const file = counting(LENGTH)
    play(0, file)
    run(LENGTH - 5000)
    play(1, file)
    run(10_000)
    const samples = sound()
    const steps = samples.slice(1, LENGTH + 2000).map((sample, i) => Math.abs(sample - samples[i]))
    // The count falls from 0.61 to 0, and does it in 5 ms
    expect(Math.max(...steps.slice(LENGTH - 100))).toBeLessThan(0.05)
  })

  it('leaves the attack of a drum as it is', () => {
    const drum = new Float32Array(LENGTH).map((_, i) => (i % 2 ? -1 : 1) * Math.exp(-i / 500))
    drum[0] = 0.9
    play(0, drum)
    run(LENGTH - 5000)
    play(1, drum)
    run(10_000)
    expect(sound().slice(LENGTH, LENGTH + 50)).toEqual([...drum.slice(0, 50)])
  })
})

it('repeats only what comes after the introduction, also from its recording', () => {
  const file = counting(LENGTH)
  play(0, file, { fromStart: false })
  run(LENGTH - 5000)
  // The element was sent to the end of the introduction
  const rest = file.slice(LENGTH - 3000)
  play(1, rest)
  run(20_000)
  expect(types()).toEqual(['pass', 'pass', 'held'])
  expect(position(sound()[LENGTH - 1])).toBe(LENGTH - 1)
  for (const pass of [0, 1, 2]) expect(position(sound()[LENGTH + pass * 3000 + 100])).toBe(LENGTH - 3000 + 100)
})

it('repeats a short loop from its recording', () => {
  play(0, counting(3000))
  run(3700)
  elements = [null, null]
  run(9000)
  expect(types()).toEqual(['pass', 'held'])
  for (const pass of [1, 2, 3]) expect(position(sound()[pass * 3000 + 100])).toBe(100)
})

it('keeps the silence at the start of a loop in every pass', () => {
  const file = counting(LENGTH).fill(0, 0, 1000)
  play(0, file)
  run(LENGTH - 5000)
  play(1, file, {}, { late: 300, error: -35 })
  run(10_000)
  const first = heard.findIndex((sample) => sample !== 0)
  const silence = heard.slice(first + LENGTH - 1000, first + LENGTH)
  expect(silence.slice(50).every((sample) => sample === 0)).toBe(true)
  expect(heard[first + LENGTH]).toBe(file[1000])
})

it('skips the samples that an Ogg file declares but does not have', () => {
  const file = new Float32Array(LENGTH + 128)
  file.set(counting(LENGTH))
  play(0, file, { padding: 256 })
  run(LENGTH - 5000)
  play(1, file, { padding: 256 })
  run(10_000)
  expect(position(sound()[LENGTH + 100])).toBe(100)
})

it('does not play the preroll, where a decoder is not right yet', () => {
  const file = counting(LENGTH).fill(0.001, 0, 800)
  play(0, file, { preroll: 800, length: LENGTH - 800 })
  run(LENGTH - 5000)
  play(1, file, { preroll: 800, length: LENGTH - 800 })
  run(10_000)
  // The slope that opens it starts at zero, so the first sound is the sample after that
  for (const pass of [0, 1]) expect(position(sound()[pass * (LENGTH - 800) + 99])).toBe(900)
})

it('goes on with a file that is longer than it declares, and joins at its real end', () => {
  const file = counting(LENGTH + 20_000)
  play(0, file, { length: LENGTH })
  run(LENGTH - 5000)
  play(1, file, { length: LENGTH })
  run(15_000)
  expect(types()).toEqual(['pass', 'pass', 'longer'])
  expect(position(sound()[LENGTH + 5000])).toBe(LENGTH + 5000)
  play(1, file)
  splicer.handle({ type: 'length', input: 0, length: file.length })
  run(18_000)
  expect(position(sound()[file.length + 100])).toBe(100)
})

it('finds the real end of a file that is shorter than it declares', () => {
  const file = counting(LENGTH)
  play(0, file, { length: LENGTH * 2 })
  run(LENGTH + 1000)
  splicer.handle({ type: 'ended', input: 0 })
  expect(events.at(-1)).toEqual({ run: 1, type: 'length', input: 0, length: LENGTH })
  run(BLOCK)
  expect(types()).toEqual(['pass', 'length', 'gap'])
})

it('asks for the next pass when there is none, and starts it as soon as it plays', () => {
  play(0, counting(LENGTH))
  run(LENGTH + 2000)
  expect(types()).toEqual(['pass', 'gap'])
  play(1, counting(LENGTH))
  run(2000)
  expect(types()).toEqual(['pass', 'gap', 'pass'])
})

it('moves the end of the pass after a stall', () => {
  play(0, counting(LENGTH))
  run(5000)
  const element = elements[0]!
  element.at += 1000
  splicer.handle({ type: 'moved', input: 0, frame: element.at })
  run(LENGTH - 8000)
  play(1, counting(LENGTH))
  run(10_000)
  expect(position(sound()[LENGTH + 1100])).toBe(100)
})

it('ends a sound that plays once, without a click', () => {
  const file = new Float32Array(10_000).fill(0.5)
  play(0, file, { length: 5000, once: true, toFileEnd: false })
  run(8000)
  expect(types()).toEqual(['pass', 'end'])
  expect(sound()[4999]).toBe(0.5)
  expect(Math.abs(sound()[5001] - 0.5)).toBeLessThan(0.1)
  expect(sound()[5100]).toBe(0)
})

describe('at another speed', () => {
  const RING = 1e-4
  /** Zeros of the encoder before the sound, which rings a little on both sides. */
  const rung = () => {
    const file = new Float32Array(LENGTH).fill(0.5)
    file.fill(RING, 0, 100)
    return file
  }

  it('leaves the ringing out of the joint', () => {
    const file = rung()
    play(0, file, { padding: 128, tolerance: 200, speed: 0.5 })
    run(LENGTH - 5000)
    play(1, file, { padding: 128, tolerance: 200, speed: 0.5 })
    run(10_000)
    expect(types()).toEqual(['pass', 'pass'])
    const from = heard.findIndex((sample) => sample > 0.4)
    expect(Math.min(...heard.slice(from, from + LENGTH + 2000))).toBeGreaterThan(0.4)
  })

  it('waits longer for the tail of a slow decoder', () => {
    const file = new Float32Array(LENGTH + 4500).fill(0.5)
    play(0, file, { length: LENGTH, speed: 0.5 })
    run(LENGTH - 5000)
    play(1, file, { length: LENGTH, speed: 0.5 })
    run(14_000)
    expect(types()).toEqual(['pass', 'pass'])
  })
})

it('holds the first pass until the frame it is given, and loses nothing of it nor of the joint', () => {
  const file = counting(LENGTH)
  const hear = (changes: Partial<PassOptions>) => {
    frame = 0
    heard = []
    splicer.handle({ type: 'reset', run: 1 })
    play(0, file, changes)
    run(LENGTH - 5000)
    play(1, file)
    run(16_000)
    return sound().slice(0, LENGTH + 4000)
  }
  const right = hear({})
  events = []
  expect(hear({ notBefore: 6000 })).toEqual(right)
  expect(events[0]).toMatchObject({ type: 'pass', frame: 6000 })
  expect(heard.findIndex((sample) => sample !== 0)).toBe(6000)
})
