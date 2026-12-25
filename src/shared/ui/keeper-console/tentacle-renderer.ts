import { Geometry, Mesh, Program, Renderer, Texture } from 'ogl'
import { SOFTWARE_GPU, gpuNameOf } from '../abyss/draw-quality'
import { NOISE_SIZE, createNoiseTile } from '../abyss/noise-tile'
import type { Palette } from '../abyss/scene'
import { SPINE_POINTS } from './tentacle'
import type { Tentacle } from './tentacle'

/** A seal that hides the arm: center, radius and how solid it already is. */
export type Hole = [x: number, y: number, radius: number, solid: number]

export interface TentacleLook {
  palette: Palette
  /** Center of the eclipse, whose light falls on the arm. */
  eclipse: { x: number; y: number }
  /** 0 to 1: the light around the eclipse. */
  corona: number
  pulse: number
  holes: Hole[]
}

export interface TentacleRenderer {
  canvas: HTMLCanvasElement
  resize: (width: number, height: number) => void
  draw: (tentacle: Tentacle, look: TentacleLook) => void
  destroy: () => void
}

/** The strip goes this many half widths to each side: outside of the arm there is its shadow. */
const REACH = 1.7

const vertexShader = `
attribute vec2 position;
attribute vec2 direction;
// Side, from -1 to 1 across the arm; half width; distance from the tip, in pixels and in suckers
attribute vec4 shape;
uniform vec2 uSize;
uniform vec2 uShift;
varying vec2 vPlace;
varying vec2 vDirection;
varying vec4 vShape;
void main() {
  vPlace = position + uShift;
  vDirection = direction;
  vShape = shape;
  gl_Position = vec4(vPlace.x / uSize.x * 2.0 - 1.0, 1.0 - vPlace.y / uSize.y * 2.0, 0, 1);
}
`

