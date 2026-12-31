/**
 * Captures every screen and state of the real app, with sample data:
 *
 *   npm run transpile:electron
 *   node e2e/screens.mjs <output folder> [only the steps with one of these texts, between commas]
 *
 * The images are `<view>-<state>-<width>.png`, and report.json lists what is
 * wider than its box, truncated or too small to click in each of them. Controls
 * are found by their accessible name, never by class. A step that fails goes to
 * the report, and the next one starts from a clean page.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import Database from 'better-sqlite3'
import { createDataDir, launchApp, removeDir, startVite, waitFor, writeTone } from './driver.mjs'
import { giveCovers } from './sample-covers.mjs'

const [outArgument, texts = ''] = process.argv.slice(2)
const isWanted = (name) => texts.split(',').some((text) => name.includes(text))
if (!outArgument) {
  console.error('Usage: node e2e/screens.mjs <output folder> [texts of the steps, between commas]')
  process.exit(1)
}
const out = resolve(outArgument)
const SMALL = [800, 600]
const MEDIUM = [1280, 720]
const WIDE = [1920, 1080]
/** Every wait has its own limit, so only an app that stopped answering takes this long. */
const STEP_TIMEOUT = 90_000

// ---------------------------------------------------------------- sample data

/** [title, type, change]. The first ones are the library; the others only fill the "full" state. */
const SOUNDS = [
  ['Violoncelo no casarão', 'music', { bpm: 72, key: 'Am', volume: 0.8 }],
  ['Valsa para um defunto, pela Orquestra do Hotel Gilman House (gravação de 1923)', 'music', { bpm: 92.5, key: 'Em', volume: 0.6 }],
  ['Cântico dos Profundos', 'music', { bpm: 60, key: 'Ebm', start_ms: 4000, end_ms: 96_500 }],
  ['Chuva sobre o telhado', 'ambience', { volume: 0.7 }],
  ['Vento no sótão', 'ambience', { bpm: 48, key: 'Dm' }],
  ['Porto de Innsmouth ao amanhecer, com sinos de boia e gaivotas ao longe', 'ambience', { key: 'Bbm', volume: 0.45 }],
  ['Porta rangendo', 'sfx', { tags: ['Casa'] }],
  ['Tiro de revólver', 'sfx', { tags: ['Combate', 'Armas'] }],
  ['Grito ao longe', 'sfx', { tags: ['Horror'] }],
  ['Trovão', 'sfx', { tags: ['Clima'], volume: 0.9 }],
  ['Passos na escada de madeira', 'sfx', { tags: ['Casa'], start_ms: 300, end_ms: 2200 }],
  ['Relógio de pêndulo do corredor batendo a meia-noite', 'sfx', { tags: ['Casa', 'Horror', 'Mansão Corbitt'] }],
  ['Sussurros em língua desconhecida', 'voice', { tags: ['Horror', 'Culto'] }],
  ['Telefonista de Arkham', 'voice', {}]
]
/** By the position of the sound. The ones left out show how a button looks without an image. */
const COVERS = [[0, 'amber'], [1, 'house'], [2, 'sea'], [3, 'storm'], [5, 'fog'], [6, 'house'], [7, 'white'], [8, 'blood'], [10, 'amber'], [11, 'stripes'], [12, 'sea']]
const EXTRA_SOUNDS = [
  ['Piano desafinado', 'music'], ['Marcha fúnebre', 'music'], ['Jazz no speakeasy', 'music'],
  ['Floresta à noite', 'ambience'], ['Trem para Arkham', 'ambience'], ['Biblioteca Orne', 'ambience'],
  ['Vidro quebrando', 'sfx'], ['Correntes', 'sfx'], ['Latido', 'sfx'], ['Sino da igreja', 'sfx'], ['Motor de Ford T', 'sfx'],
  ['Risada abafada', 'sfx'], ['Batida na madeira', 'sfx'], ['Asas enormes sobre o telhado', 'sfx'], ['Gongo', 'sfx'],
  ['Máquina de escrever', 'sfx'], ['Galho partindo', 'sfx'], ['Água pingando', 'sfx'], ['Fósforo aceso', 'sfx'], ['Algo rastejando', 'sfx']
].map(([title, type]) => [title, type, type === 'sfx' ? { tags: ['Cenário'] } : {}])

const temporary = { type: 'temporary', hours: 6 }
const indefinite = { type: 'indefinite' }
const person = (character_name, player_name, sanity, { mythos = 0, dayStart = sanity, phase = { name: 'sane' }, isDead = false } = {}) => ({
  character_name, player_name,
  status: isDead ? 'dead' : phase.insanity || phase.name === 'permanent' ? 'insane' : 'alive',
  mind: { sanity, mythos, dayStart, dayLoss: dayStart - sanity, phase }
})

const PLAYLISTS = [['Viagem a Innsmouth', 'loop', [2, 0, 1, 3]], ['Noite de tempestade na velha casa da família Corbitt', 'oneshot', [1, 4]]]
/** The waits are long, so the scene is still running in every size. */
const SCENE_STEPS = [
  { delay_ms: 0, kind: 'effect', asset: 6 },
  { delay_ms: 90_000, kind: 'level', level: 2 },
  { delay_ms: 2500, kind: 'effect', asset: 11 },
  { delay_ms: 4000, kind: 'vacuum_on' }
]
/** A continuous scene: layers, a track and stings, by the position of their sounds. */
const CONTINUOUS = ['Porto de Innsmouth ao amanhecer', { music: 0, layers: [[3, 0.6], [4, 0.4], [5, 0.8]], stings: [[9, 0.7], [10, 1]], pace: [45, 90] }]
/** One that follows the Mythos Meter: the third number of each sound is the levels where it is heard. */
const LAYERED = ['O chamado sob o recife', { stems: [[0, 0.8, 1], [1, 0.7, 6], [2, 1, 4]], layers: [[3, 0.6], [5, 0.8, 6]], stings: [[9, 0.7, 6], [10, 1, 1]], pace: [20, 45] }]
const SCENES = [['A porta do porão', SCENE_STEPS], ['O ritual começa quando a última vela se apaga no altar', SCENE_STEPS.slice(0, 3)]]

