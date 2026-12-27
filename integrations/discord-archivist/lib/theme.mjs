/** Colors, addresses and small text helpers that every part of the bot shares. */

/** From DESIGN.md. */
export const COLORS = Object.freeze({
  LAMP: 0xe6bd7d,
  BRASS_BRIGHT: 0xd3b594,
  BRASS: 0xc0a080,
  LINE_CONTROL: 0x806a52,
  BONE: 0xd8cbb8,
  SANITY_BROKEN: 0xec9a6c,
  LIVE_CRIMSON: 0xb8321f,
  SUCCESS_PATINA: 0x8fbcae
})

export const APP_REPO = 'Tenebrisona/tenebrisona-app'
export const WEB_REPO = 'Tenebrisona/tenebrisona-web'
export const APP_URL = `https://github.com/${APP_REPO}`
export const SITE_URL = 'https://tenebrisona.com'

/** The site keeps English at the root and Portuguese under /pt-br/. */
export const siteUrl = (path, pt = false) => `${SITE_URL}${pt ? '/pt-br' : ''}${path}`

/** Discord refuses a message past any of these. */
export const LIMITS = Object.freeze({ title: 256, description: 4096, fieldName: 256, fieldValue: 1024, footer: 2048, button: 80, content: 2000, threadName: 100 })

export const EPHEMERAL = 64

export const isPortugueseLocale = (locale) => typeof locale === 'string' && locale.toLowerCase().startsWith('pt')

/** `{ en, pt }` in the language of who asked. */
export const say = (locale, text) => (isPortugueseLocale(locale) ? text.pt : text.en)

export function clip(text, max) {
  const value = String(text ?? '')
  return value.length <= max ? value : `${value.slice(0, max - 1).trimEnd()}…`
}

/** Text that somebody else wrote, such as the title of an issue: it shows as it is, without links or mentions. */
export const plainText = (text) =>
  String(text ?? '').replace(/\s+/g, ' ').trim().replace(/[\\`*_~|[\]()<>#]/g, '\\$&').replaceAll('@', '@\u200b')

export const linkButton = (label, url) => ({ type: 2, style: 5, label: clip(label, LIMITS.button), url })
export const button = (label, customId, style = 2) => ({ type: 2, style, label: clip(label, LIMITS.button), custom_id: customId })
export const row = (...components) => ({ type: 1, components })

/** An https address without a user or a password in it, or null. */
export function safeUrl(value) {
  const text = String(value ?? '').trim()
  if (!URL.canParse(text)) return null
  const url = new URL(text)
  return url.protocol === 'https:' && !url.username && !url.password ? url.href : null
}
