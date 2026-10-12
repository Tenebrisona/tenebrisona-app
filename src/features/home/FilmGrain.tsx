import { useLayoutEffect, useRef } from 'react'
import './film-grain.css'

const TILE = 192

/** One square of noise: dark and pale specks, almost transparent. */
function createTile(): HTMLCanvasElement {
  const tile = document.createElement('canvas')
  tile.width = tile.height = TILE
  const context = tile.getContext('2d')!
  const image = context.createImageData(TILE, TILE)
  for (let i = 0; i < image.data.length; i += 4) {
    const value = Math.random()
    const isPale = value > 0.5
    image.data[i] = isPale ? 236 : 4
    image.data[i + 1] = isPale ? 226 : 9
    image.data[i + 2] = isPale ? 208 : 10
    image.data[i + 3] = Math.abs(value - 0.5) * (isPale ? 26 : 76)
  }
  context.putImageData(image, 0, 0)
  return tile
}

/**
 * The film of 1920 over the background of the menu, behind its letters and keys. The
 * grain is drawn once for each size of the window; what moves is the finished layer.
 * Under a module it is hidden and stopped, and not removed: going back would draw it again.
 */
export default function FilmGrain({ isCovered }: { isCovered: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useLayoutEffect(() => {
    const canvas = canvasRef.current!
    const tile = createTile()
    const draw = () => {
      canvas.width = canvas.offsetWidth
      canvas.height = canvas.offsetHeight
      const context = canvas.getContext('2d')!
      context.fillStyle = context.createPattern(tile, 'repeat')!
      context.fillRect(0, 0, canvas.width, canvas.height)
    }
    draw()
    const observer = new ResizeObserver(draw)
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [])

  return (
    <div className={`film ${isCovered ? 'is-covered' : ''}`} aria-hidden="true">
      <canvas ref={canvasRef} className="film-grain" />
      <div className="film-vignette" />
    </div>
  )
}