const MASKS = 'As Máscaras de Nyarlathotep'
const LONG = 'A Sombra sobre Innsmouth: o que o mar devolveu à família Marsh depois do inverno de 1927'
const EMPTY = 'O Rei de Amarelo'
const INVESTIGATIONS = [
  {
    title: MASKS, type: 'campaign', created_at: '2026-09-05 22:30:00',
    notes: 'Nova York, janeiro de 1925. Jackson Elias foi encontrado morto no Hotel Chelsea.',
    people: [
      person('Harvey Walters', 'Ana', 58, { dayStart: 64, phase: { name: 'int_check' } }),
      person('Joana Prado de Albuquerque e Vasconcelos', 'Beatriz Nogueira', 41, { dayStart: 48, mythos: 5, phase: { name: 'bout', insanity: temporary, bout: { kind: 'psychosomatic_disability', rounds: 7 } } }),
      person('Dr. Henry Armitage', 'Caio', 33, { dayStart: 46, mythos: 18, phase: { name: 'latent', insanity: indefinite } }),
      person('Padre Inácio', 'Davi', 52, { isDead: true }),
      person('Lavínia Whateley', 'Elisa', 0, { dayStart: 9, mythos: 31, phase: { name: 'permanent' } })
    ],
    playlists: PLAYLISTS, scenes: SCENES, continuous: [CONTINUOUS, LAYERED]
  },
  {
    title: LONG, type: 'campaign', created_at: '2026-10-11 18:05:00',
    notes: 'O ônibus sai às 10h. Ninguém em Newburyport gosta de falar do lugar, e o motorista não responde perguntas sobre o recife, a refinaria ou a Ordem Esotérica de Dagon.',
    people: [person('Robert Olmstead', 'Ana', 44, { dayStart: 50 }), person('Zadok Allen', 'Caio', 12, { mythos: 22 })]
  },
  {
    title: 'A Casa Corbitt', type: 'oneshot', created_at: '2026-10-31 23:00:00', notes: 'Halloween na casa da Bia.',
    people: [person('Tomás Leal', 'Davi', 71), person('Irene Castro', 'Elisa', 65), person('Walter Souza', 'Caio', 58)]
  },
  { title: EMPTY, type: 'oneshot', created_at: '2026-11-02 14:20:00', notes: '' },
  {
    title: 'Horror no Expresso do Oriente', type: 'campaign', created_at: '2026-11-20 21:45:00', notes: 'Londres, 1923. Próxima parada: Paris.',
    people: [person('Prof. Julius Smith', 'Ana', 77), person('Beddows', 'Davi', 18, { dayStart: 20 })]
  },
  { title: 'Festa na Ilha Norte', type: 'oneshot', created_at: '2026-08-14 20:00:00', notes: 'Encerrada: ninguém voltou da ilha.', archived: true, people: [person('Lúcia Reis', 'Beatriz', 0, { phase: { name: 'permanent' } })] },
  { title: 'A Cor que Caiu do Espaço', type: 'oneshot', created_at: '2026-07-03 20:00:00', notes: '', archived: true }
]

const CALM = 'O Horror em Dunwich'
const BROKEN = 'Nas Montanhas da Loucura'
const ABYSS = 'O Chamado de Cthulhu'
const BOUT = 'O Assombro das Trevas'
const SCAR = 'Os Ratos nas Paredes'
const FULL = 'Os Sonhos na Casa da Bruxa'
const DIARY = 'O Caso de Charles Dexter Ward'
const live = (title, people) => ({ curated: true, title, type: 'campaign', created_at: '2026-12-01 20:00:00', notes: '', people, playlists: PLAYLISTS, scenes: SCENES, continuous: [CONTINUOUS] })
/** Created after the pictures of the list, which they would fill. */
const LIVE_INVESTIGATIONS = [
  live(CALM, [person('Henry Armitage', 'Ana', 72), person('Francis Morgan', 'Caio', 65), person('Warren Rice', 'Elisa', 58)]),
  live(BROKEN, [person('William Dyer', 'Ana', 21, { dayStart: 24 }), person('Danforth', 'Caio', 11, { dayStart: 13 }), person('Lake', 'Davi', 14)]),
  live(ABYSS, [person('Gustaf Johansen', 'Ana', 9), person('Francis Thurston', 'Caio', 4, { mythos: 27 }), person('Inspetor Legrasse', 'Davi', 6)]),
  live(BOUT, [
    person('Robert Blake', 'Ana', 47, { dayStart: 53, phase: { name: 'bout', insanity: temporary, bout: { kind: 'flee', rounds: 4 } } }),
    person('Ambrose Dexter', 'Caio', 55, { dayStart: 61, phase: { name: 'int_check' } }),
    person('Padre Merluzzo', 'Elisa', 39, { dayStart: 45, phase: { name: 'bout_due', insanity: temporary } })
  ]),
  live(SCAR, [person('Delapore', 'Ana', 34, { dayStart: 45, phase: { name: 'latent', insanity: indefinite } }), person('Edward Norrys', 'Caio', 61)]),
  {
    ...live(FULL, [
      person('Walter Gilman', 'Ana', 58, { dayStart: 64, phase: { name: 'int_check' } }),
      person('Frank Elwood', 'Beatriz', 41, { dayStart: 47, phase: { name: 'bout', insanity: temporary, bout: { kind: 'significant_person', rounds: 10 } } }),
      person('Joana Prado de Albuquerque e Vasconcelos', 'Caio', 33, { dayStart: 46, phase: { name: 'latent', insanity: indefinite } }),
      person('Padre Iwanicki', 'Davi', 52, { isDead: true }),
      person('Joe Mazurewicz', 'Elisa', 66),
      person('Prof. Upham', 'Fábio', 49)
    ]),
    curated: false, playlists: [...PLAYLISTS, ...['Universidade Miskatonic', 'Perseguição', 'Sonhos', 'Epílogo'].map((name) => [name, 'loop', [0, 2, 4]])],
    scenes: [...SCENES, ...['Queda no abismo', 'Brown Jenkin', 'Sinos', 'Emboscada', 'O pacto', 'Amanhecer'].map((name) => [name, SCENE_STEPS])]
  },
  { title: DIARY, type: 'campaign', created_at: '2026-11-10 20:00:00', notes: '', events: diaryEvents() }
]

/** Three nights of play of about two hours, with every type of event. */
function diaryEvents() {
  const nights = [
    ['2026-11-14T19:30:00-03:00', 0], ['2026-11-28T19:42:00-03:00', 6], ['2026-12-12T20:05:00-03:00', 13]
  ]
  return nights.flatMap(([start, lost]) => [
    [0, 'session_start'], [2, 'track_played', { title: 'Violoncelo no casarão' }], [9, 'sfx_fired', { title: 'Porta rangendo' }],
    [16, 'sanity_change', { name: 'Charles Ward', from: 62 - lost, to: 60 - lost }],
    [24, 'mythos_level_change', { from: 1, to: 2 }], [27, 'sfx_fired', { title: SOUNDS[11][0] }],
    [33, 'push_roll_start'], [34, 'push_roll_success'],
    [41, 'track_played', { title: SOUNDS[1][0], playlist: PLAYLISTS[1][0] }],
    [48, 'sanity_change', { name: 'Dr. Marinus Willett', from: 70 - lost, to: 64 - lost }],
    [49, 'madness_triggered', { name: 'Dr. Marinus Willett', kind: 'psychosomatic_disability', rounds: 7 }],
    [57, 'mythos_level_change', { from: 2, to: 1 }], [66, 'scene_started', { name: SCENES[1][0] }],
    [67, 'scene_canceled', { name: SCENES[1][0], done: 2, total: 3 }],
    // A wrong click: a level that lasts six seconds
    [70, 'mythos_level_change', { from: 1, to: 3 }], [70.1, 'mythos_level_change', { from: 3, to: 1 }],
    [74, 'sanity_change', { name: 'Charles Ward', from: 60 - lost, to: 63 - lost }],
    [83, 'mythos_level_change', { from: 1, to: 3 }], [85, 'mythos_level_change', { event: 'vacuum' }],
    [88, 'sfx_fired', { title: 'Sussurros em língua desconhecida' }],
    [92, 'sanity_change', { name: 'Charles Ward', from: 63 - lost, to: 51 - lost }],
    [92.2, 'threshold_crossed', { from: 'normal', to: 'stressed' }],
    [93, 'madness_triggered', { name: 'Charles Ward', kind: 'flee', rounds: 4 }],
    [104, 'push_roll_start'], [105, 'push_roll_fail'],
    [106, 'sanity_change', { name: 'Dr. Marinus Willett', from: 64 - lost, to: 61 - lost }],
    [112, 'mythos_level_change', { from: 3, to: 2 }], [118, 'sfx_fired', { title: 'Trovão' }], [126, 'session_end']
  ].map(([minute, event_type, payload]) => ({
    event_type,
    payload_json: payload ? JSON.stringify(payload) : null,
    timestamp: new Date(Date.parse(start) + minute * 60_000).toISOString()
  })))
}

