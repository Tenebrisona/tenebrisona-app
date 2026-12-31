/**
 * What the mind does to the page of the tome, one way for each entry of the table, by its number. The source of the
 * page can be read by the player before anything happens: no name of the table may be in it, not even in part.
 * As the rest of the page, it uses nothing from outside itself but the browser.
 */
export interface Omens {
  /** From 1 to 10. Null when it is over. */
  show: (omen: number | null) => void
}

export function createOmens(buzz: (pattern: number[]) => void): Omens {
  type Point = { x: number; y: number }
  /** `dt` is in seconds, and `t` counts from the start. */
  type Frame = (t: number, dt: number) => void

  const TAU = Math.PI * 2
  const FRAME_MS = 1000 / 30
  const FADE_MS = 900
  /** How far a still page goes, when the phone asks for less motion. */
  const STILL_FRAMES = 260
  const root = document.documentElement
  const leaf = document.querySelector<HTMLElement>('.leaf')!
  const page = document.getElementById('page')!
  const title = document.getElementById('name')!
  const dial = document.getElementById('dial')!
  const [under, over] = ['under', 'over'].map((id) => (document.getElementById(id) as HTMLCanvasElement))
  const back = under.getContext('2d')!
  const front = over.getContext('2d')!
  const isStill = matchMedia('(prefers-reduced-motion: reduce)').matches

  let current: number | null = null
  let frame: Frame | null = null
  let onTouch: ((at: Point) => void) | null = null
  let request = 0
  let ending = 0
  let started = 0
  let last = 0
  let width = 0
  let height = 0
  /** Where the finger was, and when. */
  let touch: (Point & { at: number }) | null = null

  const random = (min: number, max: number) => min + Math.random() * (max - min)
  const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value))
  const ease = (value: number) => { const v = clamp(value); return v * v * (3 - 2 * v) }
  const color = (name: string) => getComputedStyle(root).getPropertyValue(`--${name}`).trim()
  /** The same color, gone: `transparent` is black, and leaves a dirty edge. */
  const none = (hex: string) => `${hex}00`
  const times = <T>(n: number, build: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => build(i))

  const heartOfPage = () => {
    const at = dial.getBoundingClientRect()
    const from = leaf.getBoundingClientRect()
    return { x: at.left - from.left + at.width / 2, y: at.top - from.top + at.height / 2, r: at.width / 2 }
  }
  /** The finger, while it is there and for a moment after. */
  const finger = (seconds: number) => (touch && performance.now() - touch.at < seconds * 1000 ? touch : null)
  const clear = (ctx: CanvasRenderingContext2D) => ctx.clearRect(0, 0, width, height)
  const glow = (ctx: CanvasRenderingContext2D, x: number, y: number, r: number, inner: string, outer: string) => {
    const shade = ctx.createRadialGradient(x, y, 0, x, y, r)
    shade.addColorStop(0, inner)
    shade.addColorStop(1, outer)
    return shade
  }
  const jolt = (power: number) => {
    if (isStill) return
    page.animate(times(6, (i) => ({ transform: i === 5 ? 'none' : `translate(${random(-power, power)}px,${random(-power, power)}px) rotate(${random(-power, power) / 9}deg)` })), 320)
  }

  /** 1. The page turns white, and forgets. The finger brings back what was there, for a while. */
  const forget = (): Frame => {
    const white = color('page')
    const wipe = ({ x, y }: Point, r: number, power: number) => {
      front.globalCompositeOperation = 'destination-out'
      front.globalAlpha = power
      front.fillStyle = glow(front, x, y, r, white, none(white))
      front.fillRect(x - r, y - r, 2 * r, 2 * r)
      front.globalCompositeOperation = 'source-over'
    }
    let coats = 0
    onTouch = (at) => wipe(at, 74, 1)
    return (t) => {
      const { x, y, r } = heartOfPage()
      const end = y + r
      const mist = front.createLinearGradient(0, 0, 0, end + 24)
      mist.addColorStop(0, white)
      mist.addColorStop(0.88, white)
      mist.addColorStop(1, none(white))
      // Too thin a coat is lost in the rounding of the colors, and leaves a pattern
      // A still page cannot be wiped, so that it keeps what it says
      if (++coats % (isStill ? 30 : 5) === 0) {
        front.globalAlpha = 0.12
        front.fillStyle = mist
        front.fillRect(0, 0, width, end + 24)
      }
      front.clearRect(0, end + 24, width, height)
      // A memory comes by itself, and does not stay
      wipe({ x: x + Math.sin(t * 0.43) * r * 0.9, y: y + Math.sin(t * 0.61 + 1) * r * 0.9 }, 62, 0.16)
    }
  }

  /** 2. Veins that come from the edges and beat, in a body that stopped obeying. */
  const spread = (): Frame => {
    type Tip = Point & { angle: number; size: number }
    const flesh = document.createElement('canvas')
    flesh.width = under.width
    flesh.height = under.height
    const ink = flesh.getContext('2d')!
    ink.setTransform(back.getTransform())
    ink.lineCap = 'round'
    const [dark, light] = [color('wound'), color('danger')]
    let tips: Tip[] = []
    const grow = (x: number, y: number, angle: number, size: number) => tips.push({ x, y, angle, size })
    const sprout = () => {
      const side = Math.random() * 4 | 0
      const [x, y] = [[0, random(0, height)], [width, random(0, height)], [random(0, width), 0], [random(0, width), height]][side]
      grow(x, y, Math.atan2(height / 2 - y, width / 2 - x) + random(-0.6, 0.6), random(3, 6))
    }
    times(9, sprout)
    let next = 1.5
    let fed = 0
    onTouch = ({ x, y }) => {
      if (performance.now() - fed < 160) return
      fed = performance.now()
      times(2, () => grow(x, y, random(0, TAU), random(2, 3.4)))
    }
    return (t) => {
      if (t > next && tips.length < 14) {
        sprout()
        next = t + 1.4
      }
      ink.globalCompositeOperation = 'destination-out'
      ink.globalAlpha = 0.0035
      ink.fillRect(0, 0, width, height)
      ink.globalCompositeOperation = 'source-over'
      ink.globalAlpha = 1
      const born: Tip[] = []
      tips = tips.filter((tip) => {
        for (let i = 0; i < 2; i++) {
          const { x, y } = tip
          tip.angle += random(-0.34, 0.34)
          tip.x += Math.cos(tip.angle) * 2.6
          tip.y += Math.sin(tip.angle) * 2.6
          tip.size *= 0.993
          const trace = (style: string, size: number, shift: number) => {
            ink.strokeStyle = style
            ink.lineWidth = size
            ink.beginPath()
            ink.moveTo(x - shift, y - shift)
            ink.lineTo(tip.x - shift, tip.y - shift)
            ink.stroke()
          }
          trace(dark, tip.size + 1.4, 0)
          ink.globalAlpha = 0.32
          trace(light, tip.size * 0.3, tip.size * 0.22)
          ink.globalAlpha = 1
        }
        if (Math.random() < 0.035 && tips.length + born.length < 70) {
          const turn = random(0.4, 0.9) * (Math.random() < 0.5 ? -1 : 1)
          born.push({ ...tip, angle: tip.angle + turn, size: tip.size * 0.72 })
        }
        return tip.size > 0.7 && tip.x > -20 && tip.x < width + 20 && tip.y > -20 && tip.y < height + 20
      })
      tips.push(...born)
      const beat = Math.max(0, Math.sin(t * 5.4)) ** 6 + 0.6 * Math.max(0, Math.sin(t * 5.4 - 0.9)) ** 6
      clear(back)
      back.globalAlpha = 0.78 + 0.22 * clamp(beat)
      const swell = 1 + 0.012 * beat
      back.drawImage(flesh, width / 2 * (1 - swell), height / 2 * (1 - swell), width * swell, height * swell)
      back.globalAlpha = 1
    }
  }

  /** 3. Something tears the page from the other side. Each touch is one more wound. */
  const rend = (): Frame => {
    type Gash = Point & { angle: number; size: number; born: number; claws: { shift: number; bend: number; size: number; drips: { at: number; size: number; speed: number }[] }[] }
    let gashes: Gash[] = []
    const [red, rim, pit] = [color('wound'), color('danger'), color('deep')]
    let now = 0
    let next = 0.25
    const strike = ({ x, y }: Point) => {
      gashes = [...gashes.slice(-7), {
        x, y, angle: random(0.9, 1.9) + (Math.random() < 0.5 ? 0.35 : -0.35), size: random(0.36, 0.56) * width, born: now,
        claws: times(4, (i) => ({
          shift: (i - 1.5) * random(20, 27), bend: random(-14, 14), size: [0.72, 1, 0.94, 0.66][i],
          drips: times(3, () => ({ at: random(0.35, 0.9), size: random(1.2, 2.8), speed: random(6, 20) }))
        }))
      }]
      jolt(7)
      buzz([35, 30, 70])
    }
    onTouch = strike
    return (t) => {
      now = t
      if (t > next) {
        const places = times(4, () => ({ x: random(0.15, 0.85) * width, y: random(0.1, 0.88) * height }))
        // Where there is still a page to tear
        const room = ({ x, y }: Point) => Math.min(...gashes.map((gash) => Math.hypot(gash.x - x, gash.y - y)))
        strike(places.reduce((best, place) => (room(place) > room(best) ? place : best)))
        next = t + random(2.4, 4)
      }
      clear(back)
      for (const { x, y, angle, size, born, claws } of gashes) {
        const age = t - born
        const open = ease(age / 0.16)
        back.globalAlpha = 1 - ease((age - 15) / 4)
        const [ux, uy] = [Math.cos(angle), Math.sin(angle)]
        for (const claw of claws) {
          const length = size * claw.size
          const on = (k: number, side: number): [number, number] => {
            const along = (k - 0.5) * length
            const bulge = claw.shift + Math.sin(k * Math.PI) * (claw.bend + side)
            return [x + ux * along - uy * bulge, y + uy * along + ux * bulge]
          }
          const reach = times(17, (i) => i / 16 * open)
          for (const drip of claw.drips) {
            if (drip.at > open) continue
            const [dx, dy] = on(drip.at, 3)
            const fall = Math.min(170, drip.speed * Math.max(0, age - 0.4))
            back.strokeStyle = red
            back.lineCap = 'round'
            back.lineWidth = drip.size
            back.beginPath()
            back.moveTo(dx, dy)
            back.lineTo(dx, dy + fall)
            back.stroke()
          }
          const trace = (wide: number, style: string) => {
            back.fillStyle = style
            back.beginPath()
            for (const k of reach) back.lineTo(...on(k, -wide))
            for (const k of [...reach].reverse()) back.lineTo(...on(k, wide))
            back.fill()
          }
          back.save()
          back.globalAlpha *= 0.5
          trace(8.5, rim)
          back.restore()
          trace(7, red)
          trace(3, pit)
        }
      }
      back.globalAlpha = 1
    }
  }

  /** 4. The page has eyes. They follow the finger, and the one that is touched shuts. */
  const watch = (): Frame => {
    type Eye = Point & { size: number; opens: number; blink: number; lid: number; tilt: number; gaze: Point }
    const eyes: Eye[] = []
    const { x: cx, y: cy, r } = heartOfPage()
    const from = leaf.getBoundingClientRect()
    const words = document.getElementById('mind')!.getBoundingClientRect()
    for (let i = 0; i < 400 && eyes.length < 17; i++) {
      const size = random(15, 36)
      const [x, y] = [random(size, width - size), random(size, height - size)]
      if (Math.hypot(x - cx, y - cy) < r + size * 0.7 || (y + size > words.top - from.top && y - size * 0.6 < words.bottom - from.top && Math.abs(x - cx) < words.width * 0.36) || eyes.some((eye) => Math.hypot(eye.x - x, eye.y - y) < (eye.size + size) * 1.15)) continue
      eyes.push({ x, y, size, opens: 0.5 + eyes.length * 0.42, blink: random(3, 9), lid: 0, tilt: random(-0.35, 0.35), gaze: { x: 0, y: 0 } })
    }
    const great: Eye = { x: cx, y: cy, size: r * 1.02, opens: 0.1, blink: 7, lid: 0, tilt: 0, gaze: { x: 0, y: 0 } }
    const [white, iris, pit, line] = [color('bone'), color('brass'), color('deep'), color('danger')]
    const draw = (eye: Eye, t: number, dt: number, at: Point) => {
      const { size } = eye
      const near = eye !== great && finger(0.7) !== null && Math.hypot(at.x - eye.x, at.y - eye.y) < size * 1.5
      if (t > eye.blink) eye.blink = t + random(2.5, 9)
      const isShut = t < eye.opens || near || eye.blink - t < 0.13
      eye.lid += ((isShut ? 0 : 1) - eye.lid) * clamp(dt * (isShut ? 26 : 7))
      const far = Math.hypot(at.x - eye.x, at.y - eye.y) || 1
      const pull = Math.min(1, far / 90) * size * (eye === great ? 0.22 : 0.34)
      // They move in jumps, as eyes do
      if (Math.random() < 0.3 || finger(0.3)) {
        eye.gaze.x += ((at.x - eye.x) / far * pull - eye.gaze.x) * 0.55
        eye.gaze.y += ((at.y - eye.y) / far * pull * 0.62 - eye.gaze.y) * 0.55
      }
      if (eye.lid < 0.03) return
      const tall = size * 0.62 * eye.lid
      back.save()
      back.translate(eye.x, eye.y)
      back.rotate(eye.tilt)
      back.beginPath()
      back.moveTo(-size, 0)
      back.quadraticCurveTo(0, -tall * 1.75, size, 0)
      back.quadraticCurveTo(0, tall * 1.55, -size, 0)
      back.save()
      back.clip()
      back.globalAlpha = eye === great ? 0.16 : 0.62
      back.fillStyle = glow(back, 0, 0, size, white, pit)
      back.fillRect(-size, -size, 2 * size, 2 * size)
      back.globalAlpha = eye === great ? 0.42 : 0.9
      back.translate(eye.gaze.x, eye.gaze.y)
      back.fillStyle = iris
      back.beginPath()
      back.arc(0, 0, size * 0.44, 0, TAU)
      back.fill()
      back.globalAlpha = 1
      back.fillStyle = pit
      back.beginPath()
      if (eye === great) back.arc(0, 0, size * 0.36, 0, TAU)
      else back.ellipse(0, 0, size * 0.1, size * 0.38, 0, 0, TAU)
      back.fill()
      back.restore()
      back.globalAlpha = 0.6
      back.strokeStyle = line
      back.lineWidth = Math.max(1, size * 0.035)
      back.stroke()
      back.restore()
    }
    return (t, dt) => {
      clear(back)
      const at = finger(4) ?? { x: cx + Math.sin(t * 0.5) * width * 0.5, y: height * (0.55 + 0.4 * Math.sin(t * 0.31)) }
      for (const eye of [great, ...eyes]) draw(eye, t, dt, at)
    }
  }

  /** 5. Dust that takes the shape of somebody. It falls apart at a touch, and comes back closer. */
  const haunt = (): Frame => {
    const [light, warm] = [color('bone-bright'), color('lamp')]
    const mold = document.createElement('canvas')
    const [mw, mh] = [mold.width, mold.height] = [120, 180]
    const shape = mold.getContext('2d', { willReadFrequently: true })!
    shape.beginPath()
    shape.ellipse(60, 32, 17, 22, 0, 0, TAU)
    shape.fill()
    shape.beginPath()
    shape.moveTo(52, 48)
    shape.lineTo(68, 48)
    shape.quadraticCurveTo(69, 62, 84, 67)
    shape.quadraticCurveTo(101, 73, 103, 100)
    shape.lineTo(109, 180)
    shape.lineTo(11, 180)
    shape.lineTo(17, 100)
    shape.quadraticCurveTo(19, 73, 36, 67)
    shape.quadraticCurveTo(51, 62, 52, 48)
    shape.fill()
    const { data } = shape.getImageData(0, 0, mw, mh)
    const inside: Point[] = []
    for (let i = 0; i < 40_000 && inside.length < 2600; i++) {
      const [x, y] = [Math.random() * mw | 0, Math.random() * mh | 0]
      if (data[(y * mw + x) * 4 + 3] < 128) continue
      // Denser at the outline, and lost towards the ground
      const isEdge = [[-5, 0], [5, 0], [0, -5]].some(([dx, dy]) => (data[((y + dy) * mw + x + dx) * 4 + 3] ?? 0) < 128)
      if (Math.random() < (isEdge ? 1 : 0.3) * (1 - y / mh * 0.55)) inside.push({ x: x / mw - 0.5, y: y / mh - 0.5 })
    }
    const dust = inside.map((home) => ({ home, x: random(0, width), y: random(0, height), vx: 0, vy: 0, size: random(1.1, 2.7), phase: random(0, TAU), isWarm: Math.random() < 0.22 }))
    const LIFE = 13
    let scale = 0.84
    let cycle = 0
    return (t, dt) => {
      const { x: cx } = heartOfPage()
      if (Math.floor(t / LIFE) !== cycle) {
        cycle = Math.floor(t / LIFE)
        scale = scale > 1.25 ? 0.84 : scale + 0.18
      }
      const isLeaving = t % LIFE > LIFE - 1.8
      const tall = height * scale
      const wide = tall * mw / mh
      const sway = Math.sin(t * 0.55) * 9
      const at = finger(0.5)
      clear(back)
      for (const grain of dust) {
        const { home, phase } = grain
        const lift = Math.sin(t * 1.3 + phase) * 2.2
        if (isLeaving) {
          grain.vx += Math.sin(phase * 9 + t) * 90 * dt
          grain.vy -= (40 + 60 * Math.abs(Math.sin(phase))) * dt
        } else {
          grain.vx += (cx + home.x * wide + sway * (0.5 - home.y) + lift - grain.x) * 15 * dt
          grain.vy += (height * 0.52 + home.y * tall + lift - grain.y) * 15 * dt
        }
        if (at) {
          const [dx, dy] = [grain.x - at.x, grain.y - at.y]
          const far = Math.hypot(dx, dy) || 1
          if (far < 95) {
            grain.vx += dx / far * (95 - far) * 42 * dt
            grain.vy += dy / far * (95 - far) * 42 * dt
          }
        }
        const drag = Math.exp(-3.4 * dt)
        grain.vx *= drag
        grain.vy *= drag
        grain.x += grain.vx * dt
        grain.y += grain.vy * dt
        back.globalAlpha = 0.56 + 0.34 * Math.sin(phase + t * 2)
        back.fillStyle = grain.isWarm ? warm : light
        back.fillRect(grain.x, grain.y, grain.size, grain.size)
      }
      back.globalAlpha = 1
    }
  }

  /** 6. Eyelids. A touch keeps them open, but not for long. */
  const sink = (): Frame => {
    const night = color('backdrop')
    let open = 1
    let awake = -9
    let now = 0
    onTouch = () => { awake = now }
    // Seconds of the round, and how open the eyes are then
    const round: [number, number][] = [[0, 1], [1.6, 0.52], [2, 0.86], [4.2, 0.24], [4.9, 0.02], [5.5, 0.02], [6.6, 0.7], [8, 1], [9.5, 1]]
    return (t, dt) => {
      now = t
      const at = t % 9.5
      const i = Math.max(1, round.findIndex(([when]) => when > at))
      const [[from, a], [to, b]] = [round[i - 1], round[i]]
      const goal = isStill ? 0.6 : t - awake < 3 ? 1 : a + (b - a) * ease((at - from) / (to - from))
      open += (goal - open) * clamp(dt * (t - awake < 3 ? 14 : 9))
      page.style.filter = open > 0.93 ? '' : `blur(${((1 - open) * 4.2).toFixed(1)}px)`
      clear(front)
      front.fillStyle = night
      front.shadowColor = night
      front.shadowBlur = 34
      for (const side of [-1, 1]) {
        const lid = height / 2 + side * (height / 2 + 60) * open
        const curve = side * height * 0.34 * (0.35 + open)
        const out = side * (height + 200)
        front.beginPath()
        front.moveTo(-60, height / 2 + out)
        front.lineTo(-60, lid - curve * 0.6)
        front.quadraticCurveTo(width / 2, lid + curve, width + 60, lid - curve * 0.6)
        front.lineTo(width + 60, height / 2 + out)
        front.fill()
      }
      front.shadowBlur = 0
    }
  }

  /** 7. A corridor with no end. The light at the end is never closer. */
  const run = (): Frame => {
    const [line, light, pit] = [color('brass'), color('lamp'), color('deep')]
    const GAP = 0.62
    const DEPTH = 9
    let gone = 0
    const eye = { x: width / 2, y: height * 0.4 }
    return (t, dt) => {
      const goal = finger(3) ?? { x: width * (0.5 + 0.16 * Math.sin(t * 0.7)), y: heartOfPage().y }
      eye.x += (goal.x - eye.x) * clamp(dt * 3)
      eye.y += (goal.y - eye.y) * clamp(dt * 3)
      const pace = 1.5 + 0.5 * Math.sin(t * 0.9)
      gone += dt * pace
      const bob = Math.abs(Math.sin(gone * 4.4)) * 9
      const roll = Math.sin(gone * 4.4) * 0.014
      clear(back)
      back.save()
      back.translate(width / 2, height / 2)
      back.rotate(roll)
      back.translate(-width / 2, -height / 2 + bob)
      /** A corner of the corridor, at this distance. */
      const at = (side: number, up: number, z: number): [number, number] => [eye.x + side * width * 0.55 / z, eye.y + up * height * 0.5 / z]
      const shape = (...points: [number, number][]) => {
        back.beginPath()
        for (const point of points) back.lineTo(...point)
        back.closePath()
      }
      back.strokeStyle = line
      const seen = (z: number) => clamp(1.15 - z / (DEPTH * GAP + 0.4)) * clamp((z - 0.32) * 3)
      const first = Math.floor(gone / GAP)
      for (let i = DEPTH; i >= 0; i--) {
        const z = (first + i + 1) * GAP - gone + 0.18
        const alpha = seen(z)
        back.globalAlpha = alpha * 0.5
        back.lineWidth = Math.min(5, 1.5 / z)
        shape(at(-1, -1, z), at(1, -1, z), at(1, 1, z), at(-1, 1, z))
        back.stroke()
        // Doors, now on one side and now on the other, and some of them ajar
        const side = (first + i) % 2 ? 1 : -1
        const [near, far] = [z + GAP * 0.22, z + GAP * 0.78]
        shape(at(side, -0.45, near), at(side, -0.45, far), at(side, 1, far), at(side, 1, near))
        back.fillStyle = (first + i) % 5 === 0 ? light : pit
        back.globalAlpha = alpha * ((first + i) % 5 === 0 ? 0.24 : 0.7)
        back.fill()
        back.globalAlpha = alpha * 0.62
        back.stroke()
      }
      back.globalAlpha = 0.34
      for (const [side, up] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        back.lineWidth = 1
        back.beginPath()
        back.moveTo(...at(side, up, DEPTH * GAP))
        back.lineTo(...at(side, up, 0.3))
        back.stroke()
      }
      back.globalAlpha = 0.75
      back.fillStyle = glow(back, eye.x, eye.y, 64, light, none(light))
      back.fillRect(eye.x - 64, eye.y - 64, 128, 128)
      back.restore()
    }
  }

  /** 8. Grins that open by themselves and laugh in fits, with the letters and the marks of the dial. */
  const laugh = (): Frame => {
    type Grin = Point & { size: number; born: number; life: number; tilt: number; rate: number }
    const [lip, tooth, pit] = [color('danger'), color('bone-bright'), color('deep')]
    let grins: Grin[] = []
    let now = 0
    let next = 0.8
    const add = ({ x, y }: Point, size: number, life: number) => {
      grins = [...grins.slice(-10), { x, y, size, born: now, life, tilt: random(-0.5, 0.5), rate: random(12, 17) }]
    }
    const { x: cx, y: cy, r } = heartOfPage()
    add({ x: cx, y: cy + r * 0.3 }, r * 0.86, Infinity)
    grins[0].tilt = 0
    onTouch = (at) => {
      add(at, random(34, 64), 5)
      buzz([20, 40, 20, 40, 20])
    }
    return (t) => {
      now = t
      if (t > next) {
        add({ x: random(0.12, 0.88) * width, y: random(0.05, 0.95) * height }, random(24, 58), random(3, 6))
        next = t + random(0.5, 1.3)
      }
      grins = grins.filter(({ born, life }) => t - born < life)
      // The fit comes to all of them at once
      const fit = ease(Math.sin(t * 1.15) * 1.6)
      clear(back)
      for (const { x, y, size, born, life, tilt, rate } of grins) {
        const age = t - born
        const shown = ease(age / 0.5) * ease((life - age) / 0.5)
        const gape = (0.2 + fit * (0.28 + 0.24 * Math.sin(t * rate))) * size * shown
        const wide = size * (0.35 + 0.65 * shown)
        const isGreat = life === Infinity
        back.save()
        back.translate(x, y - (fit * Math.abs(Math.sin(t * rate))) * 4)
        back.rotate(tilt + Math.sin(t * rate * 0.5) * 0.05 * fit)
        back.beginPath()
        back.moveTo(-wide, -size * 0.24)
        back.quadraticCurveTo(0, size * 0.3, wide, -size * 0.24)
        back.quadraticCurveTo(0, size * 0.3 + gape * 2.6, -wide, -size * 0.24)
        back.closePath()
        back.save()
        back.clip()
        back.globalAlpha = shown * (isGreat ? 0.7 : 0.9)
        back.fillStyle = pit
        back.fillRect(-size, -size, 2 * size, 3 * size)
        back.fillStyle = tooth
        back.globalAlpha = shown * (isGreat ? 0.34 : 0.72)
        const TEETH = 13
        for (let i = 0; i < TEETH; i++) {
          const k = (i + 0.5) / TEETH * 2 - 1
          const top = -size * 0.24 + size * 0.27 * (1 - k * k)
          const w = 2 * wide / TEETH
          const h = size * 0.17 * (1.1 - Math.abs(k) * 0.4)
          back.fillRect(k * wide - w * 0.43, top - 2, w * 0.86, h)
          back.fillRect(k * wide - w * 0.43 + w * 0.3, top + gape * 1.3 * (1 - k * k) - h * 0.55, w * 0.8, h * 1.4)
        }
        back.restore()
        back.globalAlpha = shown * (isGreat ? 0.5 : 0.8)
        back.strokeStyle = lip
        back.lineWidth = Math.max(1.2, size * 0.035)
        back.stroke()
        back.restore()
      }
    }
  }

  /** 9. A lamp that goes out, and long fingers at the edge of its light. They run from the hand that carries it. */
  const reach = (): Frame => {
    const [warm, dark, rim] = [color('lamp'), color('backdrop'), color('brass-dim')]
    const arms = times(22, (i) => {
      const at = (i + random(0.2, 0.8)) / 22 * 2 * (width + height)
      const [x, y] = at < width ? [at, -12] : at < width + height ? [width + 12, at - width]
        : at < 2 * width + height ? [at - width - height, height + 12] : [-12, at - 2 * width - height]
      return { x, y, size: random(11, 20), length: 0, greed: random(0.7, 1.05), phase: random(0, TAU), speed: random(0.7, 1.5) }
    })
    const lamp = { ...heartOfPage() }
    return (t, dt) => {
      const hand = finger(2.5)
      const goal = hand ?? heartOfPage()
      lamp.x += (goal.x - lamp.x) * clamp(dt * 5)
      lamp.y += (goal.y - lamp.y) * clamp(dt * 5)
      const flicker = 1 + 0.03 * Math.sin(t * 7.3) + 0.025 * Math.sin(t * 11.9)
      const closing = clamp(t / 10)
      const light = Math.max(width, height) * (hand ? 0.5 : 0.74 - 0.3 * closing) * flicker
      clear(back)
      back.globalAlpha = 0.62
      back.fillStyle = glow(back, lamp.x, lamp.y, light, warm, none(warm))
      back.fillRect(0, 0, width, height)
      back.globalAlpha = 1
      for (const arm of arms) {
        const far = Math.hypot(lamp.x - arm.x, lamp.y - arm.y)
        // Without a hand they come almost to the middle
        const wish = Math.max(26, hand ? far - 150 : (far - 40) * arm.greed * (0.3 + 0.7 * closing))
        arm.length += (wish - arm.length) * clamp(dt * (wish < arm.length ? 7 : 1.1))
        const aim = Math.atan2(lamp.y - arm.y, lamp.x - arm.x)
        const PARTS = 22
        const spine = times(PARTS + 1, (i) => {
          const k = i / PARTS
          // Joints, more than a finger should have
          const sway = (Math.sin(t * arm.speed + arm.phase + k * 4.4) * 0.16 + Math.sin(k * 15 + arm.phase) * 0.035) * arm.length * k
          return { x: arm.x + Math.cos(aim) * arm.length * k - Math.sin(aim) * sway, y: arm.y + Math.sin(aim) * arm.length * k + Math.cos(aim) * sway, w: arm.size * (1 - k) ** 0.6 * (1 + 0.24 * Math.max(0, Math.sin(k * 15)) ** 4) }
        })
        back.beginPath()
        for (const { x, y, w } of spine) back.lineTo(x - Math.sin(aim) * w, y + Math.cos(aim) * w)
        for (const { x, y, w } of spine.reverse()) back.lineTo(x + Math.sin(aim) * w, y - Math.cos(aim) * w)
        back.closePath()
        back.fillStyle = dark
        back.fill()
        back.globalAlpha = 0.5
        back.strokeStyle = rim
        back.lineWidth = 0.8
        back.stroke()
        back.globalAlpha = 1
      }
    }
  }

  /** 10. A hand that cannot stop drawing. It repeats what the finger does, eight times over, and keeps the count. */
  const repeat = (): Frame => {
    const [ink, gold] = [color('bone'), color('lamp')]
    const FOLDS = 8
    let pen: Point | null = null
    let drawn: Point | null = null
    let tallies = 0
    let next = 0.4
    const mirror = (from: Point, to: Point, style: string, size: number, alpha: number) => {
      const { x, y } = heartOfPage()
      back.strokeStyle = style
      back.lineWidth = size
      back.lineCap = 'round'
      back.globalAlpha = alpha
      for (let i = 0; i < FOLDS * 2; i++) {
        back.save()
        back.translate(x, y)
        back.rotate((i >> 1) * TAU / FOLDS)
        if (i % 2) back.scale(1, -1)
        back.beginPath()
        back.moveTo(from.x - x, from.y - y)
        back.lineTo(to.x - x, to.y - y)
        back.stroke()
        back.restore()
      }
      back.globalAlpha = 1
    }
    onTouch = (at) => {
      if (drawn && finger(0.25)) mirror(drawn, at, gold, 2.2, 0.85)
      drawn = at
    }
    return (t, dt) => {
      back.globalCompositeOperation = 'destination-out'
      back.globalAlpha = 0.006
      back.fillRect(0, 0, width, height)
      back.globalCompositeOperation = 'source-over'
      const { x, y, r } = heartOfPage()
      // The same figure again, a little more wrong each time
      for (let i = 0; i < 6; i++) {
        const at = (t + dt * i / 6) * 3.4
        const off = r * (0.94 + 0.44 * Math.sin(t * 0.13))
        const to = {
          x: x + Math.cos(at) * off * 0.62 + Math.cos(at * 2.71 + 1) * off * 0.4 + random(-0.8, 0.8),
          y: y + Math.sin(at) * off * 0.62 - Math.sin(at * 2.71 + 1) * off * 0.4 + random(-0.8, 0.8)
        }
        if (pen) mirror(pen, to, ink, 0.9, 0.3)
        pen = to
      }
      if (t < next) return
      next = t + 0.09
      const across = Math.floor((width - 36) / 9)
      const place = tallies % (across * Math.floor((height - 30) / 30))
      tallies++
      const [tx, ty] = [22 + (place % across) * 9, 18 + Math.floor(place / across) * 30]
      back.globalAlpha = 0.42
      back.strokeStyle = ink
      back.lineWidth = 1.4
      back.beginPath()
      if (place % across % 6 === 5) return
      if (place % across % 6 === 4) {
        back.moveTo(tx - 41, ty + 17 + random(-2, 2))
        back.lineTo(tx - 4, ty + 3 + random(-2, 2))
      } else {
        back.moveTo(tx + random(-1.5, 1.5), ty)
        back.lineTo(tx + random(-1.5, 1.5), ty + 20)
      }
      back.stroke()
      back.globalAlpha = 1
    }
  }

  const OMENS = [forget, spread, rend, watch, haunt, sink, run, laugh, reach, repeat]
  /** What the hand feels when each one begins. */
  const PULSES = [[600], [60, 260, 60, 260, 60], [120, 30, 180], [25, 400, 25, 700, 25], [500, 200, 120], [700, 300, 250], times(12, (i) => i % 2 ? 90 : 35), times(14, (i) => i % 2 ? 45 : 22), [15, 60, 25, 60, 40, 60, 70, 60, 120], times(16, (i) => i % 2 ? 120 : 18)]

  const fit = () => {
    const density = Math.min(2, devicePixelRatio || 1)
    width = leaf.clientWidth
    height = leaf.clientHeight
    for (const ctx of [back, front]) {
      ctx.canvas.width = Math.round(width * density)
      ctx.canvas.height = Math.round(height * density)
      ctx.setTransform(density, 0, 0, density, 0, 0)
    }
  }
  /** Each letter by itself, for the ones that lose or shake them. Who listens to the page still gets the name whole. */
  const dress = (isLoose: boolean) => {
    const text = title.textContent
    title.replaceChildren()
    if (!isLoose) {
      title.removeAttribute('aria-label')
      title.textContent = text
      return
    }
    title.setAttribute('aria-label', text)
    const words = text.split(' ').map((word) => {
      const box = document.createElement('span')
      box.setAttribute('aria-hidden', 'true')
      box.append(...Array.from(word, (letter) => {
        const loose = document.createElement('i')
        loose.textContent = letter
        loose.style.animationDelay = `${-random(0, 9)}s`
        return loose
      }))
      return box
    })
    title.append(...words.flatMap((word, i) => (i ? [' ', word] : [word])))
  }

  const turn = (time: number) => {
    request = requestAnimationFrame(turn)
    const passed = time - last
    if (passed < FRAME_MS * 0.9) return
    last = time
    // A phone that slept does not run after the time that it lost
    const dt = Math.min(0.05, passed / 1000)
    started += dt
    frame?.(started, dt)
  }
  const stop = () => {
    cancelAnimationFrame(request)
    clearTimeout(ending)
    frame = null
    onTouch = null
    page.style.filter = ''
    clear(back)
    clear(front)
  }
  const begin = (omen: number) => {
    fit()
    touch = null
    started = 0
    frame = OMENS[omen - 1]()
    if (isStill) {
      for (let i = 1; i <= STILL_FRAMES; i++) frame(i / 30, 1 / 30)
      onTouch = null
      return
    }
    last = performance.now()
    request = requestAnimationFrame(turn)
  }

  const feel = (x: number, y: number) => {
    if (!onTouch && !frame) return
    const from = leaf.getBoundingClientRect()
    const at = { x: x - from.left, y: y - from.top }
    onTouch?.(at)
    touch = { ...at, at: performance.now() }
  }
  let isTouching = false
  leaf.addEventListener('pointerdown', (e) => {
    isTouching = e.pointerType === 'touch'
    feel(e.clientX, e.clientY)
  })
  leaf.addEventListener('pointermove', (e) => {
    // A wound or a grin takes a new touch
    if (!isTouching && current !== 3 && current !== 8) feel(e.clientX, e.clientY)
  })
  // The pointer is gone when the page scrolls, and the finger is not
  leaf.addEventListener('touchmove', ({ touches: [first] }) => {
    if (current !== 3 && current !== 8) feel(first.clientX, first.clientY)
  }, { passive: true })
  new ResizeObserver(() => {
    if (current === null || (leaf.clientWidth === width && leaf.clientHeight === height)) return
    stop()
    begin(current)
  }).observe(leaf)

  return {
    show: (next) => {
      if (next === current) return
      const before = current
      current = next
      if (before === 1 || before === 8) dress(false)
      if (next === null) {
        delete root.dataset.omen
        ending = window.setTimeout(stop, FADE_MS)
        return
      }
      stop()
      root.dataset.omen = String(next)
      if (next === 1 || next === 8) dress(true)
      begin(next)
      buzz(PULSES[next - 1])
    }
  }
}
