/**
 * Runs the E2E suites at the same time, each in its own process, with one Vite for all of them:
 *
 *   npm run e2e                           every suite
 *   npm run e2e -- cockpit voice          only these
 *   npm run e2e -- --jobs=6               how many at once (also E2E_JOBS)
 *   npm run e2e -- --serial               one at a time
 *   npm run e2e -- --fail-fast            stops at the first failure (also --bail)
 *   npm run e2e -- --retries=1            tries a failed suite again, and says so
 *   npm run e2e -- --list                 the suites, in the order they would run
 *
 * One suite alone still runs with `node --test e2e/<name>.e2e.mjs`.
 */
import { spawn, spawnSync } from 'node:child_process'
import { createWriteStream, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { freemem, tmpdir, totalmem } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { performance } from 'node:perf_hooks'
import { setTimeout as sleep } from 'node:timers/promises'
import { removeDir, startSharedVite } from './driver.mjs'
import { computeOptimalJobs, nextThatFits, orderByLength, parseArguments, selectSuites, weightOf } from './schedule.mjs'

const root = resolve(import.meta.dirname, '..')
const cache = join(root, '.cache')
const timingsFile = join(cache, 'e2e-timings.json')
const logs = resolve(process.env.E2E_LOGS || join(cache, 'e2e-logs'))
const isWindows = process.platform === 'win32'
/** For one test, as before. */
const TEST_TIMEOUT_MS = 600_000

const seconds = (ms) => `${(ms / 1000).toFixed(1)}s`
const gigabytes = (bytes) => `${(bytes / 1024 ** 3).toFixed(1)} GB`

function readTimings() {
  try {
    return JSON.parse(readFileSync(timingsFile, 'utf8'))
  } catch {
    return {} // the first run, or a file cut in the middle: the known times are enough
  }
}

let options, suites, timings
try {
  options = parseArguments(process.argv.slice(2), process.env)
  timings = readTimings()
  const all = readdirSync(import.meta.dirname).filter((file) => file.endsWith('.e2e.mjs')).map((file) => basename(file, '.e2e.mjs'))
  suites = orderByLength(selectSuites(all, options.filters), timings)
} catch (error) {
  console.error(error.message)
  process.exit(2)
}
if (options.isList) {
  console.log(suites.join('\n'))
  process.exit(0)
}

const jobs = options.jobs ?? computeOptimalJobs()
/** Everything that the suites write goes in here, and what they start has this path in its command. */
const temporary = mkdtempSync(join(tmpdir(), 'tenebrisona-e2e-run-'))
/** The processes that are running, by the name of the suite or of the step before them. */
const running = new Map()
let vite = null
let isStopping = false
/** The suites are over: only the summary is left. */
let isOver = false
/** With --fail-fast, after the first failure. */
let isGivingUp = false

/** Ends a process that this file started, and everything under it. */
function killTree({ pid, exitCode, signalCode }) {
  if (exitCode !== null || signalCode !== null) return
  if (isWindows) spawnSync('taskkill', ['/pid', String(pid), '/t', '/f'])
  else {
    try {
      process.kill(-pid, 'SIGKILL') // the whole group
    } catch {
      // It ended by itself in between
    }
  }
}

/**
 * Ends the processes that outlived their suite, as when Node itself fell, and returns how many.
 * They are found by the folder of this run in their command, so nobody else's app is touched.
 */
function killLeftovers() {
  const mark = basename(temporary)
  if (isWindows) {
    const script = `Get-CimInstance Win32_Process -Filter "Name='electron.exe'" | Where-Object { $_.CommandLine -like '*${mark}*' } | ForEach-Object { $_.ProcessId }`
    const { stdout } = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { encoding: 'utf8' })
    const pids = (stdout ?? '').split(/\s+/).filter(Boolean)
    for (const pid of pids) spawnSync('taskkill', ['/pid', pid, '/t', '/f'])
    return pids.length
  }
  if (!existsSync('/proc')) return 0
  let found = 0
  for (const pid of readdirSync('/proc').filter((name) => /^\d+$/.test(name) && Number(name) !== process.pid)) {
    try {
      if (!readFileSync(`/proc/${pid}/cmdline`, 'utf8').includes(mark)) continue
      process.kill(Number(pid), 'SIGKILL')
      found++
    } catch {
      // It ended by itself in between, or belongs to someone else
    }
  }
  return found
}

async function cleanUp() {
  for (const child of running.values()) killTree(child)
  const leftovers = killLeftovers()
  await vite?.close()
  await removeDir(temporary)
  return leftovers
}