// ------------------------------------------------------------------ the driver

const startedAt = Date.now()
const captures = []
const failures = []
const notes = []
const dir = createDataDir()
const dataDir = join(dir, 'data')
let app = null
/** Ids in the database, in the order of SOUNDS. */
const soundIds = []

const withTimeout = (promise, ms, message) => {
  const timer = new AbortController()
  return Promise.race([
    promise,
    sleep(ms, null, { signal: timer.signal }).then(() => { throw new Error(message) })
  ]).finally(() => timer.abort())
}

const launch = async (folder) => {
  app = await launchApp(folder)
  // The focus ring and the animations do not depend on which window is in front
  await app.send('Emulation.setFocusEmulationEnabled', { enabled: true })
}

const setSize = ([width, height]) =>
  app.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })

const mouse = (type, { x, y }, pressed = false) =>
  app.send('Input.dispatchMouseEvent', { type, x, y, ...(type !== 'mouseMoved' && { button: 'left', clickCount: 1 }), buttons: pressed ? 1 : 0 })

/** Waits for the transitions to end; the endless ones do not count. */
const settle = async () => {
  await sleep(450)
  await app.evaluate(() => Promise.race([
    Promise.allSettled(document.getAnimations()
      .filter((animation) => Number.isFinite(animation.effect?.getComputedTiming().endTime))
      .map((animation) => animation.finished)),
    new Promise((resolve) => setTimeout(resolve, 1500))
  ]).then(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(null))))))
}

/** The center of what has this accessible name, whatever it is. Optionally gives it the focus. */
const find = (name, focus = false) => waitFor(() => app.evaluate((name, focus) => {
  const scope = document.querySelector('dialog[open]') ?? document.body
  const label = (node) => (node.getAttribute('aria-label') ?? node.labels?.[0]?.textContent ?? node.textContent).replace(/\s+/g, ' ').trim()
  const all = [...scope.querySelectorAll('button, a, input, select, textarea, [role]')]
    .filter((node) => node.getBoundingClientRect().width > 0)
  const node = all.find((item) => label(item) === name)
    ?? all.find((item) => label(item).startsWith(name))
    ?? all.find((item) => label(item).includes(name))
  if (!node) return null
  node.scrollIntoView({ block: 'nearest' })
  if (focus) {
    node.focus()
    node.select?.()
  }
  const { x, y, width, height } = node.getBoundingClientRect()
  return { x: x + width / 2, y: y + height / 2, left: x, top: y, width, height }
}, name, focus), `control "${name}"`)

const hover = async (name) => mouse('mouseMoved', await find(name))
/** The last input must be a key, or the browser does not draw the focus ring. */
const focusByKeyboard = async (name) => {
  await app.press('Tab', 'Tab', 9)
  await find(name, true)
  if (!(await app.evaluate(() => document.activeElement.matches(':focus-visible')))) throw new Error(`"${name}" has no keyboard focus`)
}
const type = async (name, value) => {
  await find(name, true)
  await app.send('Input.insertText', { text: value })
}

/** Runs in the page. With a dialog open, only the dialog counts. */
function auditPage() {
  const scope = document.querySelector('dialog[open]') ?? document.body
  const read = (node) => (node.getAttribute('aria-label') ?? (node.value || node.textContent || node.labels?.[0]?.textContent || '')).replace(/\s+/g, ' ').trim().slice(0, 90)
  const describe = (node) => {
    const { x, y, width, height } = node.getBoundingClientRect()
    return {
      element: node.tagName.toLowerCase() + (typeof node.className === 'string' && node.className ? `.${node.className.trim().split(/\s+/).join('.')}` : ''),
      text: read(node), x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height)
    }
  }
  const nodes = [scope, ...scope.querySelectorAll('*')].filter((node) => {
    const { width, height } = node.getBoundingClientRect()
    // Up to 2 px is text for screen readers only
    return node instanceof HTMLElement && width > 2 && height > 2 && node.checkVisibility({ visibilityProperty: true, opacityProperty: true })
  })
  const hasOwnText = (node) => [...node.childNodes].some((child) => child.nodeType === 3 && child.data.trim() !== '')

  const overflow = []
  const truncated = []
  const outside = []
  for (const node of nodes) {
    const { overflowX, textOverflow, webkitLineClamp, display } = getComputedStyle(node)
    if (display !== 'inline' && node.clientWidth > 0) {
      const extra = node.scrollWidth - node.clientWidth
      const isText = hasOwnText(node) || textOverflow === 'ellipsis' || ['INPUT', 'TEXTAREA'].includes(node.tagName)
      const isClamped = webkitLineClamp !== 'none' && node.scrollHeight > node.clientHeight + 1
      if (isClamped || (extra > 0 && isText && ['hidden', 'clip'].includes(overflowX))) {
        truncated.push({ node, extra: Math.max(extra, 0), hiddenLines: isClamped })
      } else if (extra > 1 && read(node) !== '') overflow.push({ node, extra, overflowX })
    }
    if (hasOwnText(node) || node.matches('button, a, input, select, textarea')) {
      const { left, right } = node.getBoundingClientRect()
      if (left < -1 || right > innerWidth + 1) outside.push(node)
    }
  }
  // A parent that overflows only because of its child adds nothing, unless it scrolls
  const isCause = ({ node, overflowX }) =>
    ['auto', 'scroll'].includes(overflowX) || !overflow.some((other) => other.node !== node && node.contains(other.node))
  const targets = nodes
    .filter((node) => node.matches('button, a[href], input, select, textarea, summary, [role=button], [role=tab], [role=slider]'))
    .map((node) => (['checkbox', 'radio'].includes(node.type) && node.closest('label')) || node)
  return {
    overflow: overflow.filter(isCause).map(({ node, extra, overflowX }) => ({ ...describe(node), extra, overflowX })),
    truncated: truncated.map(({ node, ...rest }) => ({ ...describe(node), ...rest })),
    outsideWindow: outside.map(describe),
    smallTargets: [...new Set(targets)].map(describe).filter(({ width, height }) => width < 32 || height < 32)
  }
}

