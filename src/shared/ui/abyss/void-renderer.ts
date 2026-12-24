import { Mesh, Program, Renderer, Texture, Triangle } from 'ogl'
import { NOISE_SIZE, createNoiseTile } from './noise-tile'
import { ECLIPSE, RIPPLE_COUNT } from './scene'
import type { Rgb, SceneFrame } from './scene'

/** Draws one kind of background into its own canvas. */
export interface BackgroundRenderer {
  canvas: HTMLCanvasElement
  resize: (width: number, height: number) => void
  draw: (frame: SceneFrame) => void
}

/** The clouds are soft, so a large window is drawn smaller and enlarged. The stars have their own canvas. */
const MAX_PIXELS = 1600 * 900

const vertexShader = `
attribute vec2 uv;
attribute vec2 position;
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position, 0, 1);
}
`

const fragmentShader = `
precision highp float;

uniform sampler2D uNoise;
uniform float uFlow;
uniform vec2 uResolution;
uniform float uPixel;
uniform vec3 uDeep;
uniform vec3 uHaze;
uniform vec3 uRim;
uniform vec3 uGlow;
uniform vec2 uParallax;
uniform vec4 uDrag;
uniform vec4 uRipples[${RIPPLE_COUNT}];
uniform vec2 uGaze;
uniform float uCloud;
uniform float uLid;
uniform float uIris;
uniform float uCorona;
uniform float uArms;
uniform float uShock;
uniform float uPulse;
uniform float uFocus;

varying vec2 vUv;

const float PI = 3.14159265;
const float R = ${ECLIPSE.radius};
const float ARMS = 9.0;

// Each octave turned a little, so that the grid of the noise does not show
float clouds(vec2 p) {
  vec4 a = texture2D(uNoise, p * 0.0625);
  vec4 b = texture2D(uNoise, mat2(0.8, 0.6, -0.6, 0.8) * p * 0.17 + 0.37);
  vec4 c = texture2D(uNoise, mat2(0.28, 0.96, -0.96, 0.28) * p * 0.43 + 0.71);
  return a.r * 0.52 + a.g * a.b * 0.3 + b.r * 0.2 + c.b * 0.1 - 0.05;
}

float hash(float n) {
  return fract(sin(n * 91.345) * 47453.545);
}

void main() {
  // In heights of the window, from the center of the eclipse
  vec2 p = vec2((vUv.x - 0.5) * uResolution.x / uResolution.y, vUv.y - 1.0 + ${ECLIPSE.top});

  // The pointer drags the space behind it...
  vec2 toDrag = p - uDrag.xy;
  p -= uDrag.zw * exp(-dot(toDrag, toDrag) * 14.0);

  // ...and leaves slow rings that die out
  for (int i = 0; i < ${RIPPLE_COUNT}; i++) {
    vec4 ripple = uRipples[i];
    vec2 away = p - ripple.xy;
    float d = length(away);
    float ring = (d - ripple.z * 0.2) * 5.0;
    float life = (1.0 - exp(-ripple.z * 4.0)) * exp(-ripple.z * 1.1);
    p += away / (d + 0.001) * sin(ring * 4.5) * exp(-ring * ring) * life * ripple.w * 0.018;
  }

  // The wave that leaves the eclipse as it forms
  float front = length(p) - R - uShock * 1.7;
  float shock = exp(-front * front * 900.0) * (1.0 - uShock) * step(0.001, uShock);
  p -= normalize(p + 1e-5) * shock * 0.05;

  float r = length(p);
  float angle = atan(p.y, p.x);
  vec2 dir = p / (r + 1e-5);
  float beyond = max(0.0, r - R);

  // Clouds between the stars, bent around the eclipse as the light of the stars is
  vec2 sky = dir * (r - R * R * 0.5 / (r + 0.12)) - uParallax;
  vec2 q = sky * 2.1 + vec2(uFlow * 0.011, -uFlow * 0.007);
  vec2 warp = vec2(clouds(q * 1.3 + uFlow * 0.012), clouds(q * 1.3 + 7.7 - uFlow * 0.009)) - 0.45;
  float mass = clouds(q + warp * 2.4);
  float veins = clouds(q * 1.7 - warp * 2.6 + 3.1);
  float hue = texture2D(uNoise, q * 0.045 + 0.21).a;
  float body = smoothstep(0.3, 0.78, mass);
  float lanes = smoothstep(0.24, 0.66, veins);
  vec3 far = mix(uDeep, mix(vec3(dot(uDeep, vec3(0.5))), uDeep.brg, 0.45), smoothstep(0.35, 0.7, hue));
  vec3 color = mix(far * 0.55, mix(uHaze, far * 1.9, smoothstep(0.4, 0.75, hue)), body * lanes) * (0.2 + 1.7 * body * (0.35 + 0.65 * lanes));
  color *= uCloud * (1.0 - 0.42 * smoothstep(0.35, 1.25, r));

  // Light that escapes around it: streamers, which turn and curl as they go out
  float swirl = angle + 0.9 * beyond + 0.35 * sin(beyond * 7.0 - uFlow * 0.22);
  vec2 ray = vec2(cos(swirl), sin(swirl));
  float streamers = texture2D(uNoise, ray * 0.15 + vec2(uFlow * 0.0021, beyond * 0.05)).r * 0.6
    + texture2D(uNoise, ray * 0.41 - vec2(beyond * 0.12, uFlow * 0.004)).g * 0.4;
  streamers = smoothstep(0.3, 0.85, streamers);
  float power = uCorona * (0.82 + 0.5 * uPulse + 0.18 * uFocus);
  float halo = exp(-beyond * 7.5) * (0.12 + 1.15 * streamers * streamers) + exp(-beyond * 24.0) * 0.55;
  color += uGlow * halo * power;
  float rim = exp(-beyond * 130.0) * (0.55 + 0.75 * streamers) + exp(-beyond * 38.0) * 0.25;
  color += uRim * rim * power;

  // What has the eclipse for a head: arms, seen only because they hide the light
  float shade = 0.0;
  vec3 edge = vec3(0.0);
  for (float i = 0.0; i < ARMS; i++) {
    if (uArms <= 0.0 || r < R - uPixel) break;
    float seed = hash(i + 3.0);
    float reach = (0.3 + 0.62 * hash(i + 17.0)) * uArms;
    float along = beyond / max(reach, 1e-3);
    if (along > 1.0) continue;
    float sway = 0.16 * sin(beyond * 8.0 - uFlow * (0.24 + 0.2 * seed) + seed * 40.0)
      + (seed - 0.5) * 2.4 * along * along * reach
      + 0.42 * along * along * sin(uFlow * 0.13 + seed * 17.0);
    float away = mod(angle - (i + 0.65 * seed) * 2.0 * PI / ARMS - sway + PI, 2.0 * PI) - PI;
    float side = away * r;
    float width = (0.036 + 0.022 * seed) * pow(1.0 - along, 0.75) + 0.0015;
    float inside = smoothstep(width + uPixel, width - uPixel, abs(side));
    float skin = 1.0 - abs(side) / width;
    // Wet edges, and a row of suckers on one side
    float wet = pow(1.0 - clamp(skin, 0.0, 1.0), 3.0);
    float row = side / width - 0.42;
    float cup = fract(pow(along, 0.8) * 15.0) - 0.5;
    float suckers = smoothstep(0.34, 0.2, length(vec2(row * 1.1, cup))) - smoothstep(0.2, 0.08, length(vec2(row * 1.1, cup)));
    vec3 lit = (uGlow * (wet * 0.4 + suckers * 0.16) + uRim * wet * 0.1) * exp(-beyond * 3.6) * power;
    edge = mix(edge, lit, inside);
    shade = max(shade, inside);
  }
  color = mix(color, edge + uDeep * 0.025, shade);

  // The body of the eclipse, and the eye in it
  float disc = smoothstep(R + uPixel, R - uPixel, r) * max(uCorona, uCloud);
  vec2 look = p - uGaze * R * 0.24 * (1.0 - r / R);
  float eyeR = length(look) / R;
  vec2 fibre = look / (length(look) + 1e-5);
  float fibres = texture2D(uNoise, fibre * 0.33 + eyeR * 0.05).b * 0.6 + texture2D(uNoise, fibre * 0.9 - eyeR * 0.09).r * 0.4;
  float iris = smoothstep(0.99, 0.72, eyeR) * (0.22 + 1.1 * smoothstep(0.28, 0.75, fibres)) * (0.45 + 0.55 * smoothstep(0.1, 0.5, eyeR));
  // A slit, which opens until it takes the whole eye
  float slit = mix(1.0, 0.13, smoothstep(0.0, 0.85, uIris));
  float opening = length(vec2(look.x / slit, look.y * 0.94)) / R;
  float around = smoothstep(0.76, 0.98, opening);
  vec3 eye = mix(uRim * 0.95, uGlow * 0.8, smoothstep(0.18, 0.75, eyeR)) * iris * around;
  eye += uRim * 0.55 * exp(-abs(opening - 0.86) * 13.0) * around;
  float lidY = sqrt(max(0.0, R * R - p.x * p.x)) * uLid;
  float open = smoothstep(lidY + 0.004, lidY - 0.004, abs(p.y)) * step(0.001, uLid);
  float seam = exp(-abs(abs(p.y) - lidY) * 210.0) * smoothstep(R, R * 0.3, abs(p.x)) * (1.0 - uLid * uLid);
  vec3 inner = eye * uIris * open + uRim * seam * uIris * 1.3;
  inner += uGlow * 0.05 * smoothstep(0.8, 1.0, r / R) * uCorona;
  color = mix(color, inner, disc);
  // Its light on the clouds, while there is no other
  color += uGlow * uIris * exp(-beyond * 9.0) * (1.0 - disc) * 0.22 * uLid * (1.0 - uCorona);
  color += (uRim * 0.35 + uGlow * 0.5) * shock;

  color = 1.0 - exp(-color * 1.5);
  // Breaks the bands of the dark gradients
  color += (hash(dot(gl_FragCoord.xy, vec2(0.0131, 0.0717))) - 0.5) / 160.0;
  gl_FragColor = vec4(color + vec3(0.006, 0.012, 0.016), 1.0);
}
`