const fragmentShader = `
precision highp float;

uniform sampler2D uNoise;
uniform float uPixel;
uniform float uUnit;
uniform float uShadow;
uniform vec4 uHoles[2];
uniform vec2 uEclipse;
uniform float uCorona;
uniform float uPulse;
uniform vec3 uGlow;
uniform vec3 uRim;
uniform vec3 uLamp;
uniform vec2 uSpark;
uniform vec2 uWave;
uniform float uTime;

varying vec2 vPlace;
varying vec2 vDirection;
varying vec4 vShape;

// Folds across the arm and pores, from the noise. In radii of a seal
float relief(vec2 p, float girth) {
  float folds = texture2D(uNoise, vec2(p.x * 0.16, p.y * 0.03)).r;
  float pores = texture2D(uNoise, p * 0.34 + 0.3).g;
  float grain = texture2D(uNoise, p * 0.8 + 0.7).b;
  return folds * 0.035 * girth + pores * 0.012 + grain * 0.004;
}

// Height of a sucker by the distance to its middle, in its radii: a soft lip around a hollow
float cup(float d) {
  float lip = (d - 0.76) / 0.25;
  return exp(-lip * lip) - 0.75 * smoothstep(0.62, 0.1, d);
}

void main() {
  float side = vShape.x;
  float width = max(vShape.y, 0.5);
  float inside = (1.0 - abs(side)) * width;

  float hidden = 1.0;
  for (int i = 0; i < 2; i++) {
    float away = length(vPlace - uHoles[i].xy) - uHoles[i].z;
    hidden *= 1.0 - uHoles[i].w * (1.0 - smoothstep(-uPixel, uPixel, away));
  }

  if (uShadow > 0.5) {
    float soft = smoothstep(-0.65, 0.35, 1.0 - abs(side));
    gl_FragColor = vec4(0.0, 0.004, 0.006, 1.0) * soft * soft * 0.72 * hidden;
    return;
  }

  float cover = smoothstep(-uPixel * 0.5, uPixel * 0.7, inside) * hidden;
  if (cover <= 0.0) discard;

  vec2 along = normalize(vDirection);
  vec2 across = vec2(-along.y, along.x);
  float v = clamp(side, -0.999, 0.999);
  // Around the arm, and not across the picture: everything on it closes towards the edges
  float turn = asin(v);
  vec2 skin = vec2(vShape.z, turn * width) / uUnit;
  float girth = width / uUnit * 4.0;

  // It twists slowly along its length, so the suckers are seen now more, now less
  float belly = 0.8 + 0.22 * sin(vShape.z / uUnit * 0.75);
  float spacing = 1.02 * width;
  float cups = 0.0;
  float hollow = 0.0;
  float lips = 0.0;
  vec2 slope = vec2(0.0);
  for (int row = 0; row < 2; row++) {
    float middle = belly + (row == 0 ? -0.38 : 0.4);
    float place = vShape.w + (row == 0 ? 0.0 : 0.5);
    vec2 from = vec2(fract(place) - 0.5, (turn - middle) / 1.02) * spacing;
    // Each one opens and closes at its own time
    float radius = (0.4 + 0.055 * sin(uTime * 1.9 + floor(place) * 2.4 + float(row) * 1.7)) * width;
    float d = length(from) / radius;
    if (d > 1.7) continue;
    float height = cup(d);
    slope += from / (length(from) + 1e-3) * (cup(d + 0.06) - height) / 0.06;
    cups = max(cups, smoothstep(1.35, 0.85, d));
    lips = max(lips, exp(-pow((d - 0.76) / 0.25, 2.0)));
    hollow = max(hollow, smoothstep(0.62, 0.3, d));
  }
  // Too small to be seen, they would only be noise
  float seen = smoothstep(3.5, 7.0, width / uPixel);
  slope *= seen; cups *= seen; hollow *= seen; lips *= seen;

  float step = 0.02;
  float here = relief(skin, girth);
  vec2 bump = vec2(relief(skin + vec2(step, 0.0), girth) - here, relief(skin + vec2(0.0, step), girth) - here) / step;
  bump = bump * 1.0 * (1.0 - 0.8 * cups) + slope * 0.52;

  vec3 normal = vec3(across * sin(turn), cos(turn));
  vec3 around = vec3(across * cos(turn), -sin(turn));
  // The distance grows towards the start, against the direction of the arm
  normal = normalize(normal + vec3(along, 0.0) * bump.x - around * bump.y);
  float facing = max(normal.z, 0.0);

  // Dark on the back, blotched, and pale on the belly
  // Its color is never still: dark clouds run along it, as on an octopus
  float cloud = 0.2 * sin(vShape.z / uUnit * 1.7 + uTime * 1.5) + 0.1 * sin(vShape.z / uUnit * 3.9 - uTime * 0.9 + turn * 2.0);
  float blotch = smoothstep(0.36, 0.7, cloud + texture2D(uNoise, skin * vec2(0.05, 0.075) + 0.11).a * 0.65 + texture2D(uNoise, skin * 0.23).r * 0.35);
  float under = smoothstep(belly - 0.95, belly - 0.35, turn);
  vec3 tint = uGlow * 0.55 + vec3(0.2, 0.23, 0.22);
  vec3 color = mix(vec3(0.042, 0.06, 0.061), vec3(0.07, 0.095, 0.09), blotch) * (0.45 + tint);
  color = mix(color, vec3(0.13, 0.14, 0.125) * (0.4 + tint), under * 0.75);
  color = mix(color, vec3(0.3, 0.3, 0.25) * (0.45 + 0.8 * tint), lips * 0.85);
  color *= 1.0 - 0.88 * hollow;

  // The eclipse, above and behind it: a line of light along the upper edge, and little in front
  vec3 light = normalize(vec3((uEclipse - vPlace) / (uUnit * 4.0), 0.42));
  float reach = 1.0 / (1.0 + dot(uEclipse - vPlace, uEclipse - vPlace) / (uUnit * uUnit * 42.0));
  float power = uCorona * (0.85 + 0.6 * uPulse) * (0.45 + reach);
  float lit = max(dot(normal, light), 0.0);
  vec3 seenColor = color * (0.2 + 1.35 * lit * power * (0.5 + uGlow));
  float edge = pow(1.0 - facing, 1.9) * smoothstep(-0.05, 0.75, dot(normal.xy, light.xy));
  seenColor += (uGlow * 0.85 + uRim * 0.22) * edge * power * 1.7;
  float wet = pow(max(dot(normal, normalize(light + vec3(0.0, 0.0, 1.0))), 0.0), 42.0);
  seenColor += (uRim * 0.55 + uGlow * 0.45) * wet * power * (0.3 + 0.45 * blotch) * (1.0 - hollow);

  // The pointed seal lights what is close, through the skin too
  vec2 toLamp = uLamp.xy - vPlace;
  float near = exp(-dot(toLamp, toLamp) / (uUnit * uUnit * 5.2)) * uLamp.z;
  vec3 lamp = normalize(vec3(toLamp / uUnit, 0.45));
  float wrapped = max(0.0, dot(normal, lamp) * 0.75 + 0.25);
  vec3 aura = uGlow * 0.8 + uRim * 0.35;
  seenColor += near * aura * (color * 5.0 * wrapped + 0.5 * pow(1.0 - facing, 2.0) * max(dot(normal.xy, lamp.xy), 0.0)
    + 0.5 * pow(max(dot(normal, normalize(lamp + vec3(0.0, 0.0, 1.0))), 0.0), 30.0));
  // The others step back, and so does the arm away from the pointed one
  seenColor *= 1.0 - 0.36 * uLamp.z * (1.0 - min(1.0, near * 1.4));

  // Spots along the back that light up as the spark passes, and stay faint near the lamp
  vec2 cell = vec2(fract(vShape.w * 0.5) - 0.5, (turn + 0.42 + 0.16 * sin(floor(vShape.w * 0.5) * 2.4)) * 0.62);
  float spot = smoothstep(0.17, 0.03, length(cell)) * smoothstep(2.5, 5.0, width);
  float halo = exp(-dot(cell, cell) * 26.0) * seen;
  float gap = (vShape.z - uSpark.x) / (uUnit * 1.15);
  float spark = exp(-gap * gap) * uSpark.y;
  gap = (vShape.z - uWave.x) / (uUnit * 0.9);
  spark = max(spark, 0.55 * exp(-gap * gap) * uWave.y);
  float twinkle = 0.5 + 0.5 * sin(uTime * 2.3 + floor(vShape.w * 0.5) * 1.9);
  seenColor += aura * (spot * (0.05 + 0.22 * twinkle * twinkle + 0.3 * uPulse + 1.7 * spark + 0.75 * near) + halo * (0.5 * spark + 0.16 * near) + spark * 0.1);

  // Darker where it turns away below
  seenColor *= mix(1.0, 0.42, smoothstep(0.35, 1.0, dot(across, vec2(0.0, 1.0)) * v) * (1.0 - near));
  seenColor = 1.0 - exp(-seenColor * 1.7);
  gl_FragColor = vec4(seenColor * cover, cover);
}
`

