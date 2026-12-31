/**
 * What the mind does to the page of the tome, one way for each entry of the table, by its number. The source of the
 * page can be read by the player before anything happens: no name of the table may be in it, not even in part.
 * The pictures are in whisper-omen-shaders.ts. Where there is no WebGL, what the style sheet does is all there is.
 * As the rest of the page, it uses nothing from outside itself but the browser.
 */
export interface Omens {
  /** From 1 to 10. Null when it is over. */
  show: (omen: number | null) => void
}

export function createOmens(shaders: readonly string[], buzz: (pattern: number[]) => void): Omens {
  type Point = { x: number; y: number }
  type Program = { program: WebGLProgram; at: (name: string) => WebGLUniformLocation | null }

  const TAU = Math.PI * 2
  const FRAME_MS = 1000 / 30
  const FADE_MS = 900
  /** The moment of each one that a still page shows, when the phone asks for less motion. */
  const STILL_AT = [12, 9, 9, 9, 29, 3, 8, 7.4, 9, 9]
  const COLORS = { cPage: 'page', cBone: 'bone', cLamp: 'lamp', cRose: 'danger', cBlood: 'wound', cDeep: 'deep', cNight: 'backdrop', cBrass: 'brass' }
  /** The ones that change with what the finger drew, and how much smaller than the page the drawing is. */
  const DRAWN: Record<number, number> = { 1: 4, 10: 1.6 }
  const FOLD = TAU / 8
  const root = document.documentElement
  const leaf = document.querySelector<HTMLElement>('.leaf')!
  const page = document.getElementById('page')!
  const title = document.getElementById('name')!
  const dial = document.getElementById('dial')!
  const mind = document.getElementById('mind')!
  const canvas = document.getElementById('omen') as HTMLCanvasElement
  const sheet = document.createElement('canvas')
  const pen = sheet.getContext('2d')!
  const isStill = matchMedia('(prefers-reduced-motion: reduce)').matches

  let gl: WebGLRenderingContext | null = null
  let programs: (Program | undefined)[] = []
  let current: number | null = null
  let isRunning = false
  let request = 0
  let ending = 0
  /** Seconds since it began. */
  let now = 0
  let last = 0
  let width = 0
  let height = 0
  /** Pixels of the drawing for each one of the page. A slow phone gets fewer. */
  let scale = 0
  let slow = 0
  /** Where the finger was, and when. */
  let touch: (Point & { at: number }) | null = null
  const eye = { x: 0, y: 0, presence: 0 }
  let marks: [number, number, number, number][] = []
  let next = 0
  let open = 1
  let awake = -9
  let stroke: Point | null = null
  let nib: Point | null = null

  const random = (min: number, max: number) => min + Math.random() * (max - min)
  const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value))
  const ease = (value: number) => { const v = clamp(value); return v * v * (3 - 2 * v) }
  const times = <T>(n: number, build: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => build(i))

  const boxOf = (node: Element): [number, number, number, number] => {
    const at = node.getBoundingClientRect()
    const from = leaf.getBoundingClientRect()
    return [at.left - from.left, at.top - from.top, at.right - from.left, at.bottom - from.top]
  }
  const heartOfPage = () => {
    const [left, top, right, bottom] = boxOf(dial)
    return { x: (left + right) / 2, y: (top + bottom) / 2, r: (right - left) / 2 }
  }
  const jolt = (power: number) => {
    if (isStill) return
    page.animate(times(6, (i) => ({ transform: i === 5 ? 'none' : `translate(${random(-power, power)}px,${random(-power, power)}px) rotate(${random(-power, power) / 9}deg)` })), 320)
  }

  const compile = (omen: number): Program | null => {
    if (!gl) return null
    const made = programs[omen]
    if (made) return made
    const context = gl
    const program = context.createProgram()
    const parts: [number, string][] = [[context.VERTEX_SHADER, 'attribute vec2 at;void main(){gl_Position=vec4(at,0,1);}'], [context.FRAGMENT_SHADER, shaders[omen - 1]]]
    for (const [type, source] of parts) {
      const shader = context.createShader(type)!
      context.shaderSource(shader, source)
      context.compileShader(shader)
      context.attachShader(program, shader)
    }
    context.bindAttribLocation(program, 0, 'at')
    context.linkProgram(program)
    if (!context.getProgramParameter(program, context.LINK_STATUS)) {
      if (!context.isContextLost()) console.error('[Tome]', omen, ...(context.getAttachedShaders(program) ?? []).map((shader) => context.getShaderInfoLog(shader)))
      return null
    }
    const places = new Map<string, WebGLUniformLocation | null>()
    const at = (name: string) => {
      if (!places.has(name)) places.set(name, context.getUniformLocation(program, name))
      return places.get(name) ?? null
    }
    return (programs[omen] = { program, at })
  }
  /** One triangle that covers the page, and the texture of what the finger drew. */
  const prepare = () => {
    programs = []
    gl = canvas.getContext('webgl', { antialias: false, depth: false, powerPreference: 'low-power' })
    if (!gl) return
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
    for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  }
  const fit = () => {
    canvas.width = Math.round(width * scale)
    canvas.height = Math.round(height * scale)
  }

  const paint = (omen: number) => {
    const made = compile(omen)
    if (!gl || !made) return
    const { program, at } = made
    const { x, y, r } = heartOfPage()
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.useProgram(program)
    gl.uniform1f(at('T'), now)
    gl.uniform1f(at('S'), scale)
    gl.uniform1f(at('A'), open)
    gl.uniform2f(at('R'), width, height)
    gl.uniform3f(at('F'), eye.x, eye.y, eye.presence)
    gl.uniform3f(at('H'), x, y, r)
    gl.uniform4f(at('N'), ...boxOf(title))
    gl.uniform4f(at('W'), ...boxOf(mind))
    gl.uniform4fv(at('P'), new Float32Array(times(6, (i) => marks[i] ?? [0, 0, 0, 0]).flat()))
    if (DRAWN[omen]) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sheet)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
  const dye = (omen: number) => {
    const made = compile(omen)
    if (!gl || !made) return
    gl.useProgram(made.program)
    const style = getComputedStyle(root)
    for (const [name, token] of Object.entries(COLORS)) {
      const hex = parseInt(style.getPropertyValue(`--${token}`).trim().slice(1), 16)
      gl.uniform3f(made.at(name), (hex >> 16) / 255, (hex >> 8 & 255) / 255, (hex & 255) / 255)
    }
  }

  const leave = (x: number, y: number) => {
    marks = [...marks.slice(-5), [x, y, now, random(0.05, 1)]]
  }
  const strike = (x: number, y: number) => {
    leave(x, y)
    jolt(7)
    buzz([35, 30, 70])
  }
  const wipe = ({ x, y }: Point, r: number, power: number) => {
    const shade = pen.createRadialGradient(x, y, 0, x, y, r)
    shade.addColorStop(0, `rgb(0 0 0/${power})`)
    shade.addColorStop(0.55, `rgb(0 0 0/${power * 0.8})`)
    shade.addColorStop(1, 'rgb(0 0 0/0)')
    pen.fillStyle = shade
    pen.fillRect(x - r, y - r, 2 * r, 2 * r)
  }
  /** The same place in the one slice that the others repeat. */
  const folded = ({ x, y }: Point): Point => {
    const heart = heartOfPage()
    const far = Math.hypot(x - heart.x, y - heart.y)
    const angle = Math.atan2(y - heart.y, x - heart.x)
    const turned = Math.abs(((angle + FOLD / 2) % FOLD + FOLD) % FOLD - FOLD / 2)
    return { x: heart.x + Math.cos(turned) * far, y: heart.y + Math.sin(turned) * far }
  }
  const trace = (from: Point, to: Point, style: string, size: number) => {
    pen.strokeStyle = style
    pen.lineWidth = size
    pen.lineCap = 'round'
    pen.beginPath()
    pen.moveTo(from.x, from.y)
    pen.lineTo(to.x, to.y)
    pen.stroke()
  }

  /** What moves by itself, before each picture. */
  const live = (omen: number, dt: number) => {
    const t = now
    const { x, y, r } = heartOfPage()
    const isHere = touch !== null && performance.now() - touch.at < (omen === 4 || omen === 7 ? 3000 : 700)
    eye.presence += ((isHere ? 1 : 0) - eye.presence) * clamp(dt * (isHere ? 9 : 2.5))
    // Without a finger, each one has its own way to wander
    const idle: Partial<Record<number, Point>> = {
      2: { x: width * (0.5 + 0.4 * Math.sin(t * 0.4)), y: height * (0.5 + 0.4 * Math.sin(t * 0.27)) },
      4: { x: x + Math.sin(Math.floor(t * 0.7) * 2.4) * width * 0.6, y: height * (0.5 + 0.45 * Math.sin(Math.floor(t * 0.7) * 1.7)) },
      7: { x: x + Math.sin(t * 0.7) * width * 0.03, y }
    }
    const goal = isHere && touch ? touch : idle[omen] ?? { x, y }
    const pace = clamp(dt * (omen === 4 ? 16 : omen === 7 ? 3 : 7))
    eye.x += (goal.x - eye.x) * pace
    eye.y += (goal.y - eye.y) * pace

    if (omen === 1) {
      pen.fillStyle = 'rgb(255 255 255/.03)'
      if (Math.floor(t * 10) !== Math.floor((t - dt) * 10)) pen.fillRect(0, 0, width, height)
      // A memory comes by itself, and does not stay
      wipe({ x: x + Math.sin(t * 0.43) * r * 0.9, y: y + Math.sin(t * 0.61 + 1) * r * 0.9 }, 46, 0.05)
    } else if (omen === 3 && t > next) {
      const places = times(5, () => ({ x: random(0.18, 0.82) * width, y: random(0.12, 0.86) * height }))
      // Where there is still a page to tear
      const room = (at: Point) => Math.min(...marks.map(([mx, my]) => Math.hypot(mx - at.x, my - at.y)))
      const { x: sx, y: sy } = places.reduce((best, place) => (room(place) > room(best) ? place : best))
      strike(sx, sy)
      next = t + random(2.6, 4.2)
    } else if (omen === 6) {
      // Seconds of the round, and how open the eyes are then
      const round: [number, number][] = [[0, 1], [1.7, 0.5], [2.1, 0.86], [4.3, 0.24], [5, 0], [6.1, 0], [7.2, 0.66], [8.6, 1], [10.4, 1]]
      const at = t % 10.4
      const i = Math.max(1, round.findIndex(([when]) => when > at))
      const [[from, a], [to, b]] = [round[i - 1], round[i]]
      const isAwake = t - awake < 3
      const wish = isStill ? 0.6 : isAwake ? 1 : a + (b - a) * ease((at - from) / (to - from))
      open += (wish - open) * clamp(dt * (isAwake ? 14 : 9))
      page.style.filter = open > 0.93 ? '' : `blur(${((1 - open) * 4.2).toFixed(1)}px)`
    } else if (omen === 10) {
      pen.globalCompositeOperation = 'destination-out'
      pen.fillStyle = 'rgb(0 0 0/.07)'
      if (Math.floor(t * 4) !== Math.floor((t - dt) * 4)) pen.fillRect(0, 0, width, height)
      pen.globalCompositeOperation = 'source-over'
      // The same figure again, a little more wrong each time
      for (let i = 1; i <= 5; i++) {
        const turn = (t - dt + dt * i / 5) * 2.6
        const off = r * (1.12 + 0.3 * Math.sin(t * 0.13))
        const place = folded({
          x: x + Math.cos(turn) * off * 0.72 + Math.cos(turn * 2.71 + 1) * off * 0.36 + random(-0.7, 0.7),
          y: y + Math.sin(turn) * off * 0.72 - Math.sin(turn * 2.71 + 1) * off * 0.36 + random(-0.7, 0.7)
        })
        if (nib) trace(nib, place, 'rgb(255 0 0/.42)', 0.9)
        nib = place
      }
    }
  }
  const onTouch = (at: Point) => {
    if (current === 1) wipe(at, 58, 0.95)
    else if (current === 3) strike(at.x, at.y)
    else if (current === 6) awake = now
    else if (current === 8) {
      leave(at.x, at.y)
      buzz([20, 40, 20, 40, 20])
    } else if (current === 10) {
      const place = folded(at)
      if (stroke && touch && performance.now() - touch.at < 250) trace(stroke, place, 'rgb(255 255 0)', 2.4)
      stroke = place
    }
  }

  /** What the hand feels when each one begins. */
  const PULSES = [[600], [60, 260, 60, 260, 60], [120, 30, 180], [25, 400, 25, 700, 25], [500, 200, 120], [700, 300, 250], times(12, (i) => i % 2 ? 90 : 35), times(14, (i) => i % 2 ? 45 : 22), [15, 60, 25, 60, 40, 60, 70, 60, 120], times(16, (i) => i % 2 ? 120 : 18)]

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
    if (passed < FRAME_MS * 0.9 || current === null) return
    last = time
    // A phone that slept does not run after the time that it lost
    const dt = Math.min(0.06, passed / 1000)
    now += dt
    // The first ones wait for the program
    slow = now < 0.4 || passed > 400 ? 0 : slow * 0.9 + (passed > 48 ? 1 : 0) * 0.1
    if (slow > 0.6 && scale > 0.45) {
      scale *= 0.75
      slow = 0
      fit()
    }
    live(current, dt)
    paint(current)
  }
  const stop = () => {
    cancelAnimationFrame(request)
    clearTimeout(ending)
    isRunning = false
    page.style.filter = ''
    // The picture leaves with the memory that it took
    canvas.width = canvas.height = 1
  }
  const begin = (omen: number) => {
    width = leaf.clientWidth
    height = leaf.clientHeight
    if (!gl) prepare()
    scale ||= Math.min(1.5, devicePixelRatio || 1)
    fit()
    const { x, y } = heartOfPage()
    Object.assign(eye, { x, y, presence: 0 })
    touch = stroke = nib = null
    marks = []
    now = slow = 0
    next = 0.25
    open = 1
    awake = -9
    const share = 1 / (DRAWN[omen] ?? 64)
    sheet.width = Math.round(width * share)
    sheet.height = Math.round(height * share)
    pen.setTransform(share, 0, 0, share, 0, 0)
    if (omen === 1) {
      pen.fillStyle = 'rgb(255 255 255)'
      pen.fillRect(0, 0, width, height)
    }
    dye(omen)
    isRunning = true
    if (isStill) {
      while (now < STILL_AT[omen - 1]) {
        now += 1 / 30
        live(omen, 1 / 30)
      }
      paint(omen)
      return
    }
    last = performance.now()
    request = requestAnimationFrame(turn)
  }

  const feel = (x: number, y: number) => {
    if (!isRunning || current === null || isStill) return
    const from = leaf.getBoundingClientRect()
    const at = { x: x - from.left, y: y - from.top }
    onTouch(at)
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
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault()
    gl = null
  })
  canvas.addEventListener('webglcontextrestored', () => {
    if (current === null) return
    stop()
    begin(current)
  })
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
        page.style.filter = ''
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
