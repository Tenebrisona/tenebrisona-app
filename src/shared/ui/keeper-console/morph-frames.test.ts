import { expect, it } from 'vitest'
import { morphFrames } from './morph-frames'

const large = { x: 100, y: 300, width: 120, height: 120, opacity: 1, visibility: 'visible' }
const small = { x: 400, y: 660, width: 40, height: 40, opacity: 1, visibility: 'visible' }

it('starts exactly where the part was, and ends with no transform', () => {
  expect(morphFrames(large, small).move).toEqual([{ transform: 'translate(-300px, -360px) scale(3, 3)' }, { transform: 'none' }])
  expect(morphFrames(small, large).move[0]).toEqual({ transform: `translate(300px, 360px) scale(${1 / 3}, ${1 / 3})` })
})

it('fades only what is not in both places', () => {
  expect(morphFrames(large, small).fade).toBeNull()
  expect(morphFrames(large, { ...small, opacity: 0, visibility: 'hidden' }).fade).toEqual([
    { opacity: 1, visibility: 'visible' }, { opacity: 0, visibility: 'hidden' }
  ])
})
