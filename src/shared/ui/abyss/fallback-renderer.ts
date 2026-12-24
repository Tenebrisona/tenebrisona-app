import { ECLIPSE } from './scene'
import type { Rgb } from './scene'
import type { BackgroundRenderer } from './void-renderer'

/** The picture is only soft light, so it is drawn small and the browser enlarges it. */
const HEIGHT = 270
const RAYS = 26

const rgba = ([r, g, b]: Rgb, alpha: number) => `rgba(${r | 0}, ${g | 0}, ${b | 0}, ${alpha})`

type Cloud = { x: number; y: number; radius: number; phase: number; speed: number; alpha: number }

/** In heights of the window, from the eclipse. */
const CLOUDS: Cloud[] = [
  { x: -0.55, y: -0.08, radius: 0.5, phase: 1.5, speed: 0.05, alpha: 0.5 },
  { x: 0.6, y: 0.12, radius: 0.55, phase: 3.9, speed: 0.04, alpha: 0.45 },
  { x: 0.2, y: 0.42, radius: 0.42, phase: 0.2, speed: 0.06, alpha: 0.4 },
  { x: -0.25, y: 0.3, radius: 0.36, phase: 5.2, speed: 0.05, alpha: 0.4 }
]

/** The eclipse in plain light, for when WebGL is missing or was lost. */
export function createFallbackRenderer(): BackgroundRenderer {
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')
  let width = 1

  return {
    canvas,
    resize(fullWidth, fullHeight) {
      width = Math.max(1, Math.round((HEIGHT * fullWidth) / Math.max(1, fullHeight)))
      canvas.width = width
      canvas.height = HEIGHT
    },
    draw({ flow, palette, pointer, intro, iris, gaze, pulse }) {
      if (!context) return
      context.setTransform(1, 0, 0, 1, 0, 0)
      context.globalAlpha = 1
      context.fillStyle = '#020405'
      context.fillRect(0, 0, width, HEIGHT)
      // From here on, in heights of the window from the eclipse
      context.setTransform(HEIGHT, 0, 0, HEIGHT, width / 2, HEIGHT * ECLIPSE.top)

      const light = (x: number, y: number, inner: number, outer: number, stops: [number, string][]) => {
        const gradient = context.createRadialGradient(x, y, inner, x, y, outer)
        for (const [at, color] of stops) gradient.addColorStop(at, color)
        context.fillStyle = gradient
        context.fillRect(x - outer, y - outer, outer * 2, outer * 2)
      }

      for (const cloud of CLOUDS) {
        const x = cloud.x + Math.sin(flow * cloud.speed + cloud.phase) * 0.12 - pointer.x * 0.012
        const y = cloud.y + Math.cos(flow * cloud.speed * 0.8 + cloud.phase) * 0.08 - pointer.y * 0.012
        const alpha = cloud.alpha * intro.haze
        light(x, y, 0, cloud.radius, [[0, rgba(palette.haze, alpha)], [0.5, rgba(palette.deep, alpha)], [1, rgba(palette.deep, 0)]])
      }

      const { radius } = ECLIPSE
      const power = Math.min(1, intro.corona * palette.light * (0.8 + 0.4 * pulse))
      if (power > 0) {
        light(0, 0, radius * 0.9, radius * 2.3, [[0, rgba(palette.glow, 0.6 * power)], [0.3, rgba(palette.glow, 0.2 * power)], [1, rgba(palette.glow, 0)]])
        context.fillStyle = rgba(palette.glow, 0.09 * power)
        for (let i = 0; i < RAYS; i++) {
          const angle = (i / RAYS) * Math.PI * 2 + 0.12 * Math.sin(flow * 0.2 + i * 2.4)
          const reach = radius * (1.5 + 0.7 * Math.sin(i * 5.1) + 0.2 * Math.sin(flow * 0.3 + i))
          context.beginPath()
          context.moveTo(Math.cos(angle - 0.09) * radius, Math.sin(angle - 0.09) * radius)
          context.lineTo(Math.cos(angle) * (radius + reach), Math.sin(angle) * (radius + reach))
          context.lineTo(Math.cos(angle + 0.09) * radius, Math.sin(angle + 0.09) * radius)
          context.fill()
        }
      }

      context.save()
      context.beginPath()
      context.arc(0, 0, radius, 0, Math.PI * 2)
      context.fillStyle = `rgba(2, 4, 5, ${Math.max(power, intro.lid)})`
      context.fill()
      context.clip()
      if (iris > 0.01 && intro.lid > 0) {
        context.beginPath()
        context.ellipse(0, 0, radius, radius * intro.lid, 0, 0, Math.PI * 2)
        context.clip()
        context.globalAlpha = iris
        const x = gaze.x * radius * 0.24
        const y = gaze.y * radius * 0.24
        light(x, y, 0, radius, [[0, rgba(palette.rim, 0.9)], [0.45, rgba(palette.glow, 0.5)], [1, rgba(palette.deep, 0)]])
        context.beginPath()
        context.ellipse(x, y, radius * (1 - 0.88 * Math.min(1, iris / 0.85)), radius * 0.92, 0, 0, Math.PI * 2)
        context.fillStyle = '#020405'
        context.fill()
      }
      context.restore()

      if (power > 0) {
        context.beginPath()
        context.arc(0, 0, radius, 0, Math.PI * 2)
        context.strokeStyle = rgba(palette.rim, 0.75 * power)
        context.lineWidth = 0.005
        context.stroke()
      }
    }
  }
}
