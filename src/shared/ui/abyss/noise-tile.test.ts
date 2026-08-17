import { expect, it } from 'vitest'
import { NOISE_SIZE, createNoiseTile } from './noise-tile'

it('repeats without a seam', () => {
  const tile = createNoiseTile()
  const at = (x: number, y: number) => tile[(y * NOISE_SIZE + x) * 4]
  let inside = 0
  let seam = 0
  for (let i = 0; i < NOISE_SIZE; i++) {
    seam = Math.max(seam, Math.abs(at(NOISE_SIZE - 1, i) - at(0, i)), Math.abs(at(i, NOISE_SIZE - 1) - at(i, 0)))
    for (let x = 1; x < NOISE_SIZE; x++) inside = Math.max(inside, Math.abs(at(x, i) - at(x - 1, i)))
  }
  expect(inside).toBeGreaterThan(0)
  expect(seam).toBeLessThanOrEqual(inside)
})