/** Cancelled, or broken: nothing that was started stays. */
async function abort(reason, code) {
  if (isOver) {
    console.error(reason)
    process.exit(code)
  }
  if (isStopping) return
  isStopping = true
  console.error(`\n${reason}: ending what is running…`)
  // A page that does not let Vite close must not hold the exit
  setTimeout(() => process.exit(code), 20_000).unref()
  await cleanUp().catch((error) => console.error(error))
  process.exit(code)
}
process.on('SIGINT', () => void abort('Cancelled', 130))
process.on('SIGTERM', () => void abort('Terminated', 143))
process.on('SIGHUP', () => void abort('The terminal closed', 129))
process.on('uncaughtException', (error) => void abort(error.stack, 1))
process.on('unhandledRejection', (error) => void abort(error?.stack ?? String(error), 1))

/** A step before the suites. Its own process: a build changes NODE_ENV, and Vite would then serve the other React. */
function prepare(name, args) {
  return new Promise((done, fail) => {
    const child = spawn(process.execPath, args, { cwd: root, detached: !isWindows, stdio: ['ignore', 'pipe', 'pipe'] })
    running.set(name, child)
    let output = ''
    for (const stream of [child.stdout, child.stderr]) stream.setEncoding('utf8').on('data', (text) => { output += text })
    child.on('error', fail)
    child.on('close', (code) => {
      running.delete(name)
      if (code === 0 || isStopping) done()
      else fail(new Error(`${name} failed:\n${output}`))
    })
  })
}

/** One try of a suite, with its own folder for temporary files, its images and its log. */
function runSuite(name, port, attempt) {
  const folder = join(temporary, name)
  mkdirSync(folder, { recursive: true })
  const shots = process.env.E2E_SHOTS && join(resolve(process.env.E2E_SHOTS), name)
  if (shots) mkdirSync(shots, { recursive: true })
  const { FORCE_COLOR, NODE_TEST_CONTEXT, ...env } = process.env
  const log = join(logs, `${name}.log`)
  const file = createWriteStream(log, { flags: attempt > 0 ? 'a' : 'w' })
  const startedAt = performance.now()
  return new Promise((done) => {
    const child = spawn(
      process.execPath,
      ['--test', '--test-reporter=spec', `--test-timeout=${TEST_TIMEOUT_MS}`, join('e2e', `${name}.e2e.mjs`)],
      {
        cwd: root,
        // A group of its own, to end it whole. On Windows it would open a console, and taskkill has /t
        detached: !isWindows,
        env: {
          ...env, NO_COLOR: '1', TENEBRISONA_PORT: String(port), TENEBRISONA_SHARED_VITE: '1', TENEBRISONA_BUILT: '1',
          TEMP: folder, TMP: folder, TMPDIR: folder, ...(shots && { E2E_SHOTS: shots })
        },
        stdio: ['ignore', 'pipe', 'pipe']
      }
    )
    running.set(name, child)
    child.stdout.pipe(file, { end: false })
    child.stderr.pipe(file, { end: false })
    let isDone = false
    const finish = (code) => {
      if (isDone) return
      isDone = true
      running.delete(name)
      file.end(() => done({ name, isPassed: code === 0, ms: performance.now() - startedAt, log }))
    }
    child.once('error', (error) => {
      file.write(String(error.stack))
      finish(1)
    })
    // `close` waits for the pipes, which a lost Electron could hold open
    child.once('close', finish)
    child.once('exit', (code) => setTimeout(() => finish(code ?? 1), 3000))
  })
}

/** Runs the queue, and returns the last try of each suite. */
async function runAll(port) {
  const queue = [...suites]
  const workers = Array(jobs).fill(null)
  const results = []
  let left = jobs

  const runWithRetries = async (name, worker) => {
    for (let attempt = 0; ; attempt++) {
      const result = await runSuite(name, port, attempt)
      if (isStopping) return null
      if (isGivingUp && !result.isPassed) {
        console.log(`[STOP] ${name}.e2e.mjs [worker ${worker + 1}]`)
        return { ...result, isStopped: true }
      }
      const canRetry = !result.isPassed && attempt < options.retries
      const label = result.isPassed ? 'PASS' : canRetry ? 'RETRY' : 'FAIL'
      const again = attempt > 0 && result.isPassed ? `, only at try ${attempt + 1}` : ''
      console.log(`[${label}] ${name}.e2e.mjs (${seconds(result.ms)}${again}) [worker ${worker + 1}]  ${results.length + (canRetry ? 0 : 1)}/${suites.length}`)
      if (!canRetry) return { ...result, tries: attempt + 1 }
    }
  }

  await new Promise((done) => {
    const fill = () => {
      if (isStopping) return
      while (!isGivingUp) {
        const name = nextThatFits(queue, left, jobs)
        if (!name) break
        queue.splice(queue.indexOf(name), 1)
        const worker = workers.indexOf(null)
        workers[worker] = name
        left -= weightOf(name, jobs)
        console.log(`[RUN ] ${name}.e2e.mjs [worker ${worker + 1}]`)
        void runWithRetries(name, worker).then((result) => {
          if (!result) return
          results.push(result)
          workers[worker] = null
          left += weightOf(name, jobs)
          if (!result.isPassed && options.isFailFast && !isGivingUp) {
            isGivingUp = true
            for (const child of running.values()) killTree(child)
          }
          fill()
        })
      }
      // Not `running`: a suite leaves it before its result is known
      if (workers.every((name) => name === null)) done()
    }
    fill()
  })
  return { results: results.filter(({ isStopped }) => !isStopped), skipped: [...queue, ...results.filter(({ isStopped }) => isStopped)] }
}

