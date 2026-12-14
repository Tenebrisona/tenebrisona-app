import { useLayoutEffect, useRef } from 'react'
import { follow } from './ring-clock'
import type { ReadProgress } from './ring-clock'
import './playback-ring.css'

type PlaybackRingProps = {
  /** Of the sound. */
  id: number
  /** The same function on every render. */
  read: ReadProgress
}

/**
 * PlaybackRing — the light that goes around the edge of a button while its sound plays, from the top and clockwise.
 * It is only for the eyes: the button already says that it is on. It goes before a CoverBackdrop, which is the last child.
 */
export default function PlaybackRing({ id, read }: PlaybackRingProps) {
  const ring = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => follow(ring.current!, id, read), [id, read])
  return <span ref={ring} className="playback-ring" aria-hidden="true" />
}
