/**
 * Drives the real app over the DevTools protocol, with no extra dependency.
 * Each run uses its own data folder, never the user's, and the sound is muted.
 */
import { spawn, spawnSync } from 'node:child_process'
import { createWriteStream, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { createServer as createTcpServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'

const root = join(import.meta.dirname, '..')
const electronPath = createRequire(import.meta.url)('electron')
/** The page opens in 3 s on a free computer, but more than 20 s was measured with every core busy. */
const OPEN_TIMEOUT = 45_000
/** What the app does to close takes less than 1 s, even on a busy computer. */
const CLOSE_TIMEOUT = 8000
/** Then Chromium ends its processes: 0.5 s on a free computer, more than 40 s measured on a busy one. */
const EXIT_TIMEOUT = 60_000
/** The app and vite.config.ts read the same variable. `startVite` sets it when nobody chose a port. */
const baseUrl = () => `http://localhost:${process.env.TENEBRISONA_PORT}`

export const createDataDir = () => mkdtempSync(join(tmpdir(), 'tenebrisona-e2e-'))
/** Windows holds the files for a moment after the app closes. */
export async function removeDir(dir) {
  for (let i = 0; i < 25; i++) {
    try {
      return rmSync(dir, { recursive: true, force: true })
    } catch {
      await sleep(200)
    }
  }
  console.warn(`Could not remove ${dir}`)
}

/** The port, if nobody uses it. With 0, any that is free. Null if it is taken. */
function freePort(port = 0) {
  return new Promise((resolve) => {
    const server = createTcpServer()
    server.once('error', () => resolve(null))
    // By the same name that Vite and the app use: on Windows it is an IPv6 address
    server.listen(port, 'localhost', () => {
      const { port: found } = server.address()
      server.close(() => resolve(found))
    })
  })
}

/**
 * The Vite server is what lets a test import the app's own modules. Under the
 * parallel runner there is one for every suite, and it is not this file that closes it.
 */
export async function startVite() {
  if (process.env.TENEBRISONA_SHARED_VITE === '1') return { close: async () => {} }
  // Two runs at the same time must not fight for one port
  process.env.TENEBRISONA_PORT ??= String(await freePort())
  const { createServer } = await import('vite')
  const server = await createServer({ root, logLevel: 'error' })
  await server.listen()
  return server
}

/** One server for many suites, with every module of the app already compiled. What it says goes to a file. */
export async function startSharedVite(logFile) {
  const wanted = Number(process.env.TENEBRISONA_PORT ?? 0)
  const port = (await freePort(wanted)) ?? (await freePort())
  if (wanted && port !== wanted) console.warn(`Port ${wanted} is in use: using ${port}`)
  process.env.TENEBRISONA_PORT = String(port)
  const { createLogger, createServer } = await import('vite')
  const log = createWriteStream(logFile)
  const logger = createLogger('info', { allowClearScreen: false, console: { log: write, warn: write, error: write } })
  function write(...texts) {
    log.write(`${texts.join(' ')}\n`)
  }
  // A file saved during the run would reload the page of every suite
  const server = await createServer({ root, customLogger: logger, server: { watch: null } })
  await server.listen()

  // Without this, the first suites would all wait for the same compilation, and a dependency found late reloads the pages
  const { client } = server.environments
  const seen = new Set()
  const compile = async (url) => {
    if (seen.has(url)) return
    seen.add(url)
    await client.transformRequest(url)
    const module = await client.moduleGraph.getModuleByUrl(url)
    await Promise.all([...(module?.importedModules ?? [])].map((next) => compile(next.url)))
  }
  await compile('/src/main.tsx')
  await client.waitForRequestsIdle()

  return {
    port,
    close: async () => {
      await server.close()
      log.end()
    }
  }
}

/** Fails when the promise takes too long, even if it never settles, as with a frozen page. */
async function within(ms, message, promise) {
  let timer
  const late = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms)
  })
  try {
    return await Promise.race([promise, late])
  } finally {
    clearTimeout(timer)
  }
}

export async function waitFor(check, message, timeout = 10_000) {
  const deadline = Date.now() + timeout
  let last
  while (Date.now() < deadline) {
    try {
      // At least 1 s, or the last try would blame a page that is only a little slow
      const value = await within(Math.max(deadline - Date.now(), 1000), 'no answer', check())
      if (value) return value
    } catch (error) {
      last = error
    }
    await sleep(50)
  }
  throw new Error(`Timed out: ${message}`, { cause: last })
}

