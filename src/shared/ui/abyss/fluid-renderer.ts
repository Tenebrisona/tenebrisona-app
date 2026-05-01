import { Mesh, Program, Renderer, Triangle } from 'ogl'
import type { Rgb, SceneFrame } from './scene'
import { RIPPLE_COUNT } from './scene'

/** Draws one kind of background into its own canvas. */
export interface BackgroundRenderer {
  canvas: HTMLCanvasElement
  resize: (width: number, height: number) => void
  draw: (frame: SceneFrame) => void
}

/** Full HD takes about 9 ms on an Intel UHD 630; this keeps a 60 Hz frame with room to spare. */
const MAX_PIXELS = 1600 * 900
const MIN_SCALE = 0.5
/** Average frame time, in milliseconds, above which the fluid is drawn smaller. */
const SLOW_FRAME_MS = 22
const SAMPLE_FRAMES = 90

const vertexShader = `
attribute vec2 uv;
attribute vec2 position;
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position, 0, 1);
}
`

// The paint swirl comes from React Bits' "Balatro" background
const fragmentShader = `
precision highp float;

uniform float uFlow;
uniform vec2 uResolution;
uniform vec3 uDark;
uniform vec3 uLight;
uniform vec3 uMid;
uniform vec2 uParallax;
uniform vec4 uDrag;
uniform vec4 uRipples[${RIPPLE_COUNT}];
uniform float uInk;
uniform float uZoom;
uniform float uFocus;

varying vec2 vUv;

const float CONTRAST = 3.5;
const float LIGHTING = 0.4;
const float SPIN = 0.25;
const vec3 ABYSS = vec3(0.016, 0.035, 0.039);

void main() {
  vec2 screen = (vUv - 0.5) * uResolution / length(uResolution);
  vec2 uv = screen * mix(0.72, 1.0, uZoom) - uParallax;

  // The pointer pulls the oil behind it...
  vec2 toDrag = uv - uDrag.xy;
  uv -= uDrag.zw * exp(-dot(toDrag, toDrag) * 45.0);

  // ...and leaves slow rings that die out
  for (int i = 0; i < ${RIPPLE_COUNT}; i++) {
    vec4 ripple = uRipples[i];
    vec2 away = uv - ripple.xy;
    float r = length(away);
    float ring = (r - ripple.z * 0.11) * 9.0;
    float wave = sin(ring * 4.5) * exp(-ring * ring);
    float life = (1.0 - exp(-ripple.z * 4.0)) * exp(-ripple.z * 1.1);
    uv += away / (r + 0.001) * wave * life * ripple.w * 0.012;
  }

  float len = length(uv);
  float angle = atan(uv.y, uv.x) + 301.4 + uFlow * 0.006 - 20.0 * (SPIN * len + 1.0 - SPIN);
  uv = len * vec2(cos(angle), sin(angle)) * 30.0;

  float speed = uFlow * 3.0;
  vec2 uv2 = vec2(uv.x + uv.y);
  for (int i = 0; i < 5; i++) {
    uv2 += sin(max(uv.x, uv.y)) + uv;
    uv += 0.5 * vec2(cos(5.1123314 + 0.353 * uv2.y + speed * 0.131121), sin(uv2.x - 0.113 * speed));
    uv -= cos(uv.x + uv.y) - sin(uv.x * 0.711 - uv.y);
  }

  float contrastMod = 0.25 * CONTRAST + 0.5 * SPIN + 1.2;
  float paint = min(2.0, length(uv) * 0.035 * contrastMod);
  float c1 = max(0.0, 1.0 - contrastMod * abs(1.0 - paint));
  float c2 = max(0.0, 1.0 - contrastMod * paint);
  float c3 = 1.0 - min(1.0, c1 + c2);
  float light = (LIGHTING - 0.2) * max(c1 * 5.0 - 4.0, 0.0) + LIGHTING * max(c2 * 5.0 - 4.0, 0.0);

  float base = 0.3 / CONTRAST;
  vec3 color = base * uDark + (1.0 - base) * (uDark * c1 + uLight * c2 + uMid * c3) + light;
  color = mix(color, (color - 0.2) * 1.18 + 0.19, uFocus);

  // Ink spreading from the center: the paint itself shapes the edge
  float reach = uInk * 0.95;
  float edge = length(screen) + (paint - 0.5) * 0.09 + sin(uv.x * 0.35) * 0.02;
  float ink = (1.0 - smoothstep(reach - 0.3, reach, edge)) * smoothstep(0.0, 0.08, uInk);
  gl_FragColor = vec4(mix(ABYSS, color, ink), 1.0);
}
`