const setRgb = (target: number[], source: readonly number[]) => {
  for (let i = 0; i < 3; i++) target[i] = source[i] / 255
}

/** Throws when WebGL is not available or refuses the shader. */
export function createTentacleRenderer(): TentacleRenderer {
  const renderer = new Renderer({ depth: false, alpha: true, premultipliedAlpha: true, antialias: false })
  const { gl } = renderer
  const canvas = gl.canvas as HTMLCanvasElement
  // Without a video card every pixel costs time in the change of screens: it is drawn smaller and enlarged
  const quality = SOFTWARE_GPU.test(gpuNameOf(gl)) ? 0.6 : 1
  const noise = new Texture(gl, {
    image: createNoiseTile(),
    width: NOISE_SIZE,
    height: NOISE_SIZE,
    wrapS: gl.REPEAT,
    wrapT: gl.REPEAT,
    generateMipmaps: true,
    minFilter: gl.LINEAR_MIPMAP_LINEAR,
    flipY: false
  })
  const position = new Float32Array(SPINE_POINTS * 4)
  const direction = new Float32Array(SPINE_POINTS * 4)
  const shape = new Float32Array(SPINE_POINTS * 8)
  const geometry = new Geometry(gl, {
    position: { size: 2, data: position, usage: gl.DYNAMIC_DRAW },
    direction: { size: 2, data: direction, usage: gl.DYNAMIC_DRAW },
    shape: { size: 4, data: shape, usage: gl.DYNAMIC_DRAW }
  })
  const uniforms = {
    uNoise: { value: noise },
    uSize: { value: [1, 1] },
    uShift: { value: [0, 0] },
    uPixel: { value: 1 },
    uUnit: { value: 1 },
    uShadow: { value: 0 },
    uHoles: { value: [[0, 0, 0, 0], [0, 0, 0, 0]] as number[][] },
    uEclipse: { value: [0, 0] },
    uCorona: { value: 0 },
    uPulse: { value: 0 },
    uGlow: { value: [0, 0, 0] },
    uRim: { value: [0, 0, 0] },
    uLamp: { value: [0, 0, 0] },
    uSpark: { value: [0, 0] },
    uWave: { value: [0, 0] },
    uTime: { value: 0 }
  }
  const program = new Program(gl, { vertex: vertexShader, fragment: fragmentShader, uniforms, transparent: true, depthTest: false, depthWrite: false, cullFace: false })
  program.setBlendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
  if (!gl.isContextLost() && !gl.getProgramParameter(program.program, gl.LINK_STATUS)) {
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    throw new Error('The shader of the tentacle did not link')
  }
  const mesh = new Mesh(gl, { geometry, program, mode: gl.TRIANGLE_STRIP, frustumCulled: false })

  return {
    canvas,
    resize(width, height) {
      const dpr = Math.min(window.devicePixelRatio, 2) * quality
      // A new size clears the canvas and takes new memory, and most calls bring the same one
      if (renderer.dpr === dpr && renderer.width === width && renderer.height === height) return
      renderer.dpr = dpr
      renderer.setSize(Math.max(1, width), Math.max(1, height))
      uniforms.uSize.value = [Math.max(1, width), Math.max(1, height)]
      uniforms.uPixel.value = 1 / renderer.dpr
    },
    draw({ spine, unit, lamp, spark, wave, phase }, { palette, eclipse, corona, pulse, holes }) {
      for (let i = 0; i < SPINE_POINTS; i++) {
        for (const end of [0, 1]) {
          const side = (end ? 1 : -1) * REACH
          const at = i * 2 + end
          position[at * 2] = spine.x[i] - spine.dy[i] * side * spine.w[i]
          position[at * 2 + 1] = spine.y[i] + spine.dx[i] * side * spine.w[i]
          direction[at * 2] = spine.dx[i]
          direction[at * 2 + 1] = spine.dy[i]
          shape.set([side, spine.w[i], spine.s[i], spine.beat[i]], at * 4)
        }
      }
      for (const attribute of Object.values(geometry.attributes)) attribute.needsUpdate = true
      uniforms.uUnit.value = unit
      uniforms.uHoles.value = holes
      uniforms.uEclipse.value = [eclipse.x, eclipse.y]
      uniforms.uCorona.value = corona * palette.light
      uniforms.uPulse.value = pulse
      setRgb(uniforms.uGlow.value, palette.glow)
      setRgb(uniforms.uRim.value, palette.rim)
      uniforms.uLamp.value = [lamp.x, lamp.y, lamp.power]
      uniforms.uSpark.value = [spark.s, spark.power]
      uniforms.uWave.value = [wave.s, wave.power]
      uniforms.uTime.value = phase
      uniforms.uShadow.value = 1
      uniforms.uShift.value = [0, unit * 0.09]
      renderer.autoClear = true
      renderer.render({ scene: mesh })
      uniforms.uShadow.value = 0
      uniforms.uShift.value = [0, 0]
      renderer.autoClear = false
      renderer.render({ scene: mesh })
    },
    destroy() {
      geometry.remove()
      program.remove()
      gl.deleteTexture(noise.texture)
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    }
  }
}

