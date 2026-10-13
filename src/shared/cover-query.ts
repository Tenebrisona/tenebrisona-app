import type { Mood } from './asset-metadata.js'
import { singularsOf, SOUND_TERMS, termKey } from './sound-dictionary.js'
import type { CoverStyle } from './types/ipc.js'

const AUDIO_EXTENSION = /\.(mp3|wav|ogg|oga|opus|flac|m4a|aac|webm|aiff?|wma)\b/gi
const ADDRESSES = /\bhttps?:\/\/\S+|\S+@\S+|\b(?:www\.)?[\w-]+\.(?:com|net|org|io|co|br|tv|me|info|ru|de|uk|fm|cc)\b(?:\/\S*)?/gi
/** The names that Freesound gives to its files: number, who sent it, title. */
const FREESOUND = /^\d+__[^_]+(?:_[^_]+)*__/
/** What describes the file, and not what is heard. */
const NOISE = new Set([
  'final', 'master', 'mastered', 'remaster', 'remastered', 'mix', 'mixdown', 'edit', 'edited', 'version', 'versao', 'versão',
  'copy', 'copia', 'cópia', 'draft', 'export', 'bounce', 'loop', 'loopable', 'seamless', 'sfx', 'fx', 'stereo', 'mono', 'hq', 'hd', '4k',
  'alt', 'var', 'take', 'sound', 'sounds', 'som', 'sons', 'effect', 'effects', 'efeito', 'efeitos', 'ambience', 'ambiente', 'fundo', 'trilha',
  'track', 'bgm', 'ost', 'theme', 'tema', 'oneshot', 'dry', 'wet', 'close', 'distant', 'far', 'short', 'long', 'sample', 'samples',
  'clip', 'clips', 'pack', 'official', 'oficial', 'audio', 'áudio', 'video', 'lyrics', 'free', 'royalty', 'download', 'untitled',
  'pixabay', 'freesound', 'zapsplat', 'youtube', 'soundcloud', 'mixkit', 'epidemic', 'bandcamp'
])
/** Before or after one of these, a shot is what is heard. Alone, it may be a gun too. */
const ARMS = /^(?:gun|pistol|rifle|revolver|cannon|musket|arrow|bow|tiro)s?$/i
const MAX_WORDS = 8

/** What joins the other words, in the two languages. */
const JOINTS = new Set(['a', 'as', 'o', 'os', 'e', 'de', 'da', 'do', 'das', 'dos', 'em', 'na', 'no', 'nas', 'nos', 'um', 'uma', 'com', 'para', 'ao',
  'the', 'an', 'of', 'in', 'on', 'at', 'and', 'with', 'to', 'by', 'for', 'from'])

/** "HeavyRain" and "heavyRain" are two words. */
const splitCase = (word: string): string => word.replace(/(\p{Ll})(?=\p{Lu})/gu, '$1 ').replace(/(\p{Lu})(?=\p{Lu}\p{Ll})/gu, '$1 ')
/** "Rain02" is the second take of a rain, and not a code. */
const dropTake = (word: string): string => word.replace(/^(\p{L}{3,})\d{1,2}$/u, '$1')

const isNoise = (word: string, index: number, words: string[]): boolean => {
  if (!/^shots?$/i.test(word)) return NOISE.has(word.toLowerCase())
  return words.length > 1 && !ARMS.test(words[index - 1] ?? '') && !ARMS.test(words[index + 1] ?? '')
}

/** A long code, such as a hash or the id of a video. Ordinary words have no digits. */
const isCode = (word: string): boolean =>
  /^\d{3,}$/.test(word) || (word.length >= 6 && /^[\da-f]+$/i.test(word) && /\d/.test(word)) ||
  (word.length >= 10 && /\d/.test(word) && /[a-z]/i.test(word))

/**
 * The words of a title that are worth looking for: it is all that ever goes to the
 * internet by itself, besides the words of the dictionary. Empty when nothing is left. The words are not translated.
 */
