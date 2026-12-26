import { expect, it } from 'vitest'
import { OpusQueue, SILENCE_FRAME } from './opus-queue.js'

const frame = (n: number) => Buffer.from([n])
const add = (queue: OpusQueue, ...numbers: number[]) => numbers.forEach((n) => queue.add(frame(n)))
const take = (queue: OpusQueue, count: number) =>
  Array.from({ length: count }, () => {
    const packet = queue.read() as Buffer
    return packet.equals(SILENCE_FRAME) ? 'silence' : packet[0]
  })

it('gives silence while it has nothing, and never ends', () => {
  const queue = new OpusQueue()
  expect(take(queue, 100)).toEqual(Array(100).fill('silence'))
  expect(queue.readableEnded).toBe(false)
})

it('waits for 80 ms of sound before the first frame, and again after it ran out', () => {
  const queue = new OpusQueue()
  add(queue, 1, 2, 3)
  expect(take(queue, 2)).toEqual(['silence', 'silence'])
  add(queue, 4)
  expect(take(queue, 5)).toEqual([1, 2, 3, 4, 'silence'])
  add(queue, 5)
  expect(take(queue, 1)).toEqual(['silence'])
  add(queue, 6, 7, 8)
  expect(take(queue, 4)).toEqual([5, 6, 7, 8])
})

it('drops the oldest frames when nobody takes them, so that it neither grows nor gets late', () => {
  const queue = new OpusQueue()
  for (let n = 0; n < 5000; n++) {
    queue.add(frame(n % 200))
    expect(queue.waiting).toBeLessThanOrEqual(12)
  }
  add(queue, 201)
  const taken = take(queue, queue.waiting)
  expect(taken.at(-1)).toBe(201)
})

it('lets go of everything when it is destroyed', () => {
  const queue = new OpusQueue()
  add(queue, 1, 2, 3, 4, 5)
  queue.destroy()
  expect(queue.waiting).toBe(0)
})