const setRgb = (target: number[], source: Rgb) => {
  for (let i = 0; i < 3; i++) target[i] = source[i] / 255
}

/** Throws when WebGL is not available or refuses the shader. `watchFrames` comes from `createDrawQuality`. */
export function createVoidRenderer(watchFrames: (now: number) => number): BackgroundRenderer & { gpuName: string; destroy: () => void } {
  const renderer = new Renderer({ depth: false })
  const { gl } = renderer
  const canvas = gl.canvas as HTMLCanvasElement
  const info = gl.getExtension('WEBGL_debug_renderer_info')
  const gpuName = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER))

  const noise = new Texture(gl, {
    image: createNoiseTile(),
    width: NOISE_SIZE,
    height: NOISE_SIZE,
    wrapS: gl.REPEAT,
    wrapT: gl.REPEAT,
    generateMipmaps: false,
    minFilter: gl.LINEAR,
    flipY: false
  })

  const uniforms = {
    uNoise: { value: noise },
    uFlow: { value: 0 },
    uResolution: { value: [1, 1] },
    uPixel: { value: 0 },
    uDeep: { value: [0, 0, 0] },
    uHaze: { value: [0, 0, 0] },
    uRim: { value: [0, 0, 0] },
    uGlow: { value: [0, 0, 0] },
    uParallax: { value: [0, 0] },
    uDrag: { value: [0, 0, 0, 0] },
    uRipples: { value: Array.from({ length: RIPPLE_COUNT }, () => [0, 0, 0, 0]) },
    uGaze: { value: [0, 0] },
    uCloud: { value: 0 },
    uLid: { value: 0 },
    uIris: { value: 0 },
    uCorona: { value: 0 },
    uArms: { value: 0 },
    uShock: { value: 0 },
    uPulse: { value: 0 },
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
  let quality = watchFrames(performance.now())

  const applySize = () => {
    const { width, height } = size
    const fit = Math.sqrt(MAX_PIXELS / (width * height))
    renderer.dpr = Math.min(window.devicePixelRatio, 2, fit) * quality
    renderer.setSize(width, height)
    uniforms.uResolution.value = [width, height]
    // Of the picture, and not of the window: smaller, it needs softer edges
    uniforms.uPixel.value = 1.2 / gl.drawingBufferHeight
  }

  /** A slow GPU gets a smaller picture, which the clouds hide well. */
  const adapt = () => {
    const next = watchFrames(performance.now())
    if (next === quality) return
    quality = next
    applySize()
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
      setRgb(uniforms.uDeep.value, palette.deep)
      setRgb(uniforms.uHaze.value, palette.haze)
      setRgb(uniforms.uRim.value, palette.rim)
      setRgb(uniforms.uGlow.value, palette.glow)
      uniforms.uParallax.value = [pointer.x * 0.012, -pointer.y * 0.012]
      uniforms.uDrag.value = [drag.x, drag.y, drag.vx * 0.05, drag.vy * 0.05]
      frame.ripples.forEach((r, i) => {
        uniforms.uRipples.value[i] = [r.x, r.y, r.age, r.strength]
      })
      uniforms.uGaze.value = [frame.gaze.x, -frame.gaze.y]
      uniforms.uCloud.value = intro.haze
      uniforms.uLid.value = intro.lid
      uniforms.uIris.value = frame.iris
      uniforms.uCorona.value = intro.corona * palette.light
      uniforms.uArms.value = intro.arms
      uniforms.uShock.value = intro.shock
      uniforms.uPulse.value = frame.pulse
      uniforms.uFocus.value = frame.focus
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
