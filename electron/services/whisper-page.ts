import { createAcoustics } from '../../src/shared/acoustics.js'
import { MESSAGES } from '../../src/shared/i18n/index.js'
import type { Locale } from '../../src/shared/i18n/index.js'
import { LETTER_MAX_LENGTH } from '../../src/shared/types/whisper.types.js'
import { runWhisperClient } from './whisper-client.js'
import type { WhisperClientConfig } from './whisper-client.js'
import { CLOSE_REVOKED } from './whisper-protocol.js'
import { createWhisperPlayer } from './whisper-player.js'
import { WHISPER_PAGE_STYLE } from './whisper-page-style.js'
import { EYE, FIGURES, NERVES, SPLASHES } from './whisper-figures.js'
import { OMEN_SHADERS } from './whisper-omen-shaders.js'
import { createOmens } from './whisper-omens.js'
import { PASSAGE, ROOM } from './whisper-rooms.js'
import { LEATHER, TOOLING } from './whisper-book-art.js'
import { createBook } from './whisper-book.js'
import { createSynth } from './whisper-synth.js'
import { createTomePage } from './whisper-tome.js'

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (char) => ESCAPES[char])

/** JSON that cannot close the script it is written in. */
const asScriptData = (value: unknown) => JSON.stringify(value).replace(/</g, '\\u003c').replace(/\u2028|\u2029/g, '')

export interface WhisperPageOptions {
  /** Of the investigator of this link. It is the only name in the page. */
  name: string
  locale: Locale
  nonce: string
  /** The letters of the titles, as base64 of a WOFF2. Without it, the ones of the phone. */
  titleFont?: string
}

/** Everything is inside: the phone asks for nothing else. What is in the page of the tome comes later, only to who has the link open. */
export function renderWhisperPage({ name, locale, nonce, titleFont }: WhisperPageOptions): string {
  const { hint, volume, needsScript, ...texts } = MESSAGES[locale].seat
  const { tome } = MESSAGES[locale]
  const config: WhisperClientConfig = { texts, tome, revokedCode: CLOSE_REVOKED, omens: OMEN_SHADERS, figures: { people: FIGURES, ...NERVES, eye: EYE, splashes: SPLASHES, room: ROOM, passage: PASSAGE }, book: { leather: LEATHER, tooling: TOOLING } }
  const font = titleFont ? `@font-face{font-family:'IM Fell English';src:url(data:font/woff2;base64,${titleFont}) format('woff2')}` : ''
  return `<!doctype html>
<html lang="${locale}" data-state="loading" data-mood="normal">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#04090a">
<meta name="robots" content="noindex">
<title>${escapeHtml(name)}</title>
<link rel="icon" href="data:,">
<style nonce="${nonce}">${font}${WHISPER_PAGE_STYLE}</style>
</head>
<body>
<main class="tome" aria-label="${escapeHtml(texts.title)}">
<div class="leaf"><canvas id="omen" class="omen" aria-hidden="true"></canvas><div id="page" class="page" tabindex="-1">
<h1 id="name">${escapeHtml(name)}</h1>
<p id="player" class="player" hidden></p>
<div id="dial" class="dial" hidden>
<svg viewBox="0 0 200 200" aria-hidden="true"><circle cx="100" cy="100" r="78"/></svg>
<p class="reading" aria-hidden="true"><span>${escapeHtml(tome.sanity)}</span><strong id="sanity"></strong><span id="sanity-max"></span></p>
<p id="dial-label" class="unseen" role="status"></p>
</div>
<p id="mind" class="mind" role="status"></p>
<div id="deed" class="deed" hidden></div>
<p id="word" class="word" role="status"></p>
<section id="letter" class="letter" aria-live="polite" hidden>
<h2>${escapeHtml(tome.letter)}</h2>
<blockquote id="letter-text"></blockquote>
<button id="erase" type="button">${escapeHtml(tome.erase)}</button>
</section>
<form id="write" class="write" hidden>
<label for="message">${escapeHtml(tome.write)}</label>
<textarea id="message" rows="2" maxlength="${LETTER_MAX_LENGTH}" aria-describedby="note"></textarea>
<button type="submit">${escapeHtml(tome.send)}</button>
<small id="note" role="status">${escapeHtml(tome.writeHint)}</small>
</form>
<p class="hint">${escapeHtml(hint)}</p>
</div></div>
<div class="cover">
<div class="frame" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
<div id="emblem" class="emblem" aria-hidden="true"><svg viewBox="0 0 200 200"><circle cx="100" cy="100" r="80"/><circle class="corona" cx="100" cy="100" r="62"/><circle class="eclipse" cx="100" cy="100" r="46"/></svg></div>
<p id="plate" class="plate">${escapeHtml(name)}</p>
<p class="intro">${escapeHtml(tome.intro)}</p>
</div>
</main>
<canvas id="book" class="book" aria-hidden="true" hidden></canvas>
<footer class="clasp">
<div class="action"><button id="connect" type="button" hidden></button></div>
<div class="foot">
<p class="state"><span class="mark" aria-hidden="true"></span><span id="state" role="status" aria-live="polite" tabindex="-1"></span></p>
<div class="volume"><label for="volume"><span class="unseen">${escapeHtml(volume)}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9zM16.5 9a4 4 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11"/></svg></label>
<input id="volume" type="range" min="0" max="100" step="1" value="60"><output id="volume-value" for="volume"></output></div>
</div>
<noscript>${escapeHtml(needsScript)}</noscript>
</footer>
<script nonce="${nonce}">(${runWhisperClient})(${asScriptData(config)},${createWhisperPlayer},${createSynth},${createAcoustics},${createTomePage},${createOmens},${createBook})</script>
</body>
</html>`
}