const css = (color: readonly number[], share: number, alpha = 1) => `rgb(${color.map((value) => Math.round(value * share)).join(' ')} / ${alpha})`

/** The same arm without WebGL: a few flat layers, each darker and further from the light. */
export function createSimpleTentacleRenderer(): TentacleRenderer {
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')!
  let size = { width: 1, height: 1 }

  return {
    canvas,
    resize(width, height) {
      const dpr = Math.min(window.devicePixelRatio, 2)
      if (size.width === width && size.height === height && canvas.width === Math.round(width * dpr)) return
      size = { width, height }
      canvas.width = Math.max(1, Math.round(width * dpr))
      canvas.height = Math.max(1, Math.round(height * dpr))
      canvas.style.width = `${width}px`
      canvas.style.height = `${height}px`
      context.setTransform(dpr, 0, 0, dpr, 0, 0)
    },
    draw({ spine, unit, lamp }, { palette, holes }) {
      context.clearRect(0, 0, size.width, size.height)
      /** The whole arm, `share` of its width, moved `down` half widths away from the light. */
      const layer = (share: number, down: number, fill: string | CanvasGradient) => {
        context.beginPath()
        for (const side of [-1, 1]) {
          for (let step = 0; step < SPINE_POINTS; step++) {
            const i = side < 0 ? step : SPINE_POINTS - 1 - step
            const reach = side * share * spine.w[i]
            context.lineTo(spine.x[i] - spine.dy[i] * reach, spine.y[i] + spine.dx[i] * reach + down * spine.w[i])
          }
        }
        context.fillStyle = fill
        context.fill()
      }
      layer(1.15, 0.3, 'rgb(0 2 3 / 0.5)')
      layer(1, 0, css(palette.glow, 0.62))
      for (const [share, down, dark] of [[0.92, 0.07, 0.3], [0.84, 0.13, 0.21], [0.7, 0.2, 0.15]]) layer(share, down, css(palette.glow, dark))
      if (lamp.power > 0.01) {
        const light = context.createRadialGradient(lamp.x, lamp.y, unit, lamp.x, lamp.y, unit * 3)
        light.addColorStop(0, css(palette.glow, 1, 0.5 * lamp.power))
        light.addColorStop(1, css(palette.glow, 1, 0))
        layer(0.98, 0, light)
      }
      // From the tip, where the count of the suckers starts
      let next = 0
      for (let i = SPINE_POINTS - 1; i >= 0; i--) {
        if (spine.beat[i] < next || spine.w[i] < 3) continue
        next = spine.beat[i] + 1
        const [x, y] = [spine.x[i] - spine.dy[i] * spine.w[i] * 0.55, spine.y[i] + spine.dx[i] * spine.w[i] * 0.55]
        const angle = Math.atan2(spine.dy[i], spine.dx[i])
        for (const [share, fill] of [[0.3, css(palette.rim, 0.55)], [0.18, css(palette.deep, 0.3)]] as const) {
          context.beginPath()
          context.ellipse(x, y, spine.w[i] * share, spine.w[i] * share * 0.72, angle, 0, Math.PI * 2)
          context.fillStyle = fill
          context.fill()
        }
      }
      context.globalCompositeOperation = 'destination-out'
      for (const [x, y, radius, solid] of holes) {
        context.beginPath()
        context.arc(x, y, radius, 0, Math.PI * 2)
        context.fillStyle = `rgb(0 0 0 / ${solid})`
        context.fill()
      }
      context.globalCompositeOperation = 'source-over'
    },
    destroy() {}
  }
}
