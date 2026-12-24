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
    draw({ flow, palette, pointer, intro, iris, lid, pupil, gaze, pulse }) {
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

      const radius = ECLIPSE.radius * intro.loom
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
      context.fillStyle = `rgba(2, 4, 5, ${Math.max(power, Math.min(1, intro.haze * 1.6))})`
      context.fill()
      context.clip()
      if (iris > 0.01 && lid > 0) {
        const x = gaze.x * radius * 0.24
        const y = gaze.y * radius * 0.24
        const top = -radius * lid * 1.33
        const bottom = radius * lid * (0.96 + 0.37 * lid * lid)
        const lids = (shift: number) => {
          context.beginPath()
          context.moveTo(-radius, shift)
          context.bezierCurveTo(-radius * lid, top + shift, radius * lid, top + shift, radius, shift)
        }
        context.save()
        lids(0)
        context.bezierCurveTo(radius * lid, bottom, -radius * lid, bottom, -radius, 0)
        context.clip()
        context.globalAlpha = iris
        light(x, y, 0, radius, [[0, rgba(palette.rim, 0.9)], [0.45, rgba(palette.glow, 0.5)], [0.85, rgba(palette.deep, 0.5)], [1, rgba(palette.deep, 0)]])

        // The collarette, embers around the slit, and then the slit: two curves that meet in sharp points
        const wide = radius * (0.17 + 1.9 * pupil ** 1.6)
        const tall = radius * (0.8 + 1.4 * pupil * pupil)
        const slit = (grow: number) => {
          context.beginPath()
          context.moveTo(x, y - tall)
          context.quadraticCurveTo(x + (wide + grow) * 2, y, x, y + tall)
          context.quadraticCurveTo(x - (wide + grow) * 2, y, x, y - tall)
        }
        context.fillStyle = rgba(palette.rim, 0.22 + 0.2 * pulse)
        for (const grow of [0.14, 0.09, 0.045]) {
          slit(radius * grow)
          context.fill()
        }
        slit(0)
        context.fillStyle = '#020405'
        context.fill()

        // Shadow of the upper lid, and the lamp on the wet cornea
        context.strokeStyle = `rgba(2, 4, 5, ${0.3 - 0.24 * lid * lid})`
        for (const width of [0.5, 0.3, 0.14]) {
          lids(0)
          context.lineWidth = radius * width
          context.stroke()
        }
        light(gaze.x * radius * 0.07 - radius * 0.27, gaze.y * radius * 0.07 - radius * 0.3, 0, radius * 0.1, [[0, 'rgba(255, 255, 255, 0.75)'], [0.5, 'rgba(255, 255, 255, 0.4)'], [1, 'rgba(255, 255, 255, 0)']])
        context.restore()

        context.globalAlpha = iris * (1 - lid * lid)
        lids(0)
        context.strokeStyle = rgba(palette.rim, 0.5)
        context.lineWidth = 0.003
        context.stroke()
        context.globalAlpha = 1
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