export function coverQuery(title: string): string {
  const name = title.normalize('NFC').replace(ADDRESSES, ' ').trim()
  // A title should never be a path, but its folders may have the name of a person
  const isPath = /^(?:[a-z]:|~|\.{0,2}\/)|\\|\/.*\//i.test(name)
  const words = (isPath ? name.split(/[\\/]/).at(-1)! : name)
    .replace(FREESOUND, '')
    .replace(AUDIO_EXTENSION, ' ')
    .replace(/[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}/gi, ' ')
    .replace(/\b\d+(?:[.,]\d+)?[\s_-]*(?:bpm|kbps|khz|hz|bits?|db)\b/gi, ' ')
    .replace(/^\W*\d{1,3}(?=[\s._)-])/, ' ')
    .replace(/\bone[\s_-]*shots?(?![\p{L}\p{M}])/giu, ' ')
    .replace(/[^\p{L}\p{M}\p{N}'’]+/gu, ' ')
    .split(' ')
    .filter((word) => word !== '' && !/^(?:v|ver|take|tk)\d+$|^bpm$|^\d+$/i.test(word))
    .map(dropTake)
    .filter((word) => !isCode(word))
    .flatMap((word) => splitCase(word).split(' '))
    .filter((word, index, all) => !isNoise(word, index, all))
    .slice(0, MAX_WORDS)
  // Taking a word out may leave "de chuva"
  while (words.length > 0 && JOINTS.has(words[0].toLowerCase())) words.shift()
  while (words.length > 0 && JOINTS.has(words.at(-1)!.toLowerCase())) words.pop()
  const query = words.join(' ').slice(0, 100).trim()
  return /\p{L}{2}/u.test(query) ? query : ''
}

type Term = (typeof SOUND_TERMS)[number]

const LONGEST_TERM = Math.max(...SOUND_TERMS.flatMap(([pt, en]) => [pt.split(' ').length, en.split(' ').length]))

/** The Portuguese comes first: "bar" and "radio" are the same in both, and the others do not meet. */
const TERMS = new Map<string, Term>()
for (const language of [0, 1] as const) for (const term of SOUND_TERMS) if (!TERMS.has(term[language])) TERMS.set(term[language], term)

const findTerm = (words: readonly string[]): Term | undefined => {
  const start = words.slice(0, -1).map((word) => `${word} `).join('')
  for (const last of singularsOf(words.at(-1)!)) {
    const term = TERMS.get(start + last)
    if (term) return term
  }
}

/** Each word that matters, with its term when the dictionary has one. */
function readTerms(text: string): { word: string; term: Term | undefined }[] {
  const words = text.split(' ')
  const keys = words.map(termKey)
  const found: { word: string; term: Term | undefined }[] = []
  for (let at = 0; at < words.length; ) {
    let length = Math.min(LONGEST_TERM, words.length - at)
    while (length > 1 && !findTerm(keys.slice(at, at + length))) length--
    if (length > 1 || !JOINTS.has(keys[at])) found.push({ word: words[at], term: findTerm(keys.slice(at, at + length)) })
    at += length
  }
  return found
}

/** What a music without a clear title looks like. */
const MOOD_IMAGES: Readonly<Record<Mood, string>> = {
  calm: 'calm landscape', melancholic: 'melancholy', mysterious: 'moonlight fog', tense: 'dark storm', ominous: 'dark ruins', frantic: 'battle',
  triumphant: 'triumph', sacred: 'cathedral', festive: 'festival dance'
}

export interface CoverQueryOptions {
  style?: CoverStyle
  mood?: Mood | null
}

/**
 * What to look for, best first: in English and as an image, as the title says, and only its two main words. The
 * next one is only for when nobody has the one before. Only words of the title and of the dictionary are here.
 */
export function coverQueries(title: string, { style = 'all', mood = null }: CoverQueryOptions = {}): string[] {
  const clean = coverQuery(title)
  const terms = clean ? readTerms(clean) : []
  const things = terms.flatMap(({ term }) => (term?.[2] ? [term] : []))
  // A museum describes what it has in plain words, and a photographer describes the scene
  const alone = things.length === 1 && style !== 'art' ? things[0][2]! : null
  const inEnglish = (things.length > 0 ? things.map((term) => term[1]) : terms.some(({ term }) => term) ? terms.map(({ word, term }) => term?.[1] ?? word) : [])
  const expanded = alone ?? inEnglish.slice(0, 4).join(' ')

  const main = things.length > 0 ? things.map((term) => term[1]) : terms.map(({ word, term }) => term?.[1] ?? word).filter((word) => word.length > 2)
  const relaxed = main.length <= 2 ? main : main.filter((word) => [...main].sort((a, b) => b.length - a.length).slice(0, 2).includes(word))
  const queries = [expanded || (mood ? MOOD_IMAGES[mood] : ''), clean, relaxed.slice(0, 2).join(' '), clean && mood ? MOOD_IMAGES[mood] : '']
  return queries.filter((query, index) => query !== '' && queries.findIndex((other) => other.toLowerCase() === query.toLowerCase()) === index)
}

/**
 * The same, for what the Keeper wrote: their own words come first, unless the dictionary knows all of them and they
 * are in Portuguese, because the providers answer in English.
 */
export function typedQueries(text: string, style: CoverStyle): string[] {
  const queries = coverQueries(text, { style })
  const terms = readTerms(text.trim().replace(/\s+/g, ' '))
  const isTranslated = terms.length > 0 && terms.every(({ term }) => term) && terms.some(({ word, term }) => !singularsOf(termKey(word)).includes(term![1]))
  return [...new Set(isTranslated ? [...queries, text] : [text, ...queries])]
}
