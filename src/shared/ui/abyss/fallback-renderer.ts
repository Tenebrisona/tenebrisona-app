import type { BackgroundRenderer } from './fluid-renderer'
import type { Rgb } from './scene'

/** The picture is only soft light, so it is drawn small and the browser enlarges it. */
const WIDTH = 240

const rgba = ([r, g, b]: Rgb, alpha: number) => `rgba(${r | 0}, ${g | 0}, ${b | 0}, ${alpha})`

type Cloud = { orbit: number; radius: number; phase: number; speed: number; tone: 'light' | 'mid'; alpha: number }

const CLOUDS: Cloud[] = [
  { orbit: 0.26, radius: 0.42, phase: 1.5, speed: 0.07, tone: 'mid', alpha: 1 },
  { orbit: 0.38, radius: 0.36, phase: 3.9, speed: 0.05, tone: 'mid', alpha: 1 },
  { orbit: 0.46, radius: 0.3, phase: 0.2, speed: 0.04, tone: 'mid', alpha: 0.9 },
  { orbit: 0.12, radius: 0.3, phase: 0.4, speed: 0.11, tone: 'light', alpha: 0.75 },
  { orbit: 0.2, radius: 0.24, phase: 2.6, speed: 0.08, tone: 'light', alpha: 0.6 },
  { orbit: 0.3, radius: 0.16, phase: 5.2, speed: 0.06, tone: 'light', alpha: 0.45 }
]

/** Slow light turning in dark water, for when WebGL is missing or was lost. */
export function createFallbackRenderer(): BackgroundRenderer {
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')
  let height = 1

  return {
    canvas,
    resize(width, fullHeight) {
      canvas.width = WIDTH
      height = Math.max(1, Math.round((WIDTH * fullHeight) / Math.max(1, width)))
      canvas.height = height
    },
    draw({ flow, palette, pointer, drag, intro, focus }) {
      if (!context) return
      const diagonal = Math.hypot(WIDTH, height)
      const zoom = 1.3 - 0.3 * intro.zoom

      context.globalCompositeOperation = 'source-over'
      context.fillStyle = rgba(palette.dark, 1)
      context.fillRect(0, 0, WIDTH, height)

      for (const cloud of CLOUDS) {
        const angle = cloud.phase + flow * cloud.speed
        const reach = cloud.orbit * (1 + 0.18 * Math.sin(flow * cloud.speed * 1.7 + cloud.phase)) * zoom
        const x = WIDTH / 2 + (Math.cos(angle) * reach + pointer.x * 0.012 + drag.vx * 0.04) * diagonal
        const y = height / 2 + (Math.sin(angle) * reach * 0.7 + pointer.y * 0.012 - drag.vy * 0.04) * diagonal
        const radius = cloud.radius * diagonal * zoom

        context.save()
        context.translate(x, y)
        context.rotate(angle + Math.PI / 2)
        context.scale(1.25, 0.5)
        const alpha = Math.min(1, cloud.alpha * (cloud.tone === 'light' ? 1 + 0.25 * focus : 1))
        const gradient = context.createRadialGradient(0, 0, 0, 0, 0, radius)
        gradient.addColorStop(0, rgba(palette[cloud.tone], alpha))
        gradient.addColorStop(0.5, rgba(palette[cloud.tone], alpha * 0.4))
        gradient.addColorStop(1, rgba(palette[cloud.tone], 0))
        context.fillStyle = gradient
        context.fillRect(-radius, -radius, radius * 2, radius * 2)
        context.restore()
      }

      if (intro.ink >= 1) return
      const reach = intro.ink * diagonal * 0.8
      const cover = context.createRadialGradient(WIDTH / 2, height / 2, reach * 0.55, WIDTH / 2, height / 2, reach + 1)
      cover.addColorStop(0, 'rgba(4, 9, 10, 0)')
      cover.addColorStop(1, 'rgba(4, 9, 10, 1)')
      context.fillStyle = cover
      context.fillRect(0, 0, WIDTH, height)
    }
  }
}
