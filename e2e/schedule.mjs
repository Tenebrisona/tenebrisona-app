/** What the parallel runner decides, without starting anything: how many suites at once, and in which order. */
import { availableParallelism, freemem, totalmem } from 'node:os'

const GB = 1024 ** 3
/** One suite: Electron with its renderer, GPU and audio processes, plus Node. Measured near 0.5 GB, with room to spare. */
const GB_PER_SUITE = 0.75
/** For the system, Vite and whatever else is open. */
const GB_RESERVED = 2
const MOST_JOBS = 10

/**
 * Seconds of each suite on a free i5-9300H, for the first run on a computer.
 * After that, the measured times take their place.
 */
export const KNOWN_SECONDS = {
  horror: 320, 'long-loops': 330, loops: 150, 'native-sounds': 115, 'voice-studio': 115, psychological: 80, ducking: 70, session: 50, voice: 46, relink: 45,
  undo: 44, whispers: 45, waveform: 43, scenes: 43, navigation: 36, cockpit: 26, chase: 22, 'foundry-module': 12, 'single-instance': 24, flow: 23, shortcuts: 20, vtt: 20,
  upgrade: 20, 'music-transitions': 70, analysis: 16, database: 14, 'undo-ctrl-z': 12, installed: 11, limiter: 11, files: 10, submix: 23, 'global-shortcuts': 19, discord: 28, backup: 40
}
/** A suite that is not known yet goes early: at the end, a long one would run alone. */
const UNKNOWN_SECONDS = 60

/**
 * Places that a suite takes. The first two count frames, or already use every core by themselves. The others
 * measure joints of a few samples as they are heard, or the longest frame, and a processor full of other suites
 * leaves real gaps in them.
 */
const WEIGHTS = { navigation: 2, analysis: 2, 'long-loops': MOST_JOBS, loops: MOST_JOBS, 'sound-shaping': MOST_JOBS, relink: MOST_JOBS,
  'music-transitions': MOST_JOBS
}

/**
 * Suites at the same time. Memory is rarely the limit: the sound is made in real time, and a
 * thread of audio that waits for a core has gaps. So one for each two threads of the processor.
 */
export function computeOptimalJobs({
  threads = availableParallelism(), total = totalmem(), free = freemem(), isSoftwareGl = process.env.LIBGL_ALWAYS_SOFTWARE === '1'
} = {}) {
  if (threads <= 2) return 1
  // Free memory leaves out what the system gives back when asked, so half of the total also counts as available
  const available = Math.max(free, total / 2) / GB
  const byMemory = Math.floor((available - GB_RESERVED) / GB_PER_SUITE)
  // Without a GPU, the processor also draws, and /dev/shm of a container is small
  const byProcessor = isSoftwareGl ? 2 : Math.min(MOST_JOBS, Math.floor(threads / 2))
  return Math.max(1, Math.min(byMemory, byProcessor))
}

/** The longest first, so that no worker is left alone with a long suite at the end. */
export function orderByLength(names, measured = {}) {
  const seconds = (name) => measured[name] ?? KNOWN_SECONDS[name] ?? UNKNOWN_SECONDS
  return [...names].sort((a, b) => seconds(b) - seconds(a) || a.localeCompare(b))
}

export const weightOf = (name, jobs) => Math.min(WEIGHTS[name] ?? 1, jobs)

/** The next suite that fits in the places left, or undefined. */
export const nextThatFits = (queue, placesLeft, jobs) => queue.find((name) => weightOf(name, jobs) <= placesLeft)

const count = (flag, value, least) => {
  const number = Number(value)
  if (!Number.isInteger(number) || number < least || value === '') throw new Error(`${flag} must be a whole number from ${least}`)
  return number
}

/** `env` also has the flags that npm keeps for itself, as it does when PowerShell drops the `--`. */
export function parseArguments(args, env = {}) {
  const options = { filters: [], jobs: null, retries: 0, isFailFast: false, isList: false }
  if (env.E2E_JOBS) options.jobs = count('E2E_JOBS', env.E2E_JOBS, 1)
  if (env.npm_config_jobs) options.jobs = count('--jobs', env.npm_config_jobs, 1)
  if (env.npm_config_retries) options.retries = count('--retries', env.npm_config_retries, 0)
  if (env.npm_config_serial) options.jobs = 1
  if (env.npm_config_fail_fast || env.npm_config_bail) options.isFailFast = true

  for (let i = 0; i < args.length; i++) {
    const [flag, inline] = args[i].split(/=(.*)/s)
    const value = () => inline ?? args[++i] ?? ''
    if (flag === '--jobs' || flag === '-j') options.jobs = count('--jobs', value(), 1)
    else if (flag === '--retries') options.retries = count('--retries', value(), 0)
    else if (flag === '--serial') options.jobs = 1
    else if (flag === '--fail-fast' || flag === '--bail') options.isFailFast = true
    else if (flag === '--list') options.isList = true
    else if (flag.startsWith('-')) throw new Error(`Unknown option ${flag}`)
    else options.filters.push(args[i])
  }
  return options
}

/** An exact name wins: "undo" is one suite, and not also "undo-ctrl-z". Otherwise, every name with the text. */
export function selectSuites(names, filters) {
  if (filters.length === 0) return names
  const chosen = new Set()
  for (const filter of filters) {
    const text = filter.split(/[\\/]/).at(-1).replace(/\.e2e\.mjs$/, '').toLowerCase()
    const found = names.includes(text) ? [text] : names.filter((name) => name.includes(text))
    if (found.length === 0) throw new Error(`No suite matches "${filter}". There are: ${names.join(', ')}`)
    found.forEach((name) => chosen.add(name))
  }
  return names.filter((name) => chosen.has(name))
}
