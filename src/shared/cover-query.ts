const AUDIO_EXTENSION = /\.(mp3|wav|ogg|oga|opus|flac|m4a|aac|webm|aiff?|wma)\b/gi
const ADDRESSES = /\bhttps?:\/\/\S+|\S+@\S+|\b(?:www\.)?[\w-]+\.(?:com|net|org|io|co|br|tv|me|info|ru|de|uk|fm|cc)\b(?:\/\S*)?/gi
/** The names that Freesound gives to its files: number, who sent it, title. */
const FREESOUND = /^\d+__[^_]+(?:_[^_]+)*__/
/** What describes the file, and not what is heard. */
const NOISE = new Set([
  'final', 'master', 'mastered', 'remaster', 'remastered', 'mix', 'mixdown', 'edit', 'edited', 'version', 'versao', 'versão',
  'copy', 'copia', 'cópia', 'draft', 'export', 'bounce', 'loop', 'loopable', 'seamless', 'sfx', 'fx', 'stereo', 'mono', 'hq', 'hd', '4k',
  'official', 'oficial', 'audio', 'áudio', 'video', 'lyrics', 'free', 'royalty', 'download', 'untitled',
  'pixabay', 'freesound', 'zapsplat', 'youtube', 'soundcloud', 'mixkit', 'epidemic', 'bandcamp'
])
const MAX_WORDS = 8

/** A long code, such as a hash or the id of a video. Ordinary words have no digits. */
const isCode = (word: string): boolean =>
  /^\d{3,}$/.test(word) || (word.length >= 6 && /^[\da-f]+$/i.test(word) && /\d/.test(word)) ||
  (word.length >= 10 && /\d/.test(word) && /[a-z]/i.test(word))

/**
 * The words of a title that are worth looking for: it is all that ever goes to the
 * internet by itself. Empty when nothing is left. The words are not translated.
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
    .replace(/[^\p{L}\p{M}\p{N}'’]+/gu, ' ')
    .split(' ')
    .filter((word) => word !== '' && !NOISE.has(word.toLowerCase()) && !/^(?:v|ver|take)\d+$|^bpm$/i.test(word) && !isCode(word))
    .slice(0, MAX_WORDS)
  const query = words.join(' ').slice(0, 100).trim()
  return /\p{L}{2}/u.test(query) ? query : ''
}