/** `enter` runs in each size, after everything is in place: a hover or a focus depends on where things are. */
async function shot(view, state, { sizes = [SMALL, MEDIUM, WIDE], enter, leave } = {}) {
  for (const size of sizes) {
    const file = `${view}-${state}-${size[0]}.png`
    try {
      await setSize(size)
      await mouse('mouseMoved', { x: 1, y: 1 })
      await app.evaluate(() => {
        for (const node of document.querySelectorAll('*')) if (node.scrollTop || node.scrollLeft) node.scrollTo(0, 0)
      })
      await settle()
      if (enter) {
        await enter()
        await settle()
      }
      await app.screenshot(join(out, file))
      captures.push({ file, view, state, width: size[0], height: size[1], ...(await app.evaluate(auditPage)), console: app.problems.splice(0) })
      await leave?.()
    } catch (error) {
      failures.push({ step: file, error: error.message })
      console.warn(`  failed: ${file}: ${error.message}`)
    }
  }
  await setSize(MEDIUM)
}

/** One state. It starts from a clean page, and a failure does not reach the next one. */
async function step(name, run) {
  if (!isWanted(name)) return
  const count = captures.length
  try {
    await withTimeout((async () => {
      if (!app) await launch(dataDir)
      await reload()
      await run()
    })(), STEP_TIMEOUT, 'the step took too long')
    console.log(`${name}: ${captures.length - count} images`)
  } catch (error) {
    failures.push({ step: name, error: error.message, console: app?.problems.splice(0) ?? [] })
    console.warn(`${name}: FAILED: ${error.message}`)
    // Whatever state it is in, the next step gets another window
    const broken = app
    app = null
    await broken?.kill()
  }
}

/** Back to the main menu, with nothing playing and the opening over. */
async function reload() {
  await setSize(MEDIUM)
  await app.evaluate(() => {
    sessionStorage.setItem('intro-seen', '1')
    window.isOldPage = true
    location.reload()
  }).catch(() => {}) // the page may go away before it answers
  await waitFor(() => app.evaluate(() => {
    const menu = document.querySelector('[aria-label="Console do Guardião"]')
    return !window.isOldPage && menu !== null
  }), 'the page to load', 20_000)
  await app.clickAt({ x: 2, y: 2 }) // hurries the opening
  await waitFor(() => app.evaluate(() => !document.querySelector('[aria-label="Console do Guardião"]').closest('[inert]')), 'the opening to end', 15_000)
  app.problems.splice(0)
}

const openInvestigations = async () => {
  await app.click('Investigações')
  await waitFor(() => app.evaluate(() => document.querySelector('h2')?.textContent === 'Investigações'), 'the investigations')
  // The panel waits a moment before it slides in: a click measured then lands below the button
  await waitFor(() => app.evaluate(() => getComputedStyle(document.querySelector('h2').closest('.module-frame')).opacity === '1'), 'the panel to arrive')
}
const openSession = async (title, tab) => {
  await openInvestigations()
  await app.click(`Abrir ${title}`)
  await app.waitForText('Preparo')
  await app.click(tab)
  await waitFor(() => app.evaluate(() => !document.body.innerText.includes('Lendo')), 'the data')
}
const openLibrary = async () => {
  await app.click('Liber Azathoth')
  await app.waitForText('Importar como')
}

// -------------------------------------------------------------------- the data

/** A tone with an uneven volume, so that the waveform looks like a recording. */
function writeSound(path, index, seconds) {
  writeTone(path, { seconds, frequency: 110 + index * 23, amplitude: 0.5, sampleRate: 8000 })
  const data = readFileSync(path)
  for (let at = 44; at < data.length; at += 2) {
    const t = (at - 44) / (data.length - 44)
    const shape = Math.abs(Math.sin(17 * t + index) * Math.sin(71 * t) * 0.7 + Math.sin(5 * t + 1) * 0.3)
    data.writeInt16LE(Math.round(data.readInt16LE(at) * shape), at)
  }
  writeFileSync(path, data)
}

async function importSounds(list) {
  const files = list.map(([title, type, change], i) => {
    const index = soundIds.length + i
    const path = join(dir, `som-${index}.wav`)
    writeSound(path, index, type === 'music' || type === 'ambience' ? 120 : 2.5)
    return { title, type, change, file_path: path.replaceAll('\\', '/') }
  })
  soundIds.push(...await app.evaluate(async (files) => {
    const ids = []
    for (const { change, ...file } of files) {
      const { asset } = await window.api.importAsset(file)
      if (Object.keys(change).length > 0) await window.api.updateAsset(asset.id, change)
      ids.push(asset.id)
    }
    return ids
  }, files))
}

async function createInvestigations(list) {
  const ids = await app.evaluate(async (list, sounds) => {
    const ids = []
    for (const { title, type, notes, archived, curated, people = [], playlists = [], scenes = [], continuous = [], events = [] } of list) {
      const { id } = await window.api.createInvestigation({ title, type, notes })
      const investigation_id = id
      for (const data of people) await window.api.createInvestigator({ investigation_id, ...data })
      for (const [name, mode, items] of playlists) {
        const playlist = await window.api.createPlaylist({ investigation_id, name, mode })
        for (const [position, item] of items.entries()) {
          await window.api.addPlaylistItem({ playlist_id: playlist.id, asset_id: sounds[item], position })
        }
      }
      for (const [name, steps] of scenes) {
        const saved = steps.map(({ asset, ...step }) => (asset === undefined ? step : { ...step, asset_id: sounds[asset] }))
        await window.api.createScene({ investigation_id, name, steps: saved })
      }
      for (const [name, { music, stems = [], layers, stings, pace }] of continuous) {
        const layer = ([sound, volume, levels_mask = 7]) => ({ asset_id: sounds[sound], volume, enabled: 1, levels_mask })
        const isLayered = stems.length > 0 ? 1 : 0
        await window.api.createScene({
          investigation_id, kind: 'continuous', name, music_mode: isLayered ? 'keep' : 'track', playlist_id: null, music_asset_id: isLayered ? null : sounds[music], music_volume: 0.7, mythos_level: null,
          use_music_stems: isLayered, music_stems: stems.map(layer), replaces_mythos_layers: isLayered, sting_mythos_scale: isLayered,
          ambience_layers: layers.map(layer), stings: stings.map(layer), sting_min_interval_s: pace[0], sting_max_interval_s: pace[1], crossfade_ms: 2500
        })
      }
      if (curated) {
        await window.api.setInvestigationSoundboard(id, sounds.slice(3))
        await window.api.updateInvestigation(id, { soundboard_scope: 'curated' })
      }
      if (events.length > 0) await window.api.logEvent(events.map((event) => ({ investigation_id, ...event })))
      if (archived) await window.api.setInvestigationArchived(id, true)
      ids.push(id)
    }
    return ids
  }, list, soundIds)
  // The contract has no way to choose the date, and today would change the pictures every day
  const db = new Database(join(dataDir, 'tenebrisona.db'))
  try {
    const update = db.prepare('UPDATE investigations SET created_at = ? WHERE id = ?')
    list.forEach(({ created_at }, i) => update.run(created_at, ids[i]))
  } finally {
    db.close()
  }
}