const setRgb = (target: number[], source: Rgb) => {
  for (let i = 0; i < 3; i++) target[i] = source[i] / 255
}

/** Throws when WebGL is not available or refuses the shader. */
export function createFluidRenderer(): BackgroundRenderer & { gpuName: string; destroy: () => void } {
  const renderer = new Renderer({ depth: false })
  const { gl } = renderer
  const canvas = gl.canvas as HTMLCanvasElement
  const info = gl.getExtension('WEBGL_debug_renderer_info')
  const gpuName = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER))

  const uniforms = {
    uFlow: { value: 0 },
    uResolution: { value: [1, 1] },
    uDark: { value: [0, 0, 0] },
    uLight: { value: [0, 0, 0] },
    uMid: { value: [0, 0, 0] },
    uParallax: { value: [0, 0] },
    uDrag: { value: [0, 0, 0, 0] },
    uRipples: { value: Array.from({ length: RIPPLE_COUNT }, () => [0, 0, 0, 0]) },
    uInk: { value: 0 },
    uZoom: { value: 0 },
    uFocus: { value: 0 }
  }
  const geometry = new Triangle(gl)
  const program = new Program(gl, { vertex: vertexShader, fragment: fragmentShader, uniforms })
  // ogl only warns about this, and the first drawing would break. A lost context has no answer, but may come back
  if (!gl.isContextLost() && !gl.getProgramParameter(program.program, gl.LINK_STATUS)) {
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    throw new Error('The background shader did not link')
  }
  const mesh = new Mesh(gl, { geometry, program })

  let size = { width: 1, height: 1 }
  let quality = 1
  let sample = { frames: 0, elapsed: 0, last: 0 }

  const applySize = () => {
    const { width, height } = size
    const fit = Math.sqrt(MAX_PIXELS / (width * height))
    renderer.dpr = Math.min(window.devicePixelRatio, 2, fit) * quality
    renderer.setSize(width, height)
    uniforms.uResolution.value = [width, height]
  }

  /** A slow GPU gets a smaller picture, which the paint hides well. */
  const adapt = () => {
    const now = performance.now()
    const interval = now - sample.last
    sample.last = now
    if (interval > 200) return // Paused or hidden, not slow
    sample.frames++
    sample.elapsed += interval
    if (sample.frames < SAMPLE_FRAMES) return
    if (sample.elapsed / sample.frames > SLOW_FRAME_MS && quality > MIN_SCALE) {
      quality = Math.max(MIN_SCALE, quality * 0.75)
      applySize()
    }
    sample = { frames: 0, elapsed: 0, last: now }
  }

  return {
    canvas,
    gpuName,
    resize(width, height) {
      size = { width: Math.max(1, width), height: Math.max(1, height) }
      applySize()
    },
    draw(frame) {
      if (frame.dt > 0) adapt()
      const { intro, palette, pointer, drag } = frame
      uniforms.uFlow.value = frame.flow
      setRgb(uniforms.uDark.value, palette.dark)
      setRgb(uniforms.uLight.value, palette.light)
      setRgb(uniforms.uMid.value, palette.mid)
      uniforms.uParallax.value = [pointer.x * 0.007, -pointer.y * 0.007]
      uniforms.uDrag.value = [drag.x, drag.y, drag.vx * 0.05, drag.vy * 0.05]
      frame.ripples.forEach((r, i) => {
        uniforms.uRipples.value[i] = [r.x, r.y, r.age, r.strength]
      })
      uniforms.uInk.value = intro.ink
      uniforms.uZoom.value = intro.zoom
      uniforms.uFocus.value = frame.focus
      renderer.render({ scene: mesh })
    },
    destroy() {
      geometry.remove()
      program.remove()
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    }
  }
}
