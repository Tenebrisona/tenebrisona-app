import { useEffect, useRef } from 'react'

/** Peaks (0..1) drawn at the screen's resolution, in the canvas CSS colour. */
export default function Waveform({ peaks }: { peaks: Float32Array }) {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const draw = () => {
      const ratio = window.devicePixelRatio || 1
      const width = Math.round(canvas.clientWidth * ratio)
      const height = Math.round(canvas.clientHeight * ratio)
      const context = canvas.getContext('2d')
      if (!context || width === 0 || height === 0) return
      canvas.width = width // also clears it
      canvas.height = height
      context.fillStyle = getComputedStyle(canvas).color
      for (let x = 0; x < width; x++) {
        const from = Math.floor((x / width) * peaks.length)
        const to = Math.max(from + 1, Math.floor(((x + 1) / width) * peaks.length))
        let peak = 0
        for (let i = from; i < to; i++) peak = Math.max(peak, peaks[i])
        const bar = Math.max(1, Math.round(peak * height))
        context.fillRect(x, Math.round((height - bar) / 2), 1, bar)
      }
    }
    draw()
    const observer = new ResizeObserver(draw)
    observer.observe(canvas)
    window.addEventListener('resize', draw) // zoom and monitor changes
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', draw)
    }
  }, [peaks])

  return <canvas ref={ref} className="library-waveform" aria-hidden="true" />
}