/** Data is not a state: without it the rest is worthless, so a failure here ends the script. */
async function seed(run) {
  if (!app) await launch(dataDir)
  await run()
}

// ------------------------------------------------------------------ the states

async function captureEmpty() {
  await step('home', async () => {
    await shot('home', 'normal')
    await shot('home', 'hover', { enter: () => hover('Liber Azathoth') })
    await shot('home', 'focus', { enter: () => focusByKeyboard('Investigações') })
  })
  await step('settings', async () => {
    await app.click('Configurações')
    for (const [tab, state] of [['Áudio & Voz', 'normal'], ['Mesa Conectada', 'table'], ['Biblioteca & Atalhos', 'library'], ['Sistema & Sobre', 'system']]) {
      await app.click(tab, '.settings-tabs')
      await shot('settings', state)
    }
  })
  await step('settings keys', async () => {
    await app.click('Configurações')
    await app.click('Biblioteca & Atalhos', '.settings-tabs')
    await shot('settings', 'keys', {
      enter: () => app.evaluate(() => [...document.querySelectorAll('h2, h3')].find(({ textContent }) => textContent === 'Fotos para capas').scrollIntoView())
    })
  })

  await step('home dock', async () => {
    await app.click('Configurações')
    await app.waitForText('Dispositivos de áudio')
    await shot('home', 'dock-focus', { enter: () => focusByKeyboard('Liber Azathoth') })
    await shot('home', 'dock-tooltip', { enter: () => hover('Liber Azathoth') })
  })
  await step('investigations empty', async () => {
    await openInvestigations()
    await app.waitForText('Nenhuma investigação ainda')
    await shot('investigations', 'empty')
  })
  await step('library empty', async () => {
    await openLibrary()
    await shot('library', 'empty')
  })
}

async function captureInvestigations() {
  await step('investigations list', async () => {
    await openInvestigations()
    await app.waitForText(MASKS)
    await shot('investigations', 'list')
    await shot('investigations', 'card-focus', { enter: () => focusByKeyboard(`Abrir ${LONG}`) })
    await shot('investigations', 'card-hover', { enter: () => hover(`Abrir ${LONG}`) })
    await app.click('Arquivadas')
    await app.waitForText('Festa na Ilha Norte')
    await shot('investigations', 'archived')
  })
  await step('investigations search', async () => {
    await openInvestigations()
    await type('Buscar por título', 'Yog-Sothoth')
    await app.waitForText('Nada encontrado')
    await shot('investigations', 'search-empty')
  })
  await step('investigations create', async () => {
    await openInvestigations()
    await app.click('Nova investigação')
    await app.waitForText('Notas (opcional)')
    await shot('investigations', 'modal-create')
    await app.click('Criar investigação')
    await app.waitForText('Dê um título')
    await shot('investigations', 'modal-create-error')
  })
  await step('investigations delete', async () => {
    await openInvestigations()
    await app.click(`Excluir ${MASKS}`)
    await app.waitForText('Excluir investigação?')
    await shot('investigations', 'modal-delete')
  })
}