/**
 * `saveTo` is the folder where the save window of the system leaves its files, without opening.
 * `openFrom` is a JSON file with the list of paths that its open window will choose, one each time.
 * `preload` is one more script for the main process, loaded before the app.
 * `isInstalled` opens the built page as the installed app does. Without Vite, a test cannot import the modules of the app.
 */
export async function launchApp(dataDir, { saveTo, openFrom, preload, isInstalled, ...options } = {}) {
  const child = spawnApp(dataDir, { saveTo, openFrom, preload, isInstalled })
  try {
    return await within(90_000, 'The app did not open in 90 s', connect(child, { ...options, isInstalled }))
  } catch (error) {
    // Nobody else knows this process: alive, it would keep the test run from ever ending
    kill(child)
    throw error
  }
}

function spawnApp(dataDir, { saveTo, openFrom, preload, isInstalled }) {
  return spawn(
    electronPath,
    ['--require', join(import.meta.dirname, 'main-process.cjs'), ...(preload ? ['--require', preload] : []), root, `--user-data-dir=${dataDir}`, '--remote-debugging-port=0', '--mute-audio',
      '--autoplay-policy=no-user-gesture-required',
      // Another window over the app must not stop its frames; the app itself keeps its timers on time
      '--disable-backgrounding-occluded-windows', '--use-fake-device-for-media-stream',
      // Without a GPU, Chromium only draws WebGL in software when told to
      ...(process.platform === 'linux' ? ['--enable-unsafe-swiftshader'] : [])],
    {
      cwd: root,
      env: {
        ...process.env, NODE_ENV: isInstalled ? 'production' : 'development',
        // Without its settings, the app speaks the language of the computer, and the tests read Portuguese. Linux takes it from here
        ...(process.platform === 'linux' && { LANGUAGE: 'pt_BR', LC_ALL: 'pt_BR.UTF-8' }),
        // The music of the menu would be in what the tests measure. One that wants it gives a file
        TENEBRISONA_MENU_MUSIC: process.env.TENEBRISONA_MENU_MUSIC ?? 'none',
        TENEBRISONA_NATIVE_SOUNDS: process.env.TENEBRISONA_NATIVE_SOUNDS ?? 'none',
        // No test talks to the internet. The suite of the covers turns the search on, with answers of its own
        TENEBRISONA_COVER_SEARCH: process.env.TENEBRISONA_COVER_SEARCH ?? 'off',
        ...(saveTo && { TENEBRISONA_E2E_SAVE_TO: saveTo }), ...(openFrom && { TENEBRISONA_E2E_OPEN_FROM: openFrom })
      },
      stdio: ['ignore', 'pipe', 'pipe']
    }
  )
}

