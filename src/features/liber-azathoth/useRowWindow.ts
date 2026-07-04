import { useEffect, useLayoutEffect, useState } from 'react'
import type { FocusEvent, RefObject } from 'react'
import { planRows } from './row-window'

/** Until a row is measured. */
const FIRST_HEIGHT_PX = 56
/** The view is told in steps: the overscan is far larger, and each pixel would draw again. */
const STEP_PX = 100

/**
 * useRowWindow — with thousands of sounds, only the rows near the view are in the page.
 * Each row needs `data-sound`, and the list, `onFocus`. The row with the focus stays
 * mounted, and so does `keptId`, however far they are.
 */
export function useRowWindow(listRef: RefObject<HTMLUListElement | null>, ids: number[], keptId: number | null) {
  const [view, setView] = useState({ top: 0, height: window.innerHeight })
  const [focusedId, keep] = useState<number | null>(null)
  /** Of the rows already seen, by sound. `usual` stands for the others, and only changes with the width. */
  const [sizes, setSizes] = useState({ byId: new Map<number, number>(), usual: FIRST_HEIGHT_PX, width: 0 })
  const [observer, setObserver] = useState<ResizeObserver | null>(null)

  useEffect(() => {
    const next = new ResizeObserver((entries) => {
      const width = listRef.current?.clientWidth ?? 0
      const measured: [number, number][] = []
      for (const { target, borderBoxSize } of entries) {
        if (!target.isConnected) next.unobserve(target)
        const height = borderBoxSize[0].blockSize
        // Nothing to learn from a row that left, or from a hidden list
        if (target.isConnected && height > 0) measured.push([Number((target as HTMLElement).dataset.sound), height])
      }
      if (measured.length === 0) return
      setSizes((old) => {
        const isResized = old.width !== width
        if (!isResized && measured.every(([id, height]) => old.byId.get(id) === height)) return old
        const byId = new Map(isResized ? [] : old.byId)
        measured.forEach(([id, height]) => byId.set(id, height))
        const sorted = measured.map(([, height]) => height).sort((a, b) => a - b)
        return { byId, width, usual: isResized ? sorted[sorted.length >> 1] : old.usual }
      })
    })
    setObserver(next)
    return () => next.disconnect()
  }, [listRef])

  // Observing a row again changes nothing
  useLayoutEffect(() => {
    for (const row of listRef.current?.children ?? []) observer?.observe(row)
  })

  useLayoutEffect(() => {
    const update = () => {
      const list = listRef.current
      if (!list) return
      // In a very narrow window the panel scrolls, and not the list
      const top = list.scrollTop + Math.max(0, -list.getBoundingClientRect().top)
      const height = Math.min(list.clientHeight || window.innerHeight, window.innerHeight)
      const next = { top: Math.floor(top / STEP_PX) * STEP_PX, height: Math.ceil(height / STEP_PX) * STEP_PX }
      setView((old) => (old.top === next.top && old.height === next.height ? old : next))
    }
    update()
    // Capture, since scroll does not bubble
    const options = { capture: true, passive: true }
    window.addEventListener('scroll', update, options)
    window.addEventListener('resize', update)
    return () => {
      window.removeEventListener('scroll', update, options)
      window.removeEventListener('resize', update)
    }
  }, [listRef, ids])

  const heights = ids.map((id) => sizes.byId.get(id) ?? sizes.usual)
  const kept = [focusedId, keptId].map((id) => (id === null ? -1 : ids.indexOf(id)))

  return {
    slots: planRows(heights, view, kept),
    keep,
    onFocus: (e: FocusEvent) => {
      const row = e.target.closest<HTMLElement>('[data-sound]')
      if (row) keep(Number(row.dataset.sound))
    }
  }
}