async function captureLibrary() {
  await step('library list', async () => {
    await openLibrary()
    await app.waitForText(SOUNDS[1][0])
    await shot('library', 'list')
    await type('Buscar por nome ou tag', 'porta')
    await shot('library', 'search')
  })
  for (const [state, title] of [['editor-music', SOUNDS[2][0]], ['editor-effect', SOUNDS[11][0]]]) {
    await step(`library ${state}`, async () => {
      await openLibrary()
      await app.click(`Editar ${title}`)
      await app.waitForText('Usar o áudio inteiro')
      await shot('library', state)
    })
  }
  await step('library motion', async () => {
    await openLibrary()
    await app.click(`Editar ${SOUNDS[11][0]}`)
    await app.waitForText('Usar o áudio inteiro')
    await app.evaluate(() => {
      document.querySelector('dialog .sound-shaping summary').click()
      const select = [...document.querySelectorAll('select')].find(({ options }) => [...options].some(({ value }) => value === 'stalk_nape'))
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, 'stalk_nape')
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await shot('library', 'editor-motion', { enter: () => find('Velocidade do Movimento') })
  })
  await step('library remove', async () => {
    await openLibrary()
    await app.click(`Remover ${SOUNDS[1][0]}`)
    await app.waitForText('Remover da biblioteca?')
    await shot('library', 'modal-remove')
  })
  await step('library matches', async () => {
    await openLibrary()
    await settle() // the last row is still under the console while the panel rises
    await app.click(`combinam com ${SOUNDS[0][0]}`)
    await app.waitForText('Combinam com')
    await shot('library', 'matches')
  })
  await step('library nothing', async () => {
    await openLibrary()
    await type('Buscar por nome ou tag', 'Yog-Sothoth')
    await app.waitForText('Nenhum som encontrado')
    await shot('library', 'search-empty')
  })
  await step('library filters', async () => {
    await openLibrary()
    await app.click('Filtros')
    await shot('library', 'filters')
  })
  await step('library link', async () => {
    await openLibrary()
    await app.evaluate(() => document.querySelector('.library-import summary, .import-link summary, summary').click())
    await shot('library', 'link')
  })
  await step('library batch', async () => {
    await openLibrary()
    await app.waitForText(SOUNDS[1][0])
    for (const at of [0, 3, 6]) await app.click(`Selecionar ${SOUNDS[at][0]}`)
    await shot('library', 'batch')
  })
  await step('library focus', async () => {
    await openLibrary()
    await shot('library', 'focus', { enter: () => focusByKeyboard(`Editar ${SOUNDS[1][0]}`) })
  })
  await step('library native sounds', async () => {
    await openLibrary()
    await app.click('Efeitos Nativos')
    await app.waitForText('Importar pacote')
    await shot('library', 'native-sounds')
  })
  await step('library psychological', async () => {
    await openLibrary()
    await app.click('Efeitos Psicológicos')
    await app.waitForText('Choques de perda')
    await shot('library', 'psychological')
    await app.click('Ajustes de Abalo')
    await app.waitForText('Nenhum ainda')
    await shot('library', 'psychological-shock', { enter: () => find('Adicionar sting a Abalo') })
    await app.click('Ajustes de Abalo')
    // Two effects of the library, so that the list has rows
    await app.evaluate(async (ids) => {
      const { usePsychologicalStore } = await import('/src/state/psychological.store.ts')
      for (const id of ids) await usePsychologicalStore.getState().addStinger('phobia', id)
    }, [soundIds[8], soundIds[11]])
    await app.click('Ajustes de Fobia')
    await app.evaluate(async (ids) => {
      const { usePsychologicalStore } = await import('/src/state/psychological.store.ts')
      const { useAudioStore } = await import('/src/state/audio.store.ts')
      const music = useAudioStore.getState().assets.filter(({ id, type }) => ids.includes(id) && type === 'music').slice(0, 2)
      for (const { id } of music) await usePsychologicalStore.getState().addTrack('phobia', id)
    }, soundIds)
    await shot('library', 'psychological-music', { enter: () => find('Adicionar música a Fobia') })
    await shot('library', 'psychological-bout', { enter: () => find('Adicionar sting a Fobia') })
    await shot('library', 'psychological-path', { enter: () => find('Trajetória 3D dos golpes') })
    await shot('library', 'psychological-mix', { enter: () => find('No máximo') })
    await app.click('Restaurar padrão de Fobia')
    await app.waitForText('Restaurar Fobia?')
    await shot('library', 'psychological-reset')
    await app.click('Restaurar padrão')
  })
  await step('library voice studio', async () => {
    await openLibrary()
    await app.click('Criador de Vozes')
    await app.waitForText('Nativas')
    await shot('library', 'voice-studio')
  })
  await step('library own voice', async () => {
    await openLibrary()
    await app.click('Criador de Vozes')
    await app.click('Nova voz')
    await shot('library', 'voice-own')
  })

  await step('library drag', async () => {
    await openLibrary()
    await app.evaluate(() => {
      const select = [...document.querySelectorAll('select')].find(({ options }) => [...options].some(({ text }) => text === 'Efeito'))
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, 'sfx')
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await shot('library', 'effect-limit')
    await app.evaluate(() => {
      const dataTransfer = new DataTransfer()
      dataTransfer.items.add(new File(['x'], 'porta.wav'))
      document.querySelector('input[type=search]').dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer }))
    })
    await app.waitForText('Solte para importar como Efeito')
    await shot('library', 'drag')
  })
  await step('library type', async () => {
    await openLibrary()
    await app.click(`Editar ${SOUNDS[2][0]}`)
    await app.waitForText('Usar o áudio inteiro')
    await app.evaluate(() => {
      const select = document.querySelector('dialog select')
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, 'sfx')
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await app.waitForText('deixam de tocar')
    await shot('library', 'editor-type')
  })
  await step('library discard', async () => {
    await openLibrary()
    await app.click(`Editar ${SOUNDS[11][0]}`)
    await app.waitForText('Usar o áudio inteiro')
    await type('Tags', 'Meia-noite')
    await app.click('Cancelar')
    await app.waitForText('Descartar as alterações?')
    await shot('library', 'editor-discard')
  })
  await step('library error', async () => {
    await openLibrary()
    const files = ['Anotações do Guardião sobre a Mansão Corbitt.txt', 'mapa-de-innsmouth.jpg'].map((name) => join(dir, name))
    files.forEach((file) => writeFileSync(file, 'not a sound'))
    const { result } = await app.send('Runtime.evaluate', { expression: 'document.querySelector("input[type=file]")' })
    await app.send('DOM.setFileInputFiles', { objectId: result.objectId, files })
    await app.waitForText('Não foi possível importar')
    await shot('library', 'error')
  })
}

async function capturePrep() {
  const { character_name } = INVESTIGATIONS[0].people[1]
  for (const [state, title, tab, options] of [
    ['investigators-empty', EMPTY, 'Investigadores'],
    ['playlists-empty', EMPTY, 'Playlists'],
    ['scenes-empty', EMPTY, 'Cenas'],
    ['investigators', MASKS, 'Investigadores'],
    ['sounds', MASKS, 'Sons'],
    ['sounds-curated', CALM, 'Sons'],
    ['playlists', MASKS, 'Playlists'],
    ['scenes', MASKS, 'Cenas'],
    ['tension', MASKS, 'Tensão'],
    ['dossier', MASKS, 'Dossiê']
  ]) {
    await step(`prep ${state}`, async () => {
      await openSession(title, tab)
      await shot('prep', state, options)
    })
  }
  await step('prep chase', async () => {
    await openSession(MASKS, 'Tensão')
    await app.press('p', 'KeyP', 80)
    await app.waitForText('Perseguição ativa')
    await shot('prep', 'chase-active')
    await app.click('Tocar Playlist')
    await app.waitForText('Nada escolhido')
    await shot('prep', 'chase-no-playlist', { enter: () => find('Playlist da perseguição') })
    await app.click('Tocar Faixa')
    await shot('prep', 'chase-track', { enter: () => find('Faixa da perseguição') })
    await app.click('Manter música da cena')
  })
  await step('prep voice', async () => {
    await openSession(MASKS, 'Voz')
    await shot('prep', 'voice-closed')
    await app.click('Abrir o microfone')
    await app.waitForText('Microfone aberto')
    await shot('prep', 'voice-open')
  })
  await step('prep signals', async () => {
    await openSession(MASKS, 'Voz')
    await app.press('e', 'KeyE', 69)
    await app.press('v', 'KeyV', 86)
    await app.click('Abrir o microfone')
    await app.waitForText('Microfone aberto')
    await app.click('Cenas')
    await shot('prep', 'signals')
  })
  await step('prep sanity modals', async () => {
    await openSession(MASKS, 'Investigadores')
    await app.click('Encerrar o dia de jogo')
    await app.waitForText('A conta do dia recomeça')
    await shot('prep', 'modal-end-day')
    await app.click('Cancelar')
    await app.click('Curar')
    await app.waitForText('Não dá para desfazer')
    await shot('prep', 'modal-cure')
  })
  await step('prep investigator modals', async () => {
    await openSession(MASKS, 'Investigadores')
    await app.click('Novo investigador')
    await app.waitForText('Perícia Mythos')
    await shot('prep', 'modal-investigator')
    await app.click('Cadastrar')
    await app.waitForText('Preencha o nome')
    await shot('prep', 'modal-investigator-error')
    await app.click('Cancelar')
    await app.click(`Editar ${character_name}`)
    await app.waitForText('é uma correção')
    await shot('prep', 'modal-investigator-edit')
    await app.click('Cancelar')
    await app.click(`Excluir ${character_name}`)
    await app.waitForText('Excluir investigador?')
    await shot('prep', 'modal-investigator-delete')
  })
  await step('prep playlist modals', async () => {
    await openSession(MASKS, 'Playlists')
    await app.click('Nova playlist')
    await type('Nome', 'Perseguição pelos telhados de Arkham')
    await shot('prep', 'modal-playlist')
    await app.click('Cancelar')
    await app.click(`Excluir ${PLAYLISTS[1][0]}`)
    await app.waitForText('Excluir playlist?')
    await shot('prep', 'modal-playlist-delete')
  })
  await step('prep scene modals', async () => {
    await openSession(MASKS, 'Cenas')
    await app.click('Nova cena')
    await type('Nome', 'O telefone toca')
    await shot('prep', 'modal-scene')
    await app.click('Cena Sequencial Passos no tempo')
    await app.click('Som do passo 1')
    await app.waitForText('Todos os tipos')
    await shot('prep', 'modal-picker')
    await app.pickSound('Telefonista de Arkham')
    await app.click('Adicionar passo')
    await app.click('Criar')
    await app.waitForText('Passo 2: escolha o som')
    await shot('prep', 'modal-scene-error')
    await app.click('Cancelar')
    await app.click(`Editar ${SCENES[0][0]}`)
    await app.waitForText('Editar cena')
    await shot('prep', 'modal-scene-edit')
    await app.click('Cancelar')
    await app.click(`Editar ${CONTINUOUS[0]}`)
    await app.waitForText('Camadas de ambiente')
    await shot('prep', 'modal-scene-continuous')
    await shot('prep', 'modal-scene-stings', { enter: () => find('Espalhar stings') })
  })
  await step('prep layered scene', async () => {
    await openSession(MASKS, 'Cenas')
    await app.click(`Testar ${LAYERED[0]}`)
    await app.click('Testar no Nível III, Encontro')
    await sleep(3000)
    await shot('prep', 'scene-levels', { enter: () => app.evaluate(() => document.querySelector('.deck-test').scrollIntoView({ block: 'end' })) })
    await app.click('Testar no Nível I, Investigação')
    await app.click(`Encerrar ${LAYERED[0]}`)
    await app.click(`Editar ${LAYERED[0]}`)
    await app.waitForText('Escolher camadas musicais')
    await shot('prep', 'modal-scene-stems', { enter: () => app.evaluate(() => document.querySelector('dialog[open] .scene-part').scrollIntoView()) })
  })
  await step('prep repertoire', async () => {
    await openSession(CALM, 'Sons')
    await app.click('Montar repertório')
    await app.waitForText('Repertório do Ao Vivo')
    await shot('prep', 'modal-repertoire')
  })
}