async function connect(child, { width = 1280, height = 720, isInstalled } = {}) {
  const output = []
  const exited = new Promise((resolve) => child.once('exit', resolve))
  const failsIfClosed = exited.then(() => {
    throw new Error(`The app closed before it opened:\n${output.join('')}`)
  })
  failsIfClosed.catch(() => {}) // after it opens, closing is normal
  const port = await Promise.race([failsIfClosed, new Promise((resolve) => {
    const read = (chunk) => {
      output.push(String(chunk))
      const match = /DevTools listening on ws:\/\/[^:]+:(\d+)/.exec(output.join(''))
      if (match) resolve(Number(match[1]))
    }
    child.stdout.on('data', read)
    child.stderr.on('data', read)
  })])

  const target = await Promise.race([failsIfClosed, waitFor(async () => {
    const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
    return targets.find(({ type, url }) => type === 'page' && url.startsWith(isInstalled ? 'file:' : baseUrl()))
  }, 'the window did not open', 20_000)])

  const socket = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true })
    socket.addEventListener('error', reject, { once: true })
  })
  const calls = new Map()
  /** Errors and warnings of the page. */
  const problems = []
  let lastId = 0
  /** Why the page can no longer answer. Chromium never replies to the calls of a page that crashed or closed. */
  let lost = null
  const lose = (reason) => {
    lost ??= reason
    for (const { method, reject } of calls.values()) reject(new Error(`${lost} during ${method}`))
    calls.clear()
  }
  const closed = new Promise((resolve) => socket.addEventListener('close', resolve, { once: true }))
  closed.then(() => lose('The connection to the app closed'))
  socket.addEventListener('message', ({ data }) => {
    const { id, method, params, result, error } = JSON.parse(data)
    if (id) {
      if (!calls.has(id)) return
      const { resolve, reject } = calls.get(id)
      calls.delete(id)
      if (error) reject(new Error(error.message))
      else resolve(result)
    } else if (method === 'Inspector.targetCrashed') {
      lose('The page crashed')
    } else if (method === 'Runtime.exceptionThrown') {
      problems.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text)
    } else if (method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(params.type)) {
      problems.push(params.args.map((arg) => arg.description ?? arg.value).join(' '))
    }
  })
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      if (lost) return reject(new Error(`${lost} before ${method}`))
      const id = ++lastId
      calls.set(id, { method, resolve, reject })
      socket.send(JSON.stringify({ id, method, params }))
    })

  /** Runs an async function in the page. Arguments and result travel as JSON. */
  const evaluate = async (fn, ...args) => {
    const { result, exceptionDetails } = await send('Runtime.evaluate', {
      expression: `(${fn})(...${JSON.stringify(args)})`,
      awaitPromise: true,
      returnByValue: true
    })
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text)
    return result.value
  }

  await send('Inspector.enable')
  await send('Runtime.enable')
  await send('Page.enable')
  // The page acts as focused under another window, of another suite or of whoever uses the computer
  await send('Emulation.setFocusEmulationEnabled', { enabled: true })
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
  await waitFor(() => evaluate(() => document.querySelector('.app-console') !== null), 'the interface did not load', OPEN_TIMEOUT)
    .catch((error) => {
      throw new Error([error.message, ...problems, ...output].join('\n'), { cause: error.cause })
    })
  // Any key hurries the opening, which is long and longer still without a GPU
  await evaluate(() => void window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift' })))

  /** Finds a visible control by its accessible name, inside an optional container. */
  const locate = (name, within = 'body') =>
    evaluate((name, within) => {
      // The last one is on top, when a window opens another
      const open = [...document.querySelectorAll('dialog[open]')].at(-1)
      const scope = open ?? document.querySelector(within)
      const label = (node) => (node.getAttribute('aria-label') ?? node.textContent).replace(/\s+/g, ' ').trim()
      const all = [...(scope?.querySelectorAll('button, a, [role=slider], input, select') ?? [])]
      const node = all.find((item) => label(item) === name) ?? all.find((item) => label(item).includes(name))
      // During the opening the console is inert, and a click on it is lost
      if (!node || node.disabled || node.closest('[inert]')) return null
      node.scrollIntoView({ block: 'center' })
      window.isClickOnTarget = false
      node.addEventListener('click', () => (window.isClickOnTarget = true), { once: true, capture: true })
      const { x, y, width, height } = node.getBoundingClientRect()
      return width > 0 ? { x: x + width / 2, y: y + height / 2 } : null
    }, name, within)

  const clickAt = async ({ x, y }) => {
    const event = { x, y, button: 'left', clickCount: 1 }
    await send('Input.dispatchMouseEvent', { ...event, type: 'mousePressed' })
    await send('Input.dispatchMouseEvent', { ...event, type: 'mouseReleased' })
  }

  /** Where a control is once it stops moving: a panel that is still opening takes its buttons along. */
  const locateStill = async (name, within) => {
    // The panel stays still for a moment before it slides in, so its opacity is what tells
    const hasArrived = await evaluate(() => {
      const frame = document.querySelector('.module-frame')
      return !frame || getComputedStyle(frame).opacity === '1'
    })
    if (!hasArrived) return null
    const before = await locate(name, within)
    await sleep(50)
    const after = await locate(name, within)
    return before && after && Math.hypot(before.x - after.x, before.y - after.y) < 1 ? after : null
  }

  /** Opens the page again without the opening, and waits until it can be used. */
  const reload = async () => {
    const before = await evaluate(() => {
      sessionStorage.setItem('intro-seen', '1')
      return performance.timeOrigin
    })
    await send('Page.reload')
    await waitFor(() => evaluate((before) =>
      performance.timeOrigin !== before && document.querySelector('.app-console:not([inert])') !== null, before),
    'the interface to load again', OPEN_TIMEOUT)
  }

  const app = {
    reload,
    evaluate, send, problems, output,
    waitForText: (text, timeout) =>
      waitFor(() => evaluate((text) => document.body.innerText.toLowerCase().includes(text.toLowerCase()), text), `text "${text}"`, timeout),
    clickAt,
    /** Content that loads late can move the control before the button is released: a click that misses is tried again. */
    click: (name, within) => waitFor(async () => {
      const point = await locateStill(name, within)
      if (!point) return false
      await clickAt(point)
      return evaluate(() => window.isClickOnTarget)
    }, `control "${name}"`),
    /** Chooses a sound in the window of the picker, by its whole title. */
    /** The option of a select, by a part of its text. */
    choose: (selector, option) => waitFor(() => evaluate((selector, option) => {
      const select = document.querySelector(selector)
      const chosen = [...(select?.options ?? [])].find(({ text }) => text.includes(option))
      if (!chosen) return false
      select.value = chosen.value
      select.dispatchEvent(new Event('change', { bubbles: true }))
      return true
    }, selector, option), `option "${option}"`),
    pickSound: (title) => waitFor(() => evaluate((title) => {
      const row = [...document.querySelectorAll('dialog[open] .sound-row-pick')].find((node) => node.querySelector('.sound-facts-title').textContent === title)
      row?.click()
      return Boolean(row)
    }, title), `sound "${title}" in the picker`),
    press: async (key, code = key, keyCode = 0) => {
      // Without its text, Enter does not click the focused button
      const text = key === 'Enter' ? '\r' : key.length === 1 ? key : undefined
      const event = { key, code, windowsVirtualKeyCode: keyCode, ...(text && { text }) }
      await send('Input.dispatchKeyEvent', { ...event, type: 'keyDown' })
      await send('Input.dispatchKeyEvent', { ...event, type: 'keyUp' })
    },
    /** Types over the current value of a field, found by selector. */
    fill: async (selector, value) => {
      await waitFor(() => evaluate((selector) => {
        const node = document.querySelector(selector)
        node?.focus()
        node?.select?.()
        return node !== null
      }, selector), `field ${selector}`)
      await send('Input.insertText', { text: String(value) })
    },
    /** Gives files to a file input, as its window does. */
    chooseFiles: async (selector, files) => {
      const { result } = await send('Runtime.evaluate', { expression: `document.querySelector(${JSON.stringify(selector)})` })
      if (!result.objectId) throw new Error(`No file input ${selector}`)
      await send('DOM.setFileInputFiles', { objectId: result.objectId, files })
    },
    screenshot: async (path) => {
      const { data } = await send('Page.captureScreenshot', { format: 'png' })
      writeFileSync(path, Buffer.from(data, 'base64'))
    },
    /** Closes the window the way a user does, so the app can save. Page.close would skip that. */
    closeWindow: async () => {
      if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid)])
      else child.kill('SIGTERM')
      await within(CLOSE_TIMEOUT, 'The window did not close', closed)
    },
    close: async () => {
      try {
        await app.closeWindow()
        const closedAt = Date.now()
        await within(EXIT_TIMEOUT, 'The window closed, but the app is still running', exited)
        const seconds = (Date.now() - closedAt) / 1000
        if (seconds > 5) console.warn(`The window closed, but the app took ${seconds.toFixed(1)} s more to end`)
      } catch (error) {
        kill(child)
        throw error
      }
    },
    kill: () => {
      socket.close()
      kill(child)
      return exited
    }
  }
  return app
}

