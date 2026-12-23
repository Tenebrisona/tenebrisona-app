/** Magnitudes of a Hann-windowed frame, reusing its buffers. `size` must be a power of two. */
export function createSpectrum(size: number): (samples: Float32Array, start: number) => Float32Array {
  const half = size / 2
  const window = Float64Array.from({ length: size }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size))
  const cos = Float64Array.from({ length: half }, (_, i) => Math.cos((2 * Math.PI * i) / size))
  const sin = Float64Array.from({ length: half }, (_, i) => Math.sin((2 * Math.PI * i) / size))
  const bits = Math.log2(size)
  const reversed = Uint32Array.from({ length: size }, (_, i) => {
    let result = 0
    for (let bit = 0; bit < bits; bit++) result = (result << 1) | ((i >> bit) & 1)
    return result
  })
  const re = new Float64Array(size)
  const im = new Float64Array(size)
  const magnitudes = new Float32Array(half)
  // A sine wave of amplitude 1 peaks at 1, whatever the size.
  const scale = 4 / size

  return (samples, start) => {
    for (let i = 0; i < size; i++) {
      re[reversed[i]] = (samples[start + i] ?? 0) * window[i]
      im[i] = 0
    }
    for (let span = 1; span < size; span *= 2) {
      const step = half / span
      for (let block = 0; block < size; block += span * 2) {
        for (let k = 0; k < span; k++) {
          const a = block + k
          const b = a + span
          const c = cos[k * step]
          const s = sin[k * step]
          const tr = re[b] * c + im[b] * s
          const ti = im[b] * c - re[b] * s
          re[b] = re[a] - tr
          im[b] = im[a] - ti
          re[a] += tr
          im[a] += ti
        }
      }
    }
    for (let i = 0; i < half; i++) magnitudes[i] = Math.hypot(re[i], im[i]) * scale
    return magnitudes
  }
}