async function captureLive() {
  const liveStep = (state, title, run = async () => {}, options) => step(`live ${state}`, async () => {
    await openSession(title, 'Ao Vivo')
    await app.waitForText('Vácuo')
    await run()
    await shot('live', state, options)
  })

  await liveStep('calm', CALM, undefined)
  await liveStep('level-3', CALM, () => app.click('Nível III:'))
  await liveStep('vacuum', CALM, async () => {
    await app.click('Vácuo')
    await app.waitForText('aperte para voltar')
  })
  let held
  await liveStep('push-held', CALM, undefined, {
    enter: async () => {
      held = await find('Forçar a Rolagem')
      await mouse('mousePressed', held, true)
      await app.waitForText('solte')
    },
    leave: async () => {
      await mouse('mouseReleased', held)
      await app.click('Desistir da rolagem')
    }
  })
  await liveStep('group-under-20', BROKEN)
  await liveStep('group-under-10', ABYSS)
  await liveStep('bout', BOUT, undefined)
  await liveStep('scar', SCAR)
  await liveStep('paused', CALM, async () => {
    await app.click('Pausar')
    await app.waitForText('Retomar')
  })
  const station = () => app.evaluate(() => document.querySelector('[data-station="chase"]').click())
  await liveStep('chase-idle', CALM, station)
  await liveStep('chase-reach', CALM, async () => {
    await station()
    await app.press('p', 'KeyP', 80)
    for (let i = 0; i < 4; i++) await app.press('a', 'KeyA', 65)
    await app.waitForText('Dist. 1')
  })
  await liveStep('mic-open', CALM, async () => {
    await app.click('Abrir o microfone')
    await app.waitForText('Microfone aberto')
  })
  const play = async () => {
    await app.click(PLAYLISTS[0][0])
    await app.waitForText('1 de 4:')
    await app.click(SCENES[0][0])
    await app.waitForText('2 de 4:')
  }
  await liveStep('playing', CALM, play)
  await liveStep('continuous', CALM, async () => {
    await app.click(CONTINUOUS[0])
    await app.waitForText('Ativa, 3 camadas')
  })

  await liveStep('scenes-together', CALM, async () => {
    await app.click(CONTINUOUS[0])
    await app.waitForText('Ativa, 3 camadas')
    await app.click(SCENES[0][0])
    await app.waitForText('2 de 4:')
  })
  await liveStep('loops-playing', CALM, async () => {
    for (const at of [3, 5]) await app.evaluate((title) => document.querySelector(`.loop-button[title="${title}"]`).click(), SOUNDS[at][0])
    await sleep(600)
  }, { enter: async () => { if (await app.evaluate(() => innerWidth < 1200)) await app.click('Loops', '.deck-tabs') } })

  // The extra sounds are in every investigation, so they come last
  await seed(() => importSounds(EXTRA_SOUNDS))
  await liveStep('full', FULL, undefined)
  await liveStep('full-playing', FULL, play)
  // Only a small window has one deck in sight at a time; the scenes are the one that opens
  for (const deck of ['Playlists', 'Loops']) {
    await step(`live deck ${deck.toLowerCase()}`, async () => {
      await openSession(FULL, 'Ao Vivo')
      await app.waitForText('Vácuo')
      await play()
      await shot('live', `deck-${deck.toLowerCase()}`, { sizes: [SMALL], enter: async () => app.clickAt(await find(deck)) })
    })
  }
}

