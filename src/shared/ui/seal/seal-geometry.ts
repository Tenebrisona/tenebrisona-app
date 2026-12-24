/** Center 0,0. The outer circle has radius 47. */
const RUNE_RADIUS = 42.6
const RUNE_HEIGHT = 5.4
const RUNE_WIDTH = 3.6

/** Strokes of invented letters, on a grid 2 wide and 2 high. They mean nothing in any language. */
const RUNES = [
  [[0, 0, 0, 2], [0, 0, 2, 1]],
  [[1, 0, 1, 2], [0, 1, 2, 0], [0, 2, 2, 1]],
  [[0, 0, 2, 2], [2, 0, 1, 1]],
  [[0, 2, 0, 0], [2, 2, 2, 0], [0, 1, 2, 1]],
  [[0, 0, 1, 1], [1, 1, 2, 0], [1, 1, 1, 2]],
  [[0, 0, 2, 0], [1, 0, 0, 2], [1, 0, 2, 2]],
  [[2, 0, 0, 1], [0, 1, 2, 2]],
  [[1, 0, 1, 2], [0, 2, 1, 1], [1, 1, 2, 2]],
  [[0, 0, 0, 1], [0, 1, 2, 1], [2, 1, 2, 2]]
] as const

const number = (value: number) => value.toFixed(2)
const onCircle = (angle: number, radius: number) => `${number(Math.sin(angle) * radius)} ${number(-Math.cos(angle) * radius)}`

/** The ring of runes, in one path. `seed` picks where in the alphabet it starts. */
export function runePath(count: number, seed: number): string {
  let path = ''
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2
    const rune = RUNES[(i * 4 + (i % 5) + seed) % RUNES.length]
    const place = (x: number, y: number) =>
      onCircle(angle + ((x / 2 - 0.5) * RUNE_WIDTH) / RUNE_RADIUS, RUNE_RADIUS + (0.5 - y / 2) * RUNE_HEIGHT)
    for (const [x1, y1, x2, y2] of rune) path += `M${place(x1, y1)}L${place(x2, y2)}`
  }
  return path
}

/** A star of `points` tips, joining each one to the one `step` ahead: {7/3}, {8/3}... In as many turns as it takes. */
export function starPath(points: number, step: number, radius: number): string {
  let path = ''
  const seen = new Set<number>()
  for (let start = 0; start < points; start++) {
    if (seen.has(start)) continue
    for (let i = start, isFirst = true; isFirst || i !== start; i = (i + step) % points, isFirst = false) {
      seen.add(i)
      path += `${isFirst ? 'M' : 'L'}${onCircle((i / points) * Math.PI * 2, radius)}`
    }
    path += 'Z'
  }
  return path
}