/** The most memory in use above what there was before the suites, by everything in the computer. */
function watchMemory() {
  const before = freemem()
  let least = before
  const timer = setInterval(() => { least = Math.min(least, freemem()) }, 1000)
  return () => {
    clearInterval(timer)
    return { rise: before - least, peak: totalmem() - least }
  }
}

function report({ results, skipped }, wall, memory, leftovers) {
  const failed = results.filter(({ isPassed }) => !isPassed)
  for (const { name, log } of failed) {
    console.log(`\n${'='.repeat(20)} ${name}.e2e.mjs ${'='.repeat(20)}\n${readFileSync(log, 'utf8')}`)
  }
  const sum = results.reduce((total, { ms }) => total + ms, 0)
  const late = results.filter(({ isPassed, tries }) => isPassed && tries > 1).map(({ name }) => name)
  const rows = [
    ['Suites', `${results.length - failed.length} passed, ${failed.length} failed${skipped.length ? `, ${skipped.length} not finished` : ''}`],
    ['Wall clock', seconds(wall)],
    ['Sum of the suites', `${seconds(sum)} (${(sum / wall).toFixed(1)}x with ${jobs} ${jobs === 1 ? 'worker' : 'workers'})`],
    ['Memory', `up to ${gigabytes(memory.rise)} more, ${gigabytes(memory.peak)} in use of ${gigabytes(totalmem())}`],
    ['Slowest', results.toSorted((a, b) => b.ms - a.ms).slice(0, 5).map(({ name, ms }) => `${name} ${seconds(ms)}`).join(', ')],
    ...(late.length ? [['Only after a retry', late.join(', ')]] : []),
    ...(leftovers ? [['Processes left behind', `${leftovers}, ended now`]] : []),
    ...(failed.length ? [['Failed', failed.map(({ name }) => name).join(', ')]] : []),
    ['Logs', logs]
  ]
  const width = Math.max(...rows.map(([label]) => label.length))
  console.log(`\n${rows.map(([label, value]) => `${label.padEnd(width)}  ${value}`).join('\n')}`)
  return failed.length === 0 && skipped.length === 0
}

mkdirSync(logs, { recursive: true })
const startedAt = performance.now()
console.log(`${suites.length} ${suites.length === 1 ? 'suite' : 'suites'}, up to ${jobs} at a time. Preparing…`)
await Promise.all([
  prepare('The compilation of electron/', [join('node_modules', 'typescript', 'bin', 'tsc'), '--project', 'electron/tsconfig.build.json']),
  suites.includes('installed') && prepare('The build of the page', [join('node_modules', 'vite', 'bin', 'vite.js'), 'build', '--logLevel', 'error'])
])
vite = await startSharedVite(join(logs, 'vite.log'))
console.log(`Ready in ${seconds(performance.now() - startedAt)}, with Vite on port ${vite.port}`)

const stopWatching = watchMemory()
const outcome = await runAll(vite.port)
if (isStopping) await sleep(30_000) // `abort` ends the process
isOver = true
const memory = stopWatching()
const wall = performance.now() - startedAt
const leftovers = await cleanUp()

for (const { name, ms, isPassed } of outcome.results) if (isPassed) timings[name] = Math.round(ms / 100) / 10
try {
  mkdirSync(cache, { recursive: true })
  writeFileSync(timingsFile, `${JSON.stringify(timings, null, 2)}\n`)
} catch (error) {
  console.warn(`The times were not saved: ${error.message}`) // they only choose the order of the next run
}
const code = report(outcome, wall, memory, leftovers) ? 0 : 1
// On Linux a pipe is written later, and leaving now would cut the summary
process.stdout.write('', () => process.exit(code))