/** The states of the devices, of the bridge and of the phones come from the other side: here they are put in the stores. */
async function captureTabletop() {
  const toHeading = (text) => app.evaluate((text) => [...document.querySelectorAll('h3')].find(({ textContent }) => textContent === text).scrollIntoView(), text)
  await step('tabletop settings', async () => {
    await app.click('Configurações')
    await app.waitForText('Dispositivos de áudio')
    await sleep(500) // what the main process says arrives first
    await app.evaluate(async () => {
      const { useAudioDevicesStore } = await import('/src/audio/audio-devices.store.ts')
      useAudioDevicesStore.setState({
        outputs: [{ id: 'speakers', label: 'Alto-falantes (Realtek High Definition Audio)' }, { id: 'cable', label: 'CABLE Input (VB-Audio Virtual Cable)' }],
        inputs: [{ id: 'mic', label: 'Microfone (USB Audio Device)' }],
        tableSinkId: 'cable', monitorSinkId: 'headset', isMonitorLost: true
      })
      const { useVttStore } = await import('/src/state/vtt.store.ts')
      useVttStore.setState({ status: { state: 'connected', port: 6768, failure: null, clients: ['Foundry VTT 13.350 (CoC7 9.2) · v1.2.1'], hasOutdatedModule: false } })
    })
    await shot('settings', 'devices', { enter: () => toHeading('Dispositivos de áudio') })
    await shot('settings', 'devices-end', { enter: () => find('Microfone do Guardião') })
    await app.click('Mesa Conectada', '.settings-tabs')
    await shot('settings', 'vtt', { enter: () => toHeading('Integração VTT') })
    await type('Porta', '80')
    await app.press('Enter', 'Enter', 13)
    await shot('settings', 'vtt-port-error', { enter: () => toHeading('Integração VTT') })
    await app.click('Gerar novo token')
    await shot('settings', 'vtt-token')
  })

  const openRoom = () => app.evaluate(async () => {
    const { useInvestigatorsStore } = await import('/src/state/investigators.store.ts')
    const { useWhisperStore } = await import('/src/state/whisper.store.ts')
    const { useAudioStore } = await import('/src/state/audio.store.ts')
    const { encodeQr } = await import('/src/shared/qr/qr.ts')
    const { investigators } = useInvestigatorsStore.getState()
    const { assets, updateAsset } = useAudioStore.getState()
    assets.filter(({ type }) => type === 'sfx' || type === 'voice').slice(0, 9).forEach(({ id }) => updateAsset(id, { favorite: 1 }))
    const seats = investigators.map(({ id }, i) => {
      const joinUrl = `http://192.168.0.104:51234/#s=${id}-Vq3xLm8TgRb2NcYp7KdHfA`
      return { investigatorId: id, connectedCount: i % 2 === 0 ? 1 : 0, isWeak: i === 2, isPlaying: false, routingMode: 'private', joinUrl, qrSvgMatrix: encodeQr(joinUrl) }
    })
    useWhisperStore.setState({ status: {
      state: 'on', failure: null, investigationId: investigators[0].investigation_id, address: '192.168.0.104', port: 51234,
      addresses: [{ address: '192.168.0.104', name: 'Wi-Fi' }, { address: '10.8.0.2', name: 'VPN' }], seats, online: []
    } })
  })
  const { character_name: listener } = INVESTIGATIONS[0].people[0]
  await step('tabletop prep', async () => {
    await openSession(MASKS, 'Investigadores')
    await shot('prep', 'whisper-closed')
    await openRoom()
    await shot('prep', 'whisper-room')
    await shot('prep', 'whisper-sheets', { enter: () => find(`Sussurrar para ${listener}`) })
    await app.click(`Fone de ${listener}`)
    await shot('prep', 'whisper-qr')
    await app.click('Fechar')
    await app.click(`Sussurrar para ${listener}`)
    await shot('prep', 'whisper-menu')
  })
  await step('tabletop live', async () => {
    await openSession(FULL, 'Ao Vivo')
    await app.waitForText('Vácuo')
    await openRoom()
    await shot('live', 'whisper')
    await app.click('Sussurrar para Walter Gilman')
    await shot('live', 'whisper-menu')
    // Nothing answers in this window: the menu says that nothing played
    await app.click('Passos')
    await app.waitForText('nada tocou')
    await shot('live', 'whisper-silent')
  })
}

async function captureTimeline() {
  await step('timeline empty', async () => {
    await openSession(EMPTY, 'Linha do tempo')
    await app.waitForText('Nada registrado ainda')
    await shot('timeline', 'empty')
  })
  await step('timeline full', async () => {
    await openSession(DIARY, 'Linha do tempo')
    await app.waitForText('Exportar tudo')
    await shot('timeline', 'full')
    await shot('timeline', 'cursor', {
      enter: async () => {
        const box = await find('Ritmo da sessão')
        // The bout after the largest loss, at minute 93 of 126
        await mouse('mouseMoved', { x: box.left + (box.width * 93) / 126, y: box.y })
        await waitFor(() => app.evaluate(() => [...document.querySelectorAll('figure')].some(({ innerText }) => innerText.includes('Surto de'))), 'the chart to answer to the cursor')
      }
    })
    await shot('timeline', 'keyboard', {
      enter: async () => {
        await focusByKeyboard('Ritmo da sessão')
        for (const key of ['Home', 'ArrowRight', 'ArrowRight', 'ArrowRight']) await app.press(key)
        await waitFor(() => app.evaluate(() => [...document.querySelectorAll('figure')].some(({ innerText }) => innerText.includes('perdeu'))), 'the chart to answer to the arrows')
      }
    })
    await app.click('Surtos')
    await shot('timeline', 'filter')
  })
  await step('timeline error', async () => {
    await openSession(DIARY, 'Linha do tempo')
    await app.waitForText('Exportar tudo')
    // The main process refuses this id, as it would with a broken database
    await app.evaluate(async () => {
      const { useInvestigationStore } = await import('/src/features/investigations/investigation.store.ts')
      const { activeInvestigation, setActive } = useInvestigationStore.getState()
      setActive({ ...activeInvestigation, id: -1 })
    })
    await app.waitForText('Não foi possível ler a linha do tempo')
    await shot('timeline', 'error')
  })
}

async function captureDatabaseError() {
  if (!isWanted('database-error')) return
  // A short and fixed folder: its path is in the message
  const folder = join(dir, 'broken')
  mkdirSync(folder)
  writeFileSync(join(folder, 'tenebrisona.db'), 'broken '.repeat(1000))
  try {
    await app?.kill()
    app = null
    await launch(folder)
    await app.waitForText('Não foi possível abrir o banco de dados')
    await reload()
    await app.waitForText('Não foi possível abrir o banco de dados')
    await shot('database-error', 'normal')
  } catch (error) {
    failures.push({ step: 'database-error', error: error.message })
  }
}

// ------------------------------------------------------------------------ run

mkdirSync(out, { recursive: true })
let vite
try {
  vite = await startVite() // fails when something else is on the port
  await launch(dataDir)
  // The choice of the system must not change the pictures
  await app.evaluate(() => window.api.updateSettings({ motion: 'full' }))
  await captureEmpty()
  await seed(async () => {
    await importSounds(SOUNDS)
    await giveCovers(app, COVERS.map(([sound, look]) => [soundIds[sound], look]))
    await createInvestigations(INVESTIGATIONS)
  })
  await captureInvestigations()
  await captureLibrary()
  await seed(() => createInvestigations(LIVE_INVESTIGATIONS))
  await capturePrep()
  await captureTimeline()
  await captureLive()
  await captureTabletop()
  await captureDatabaseError()
} catch (error) {
  failures.push({ step: 'script', error: error.stack })
  console.error(error)
  process.exitCode = 1
} finally {
  await app?.kill()
  await vite?.close()
  await removeDir(dir)
  const seconds = Math.round((Date.now() - startedAt) / 1000)
  writeFileSync(join(out, 'report.json'), JSON.stringify({ seconds, failures, notes, captures }, null, 2))
  console.log(`${captures.length} images and ${failures.length} failures in ${seconds} s: ${join(out, 'report.json')}`)
}
