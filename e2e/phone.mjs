/**
 * Simulates the phone of a player: a second Chromium, in a process and with data of its own,
 * that only reaches the app through the link of the QR code. `kill` is a battery that dies.
 */
import { spawn, spawnSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { createDataDir, removeDir, waitFor } from './driver.mjs'

const electronPath = createRequire(import.meta.url)('electron')

/** Listens to what goes to the headphones, whatever the page builds, and keeps the buttons of the lock screen. */
const EARS = `(() => {
  const connect = AudioNode.prototype.connect
  AudioNode.prototype.connect = function (to, ...rest) {
    if (to instanceof AudioDestinationNode && !(this instanceof ConstantSourceNode)) {
      window.ear = new AnalyserNode(this.context, { fftSize: 32768 })
      connect.call(this, window.ear)
    }
    return connect.call(this, to, ...rest)
  }
  window.lockScreen = {}
  const { setActionHandler } = MediaSession.prototype
  MediaSession.prototype.setActionHandler = function (action, handler) {
    window.lockScreen[action] = handler
    return setActionHandler.call(this, action, handler)
  }
})()`

export async function openPhone(url) {
  const dir = createDataDir()
  const child = spawn(electronPath, [join(import.meta.dirname, 'phone-main.cjs'), `--user-data-dir=${dir}`, '--remote-debugging-port=0'], {
    stdio: ['ignore', 'pipe', 'pipe']
  })
  const exited = new Promise((resolve) => child.once('exit', resolve))
  const kill = async () => {
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f'])
    else child.kill('SIGKILL')
    await exited
    await removeDir(dir)
  }
  try {
    return { ...(await connect(child, url)), kill }
  } catch (error) {
    // Alive, it would keep the test run from ever ending
    await kill()
    throw error
  }
}

async function connect(child, url) {
  let output = ''
  const read = (chunk) => { output += chunk }
  child.stdout.on('data', read)
  child.stderr.on('data', read)
  const port = await waitFor(async () => /DevTools listening on ws:\/\/[^:]+:(\d+)/.exec(output)?.[1], 'the phone to start', 45_000)
  const target = await waitFor(async () =>
    (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(({ type, url }) => type === 'page' && url.startsWith('data:')), 'the page of the phone', 20_000)
  const socket = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true })
    socket.addEventListener('error', reject, { once: true })
  })
  const calls = new Map()
  /** Errors of the page, with what its Content Security Policy refused, and every address that it asked for. */
  const problems = []
  const requests = []
  let lastId = 0
  socket.addEventListener('message', ({ data }) => {
    const { id, method, params, result, error } = JSON.parse(data)
    if (id) {
      const { resolve, reject } = calls.get(id)
      calls.delete(id)
      if (error) reject(new Error(error.message))
      else resolve(result)
    } else if (method === 'Runtime.exceptionThrown') problems.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text)
    else if (method === 'Log.entryAdded' && params.entry.source === 'security') problems.push(params.entry.text)
    else if (method === 'Network.requestWillBeSent') requests.push(params.request.url)
  })
  socket.addEventListener('close', () => {
    for (const { reject } of calls.values()) reject(new Error('The phone is off'))
    calls.clear()
  })
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++lastId
    const timer = setTimeout(() => reject(new Error(`The phone did not answer ${method}`)), 15_000)
    calls.set(id, {
      resolve: (result) => { clearTimeout(timer); resolve(result) },
      reject: (error) => { clearTimeout(timer); reject(error) }
    })
    socket.send(JSON.stringify({ id, method, params }))
  })
  const evaluate = async (fn, ...args) => {
    const { result, exceptionDetails } = await send('Runtime.evaluate', {
      expression: `(${fn})(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true
    })
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text)
    return result.value
  }
  for (const domain of ['Runtime', 'Page', 'Log', 'Network']) await send(`${domain}.enable`)
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true })
  await send('Page.addScriptToEvaluateOnNewDocument', { source: EARS })
  await send('Page.navigate', { url })
  const state = () => evaluate(() => document.documentElement?.dataset.state)

  return {
    evaluate, problems, requests, state,
    waitForState: (wanted, timeout) => waitFor(async () => (await state()) === wanted, `the phone to be ${wanted}`, timeout),
    /** A real touch of the player: without one, no browser gives sound. One that falls before the first frame is lost, so it insists. */
    tapConnect: () => waitFor(async () => {
      const point = await evaluate(() => {
        const button = document.getElementById('connect')
        const { x, y, width, height } = button?.getBoundingClientRect() ?? {}
        return width > 0 ? { x: x + width / 2, y: y + height / 2 } : null
      })
      if (!point) return false
      for (const type of ['mousePressed', 'mouseReleased']) {
        await send('Input.dispatchMouseEvent', { type, ...point, button: 'left', clickCount: 1 })
      }
      return (await state()) !== 'idle'
    }, 'the touch on the phone'),
    /** The window hides, and the page is throttled like the one of a phone in a pocket. */
    setScreen: async (isOn) => {
      await evaluate((isOn) => console.log(isOn ? 'phone:screen-on' : 'phone:screen-off'), isOn)
      await waitFor(() => evaluate((isOn) => (document.visibilityState === 'visible') === isOn, isOn), 'the screen of the phone')
    },
    /** What a phone does to a page that it does not let go on. */
    setFrozen: (isFrozen) => send('Page.setWebLifecycleState', { state: isFrozen ? 'frozen' : 'active' }),
    isAudible: () => evaluate(() => window.isAudible === true),
    /** The loudest of the last 0.7 s. */
    peak: () => evaluate(() => {
      if (!window.ear) return 0
      const samples = new Float32Array(window.ear.fftSize)
      window.ear.getFloatTimeDomainData(samples)
      return samples.reduce((max, x) => Math.max(max, Math.abs(x)), 0)
    }),
    screenshot: async (path) => {
      const { data } = await send('Page.captureScreenshot', { format: 'png' })
      writeFileSync(path, Buffer.from(data, 'base64'))
    }
  }
}
