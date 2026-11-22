import { createAcoustics } from '../../src/shared/acoustics.js'
import { MESSAGES } from '../../src/shared/i18n/index.js'
import type { Locale } from '../../src/shared/i18n/index.js'
import { runWhisperClient } from './whisper-client.js'
import type { WhisperClientConfig } from './whisper-client.js'
import { CLOSE_REVOKED } from './whisper-protocol.js'
import { createWhisperPlayer } from './whisper-player.js'
import { createSynth } from './whisper-synth.js'

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (char) => ESCAPES[char])

/** JSON that cannot close the script it is written in. */
const asScriptData = (value: unknown) => JSON.stringify(value).replace(/</g, '\\u003c').replace(/\u2028|\u2029/g, '')

/** The colors are the ones of tokens.css, which the page cannot read; the test compares them. */
const STYLE = `
:root{--backdrop:#04090a;--ink:#0a1416;--sunken:#100d0b;--leather:#15110e;--surface:#1d1814;--bone-bright:#ece2d0;--bone:#d8cbb8;--bone-dim:#a89a86;
--line:#4a3b2c;--line-control:#806a52;--brass:#c0a080;--brass-bright:#d3b594;--brass-dim:#6b5842;--lamp:#e6bd7d;--success:#8fbcae;--danger:#f0c4b4;color-scheme:dark}
*{box-sizing:border-box}
html{height:100%;background:var(--backdrop);-webkit-text-size-adjust:100%}
body{margin:0;min-height:100%;min-height:100dvh;display:flex;flex-direction:column;justify-content:space-between;gap:2rem;
padding:max(2rem,env(safe-area-inset-top)) 1.5rem max(1.5rem,env(safe-area-inset-bottom));
background:linear-gradient(to bottom,var(--ink),var(--backdrop));color:var(--bone);
font:1rem/1.45 'Source Sans 3','Segoe UI',system-ui,sans-serif;touch-action:manipulation}
main,footer{width:100%;max-width:26rem;margin-inline:auto}
main{flex:1;display:flex;flex-direction:column;justify-content:center}
h1{margin:0;padding-bottom:1rem;font:400 2.125rem/1.2 'IM Fell English',Georgia,serif;color:var(--bone-bright);overflow-wrap:anywhere;
border-bottom:1px solid;border-image:linear-gradient(to right,var(--brass-dim),var(--line) 55%,transparent) 1}
.state{display:flex;align-items:center;gap:.75rem;min-height:3.5rem;margin:.75rem 0 .25rem;font-size:1.125rem}
.mark{flex:none;width:.875rem;height:.875rem;border:2px solid var(--line-control);border-radius:50%}
#state:focus{outline:none}
[data-state=connected] .mark{border-color:var(--success);background:var(--success)}
[data-state=connecting] .mark,[data-state=reconnecting] .mark{border:2px dashed var(--lamp);animation:turn 3s linear infinite}
[data-state=blocked] .mark{border-color:var(--lamp);border-radius:0}
[data-state=blocked] .state{color:var(--lamp)}
[data-state=revoked] .mark,[data-state=unsupported] .mark{height:0;border-width:0 0 2px;border-color:var(--danger);border-radius:0}
[data-state=revoked] .state,[data-state=unsupported] .state{color:var(--danger)}
@keyframes turn{to{transform:rotate(1turn)}}
.action{min-height:4.5rem}
button{width:100%;min-height:4.5rem;padding:.75rem 1rem;border:1px solid var(--brass-dim);border-radius:6px;
background:linear-gradient(to bottom,var(--brass-bright),var(--brass) 55%);color:var(--leather);font:inherit;font-size:1.25rem;font-weight:600;cursor:pointer}
button:active{background:var(--brass)}
:focus-visible{outline:3px solid var(--lamp);outline-offset:3px}
.hint{margin:0 0 1.5rem;color:var(--bone-dim)}
[data-state=revoked] .hint,[data-state=unsupported] .hint{display:none}
.volume{display:flex;justify-content:space-between;gap:1rem}
output{font-feature-settings:'tnum','lnum';color:var(--bone-bright)}
input{appearance:none;-webkit-appearance:none;width:100%;height:3rem;margin:0;background:transparent;border-radius:6px;cursor:pointer}
input::-webkit-slider-runnable-track{height:.5rem;border:1px solid var(--line-control);border-radius:3px;
background:linear-gradient(to right,var(--brass) var(--fill,60%),var(--sunken) var(--fill,60%))}
input::-webkit-slider-thumb{-webkit-appearance:none;width:1.5rem;height:1.5rem;margin-top:calc(-.5rem - 1px);border:1px solid var(--leather);border-radius:50%;background:var(--brass-bright)}
input::-moz-range-track{height:.5rem;border:1px solid var(--line-control);border-radius:3px;background:var(--sunken)}
input::-moz-range-progress{height:.5rem;border-radius:3px;background:var(--brass)}
input::-moz-range-thumb{width:1.5rem;height:1.5rem;border:1px solid var(--leather);border-radius:50%;background:var(--brass-bright)}
[hidden]{display:none}
@media (max-height:30rem){body{gap:1rem;padding-top:1rem}main{justify-content:flex-start}}
@media (prefers-reduced-motion:reduce){.mark{animation:none!important}}
`

export interface WhisperPageOptions {
  /** Of the investigator of this link. It is the only name in the page. */
  name: string
  locale: Locale
  nonce: string
}

/** Everything is inside: the phone asks for nothing else. */
export function renderWhisperPage({ name, locale, nonce }: WhisperPageOptions): string {
  const { hint, volume, needsScript, ...texts } = MESSAGES[locale].seat
  const config: WhisperClientConfig = { texts, revokedCode: CLOSE_REVOKED }
  return `<!doctype html>
<html lang="${locale}" data-state="loading">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#0a1416">
<meta name="robots" content="noindex">
<title>${escapeHtml(name)}</title>
<link rel="icon" href="data:,">
<style nonce="${nonce}">${STYLE}</style>
</head>
<body>
<main aria-label="${escapeHtml(texts.title)}">
<h1 id="name">${escapeHtml(name)}</h1>
<p class="state"><span class="mark" aria-hidden="true"></span><span id="state" role="status" aria-live="polite" tabindex="-1"></span></p>
<p class="hint">${escapeHtml(hint)}</p>
<div class="action"><button id="connect" type="button" hidden></button></div>
<noscript>${escapeHtml(needsScript)}</noscript>
</main>
<footer>
<div class="volume"><label for="volume">${escapeHtml(volume)}</label><output id="volume-value" for="volume"></output></div>
<input id="volume" type="range" min="0" max="100" step="1" value="60">
</footer>
<script nonce="${nonce}">(${runWhisperClient})(${asScriptData(config)},${createWhisperPlayer},${createSynth},${createAcoustics})</script>
</body>
</html>`
}
