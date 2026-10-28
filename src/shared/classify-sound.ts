import { singularsOf, termKey } from './sound-dictionary.js'
import type { AssetType } from './types/investigation.types.js'

/** Longer than this, a sound cannot be decoded into memory, so it is never an effect or a voice. */
const MAX_EFFECT_MS = 10 * 60 * 1000
const SHORT_MS = 15 * 1000
const PLACE_MS = 20 * 1000
const SONG_MS = 90 * 1000

export interface SoundClues {
  /** Null when nobody could measure it. */
  duration_ms: number | null
  /** With or without its extension. */
  name: string
  /** Of the file. Only the names of the last two say something. */
  folder: string
  artist: string | null
  album: string | null
}

const list = (words: string) => new Set(words.split(/\s+/))

const WORDS: Readonly<Record<AssetType, ReadonlySet<string>>> = {
  music: list(`music musica musicas song songs soundtrack trilha ost bgm theme tema score melody melodia piano orchestra orquestra symphony sinfonia
    waltz valsa jazz blues ragtime foxtrot charleston nocturne noturno sonata prelude preludio requiem lullaby hymn hino suite concerto
    instrumental album remix band banda track playlist violin violino cello`),
  ambience: list(`ambience ambiences ambient ambiente ambientes ambiencia atmosphere atmosfera atmos background backgrounds drone drones soundscape
    soundscapes roomtone fieldrecording loop loops bed texture textura paisagem`),
  sfx: list(`sfx fx effect effects efeito efeitos oneshot shot foley hit hits impact impacto slam crash bang boom explosion explosao gunshot tiro
    disparo stab stinger whoosh swoosh knock knocking batida click clique creak rangido snap break quebra scream grito thud door porta bell sino
    footstep footsteps passo passos splash punch soco sting riser`),
  voice: list(`voice voices voz vozes vox voiceover vo dialogue dialog dialogo dialogos fala falas speech discurso narration narrator narracao narrador
    spoken monologue monologo quote npc line lines whispered recado mensagem testimony depoimento`)
}
/** A place or the weather: it goes on by itself, unless it is too short for that. */
const PLACES = list(`rain chuva storm tempestade wind vento sea mar ocean oceano waves ondas river rio forest floresta jungle swamp pantano night noite
  city cidade street rua crowd multidao tavern taverna cafe restaurant restaurante market mercado church igreja cave caverna crypt cripta cemetery cemiterio
  library biblioteca hospital station estacao train trem ship navio harbor porto fire fogo fireplace lareira campfire fogueira snow neve blizzard room
  sala birds passaros crickets grilos`)

const wordsOf = (text: string): string[] =>
  termKey(text.replace(/\.\w{2,5}$/, '').replace(/(\p{Ll})(?=\p{Lu})/gu, '$1 ')).split(/[^a-z]+/).filter(Boolean)

const has = (words: readonly string[], known: ReadonlySet<string>) => words.some((word) => singularsOf(word).some((form) => known.has(form)))

/**
 * What a sound most likely is, from what is known before anybody hears it. A file that is too long, or that nobody
 * could measure, is always music or ambience, which play from the disk.
 */
export function classifySound({ duration_ms, name, folder, artist, album }: SoundClues): AssetType {
  const title = wordsOf(name)
  const folders = folder.split(/[\\/]+/).filter(Boolean).slice(-2).flatMap(wordsOf)
  const isLoopOnly = duration_ms === null || duration_ms > MAX_EFFECT_MS
  const length = duration_ms ?? SONG_MS
  // In order of who wins a tie
  const points: Record<AssetType, number> = { voice: 0, sfx: 0, ambience: 0, music: 0 }
  for (const type of Object.keys(points) as AssetType[]) {
    // The name is of this sound, and the folder is of all of them
    if (has(title, WORDS[type])) points[type] += 4
    if (has(folders, WORDS[type])) points[type] += 3
  }
  if (length >= PLACE_MS) points.ambience += has(title, PLACES) ? 3 : has(folders, PLACES) ? 1 : 0
  if (artist && album) points.music += length > SHORT_MS ? 4 : 1
  else if (artist || album) points.music += length > SHORT_MS ? 2 : 0
  if (length <= SHORT_MS) points.sfx += 3
  else if (length < SONG_MS) points.sfx += 1
  else points.music += 1

  const options: AssetType[] = isLoopOnly ? ['ambience', 'music'] : ['voice', 'sfx', 'ambience', 'music']
  return options.reduce((best, type) => (points[type] > points[best] ? type : best))
}
