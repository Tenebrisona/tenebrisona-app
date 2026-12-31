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

/** Drawings that go inside the page: people 400 high, a body 700 high with its nerves, and in WebP the photo of an eye, four splashes, a room and the four sides of a passage. */
export interface Outlines {
  people: readonly string[]
  body: string
  nerves: string
  eye: string
  splashes: string
  room: string
  passage: string
}

export function createOmens(shaders: readonly string[], { people, body, nerves, eye: photo, splashes, room, passage }: Outlines, buzz: (pattern: number[]) => void): Omens {
  type Point = { x: number; y: number }
  type Program = { program: WebGLProgram; at: (name: string) => WebGLUniformLocation | null }

  const TAU = Math.PI * 2
  const FRAME_MS = 1000 / 30
  /** How long a picture takes to leave, and to give its place to another one. The style sheet has the same times. */
  const FADE_MS = 1300
  const SWAP_MS = 700
  /** The moment of each one that a still page shows, when the phone asks for less motion. */
  /** Where each blow lands and how big it is, in parts of the page, and how long after the one before. The second and the third are one fit. */
  const BLOWS = [[0.98, 0.25, 1.45, 0], [0.04, 0.7, 1.5, 2.4], [0.82, 0.93, 1.35, 0.4], [0.06, 0.1, 1.2, 3.2]] as const
  const LAP_S = 17
  /** What is seen of the page until the fall, and then on the floor, round after round: how much, at each second. */
  const FALL_S = 4.6
  const LYING_S = 17
  const SINKING: [number, number][] = [[0, 1], [0.9, 0.62], [1.5, 0.84], [2.3, 0.44], [2.9, 0.6], [3.8, 0.2], [4.4, 0.05], [FALL_S, 0]]
  const LYING: [number, number][] = [[0, 0], [3, 0], [4.6, 0.24], [5.4, 0.16], [6.6, 0.3], [7.8, 0], [9.6, 0], [11.4, 0.34], [12.2, 0.26], [13.6, 0.42], [15.2, 0.08], [16, 0], [LYING_S, 0]]
  const STILL_AT = [12, 11, 8.6, 9, 16, 3, 8, 9, 7, 19]
  const COLORS = { cPage: 'page', cBone: 'bone', cLamp: 'lamp', cRose: 'danger', cBlood: 'wound', cDeep: 'deep', cNight: 'backdrop', cBrass: 'brass' }
  /** The ones that change with what the finger drew, and how much smaller than the page the drawing is. */
  const DRAWN: Record<number, number> = { 1: 4, 2: 0.75, 3: 0.75, 8: 1.3, 10: 1 }
  /** Each figure: how far it goes, how wide it swings, turns and petals until it closes, and how hard the chalk presses. */
  const LAYERS = [[0.74, 0.25, 7, -24, 'rgb(190 0 0)'], [1.2, 0.245, 5, 38, 'rgb(200 0 0)'], [0.96, 0.47, 11, -41, 'rgb(150 0 0)'], [1.32, 0.12, 13, 97, 'rgb(190 0 0)']] as const
  const LAYER_S = 5
  /** The one that does not answer to who touches it. */
  const VEIL = 9
  /** How many times the face that laughs is drawn, to change one for the other. */
  const TAKES = 5
  /** The pictures that come with the page, for the ones that have one. */
  const HUNG: Record<number, string> = { 4: photo, 5: room, 7: passage }
  /** Each person is drawn alone, in a sheet of this size, and the graphics chip puts them in the room. */
  const PORTRAIT = { width: 480, height: 640 }
  /** How far from the eye they stand, in metres: at the doors, and then closer each time. */
  const DISTANCES = [4.9, 3.8, 2.7, 1.9]
  const PERSON_M = 1.72
  /** How far from the middle each person has the head. */
  const HEADS = [1, -36, 4, -53, 21, 5]
  /** The one whose head is far below the top. */
  const UMBRELLA = 3
  /** The one that is behind who runs. */
  const PURSUER = 0
  const root = document.documentElement
  const leaf = document.querySelector<HTMLElement>('.leaf')!
  const page = document.getElementById('page')!
  const title = document.getElementById('name')!
  const dial = document.getElementById('dial')!
  const mind = document.getElementById('mind')!
  const field = document.getElementById('message')!
  const canvas = document.getElementById('omen') as HTMLCanvasElement
  const sheet = document.createElement('canvas')
  const pen = sheet.getContext('2d')!
  const isStill = matchMedia('(prefers-reduced-motion: reduce)').matches

  let gl: WebGLRenderingContext | null = null
  let programs: (Program | null | undefined)[] = []
  let current: number | null = null
  let isRunning = false
  let request = 0
  let ending = 0
  /** The one that is coming, while the one before leaves. */
  let wanted: number | null = null
  let swapping = 0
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
  /** For the sight, how much of it is left. For the eyes, how many more came to see who writes. For the room, where its floor begins. For the body, its height. */
  let open = 1
  let awake = -9
  let lean = 0
  let stroke: Point | null = null
  let nib: Point | null = null
  /** Which letter of the name is in each place, and how many times they changed. */
  let order: number[] = []
  let shuffles = 0
  let visit = 0
  /** The four splashes, each one in red and with its shape in numbers, once they are ready. */
  let stains: { picture: HTMLCanvasElement; shape: Uint8ClampedArray }[] = []
  let splats: { stain: number; at: Point; size: number; side: number; age: number }[] = []
  let drops: { from: Point; to: Point; size: number; age: number; long: number }[] = []
  let drips: { at: Point; size: number; left: number; speed: number; rest: number }[] = []
  let lines: { points: Point[]; size: number; take: number | null; isRed: boolean; born: number }[] = []
  /** When the paper was clean. */
  let lap = 0
  let laughs = 0
  let hung: WebGLTexture | null = null
  let first = 0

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
    page.animate(times(6, (i) => ({ transform: i === 5 ? 'none' : `translate(${random(-power, power) * (1 - i / 6)}px,${random(-power, power) * (1 - i / 6)}px) rotate(${random(-power, power) / 9 * (1 - i / 6)}deg)` })), 320)
  }

  const compile = (omen: number): Program | null => {
    if (!gl) return null
    const made = programs[omen]
    // One that this phone cannot run is not tried again in each frame
    if (made !== undefined) return made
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
      return (programs[omen] = null)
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
  /** The picture stays in its own place of the graphics chip. Until it is ready, and if it never is, nothing is there. */
  const hang = async (picture: string) => {
    if (!gl) return
    const context = gl
    const place = context.createTexture()
    const put = (load: () => void) => {
      context.activeTexture(context.TEXTURE1)
      context.bindTexture(context.TEXTURE_2D, place)
      load()
      context.activeTexture(context.TEXTURE0)
    }
    context.deleteTexture(hung)
    hung = place
    put(() => {
      for (const side of [context.TEXTURE_WRAP_S, context.TEXTURE_WRAP_T]) context.texParameteri(context.TEXTURE_2D, side, context.CLAMP_TO_EDGE)
      context.texParameteri(context.TEXTURE_2D, context.TEXTURE_MIN_FILTER, context.LINEAR)
      context.texImage2D(context.TEXTURE_2D, 0, context.RGBA, 1, 1, 0, context.RGBA, context.UNSIGNED_BYTE, new Uint8Array(4))
    })
    try {
      const ready = await develop(picture)
      if (hung !== place) return
      put(() => context.texImage2D(context.TEXTURE_2D, 0, context.RGBA, context.RGBA, context.UNSIGNED_BYTE, ready))
    } catch {
      // Without it, the rest of the picture is still there
    }
  }
  const develop = async (picture: string) => {
    const image = new Image()
    image.src = `data:image/webp;base64,${picture}`
    await image.decode()
    return image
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
    gl.uniform1i(at('I'), 1)
    gl.uniform2f(at('R'), width, height)
    gl.uniform3f(at('F'), eye.x, eye.y, eye.presence)
    gl.uniform3f(at('H'), x, y, r)
    gl.uniform4f(at('N'), ...boxOf(title))
    gl.uniform4f(at('W'), ...boxOf(mind))
    gl.uniform4fv(at('P'), new Float32Array(times(6, (i) => marks[i] ?? [0, 0, 0, 0]).flat()))
    if (DRAWN[omen] || HUNG[omen]) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sheet)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
  const dye = (omen: number) => {
    const made = compile(omen)
    if (!gl || !made) return
    gl.useProgram(made.program)
    const style = getComputedStyle(root)
    for (const [name, token] of Object.entries(COLORS)) {
      const color = style.getPropertyValue(`--${token}`).trim()
      // The ones that change slowly come as rgb(), and the others as they were written
      const parts = color.startsWith('#') ? [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16)) : (color.match(/[\d.]+/g) ?? []).map(Number)
      gl.uniform3f(made.at(name), parts[0] / 255, parts[1] / 255, parts[2] / 255)
    }
  }

  /** The splashes come white on black, two by two: here each one becomes red, on nothing. */
  const soak = async () => {
    if (stains.length) return
    const image = await develop(splashes)
    const side = image.width / 2
    stains = times(4, (i) => {
      const picture = document.createElement('canvas')
      picture.width = picture.height = side
      const ink = picture.getContext('2d', { willReadFrequently: true })!
      ink.drawImage(image, -(i % 2) * side, -Math.floor(i / 2) * side)
      const dots = ink.getImageData(0, 0, side, side)
      const shape = new Uint8ClampedArray(side * side)
      for (let k = 0; k < shape.length; k++) {
        shape[k] = dots.data[4 * k]
        dots.data.set([255, 0, 0, shape[k]], 4 * k)
      }
      ink.putImageData(dots, 0, 0)
      return { picture, shape }
    })
  }
  /** It hits the page here. What is thick runs down after. */
  const splash = (at: Point, size: number, power: number) => {
    if (!stains.length) return
    const stain = Math.floor(random(0, stains.length))
    const side = Math.random() < 0.5 ? -1 : 1
    splats.push({ stain, at, size, side, age: 0 })
    const { shape } = stains[stain]
    const wide = Math.sqrt(shape.length)
    for (let i = 0; i < power * 7; i++) {
      const px = Math.round(wide * random(0.24, 0.76))
      let low = 0
      // The lowest place of the thick part, in this column
      for (let py = Math.round(wide * 0.3); py < wide * 0.9; py++) if (shape[py * wide + px] > 128 && shape[(py - 9) * wide + px] > 128) low = py
      if (low) drips.push({ at: { x: at.x + (px / wide - 0.5) * size * side, y: at.y + (low / wide - 0.5) * size - 3 }, size: random(1.5, 4.6), left: random(0.15, 1) ** 2 * height * 0.55 * power, speed: random(30, 130), rest: random(0.15, 0.9) })
    }
    // The finest of it is a mist around the place, and a line of drops says how the arm went
    pen.globalCompositeOperation = 'lighter'
    const dot = (x: number, y: number, r: number, long: number, angle: number) => {
      pen.beginPath()
      pen.ellipse(x, y, r * long, r, angle, 0, TAU)
      pen.fill()
    }
    pen.fillStyle = 'rgb(190 0 0)'
    for (let i = 0; i < 190 * power; i++) {
      const angle = random(0, TAU)
      const far = size * (0.12 + 0.55 * Math.sqrt(-Math.log(random(0.02, 1))) * 0.7)
      dot(at.x + Math.cos(angle) * far, at.y + Math.sin(angle) * far, random(0.35, 1.25) * (Math.random() < 0.08 ? 2.2 : 1), random(1, 2.4), angle)
    }
    const swing = random(-2.4, -0.7)
    const curl = random(-0.9, 0.9)
    for (let i = 3; i < 24 * power; i++) {
      const k = i / 24
      const angle = swing + curl * k
      dot(at.x + Math.cos(angle) * size * k * 1.05 + random(-4, 4), at.y + Math.sin(angle) * size * k * 1.05 + random(-4, 4), random(0.8, 4.2) * (1.15 - k), random(1.3, 3), angle)
    }
    pen.globalCompositeOperation = 'source-over'
    // Some of it is still in the air
    for (let i = 0; i < 3 * power; i++) {
      const angle = random(0, TAU)
      const far = size * random(0.4, 0.85)
      drops.push({ from: at, to: { x: at.x + Math.cos(angle) * far, y: at.y + Math.sin(angle) * far + far * 0.2 }, size: random(2.5, 6.5), age: 0, long: random(0.16, 0.36) })
    }
    jolt(4 + power * 7)
    buzz([Math.round(30 + 50 * power)])
  }
  const spill = (dt: number) => {
    pen.globalCompositeOperation = 'lighter'
    for (const splat of splats) {
      const { stain, at, size, side } = splat
      splat.age += dt
      // From the middle to the edges, in some pictures
      pen.save()
      pen.beginPath()
      pen.arc(at.x, at.y, size * 0.75 * clamp(0.3 + splat.age / 0.13), 0, TAU)
      pen.clip()
      pen.translate(at.x, at.y)
      pen.scale(side, 1)
      pen.globalAlpha = 0.6
      pen.drawImage(stains[stain].picture, -size / 2, -size / 2, size, size)
      pen.restore()
    }
    splats = splats.filter(({ age }) => age < 0.13)
    for (const drop of drops) {
      drop.age += dt
      if (drop.age < drop.long) continue
      const angle = Math.atan2(drop.to.y - drop.from.y, drop.to.x - drop.from.x)
      pen.fillStyle = 'rgb(230 0 0)'
      pen.beginPath()
      pen.ellipse(drop.to.x, drop.to.y, drop.size * 1.7, drop.size, angle, 0, TAU)
      pen.fill()
      // The tail says where it came from, and a small one goes on
      for (let i = 1; i < 4; i++) {
        pen.beginPath()
        pen.arc(drop.to.x + Math.cos(angle) * drop.size * (1.3 + i * 1.3), drop.to.y + Math.sin(angle) * drop.size * (1.3 + i * 1.3), drop.size * 0.5 / i, 0, TAU)
        pen.fill()
      }
      if (drop.size > 4.5) drips.push({ at: { ...drop.to }, size: drop.size * 0.4, left: random(20, 150), speed: random(25, 70), rest: 0.3 })
    }
    drops = drops.filter(({ age, long }) => age < long)
    for (const drip of drips) {
      drip.rest -= dt
      if (drip.rest > 0) continue
      const from = { ...drip.at }
      const step = drip.speed * dt * (0.25 + Math.min(1, drip.left / 90))
      drip.at.y += step
      drip.at.x += random(-0.25, 0.25)
      drip.left -= step
      trace(from, drip.at, 'rgb(210 210 0)', drip.size)
      // It stops to gather, and goes on
      if (Math.random() < dt * 0.9) drip.rest = random(0.1, 0.8)
      if (drip.left > 1) continue
      drip.left = 0
      pen.fillStyle = 'rgb(230 0 0)'
      pen.beginPath()
      pen.ellipse(drip.at.x, drip.at.y, drip.size * 0.85, drip.size * 1.5, 0, 0, TAU)
      pen.fill()
    }
    drips = drips.filter(({ left, at }) => left > 0 && at.y < height + 9)
    pen.globalCompositeOperation = 'source-over'
    marks = drops.slice(0, 6).map(({ from, to, size, age, long }) => {
      const k = age / long
      // Nearer to who looks in the middle of the way
      return [from.x + (to.x - from.x) * k, from.y + (to.y - from.y) * k - 26 * Math.sin(k * Math.PI), size * (1 + 1.3 * Math.sin(k * Math.PI)), Math.atan2(to.y - from.y, to.x - from.x)]
    })
  }
  /** The whole body, with the brain at the top of the dial. It is as big as the page lets it be. */
  const dissect = () => {
    const { x, y, r } = heartOfPage()
    const top = y - r * 1.02
    open = Math.min((height - top) * 1.04, width * 1.86)
    pen.save()
    pen.globalCompositeOperation = 'lighter'
    pen.translate(x, top)
    pen.scale(open / 700, open / 700)
    pen.fillStyle = 'rgb(0 255 0)'
    pen.fill(new Path2D(body))
    pen.fillStyle = 'rgb(255 0 0)'
    pen.fill(new Path2D(nerves), 'evenodd')
    pen.restore()
  }
  /** Lines that a hand which laughs draws: the grin, the eyes, and more laughter each moment. */
  const sketch = () => {
    const { x, y, r } = heartOfPage()
    const at = (px: number, py: number): Point => ({ x: x + px * r, y: y + py * r })
    const curve = (from: Point, bend: Point, to: Point) => times(15, (i) => {
      const k = i / 14
      return { x: (1 - k) ** 2 * from.x + 2 * k * (1 - k) * bend.x + k * k * to.x, y: (1 - k) ** 2 * from.y + 2 * k * (1 - k) * bend.y + k * k * to.y }
    })
    lines = []
    let take = 0
    const add = (points: Point[], size: number) => lines.push({ points, size, take, isRed: true, born: 0 })
    // The same face, drawn again some times. It does not move: what moves is the hand that goes over it
    for (; take < TAKES; take++) {
      // The lips, over and over, and never in the same place
      for (let i = 0; i < 4; i++) {
        const off = () => random(-0.045, 0.045)
        add(curve(at(-1.4 + off(), -0.5 + off()), at(off(), 1.76 + off()), at(1.4 + off(), -0.54 + off())), random(2.4, 5.4))
        add(curve(at(-1.33 + off(), -0.36 + off()), at(off(), 2.7 + off()), at(1.33 + off(), -0.38 + off())), random(2.6, 6))
      }
      // The corners are cut too far
      for (const side of [-1, 1]) for (let i = 0; i < 3; i++) add([at(side * (1.2 + 0.08 * i), -0.2 - 0.12 * i), at(side * (1.43 + 0.03 * i), -0.62 - random(0, 0.2))], random(2, 4))
      // Teeth are scratches from one lip to the other
      for (let i = -8; i <= 8; i++) {
        const k = i / 8.6 + random(-0.02, 0.02)
        const high = 0.62 - 1.06 * k * k
        const low = 1.12 - 1.48 * k * k
        add([at(k * 1.34, high - 0.03), at(k * 1.34 + random(-0.05, 0.05), low + 0.05)], random(1.4, 2.8))
      }
      for (const side of [-1, 1]) {
        const [ex, ey] = [side * 0.72, -0.6]
        // Round and round, until the eye is a hole
        add(times(64, (i) => { const turned = i * 0.62; const far = 0.05 + 0.2 * Math.abs(Math.sin(i * 0.21)) + random(-0.03, 0.03); return at(ex + Math.cos(turned) * far * 1.15, ey + Math.sin(turned) * far) }), 2.6)
        add([at(ex - 0.3, ey - 0.33), at(ex + 0.26, ey + 0.34)], 4.6)
        add([at(ex + 0.3, ey - 0.3), at(ex - 0.28, ey + 0.32)], 4.2)
        add([at(ex + side * 0.4, ey - 0.56), at(ex, ey - 0.4), at(ex - side * 0.34, ey - 0.26)], 4)
        for (let i = 0; i < 3; i++) add([at(ex + random(-0.16, 0.16), ey + 0.2), at(ex + random(-0.16, 0.16), ey + random(0.42, 0.75))], random(1.2, 2.4))
      }
    }
    laughs = 0
  }
  /** Every line and button that must stay readable. */
  const written = () => [title, mind, ...page.querySelectorAll('.deed button,.write :is(label,small,button)')].map(boxOf)
  /** One laugh in chalk, where nothing else is written. */
  const laugh = (place?: Point) => {
    const size = place ? random(26, 40) : random(11, 25)
    const boxes = written()
    const { x, y, r } = heartOfPage()
    const spots = place ? [place] : times(12, () => ({ x: random(0.05, 0.95) * width, y: random(0.02, 0.98) * height })).filter((spot) =>
      Math.hypot(spot.x - x, spot.y - y) > r * 1.12 && !boxes.some(([left, top, right, bottom]) => spot.x > left - 34 && spot.x < right + 34 && spot.y > top - 16 && spot.y < bottom + 16))
    if (!spots.length) return
    const [spot] = spots
    const tilt = random(-0.5, 0.35)
    const count = place ? 2 : Math.round(random(2, 4))
    const put = (points: [number, number][]) => points.map(([px, py]) => {
      const [sx, sy] = [px * size, py * size * 1.25]
      return { x: spot.x + sx * Math.cos(tilt) - sy * Math.sin(tilt), y: spot.y + sx * Math.sin(tilt) + sy * Math.cos(tilt) }
    })
    for (let i = 0; i < count; i++) {
      const from = (i - count / 2) * 1.75
      const wild = () => random(-0.13, 0.13)
      const strokes: [number, number][][] = [
        [[from + wild(), -0.5 + wild()], [from + wild(), 0.5 + wild()]], [[from + 0.58 + wild(), -0.5 + wild()], [from + 0.56 + wild(), 0.52 + wild()]],
        [[from - 0.05, wild()], [from + 0.66, wild()]],
        [[from + 0.8, 0.5 + wild()], [from + 1.12 + wild(), -0.52 + wild()], [from + 1.44, 0.52 + wild()]], [[from + 0.88, 0.16 + wild()], [from + 1.42, 0.12 + wild()]]
      ]
      for (const points of strokes) lines.push({ points: put(points), size: size / 11 + 0.8, take: null, isRed: Boolean(place), born: now })
    }
    // The oldest ones make room for the new
    const chalk = lines.filter(({ born }) => born > 0)
    if (chalk.length > 230) lines.splice(lines.indexOf(chalk[0]), chalk.length - 230)
  }
  /** One more line of the count, in fives, where nothing is written. */
  const count = () => {
    const { x, y, r } = heartOfPage()
    const boxes = written()
    const across = Math.floor((width - 24) / 38)
    for (let tries = 0; tries < 400; tries++) {
      const place = laughs++
      const group = Math.floor(place / 5)
      const [gx, gy] = [16 + group % across * 38, 12 + Math.floor(group / across) * 32]
      if (gy > height) return 99
      if (Math.hypot(gx + 13 - x, gy + 10 - y) < r * 1.56 || boxes.some(([left, top, right, bottom]) => gx > left - 34 && gx < right && gy > top - 22 && gy < bottom)) continue
      const wild = () => random(-1.4, 1.4)
      const at = gx + place % 5 * 6
      if (place % 5 < 4) trace({ x: at + wild(), y: gy + wild() }, { x: at + wild(), y: gy + 20 + wild() }, 'rgb(0 0 255)', 2)
      else trace({ x: gx - 4 + wild(), y: gy + 16 + wild() }, { x: gx + 23 + wild(), y: gy + 3 + wild() }, 'rgb(0 0 255)', 2)
      return 0.09
    }
    return 0.09
  }
  /** Drawn again some times each second, by a hand that shakes. */
  const scrawl = (shown: number) => {
    pen.clearRect(0, 0, width, height)
    pen.globalCompositeOperation = 'lighter'
    pen.lineCap = pen.lineJoin = 'round'
    let left = lines.filter(({ take }) => take === null).length
    for (const { points, size, take, isRed, born } of lines) {
      if (take !== null && take !== shown) continue
      const shake = isRed ? 1.1 : 0.7
      // Each laugh comes up slowly, and the oldest ones go the same way
      pen.globalAlpha = take === null ? Math.min(ease((now - born) / 0.5), clamp((230 - left--) / 40 + 0.05)) : 1
      pen.beginPath()
      points.forEach(({ x, y }) => {
        pen.lineTo(x + random(-shake, shake), y + random(-shake, shake))
      })
      pen.strokeStyle = isRed ? 'rgb(255 0 0)' : 'rgb(0 255 0)'
      pen.lineWidth = size * random(0.8, 1.15)
      pen.stroke()
    }
    pen.globalAlpha = 1
    pen.globalCompositeOperation = 'source-over'
  }
  /** Where the floor of the room begins. It is not where the dial is seen, but its place in the page: who scrolls does not move the room. */
  const threshold = () => dial.offsetTop + dial.offsetHeight * 1.1
  /** One person, as big as the sheet. */
  const portray = (who: number, side: number) => {
    const { width: wide, height: high } = PORTRAIT
    const size = (high * 0.98) / 400
    // The umbrella is above the head, and the feet are on the floor all the same
    const metre = (who === UMBRELLA ? 305 : 400) * size / PERSON_M
    pen.clearRect(0, 0, wide, high)
    pen.save()
    pen.translate(wide / 2, high * 0.01)
    pen.scale(side * size, size)
    pen.fillStyle = 'rgb(255 255 255)'
    pen.fill(new Path2D(people[who]), 'evenodd')
    pen.restore()
    marks = [[0.5 + HEADS[who] * side * size * 0.75 / wide, 0.99, metre / wide, metre / high]]
  }
  /** Somebody else each time, and closer: from the doors until there is no more room, and then the doors again. */
  const visitor = (count: number) => {
    portray((first + count) % people.length, count % 2 ? -1 : 1)
    marks.push([DISTANCES[count % DISTANCES.length], 0, 0, 0])
  }
  const wipe = ({ x, y }: Point, r: number, power: number) => {
    const shade = pen.createRadialGradient(x, y, 0, x, y, r)
    shade.addColorStop(0, `rgb(0 0 0/${power})`)
    shade.addColorStop(0.55, `rgb(0 0 0/${power * 0.8})`)
    shade.addColorStop(1, 'rgb(0 0 0/0)')
    pen.fillStyle = shade
    pen.fillRect(x - r, y - r, 2 * r, 2 * r)
  }
  /** The same place, some way around the dial. */
  const turned = (at: Point, angle: number): Point => {
    const heart = heartOfPage()
    const [px, py] = [at.x - heart.x, at.y - heart.y]
    return { x: heart.x + px * Math.cos(angle) - py * Math.sin(angle), y: heart.y + px * Math.sin(angle) + py * Math.cos(angle) }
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

  /** The letters of the name change places, each one in its line. The text itself stays right: only the eye is fooled. */
  const shuffle = () => {
    const letters = [...title.querySelectorAll('i')]
    if (order.length !== letters.length) order = letters.map((_, i) => i)
    shuffles++
    // Now and then the name almost comes back
    const isRight = !isStill && shuffles % 8 === 0
    if (isRight) order = letters.map((_, i) => i)
    for (const top of new Set(letters.map((letter) => letter.offsetTop))) {
      const places = letters.flatMap((letter, i) => (letter.offsetTop === top ? [i] : []))
      // A line that broke in another place starts again
      if (places.some((place) => !places.includes(order[place]))) for (const place of places) order[place] = place
      for (let i = 0; i < Math.ceil(places.length / 4) && places.length > 1 && !isRight; i++) {
        const from = Math.floor(random(0, places.length))
        const to = (from + 1 + Math.floor(random(0, places.length - 1))) % places.length
        const [a, b] = [places[from], places[to]]
        ;[order[a], order[b]] = [order[b], order[a]]
      }
      let x = letters[places[0]].offsetLeft
      places.forEach((place, i) => {
        const letter = letters[order[place]]
        const isHome = order[place] === place
        letter.style.translate = `${(x - letter.offsetLeft).toFixed(1)}px ${isHome ? 0 : random(-4, 4).toFixed(1)}px`
        letter.style.rotate = `${isHome ? 0 : random(-14, 14).toFixed(1)}deg`
        const here = letters[place]
        const after = letters[places[i + 1]]
        x += letter.offsetWidth + (after ? after.offsetLeft - here.offsetLeft - here.offsetWidth : 0)
      })
    }
    return isRight ? 1.4 : 0.8
  }

  /** What moves by itself, before each picture. */
  const live = (omen: number, dt: number) => {
    const t = now
    const { x, y, r } = heartOfPage()
    // Whoever writes is not alone: all of them look at the letter
    const isWriting = omen === 4 && document.activeElement === field
    const isHere = !isWriting && touch !== null && performance.now() - touch.at < (omen === 4 || omen === 7 ? 3000 : 700)
    eye.presence += ((isHere ? 1 : 0) - eye.presence) * clamp(dt * (isHere ? 9 : 2.5))
    // Without a finger, each one has its own way to wander
    const idle: Partial<Record<number, Point>> = {
      2: { x: width * (0.5 + 0.4 * Math.sin(t * 0.4)), y: height * (0.5 + 0.4 * Math.sin(t * 0.27)) },
      4: { x: x + Math.sin(Math.floor(t * 0.7) * 2.4) * width * 0.6, y: height * (0.5 + 0.45 * Math.sin(Math.floor(t * 0.7) * 1.7)) },
      7: { x: x + Math.sin(t * 1.1) * width * 0.05, y }
    }
    const [from, above, to, below] = omen === 4 ? boxOf(field) : [0, 0, 0, 0]
    const goal = isWriting ? { x: (from + to) / 2, y: (above + below) / 2 } : isHere && touch ? touch : idle[omen] ?? { x, y }
    const pace = clamp(dt * (omen === 4 ? 16 : omen === 7 ? 3 : 7))
    eye.x += (goal.x - eye.x) * pace
    eye.y += (goal.y - eye.y) * pace

    if (omen === 4) {
      open += ((isWriting ? 1 : 0) - open) * clamp(dt * (isWriting ? 1.6 : 2.4))
      marks = [[from, above, to, below]]
    } else if (omen === 1) {
      pen.fillStyle = 'rgb(255 255 255/.03)'
      if (Math.floor(t * 10) !== Math.floor((t - dt) * 10)) pen.fillRect(0, 0, width, height)
      // A memory comes by itself, and does not stay
      wipe({ x: x + Math.sin(t * 0.43) * r * 0.9, y: y + Math.sin(t * 0.61 + 1) * r * 0.9 }, 46, 0.05)
      if (t > next) next = t + shuffle()
    } else if (omen === 3) {
      if (!stains.length) {
        next = t + 0.35
        lap = t
        return
      }
      const at = t - lap
      const isMirrored = first % 2 === 1
      if (at > LAP_S) {
        // It dried, and the paper is clean again
        pen.clearRect(0, 0, width, height)
        lap = t
        visit = 0
        drips = []
        next = t + 0.6
      }
      open = 1 - ease((at - LAP_S + 3.2) / 3)
      if (visit < BLOWS.length && t > next) {
        const [px, py, size] = BLOWS[visit++]
        splash({ x: (isMirrored ? 1 - px : px) * width, y: (py + random(-0.04, 0.04)) * height }, size * width, Math.min(1, size))
        next = visit < BLOWS.length ? t + BLOWS[visit][3] : Infinity
      }
      spill(dt)
    } else if (omen === 8) {
      // It comes in fits, with a pause between them
      const fit = ease(Math.sin(t * 1.15) * 1.6 + 0.4)
      if (Math.floor(t * 9) !== Math.floor((t - dt) * 9) || t < 0.1) scrawl(Math.floor(t * 9) % TAKES)
      if (t > laughs) {
        laugh()
        laughs = t + (fit > 0.4 ? 0.16 : 0.7)
      }
    } else if (omen === 5) {
      // It changes while the lamp is out
      const count = Math.floor((t + 0.2) / 6.5)
      if (count !== visit) visitor(visit = count)
      open += (threshold() - open) * clamp(dt * 6)
    } else if (omen === 6) {
      // It happens once: the legs go, and the head meets the floor. After that they only come to, and are lost again
      const down = t - FALL_S
      const [at, plan] = down < 0 ? [t, SINKING] : [down % LYING_S, LYING]
      const i = Math.max(1, plan.findIndex(([when]) => when > at))
      const [[from, a], [to, b]] = [plan[i - 1], plan[i]]
      const isAwake = isStill || document.activeElement === field || t - awake < 5
      const wish = isStill ? 0.82 : isAwake ? 1 : a + (b - a) * ease((at - from) / (to - from))
      open += (wish - open) * clamp(dt * (isAwake ? 3.2 : 6))
      // The heart: it runs before the fall, and is slow on the floor
      const pulse = t * (down < 0 ? 1.9 : 0.85) % 1
      const beat = isStill ? 0 : Math.exp(-pulse * 7) + 0.6 * Math.exp(-Math.abs(pulse - 0.3) * 14)
      const drop = clamp(1 + down / 0.75) ** 2
      const lying = isAwake ? 0.12 : drop
      lean += (lying - lean) * clamp(dt * (isAwake ? 2.4 : down < 0.4 ? 14 : 1.6))
      const adrift = isStill ? 0 : 1 - lean * 0.6
      const roll = lean * 17 + adrift * (1 - open * 0.4) * 4 * Math.sin(t * 1.3)
      const thud = down > 0 && down < 0.5 && !isAwake ? 16 * Math.exp(-down * 9) * Math.sin(down * 60) : 0
      marks = [[-roll / 180 * Math.PI, beat, isStill || isAwake ? 0 : clamp(1 - Math.abs(down + 0.6) / 1.7), Math.max(0, mind.offsetHeight / 2 - 24)]]
      const lost = 1 - open
      const apart = lost * 8 * Math.sin(t * 0.8)
      page.style.transform = isStill ? '' : `translate(${(adrift * 7 * Math.sin(t * 0.9)).toFixed(1)}px,${(lean * 26 + thud).toFixed(1)}px) rotate(${roll.toFixed(2)}deg) scale(${(1 + lean * 0.1 + beat * lost * 0.012).toFixed(3)})`
      page.style.filter = lost < 0.04 ? '' : `blur(${(lost * 3.7).toFixed(1)}px) grayscale(${clamp(lost * 1.3).toFixed(2)}) drop-shadow(${apart.toFixed(1)}px ${(lost * 4 * Math.cos(t * 0.7)).toFixed(1)}px ${(lost * 2).toFixed(1)}px color-mix(in srgb,var(--text) 50%,transparent))`
    } else if (omen === 10) {
      const at = Math.floor(t / LAYER_S)
      const [far, wide, turns, petals, color] = LAYERS[at % LAYERS.length]
      // When all of them are done, the page is wiped a little, and it starts again
      if (at !== visit) {
        visit = at
        nib = null
      }
      if (t % LAYER_S < 1.4 && Math.floor(t * 5) !== Math.floor((t - dt) * 5)) {
        pen.globalCompositeOperation = 'destination-out'
        pen.fillStyle = 'rgb(0 0 0/.05)'
        pen.fillRect(0, 0, width, height)
      }
      pen.globalCompositeOperation = 'lighter'
      const pieces = Math.ceil(dt * 700)
      for (let i = 1; i <= pieces; i++) {
        const k = (t - dt + dt * i / pieces) / LAYER_S % 1 * TAU
        const place = { x: x + r * (far * Math.cos(k * turns) + wide * Math.cos(k * petals)), y: y + r * (far * Math.sin(k * turns) + wide * Math.sin(k * petals)) }
        if (nib) trace(nib, place, color, 1.15)
        nib = place
      }
      marks = nib ? [[nib.x, nib.y, 0, isStill ? 0 : 1]] : []
      if (t > next) next = t + count()
      pen.globalCompositeOperation = 'source-over'
    }
  }
  const onTouch = (at: Point) => {
    if (current === 1) wipe(at, 58, 0.95)
    else if (current === 3) {
      splash(at, width * random(0.45, 0.7), 0.4)
    }
    else if (current === 6) awake = now
    else if (current === 8) {
      laugh(at)
      buzz([20, 40, 20, 40, 20])
    } else if (current === 10) {
      if (stroke && touch && performance.now() - touch.at < 250) for (let i = 0; i < 12; i++) trace(turned(stroke, i / 12 * TAU), turned(at, i / 12 * TAU), 'rgb(255 0 0)', 1.8)
      stroke = at
    }
  }

  /** What the hand feels when each one begins. */
  const PULSES = [[600], [60, 260, 60, 260, 60], [70], [25, 400, 25, 700, 25], [500, 200, 120], [700, 300, 250], times(12, (i) => i % 2 ? 90 : 35), times(14, (i) => i % 2 ? 45 : 22), [15, 60, 25, 60, 40, 60, 70, 60, 120], times(16, (i) => i % 2 ? 120 : 18)]

  /** Each letter by itself, for the ones that lose or shake them. Who listens to the page still gets the name whole. */
  const dress = (isLoose: boolean) => {
    const text = title.textContent
    title.replaceChildren()
    if (!isLoose) {
      title.removeAttribute('aria-label')
      title.textContent = text
      return
    }
    order = []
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
    // The colors of the page change slowly, and the picture goes with them
    if (now < 2) dye(current)
    paint(current)
  }
  const stop = () => {
    cancelAnimationFrame(request)
    clearTimeout(ending)
    isRunning = false
    page.style.filter = page.style.transform = ''
    // The picture leaves with the memory that it took
    canvas.width = canvas.height = 1
  }
  const begin = async (omen: number) => {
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
    shuffles = visit = laughs = 0
    splats = []
    drops = []
    drips = []
    lap = 0
    first = Math.floor(random(0, people.length))
    open = omen === 4 ? 0 : 1
    awake = -9
    lean = 0
    const share = 1 / (DRAWN[omen] ?? 64)
    sheet.width = Math.round(width * share)
    sheet.height = Math.round(height * share)
    pen.setTransform(share, 0, 0, share, 0, 0)
    if (omen === 5 || omen === 7) Object.assign(sheet, PORTRAIT)
    if (omen === 1) {
      pen.fillStyle = 'rgb(255 255 255)'
      pen.fillRect(0, 0, width, height)
    }
    if (omen === 2) dissect()
    if (omen === 5) {
      open = threshold()
      visitor(0)
    }
    if (omen === 7) portray(PURSUER, 1)
    if (omen === 8) sketch()
    dye(omen)
    isRunning = true
    if (isStill) {
      // The colors of the page need a moment, even without motion
      await new Promise((done) => setTimeout(done, 60))
      if (current !== omen) return
      dye(omen)
      if (HUNG[omen]) await hang(HUNG[omen])
      if (omen === 3) await soak()
      if (current !== omen) return
      while (now < STILL_AT[omen - 1]) {
        now += 1 / 30
        live(omen, 1 / 30)
      }
      paint(omen)
      return
    }
    if (HUNG[omen]) void hang(HUNG[omen])
    if (omen === 3) void soak()
    last = performance.now()
    request = requestAnimationFrame(turn)
  }

  const feel = (x: number, y: number) => {
    if (!isRunning || current === null || current === VEIL || isStill) return
    const from = leaf.getBoundingClientRect()
    const at = { x: x - from.left, y: y - from.top }
    onTouch(at)
    touch = { ...at, at: performance.now() }
  }
  let isTouching = false
  // In the dark, a finger only wakes them up: it does not press the button that nobody sees
  let isBlind = false
  leaf.addEventListener('click', (e) => {
    if (!isBlind || e.detail === 0) return
    e.preventDefault()
    e.stopPropagation()
  }, { capture: true })
  leaf.addEventListener('pointerdown', (e) => {
    isBlind = current === 6 && open < 0.6
    isTouching = e.pointerType === 'touch'
    feel(e.clientX, e.clientY)
  })
  leaf.addEventListener('pointermove', (e) => {
    // A splash or a grin takes a new touch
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
    // The keyboard opens, or the bar of the browser leaves: what is not drawn for the size of the page goes on from where it was
    if (!DRAWN[current] && isRunning && !isStill) {
      width = leaf.clientWidth
      height = leaf.clientHeight
      return fit()
    }
    stop()
    begin(current)
  }).observe(leaf)

  /** The page comes back from where it was, and does not jump. */
  const settle = () => {
    const { transform, filter } = getComputedStyle(page)
    page.style.filter = page.style.transform = ''
    if (!isStill && (transform !== 'none' || filter !== 'none')) page.animate([{ transform, filter }, { transform: 'none', filter: 'none' }], { duration: SWAP_MS, easing: 'ease-out' })
  }

  return {
    show: (next) => {
      if (next === wanted) return
      wanted = next
      clearTimeout(swapping)
      if (next === null) {
        settle()
        const before = current
        current = null
        if (before === 1 || before === 8) dress(false)
        delete root.dataset.omen
        delete root.dataset.fading
        clearTimeout(ending)
        ending = window.setTimeout(stop, FADE_MS)
        return
      }
      const start = () => {
        const before = current
        settle()
        if (before === 1 || before === 8) dress(false)
        stop()
        delete root.dataset.fading
        current = next
        root.dataset.omen = String(next)
        if (next === 1 || next === 8) dress(true)
        begin(next)
        buzz(PULSES[next - 1])
      }
      if (current === null || isStill) return start()
      // One leaves before the other comes
      root.dataset.fading = ''
      swapping = window.setTimeout(start, SWAP_MS)
    }
  }
}