/** Ends only the process that this file started, with its children. */
function kill(child) {
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f'])
  else child.kill('SIGKILL')
}

/** A 16-bit stereo WAV with a sine wave. */
export function writeTone(path, { seconds, frequency = 220, amplitude = 0.5, sampleRate = 48_000, gainAt = () => 1 }) {
  const frames = Math.round(seconds * sampleRate)
  const data = Buffer.alloc(44 + frames * 4)
  data.write('RIFF', 0)
  data.writeUInt32LE(36 + frames * 4, 4)
  data.write('WAVEfmt ', 8)
  data.writeUInt32LE(16, 16)
  data.writeUInt16LE(1, 20)
  data.writeUInt16LE(2, 22)
  data.writeUInt32LE(sampleRate, 24)
  data.writeUInt32LE(sampleRate * 4, 28)
  data.writeUInt16LE(4, 32)
  data.writeUInt16LE(16, 34)
  data.write('data', 36)
  data.writeUInt32LE(frames * 4, 40)
  const samples = new Int16Array(data.buffer, data.byteOffset + 44, frames * 2)
  for (let i = 0; i < frames; i++) {
    samples[i * 2] = samples[i * 2 + 1] = Math.sin((2 * Math.PI * frequency * i) / sampleRate) * amplitude * gainAt(i / sampleRate) * 32767
  }
  writeFileSync(path, data)
}

/** A tone heard only for 0.15 s from each of some moments of every period, so that a recording tells where the file is. */
export function writePulses(path, { pulses, period, ...tone }) {
  const EDGE = 0.005
  const gainAt = (time) => Math.max(0, ...pulses.map((pulse) => Math.min(1, ((time % period) - pulse) / EDGE, (pulse + 0.15 - (time % period)) / EDGE)))
  writeTone(path, { amplitude: 0.1, ...tone, gainAt })
}
