import { AudioEngine } from './AudioEngine'
import type { BusName } from './AudioEngine'
import { rampTo } from './ramp'

/** A volume of its own on some buses, so that one effect never undoes another. */
export class BusGate {
  private readonly gains: GainNode[]

  constructor(buses: readonly BusName[]) {
    this.gains = buses.map((bus) => {
      const gate = AudioEngine.ctx.createGain()
      AudioEngine.insertEffect(bus, gate)
      return gate
    })
  }

  to(value: number, seconds: number): void {
    for (const { gain } of this.gains) rampTo(gain, value, seconds)
  }
}
