import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { FocusEvent, KeyboardEvent, RefObject } from 'react'
import { flushSync } from 'react-dom'
import { selectIsReduced, useMotionStore } from '../../state/motion.store'
import { NEIGHBOURS, planRows, rowForKey } from './row-window'

/** Until a row is measured. */
const FIRST_HEIGHT_PX = 56
/** The view is told in steps: the overscan is far larger, and each pixel would draw again. */
const STEP_PX = 100
/** Longer than any smooth scroll of the browser. */
const FOLLOW_LIMIT_MS = 1500
/** They move by themselves with the arrows, Page Up, Page Down, Home and End. */
const OWN_KEYS = 'input, select, textarea, [contenteditable]'

/** In a very narrow window the list is as tall as its rows, and the panel shows a part of it. */
const heightInView = (list: HTMLElement) =>
  Math.min(list.clientHeight || window.innerHeight, list.closest('.module-panel')?.clientHeight || window.innerHeight)

/** Brings a row into view. From far away, only the last rows glide by. */
function scrollToRow(row: HTMLElement, isSmooth: boolean) {
  const { top, bottom } = row.getBoundingClientRect()
  if (isSmooth && (bottom < -window.innerHeight || top > 2 * window.innerHeight)) {
    const side = top < 0 ? 'nextElementSibling' : 'previousElementSibling'
    const near = row[side]?.[side] ?? row[side]
    near?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
  }
  row.scrollIntoView({ block: 'nearest', behavior: isSmooth ? 'smooth' : 'instant' })
}

/**
 * useRowWindow — with thousands of sounds, only the rows near the view are in the page.
 * Each row needs `data-sound`, and the list, `onFocus` and `onKeyDown`. The row with the
 * focus stays mounted, and so does `keptId`, however far they are.
 *
 * From a button of a row, the arrows, Page Up, Page Down, Home and End move the focus to the
 * same button of another one, by its `data-control`, or to `edit`, which every row has.
 */
export function useRowWindow(listRef: RefObject<HTMLUListElement | null>, ids: number[], keptId: number | null) {
  const [view, setView] = useState({ top: 0, height: window.innerHeight })
  const [focusedId, setFocusedId] = useState<number | null>(null)
  /** About to take the focus. Apart from the focused one, which must not leave before that. */
  const [nextId, keep] = useState<number | null>(null)
  const following = useRef<AbortController | null>(null)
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
      const height = heightInView(list)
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
  const kept = [focusedId, nextId, keptId].map((id) => (id === null ? -1 : ids.indexOf(id)))

  /** The rows on the way may turn out taller than expected, so the place is checked once the list stops. */
  const follow = (row: HTMLElement, isSmooth: boolean) => {
    following.current?.abort()
    const stop = new AbortController()
    following.current = stop
    const signal = AbortSignal.any([stop.signal, AbortSignal.timeout(FOLLOW_LIMIT_MS)])
    const options = { capture: true, passive: true, once: true, signal }
    // Whoever scrolls by hand decides where the list stays
    window.addEventListener('wheel', () => stop.abort(), options)
    window.addEventListener('pointerdown', () => stop.abort(), options)
    window.addEventListener('scrollend', () => {
      // Two frames, for the new rows to be measured
      requestAnimationFrame(() => requestAnimationFrame(() => {
        if (!signal.aborted && row.contains(document.activeElement)) scrollToRow(row, false)
      }))
    }, options)
    scrollToRow(row, isSmooth)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    const list = listRef.current
    const control = e.target as HTMLElement
    const row = control.closest<HTMLElement>('[data-sound]')
    if (!list || !row || e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey || control.matches(OWN_KEYS)) return
    const to = rowForKey(e.key, ids.indexOf(Number(row.dataset.sound)), heights, heightInView(list))
    if (to === null) return
    e.preventDefault()
    const find = (index: number) => list.querySelector<HTMLElement>(`[data-sound="${ids[index]}"]`)
    // Now, and not on the next render: with the key held down, the next press comes from the new row.
    // The first and the last rows are always there, but the ones that glide by before them may not be
    const isAlone = [to - NEIGHBOURS, to, to + NEIGHBOURS].some((index) => index in ids && !find(index))
    if (isAlone) flushSync(() => keep(ids[to]))
    const next = find(to)
    if (!next) return
    const same = control.dataset.control && next.querySelector<HTMLElement>(`[data-control="${control.dataset.control}"]:not(:disabled)`)
    const target = same || next.querySelector<HTMLElement>('[data-control="edit"]')
    target?.focus({ preventScroll: true })
    // A held key would always be ahead of a smooth scroll
    follow(next, !e.repeat && !selectIsReduced(useMotionStore.getState()))
  }

  return {
    slots: planRows(heights, view, kept),
    keep,
    onFocus: (e: FocusEvent) => {
      const row = e.target.closest<HTMLElement>('[data-sound]')
      if (!row) return
      setFocusedId(Number(row.dataset.sound))
      keep(null)
    },
    onKeyDown
  }
}
