import { useEffect, useRef, useState } from 'react'
import { VoiceModulator } from '../../audio/VoiceModulator'

/** The ends of the meter. Speech in a microphone is at about -40 dB. */
const FLOOR_DB = -65
const TOP_DB = -10
/** Even a silent room gives more than this through a microphone that works. */
const DEAD_DB = -80
const DEAD_AFTER_MS = 4000
/** The bar falls slowly, so that a short word can be seen. */
const FALL_PER_SECOND = 1.5

/** MicMeter — what comes in from the microphone, before the transformation. It tells a dead microphone from a low volume. */
export default function MicMeter({ isOpen }: { isOpen: boolean }) {
  const bar = useRef<HTMLSpanElement>(null)
  const [isDead, setIsDead] = useState(false)

  useEffect(() => {
    const node = bar.current
    if (!isOpen || !node) return
    let shown = 0
    let last = performance.now()
    let heardAt = last
    let frame = requestAnimationFrame(function draw(now) {
      const db = VoiceModulator.readInputDb()
      const level = Math.min(1, Math.max(0, (db - FLOOR_DB) / (TOP_DB - FLOOR_DB)))
      shown = Math.max(level, shown - (FALL_PER_SECOND * (now - last)) / 1000)
      last = now
      node.style.transform = `scaleX(${shown})`
      if (db > DEAD_DB) heardAt = now
      setIsDead(now - heardAt > DEAD_AFTER_MS)
      frame = requestAnimationFrame(draw)
    })
    return () => {
      cancelAnimationFrame(frame)
      node.style.transform = ''
      setIsDead(false)
    }
  }, [isOpen])

  return (
    <>
      <div className="mic-meter" aria-hidden="true"><span ref={bar} /></div>
      {isDead && (
        <p className="message is-warning" role="status">
          O microfone abriu, mas não chega som dele. No Windows, em Configurações, Sistema, Som, confira qual é o
          dispositivo de entrada e o volume dele.
        </p>
      )}
    </>
  )
}
