import { beforeEach, describe, expect, it } from 'vitest'
import { DuckingEnvelope } from './DuckingEnvelope'

/** Minimal AudioParam: evaluates set and linear ramp events at a given time. */
class FakeParam {
  now = 0
  private events: { type: 'set' | 'ramp'; value: number; time: number }[] = []

  get value() {
    return this.at(this.now)
  }
  cancelScheduledValues(time: number) {
    this.events = this.events.filter((event) => event.time < time)
  }
  setValueAtTime(value: number, time: number) {
    this.events.push({ type: 'set', value, time })
  }
  linearRampToValueAtTime(value: number, time: number) {
    this.events.push({ type: 'ramp', value, time })
  }
  at(time: number): number {
    let previous = { value: 1, time: 0 }
    for (const event of this.events) {
      if (event.time > time) {
        if (event.type === 'set') return previous.value
        const progress = (time - previous.time) / (event.time - previous.time)
        return previous.value + (event.value - previous.value) * progress
      }
      previous = event
    }
    return previous.value
  }
}

describe('DuckingEnvelope', () => {
  let param: FakeParam
  let envelope: DuckingEnvelope
  const duckAt = (now: number, duration: number) => {
    param.now = now
    envelope.duck(now, duration)
  }

  beforeEach(() => {
    param = new FakeParam()
    envelope = new DuckingEnvelope(param as unknown as AudioParam)
  })

  it('holds the low level until the effect ends, then comes back', () => {
    duckAt(1, 2)
    expect(param.at(1)).toBe(1)
    expect(param.at(1.05)).toBeCloseTo(0.15)
    expect(param.at(2.9)).toBeCloseTo(0.15)
    expect(param.at(3.4)).toBeGreaterThan(0.5)
    expect(param.at(3.8)).toBeCloseTo(1)
  })

  it('does not come back early when a short effect fires over a long one', () => {
    duckAt(1, 5)
    duckAt(2, 0.2)
    expect(param.at(5.9)).toBeCloseTo(0.15)
    expect(param.at(6.8)).toBeCloseTo(1)
  })

  it('ducks again from the current level, without a jump', () => {
    duckAt(1, 1)
    const midway = param.at(2.4)
    duckAt(2.4, 1)
    expect(param.at(2.4)).toBeCloseTo(midway)
    expect(param.at(2.45)).toBeCloseTo(0.15)
  })

  it('can end the hold earlier, without a jump', () => {
    duckAt(1, 10)
    param.now = 2
    envelope.holdOnlyUntil(2, 4)
    expect(param.at(2)).toBeCloseTo(0.15)
    expect(param.at(3.9)).toBeCloseTo(0.15)
    expect(param.at(4.8)).toBeCloseTo(1)
  })

  it('comes back at once when released', () => {
    duckAt(1, 10)
    param.now = 2
    envelope.release(2)
    expect(param.at(2.8)).toBeCloseTo(1)
    expect(param.at(9)).toBeCloseTo(1)
  })
})
