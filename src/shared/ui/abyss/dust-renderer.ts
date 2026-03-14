import type { BackgroundRenderer } from './fluid-renderer'

const AREA_PER_MOTE = 15000
const MAX_MOTES = 120
const SPRITE_SIZE = 32

/** Position is a fraction of the window. Depth goes from 0 (far) to 1 (near). */
type Mote = { x: number; y: number; depth: number; phase: number; drift: number }

function createSprite(): HTMLCanvasElement {
  const sprite = document.createElement('canvas')
  sprite.width = sprite.height = SPRITE_SIZE
  const context = sprite.getContext('2d')
  if (context) {
    const half = SPRITE_SIZE / 2
    const glow = context.createRadialGradient(half, half, 0, half, half, half)
    glow.addColorStop(0, 'rgba(244, 217, 168, 1)')
    glow.addColorStop(0.22, 'rgba(222, 178, 112, 0.55)')
    glow.addColorStop(1, 'rgba(192, 140, 80, 0)')
    context.fillStyle = glow
    context.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE)
  }
  return sprite
}

const wrap = (value: number) => ((value % 1) + 1) % 1

/** Golden spores hanging in the water, in layers that follow the pointer at different depths. */
export function createDustRenderer(): BackgroundRenderer {
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')
  const sprite = createSprite()
  let motes: Mote[] = []
  let size = { width: 1, height: 1 }

  return {
    canvas,
    resize(width, height) {
      size = { width, height }
      const scale = Math.min(window.devicePixelRatio, 2)
      canvas.width = Math.round(width * scale)
      canvas.height = Math.round(height * scale)
      context?.setTransform(scale, 0, 0, scale, 0, 0)

      const count = Math.min(MAX_MOTES, Math.round((width * height) / AREA_PER_MOTE))
      motes = motes.slice(0, count)
      while (motes.length < count) {
        motes.push({
          x: Math.random(),
          y: Math.random(),
          depth: Math.random() ** 2,
          phase: Math.random() * Math.PI * 2,
          drift: Math.random() - 0.5
        })
      }
    },
    draw({ dt, time, pointer, intro, focus }) {
      if (!context) return
      const { width, height } = size
      context.clearRect(0, 0, width, height)
      for (const mote of motes) {
        mote.x = wrap(mote.x + (dt * (mote.drift * 9 + 2) * (0.4 + mote.depth)) / width)
        mote.y = wrap(mote.y - (dt * (3 + 7 * mote.depth)) / height)
        const x = mote.x * width + Math.sin(time * 0.23 + mote.phase) * 9 - pointer.x * (3 + 20 * mote.depth)
        const y = mote.y * height + Math.cos(time * 0.19 + mote.phase) * 6 - pointer.y * (3 + 20 * mote.depth)
        const radius = 1.6 + 5.4 * mote.depth
        const twinkle = 0.65 + 0.35 * Math.sin(time * 0.6 + mote.phase * 3)
        context.globalAlpha = (0.85 - 0.45 * mote.depth) * twinkle * intro.ink * (1 + 0.3 * focus)
        context.drawImage(sprite, x - radius, y - radius, radius * 2, radius * 2)
      }
    }
  }
}
