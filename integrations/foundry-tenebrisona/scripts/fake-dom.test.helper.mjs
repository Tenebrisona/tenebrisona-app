/**
 * The least of a page that the windows of the module touch, for the tests without a browser. The E2E has the real one.
 * Selectors: tag, #id, .class, [attribute], [attribute="value"], :is-free lists with commas, and descendants with spaces.
 */
const TOKEN = /([#.]?[\w-]+)|\[([\w-]+)(?:=["']([^"']*)["'])?\]/g

function matchesOne(node, selector) {
  return [...selector.matchAll(TOKEN)].every(([, simple, name, value]) => {
    if (name) return node.hasAttribute(name) && (value === undefined || node.getAttribute(name) === value)
    if (simple[0] === '#') return node.id === simple.slice(1)
    if (simple[0] === '.') return node.classList.contains(simple.slice(1))
    return node.tagName === simple.toUpperCase()
  })
}

function matches(node, selector) {
  return selector.split(',').some((path) => {
    const steps = path.trim().split(/\s+/)
    if (!matchesOne(node, steps.pop())) return false
    let parent = node.parentElement
    while (steps.length > 0) {
      while (parent && !matchesOne(parent, steps.at(-1))) parent = parent.parentElement
      if (!parent) return false
      steps.pop()
      parent = parent.parentElement
    }
    return true
  })
}

/** Properties that are attributes too, as in the elements of a browser. */
const REFLECTED = ['id', 'name', 'type', 'title', 'min', 'max', 'step']
const FLAGS = ['hidden', 'disabled', 'draggable']

export class FakeElement {
  attributes = new Map()
  childNodes = []
  parentElement = null
  listeners = new Map()
  style = {}
  dataset = {}

  constructor(tag, page) {
    this.tagName = tag.toUpperCase()
    this.page = page
    const node = this
    this.classList = {
      list: () => (node.getAttribute('class') ?? '').split(/\s+/).filter(Boolean),
      contains(name) { return this.list().includes(name) },
      add(...names) { node.setAttribute('class', [...new Set([...this.list(), ...names])].join(' ')) },
      remove(...names) { node.setAttribute('class', this.list().filter((name) => !names.includes(name)).join(' ')) },
      toggle(name, isOn) { this[isOn ? 'add' : 'remove'](name) }
    }
  }

  setAttribute(name, value) {
    this.attributes.set(name, String(value))
    if (name.startsWith('data-')) this.dataset[name.slice(5).replace(/-(\w)/g, (_, letter) => letter.toUpperCase())] = String(value)
  }
  getAttribute(name) { return this.attributes.get(name) ?? null }
  hasAttribute(name) { return this.attributes.has(name) }
  removeAttribute(name) { this.attributes.delete(name) }
  get className() { return this.getAttribute('class') ?? '' }
  set className(value) { this.setAttribute('class', value) }

  get children() { return this.childNodes.filter((node) => node instanceof FakeElement) }
  get textContent() { return this.childNodes.map((node) => (node instanceof FakeElement ? node.textContent : node)).join('') }
  set textContent(value) { this.replaceChildren(String(value)) }
  get isConnected() { return this === this.page.body || (this.parentElement?.isConnected ?? false) }

  insert(index, nodes) {
    for (const node of nodes) if (node instanceof FakeElement) node.remove()
    this.childNodes.splice(index, 0, ...nodes.map((node) => (node instanceof FakeElement ? node : String(node))))
    for (const node of nodes) if (node instanceof FakeElement) node.parentElement = this
  }
  append(...nodes) { this.insert(this.childNodes.length, nodes) }
  prepend(...nodes) { this.insert(0, nodes) }
  before(...nodes) { this.parentElement.insert(this.parentElement.childNodes.indexOf(this), nodes) }
  after(...nodes) { this.parentElement.insert(this.parentElement.childNodes.indexOf(this) + 1, nodes) }
  insertBefore(node, place) {
    node.remove()
    this.insert(place ? this.childNodes.indexOf(place) : this.childNodes.length, [node])
  }
  replaceChildren(...nodes) {
    for (const node of this.children) node.parentElement = null
    this.childNodes = []
    this.append(...nodes)
  }
  remove() {
    if (!this.parentElement) return
    this.parentElement.childNodes = this.parentElement.childNodes.filter((node) => node !== this)
    this.parentElement = null
  }

  matches(selector) { return matches(this, selector) }
  closest(selector) { return this.matches(selector) ? this : this.parentElement?.closest(selector) ?? null }
  contains(node) { return node === this || (node?.parentElement ? this.contains(node.parentElement) : false) }
  querySelectorAll(selector) { return this.children.flatMap((node) => [...(node.matches(selector) ? [node] : []), ...node.querySelectorAll(selector)]) }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null }

  addEventListener(name, listener) { this.listeners.set(name, [...(this.listeners.get(name) ?? []), listener]) }
  fire(name, event = {}) {
    const whole = { type: name, target: this, preventDefault() {}, stopPropagation() {}, ...event }
    return Promise.all((this.listeners.get(name) ?? []).map((listener) => listener(whole)))
  }
  /** A disabled button takes no click, and neither does one inside a disabled fieldset. */
  click() { return this.closest('[disabled]') ? Promise.resolve() : this.fire('click') }
  focus() { this.page.activeElement = this }
  blur() { this.page.activeElement = this.page.body }

  get options() { return this.querySelectorAll('option') }
  get checked() { return this.hasAttribute('checked') }
  set checked(isOn) { isOn ? this.setAttribute('checked', '') : this.removeAttribute('checked') }
  get value() {
    if (this.tagName !== 'SELECT') return this.getAttribute('value') ?? ''
    return this.picked ?? (this.options.findLast((option) => option.hasAttribute('selected')) ?? this.options[0])?.value ?? ''
  }
  set value(value) {
    if (this.tagName === 'SELECT') this.picked = String(value)
    else this.setAttribute('value', value)
  }
  get valueAsNumber() { return this.value === '' ? NaN : Number(this.value) }
}
for (const name of REFLECTED) {
  Object.defineProperty(FakeElement.prototype, name, { get() { return this.getAttribute(name) ?? '' }, set(value) { this.setAttribute(name, value) } })
}
for (const name of FLAGS) {
  Object.defineProperty(FakeElement.prototype, name, {
    get() { return this.hasAttribute(name) },
    set(isOn) { isOn ? this.setAttribute(name, name === 'draggable' ? 'true' : '') : this.removeAttribute(name) }
  })
}

export function createPage() {
  const page = { listeners: new Map() }
  page.createElement = (tag) => new FakeElement(tag, page)
  page.body = new FakeElement('body', page)
  page.activeElement = page.body
  page.querySelector = (selector) => page.body.querySelector(selector)
  page.addEventListener = (name, listener, { signal } = {}) => {
    page.listeners.set(name, listener)
    signal?.addEventListener('abort', () => page.listeners.delete(name))
  }
  return page
}

/** The key with its values, so that a test reads what was asked for and not a translation. */
export const text = (key, data) => (data ? `${key}${JSON.stringify(data)}` : key)

/** Finds a button by its label or by its words. */
export const buttonOf = (root, words) => {
  const found = root.querySelectorAll('button').find((node) => (node.getAttribute('aria-label') ?? node.textContent) === words)
  if (!found) throw new Error(`No button "${words}"`)
  return found
}

export const harvey = {
  id: 1, externalId: 'Actor.h', characterName: 'Harvey', playerName: 'Ana', sanity: 60, maxSanity: 99, mythos: 0, dayStart: 60, dayLoss: 0, isDead: false,
  phase: 'sane', insanity: null, bout: null, hasWhisperListener: true
}
export const session = (changed = {}) => ({
  investigation: { id: 7, title: 'A Casa Corbitt', type: 'oneshot' },
  isLive: true, isPaused: false, groupSanity: 60, groupThreshold: 'normal', mythosLevel: 1, isVacuum: false, isPushing: false,
  chase: { isActive: false, role: 'flee', style: 'foot', distance: 3, round: 0 },
  scenes: [{ id: 1, name: 'Porão', kind: 'continuous', isActive: false, hasStings: true }, { id: 2, name: 'Rua', kind: 'sequential', isActive: false, hasStings: false }],
  playlists: [{ id: 3, name: 'Jazz', isPlaying: false, currentTrack: null }],
  loops: [{ id: 4, title: 'Chuva', isPlaying: false, volume: 0.5 }],
  effects: [{ id: 5, title: 'Grito', isPlaying: false }, { id: 6, title: 'Sino', isPlaying: false }],
  submix: { dialogueMode: false, musicMuted: false, ambienceMuted: false, sfxMuted: false, musicVolume: 1, ambienceVolume: 1, sfxVolume: 1 },
  investigators: [harvey],
  ...changed
})
