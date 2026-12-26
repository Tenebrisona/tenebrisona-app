import { markOf, turnAt } from './ring-geometry'

/** From 0 to 1, or null when it is not known. Called on every frame: it must be cheap. */
export type ReadProgress = (id: number) => number | null

interface Ring {
  id: number
  read: ReadProgress
  width: number
  height: number
  isInSight: boolean
  drawn: string
}

/** Every ring of the app moves in the same frame, straight in the page: React does not draw anything again. */
const rings = new Map<Element, Ring>()
let frame = 0
let sizes: ResizeObserver | null = null
let sights: IntersectionObserver | null = null

function draw(): void {
  frame = 0
  const isReduced = document.documentElement.dataset.motion === 'reduced'
  for (const [element, ring] of rings) {
    if (!ring.isInSight) continue
    const share = ring.read(ring.id) ?? 0
    const turn = turnAt(isReduced ? markOf(share) : share, ring.width, ring.height).toFixed(5)
    if (turn !== ring.drawn) (element as HTMLElement).style.setProperty('--progress', turn)
    ring.drawn = turn
  }
  wake()
}

/** Asks for one more frame only while there is a ring to be seen. */
function wake(): void {
  if (frame === 0 && [...rings.values()].some(({ isInSight }) => isInSight)) frame = requestAnimationFrame(draw)
}

function observe(element: Element): void {
  sizes ??= new ResizeObserver((entries) => {
    for (const { target, contentRect } of entries) {
      const ring = rings.get(target)
      if (ring) [ring.width, ring.height] = [contentRect.width, contentRect.height]
    }
  })
  // Also false inside a deck that is not the open one
  sights ??= new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      const ring = rings.get(target)
      if (ring) ring.isInSight = isIntersecting
    }
    wake()
  })
  sizes.observe(element)
  sights.observe(element)
}

/** Moves the ring until the function that it returns is called. */
export function follow(element: HTMLElement, id: number, read: ReadProgress): () => void {
  rings.set(element, { id, read, width: 1, height: 1, isInSight: false, drawn: '' })
  observe(element)
  return () => {
    rings.delete(element)
    sizes?.unobserve(element)
    sights?.unobserve(element)
    if (rings.size > 0) return
    cancelAnimationFrame(frame)
    frame = 0
  }
}
