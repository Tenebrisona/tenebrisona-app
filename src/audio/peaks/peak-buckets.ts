/** The loudest sample of each slice of a file, filled as the audio arrives. */
export class PeakBuckets {
  private readonly raw: Float32Array
  private loudest = 0
  private readonly duration: number

  constructor(duration: number, count: number) {
    this.duration = duration
    this.raw = new Float32Array(count)
  }

  add(time: number, planes: Float32Array[], sampleRate: number): void {
    const perSecond = this.raw.length / this.duration
    for (const samples of planes) {
      let i = 0
      while (i < samples.length) {
        const bucket = Math.min(this.raw.length - 1, Math.max(0, Math.floor((time + i / sampleRate) * perSecond)))
        const boundary = bucket === this.raw.length - 1 ? samples.length : Math.ceil(((bucket + 1) / perSecond - time) * sampleRate)
        const until = Math.min(samples.length, Math.max(i + 1, boundary))
        let peak = this.raw[bucket]
        for (; i < until; i++) {
          const value = Math.abs(samples[i])
          if (value > peak) peak = value
        }
        this.raw[bucket] = peak
        if (peak > this.loudest) this.loudest = peak
      }
    }
  }

  /** From 0 to 1, where 1 is the loudest heard so far. */
  read(): Float32Array<ArrayBuffer> {
    const { loudest } = this
    return loudest > 0 ? this.raw.map((peak) => peak / loudest) : this.raw.slice()
  }
}
