/**
 * `/voice-recipe`: a voice that the Voice Creator of the app imports. The limits and the names of the controls
 * come from the source of the app, so that a change there reaches the bot too.
 */
import { ApplicationCommandOptionType } from 'discord-api-types/v10'
import { voiceStudio as en } from '../../../src/shared/i18n/en-US/voiceStudio.ts'
import { voiceStudio as pt } from '../../../src/shared/i18n/pt-BR/voiceStudio.ts'
import {
  LATER_VOICE_PARAMS, NO_VOICE_TEXTS, QUICK_KNOBS, VOICE_NAME_MAX_LENGTH, VOICE_PARAM_IDS, VOICE_PARAM_RANGES, VOICE_TEXT_IDS, VOICE_TEXTS
} from '../../../src/shared/voice-presets.ts'
import { chance } from './dice.mjs'
import { COLORS, say } from './theme.mjs'

/** As electron/main/ipc/voice-preset.ipc.ts writes and reads it: a test gives the files to that code. */
const FILE_TYPE = 'tenebrisona-voice'
const FILE_VERSION = 1

const NEUTRAL = Object.fromEntries(VOICE_PARAM_IDS.map((id) => [id, VOICE_PARAM_RANGES[id].neutral]))

/** Inside the limits, and on a mark of the control. */
export function snap(id, value) {
  const { min, max, step } = VOICE_PARAM_RANGES[id]
  const marks = Math.round((Math.min(max, Math.max(min, value)) - min) / step)
  return Number((min + marks * step).toFixed(2))
}

export const ARCHETYPES = Object.freeze({
  'deep-one-innsmouth': {
    name: { en: 'Deep One of Innsmouth', pt: 'Profundo de Innsmouth' },
    role: { en: 'Something that came up from the reef', pt: 'Algo que subiu do recife' }, hint: { en: 'Harbors, wells and wet cellars', pt: 'Portos, poços e porões molhados' },
    acting: {
      en: 'Keep the jaw loose and the tongue low. Breathe in with noise before each sentence, as if air were the strange thing. Few words at a time: the bubbles eat the rest.',
      pt: 'Deixe a mandíbula solta e a língua baixa. Puxe o ar com barulho antes de cada frase, como se o ar fosse o estranho. Poucas palavras por vez: as bolhas comem o resto.'
    },
    knobs: ['pitch_semitones', 'bubble_rate', 'bubble_depth'],
    params: { pitch_semitones: -8, formant_shift: -5, bubble_rate: 5, bubble_depth: 0.5, distortion_drive: 0.25, reverb_mix: 0.25, eq_low_db: 4, eq_high_db: -5 }
  },
  'antarctic-1931': {
    name: { en: 'Antarctic Transmission, 1931', pt: 'Transmissão Antártica, 1931' },
    role: { en: 'Radio operator of the expedition', pt: 'Operador de rádio da expedição' }, hint: { en: 'Ice, distance and the last message', pt: 'Gelo, distância e a última mensagem' },
    acting: {
      en: 'Speak flat and high, close to the microphone, and repeat the important words, as whoever does not know if they are heard. Stop in the middle of a sentence. Do not explain why.',
      pt: 'Fale reto e agudo, perto do microfone, e repita as palavras importantes, como quem não sabe se é ouvido. Pare no meio de uma frase. Não explique por quê.'
    },
    knobs: ['radio_mix', 'distortion_drive', 'output_gain'],
    params: { formant_shift: 1, distortion_drive: 0.35, echo_delay_ms: 60, echo_feedback: 0.1, reverb_mix: 0.05, radio_mix: 0.9, eq_low_db: -10, eq_mid_db: 4, eq_high_db: -6, target_lufs: -16 }
  },
  'wall-whisper': {
    name: { en: 'Whisper Behind the Wall', pt: 'Sussurro atrás da Parede' },
    role: { en: 'Who lives between the rooms', pt: 'Quem mora entre os cômodos' }, hint: { en: 'Old houses, attics and asylums', pt: 'Casas antigas, sótãos e asilos' },
    acting: {
      en: 'Whisper with air and no voice, very close to the microphone. Say the name of one player character, and nothing else for a while. The slower, the closer it seems.',
      pt: 'Sussurre só com ar, sem voz, bem perto do microfone. Diga o nome de um personagem, e mais nada por um tempo. Quanto mais devagar, mais perto parece.'
    },
    knobs: ['stereo_spread', 'echo_feedback', 'eq_high_db'],
    params: { pitch_semitones: -1, formant_shift: 2, echo_delay_ms: 180, echo_feedback: 0.35, stereo_spread: 1, reverb_mix: 0.2, eq_low_db: -6, eq_mid_db: -2, eq_high_db: 3, target_lufs: -21, output_gain: 1.1 }
  },
  'abyssal-priest': {
    name: { en: 'Abyssal Priest', pt: 'Sacerdote Abissal' },
    role: { en: 'Voice of the drowned temple', pt: 'Voz do templo afogado' }, hint: { en: 'Rites, sunken cities and dreams', pt: 'Ritos, cidades submersas e sonhos' },
    acting: {
      en: 'Speak from the chest, with one breath for each verse, and end every sentence going down. Leave room for the echo to finish: the temple answers for you.',
      pt: 'Fale do peito, um fôlego para cada verso, e termine cada frase descendo. Deixe espaço para o eco acabar: o templo responde por você.'
    },
    knobs: ['pitch_semitones', 'reverb_mix', 'echo_feedback'],
    params: { pitch_semitones: -6, formant_shift: -6.5, bubble_rate: 1.5, bubble_depth: 0.2, distortion_drive: 0.15, echo_delay_ms: 420, echo_feedback: 0.4, stereo_spread: 0.6, reverb_mix: 0.6, eq_low_db: 5, eq_high_db: -3 }
  },
  'cracked-phonograph-1925': {
    name: { en: 'Cracked Phonograph, 1925', pt: 'Fonógrafo Rachado de 1925' },
    role: { en: 'Whoever recorded the cylinder', pt: 'Quem gravou o cilindro' }, hint: { en: 'Evidence, inheritances and auctions', pt: 'Provas, heranças e leilões' },
    acting: {
      en: 'Speak as people did to a machine: loud, slow and with every syllable. Then repeat the same sentence three times without changing anything. In the fourth, change one word.',
      pt: 'Fale como se falava com uma máquina: alto, devagar e com todas as sílabas. Depois repita a mesma frase três vezes sem mudar nada. Na quarta, troque uma palavra.'
    },
    knobs: ['radio_mix', 'distortion_drive', 'pitch_semitones'],
    params: { pitch_semitones: -1, formant_shift: -1, distortion_drive: 0.55, echo_delay_ms: 90, echo_feedback: 0.15, reverb_mix: 0.1, radio_mix: 0.75, eq_low_db: -8, eq_mid_db: 5, eq_high_db: -9, target_lufs: -16.5 }
  }
})

/** A throat and a place make a voice. Each number is drawn between the two of its range. */
const THROATS = [
  {
    id: 'gills', name: { en: 'Drowned Voice', pt: 'Voz Afogada' }, knob: 'bubble_rate',
    acting: { en: 'Swallow the ends of the words and breathe through the mouth.', pt: 'Engula o fim das palavras e respire pela boca.' },
    ranges: { pitch_semitones: [-9, -5], formant_shift: [-6, -2], bubble_rate: [3, 6], bubble_depth: [0.3, 0.55], distortion_drive: [0.1, 0.3], eq_low_db: [2, 5], eq_high_db: [-6, -3] }
  },
  {
    id: 'ancient', name: { en: 'Ancient Voice', pt: 'Voz Antiga' }, knob: 'formant_shift',
    acting: { en: 'Speak from the chest, slowly, as if the words weighed something.', pt: 'Fale do peito, devagar, como se as palavras pesassem.' },
    ranges: { pitch_semitones: [-10, -6], formant_shift: [-8, -4], distortion_drive: [0.15, 0.35], eq_low_db: [3, 6], eq_high_db: [-4, 0] }
  },
  {
    id: 'husk', name: { en: 'Dry Voice', pt: 'Voz Seca' }, knob: 'formant_shift',
    acting: { en: 'Almost no voice, only air, with the teeth nearly closed.', pt: 'Quase sem voz, só ar, com os dentes quase fechados.' },
    ranges: { pitch_semitones: [-2, 3], formant_shift: [2, 5], distortion_drive: [0.05, 0.2], eq_low_db: [-7, -3], eq_high_db: [1, 4] }
  }
]
const PLACES = [
  {
    id: 'tomb', name: { en: 'from the Tomb', pt: 'da Tumba' }, knob: 'reverb_mix',
    acting: { en: 'Leave silence after each sentence, so that the stone answers.', pt: 'Deixe silêncio depois de cada frase, para a pedra responder.' },
    ranges: { echo_delay_ms: [240, 420], echo_feedback: [0.2, 0.4], stereo_spread: [0.3, 0.6], reverb_mix: [0.4, 0.6] }
  },
  {
    id: 'skull', name: { en: 'inside the Head', pt: 'dentro da Cabeça' }, knob: 'stereo_spread',
    acting: { en: 'Stay close to the microphone and never raise your voice.', pt: 'Fique perto do microfone e nunca levante a voz.' },
    ranges: { echo_delay_ms: [50, 100], echo_feedback: [0.1, 0.25], stereo_spread: [0.8, 1], reverb_mix: [0.05, 0.15] }
  },
  {
    id: 'ice', name: { en: 'across the Ice', pt: 'através do Gelo' }, knob: 'echo_delay_ms',
    acting: { en: 'Call out to somebody very far away, and wait for an answer that does not come.', pt: 'Chame alguém muito longe, e espere uma resposta que não vem.' },
    ranges: { echo_delay_ms: [520, 800], echo_feedback: [0.3, 0.45], stereo_spread: [0.4, 0.8], reverb_mix: [0.2, 0.35] }
  },
  {
    // The band of the radio would hide the bubbles
    id: 'wire', name: { en: 'on the Wire', pt: 'na Linha' }, knob: 'radio_mix', not: 'gills',
    acting: { en: 'Speak as in a bad telephone call: short, and repeating yourself.', pt: 'Fale como numa ligação ruim: pouco, e se repetindo.' },
    ranges: { echo_delay_ms: [40, 80], echo_feedback: [0.05, 0.15], reverb_mix: [0, 0.08], radio_mix: [0.6, 0.95], eq_mid_db: [2, 5] }
  }
]

const pick = (items, random) => items[Math.floor(random() * items.length)]
const join = (a, b, separator) => ({ en: `${a.en}${separator}${b.en}`, pt: `${a.pt}${separator}${b.pt}` })

/** An archetype that nobody wrote, but whose parts go together. */
export function randomArchetype(random = chance) {
  const throat = pick(THROATS, random)
  const place = pick(PLACES.filter(({ not }) => not !== throat.id), random)
  const ranges = Object.entries({ ...throat.ranges, ...place.ranges })
  return {
    name: join(throat.name, place.name, ' '),
    role: { en: 'Something without a name yet', pt: 'Algo ainda sem nome' }, hint: { en: 'Any night', pt: 'Qualquer noite' },
    acting: join(throat.acting, place.acting, ' '),
    knobs: ['pitch_semitones', throat.knob, place.knob],
    params: Object.fromEntries(ranges.map(([id, [from, to]]) => [id, snap(id, from + random() * (to - from))]))
  }
}

/** The whole file, with its texts in the language of who asked. */
export function buildVoiceFile(archetype, locale) {
  const params = Object.fromEntries(VOICE_PARAM_IDS.map((id) => [id, snap(id, archetype.params[id] ?? NEUTRAL[id])]))
  const voice = {
    name: say(locale, archetype.name), quick_knobs: archetype.knobs,
    npc_role: say(locale, archetype.role), campaign_hint: say(locale, archetype.hint), acting_notes: say(locale, archetype.acting),
    ...params
  }
  return { type: FILE_TYPE, version: FILE_VERSION, voice }
}

const isRecord = (value) => typeof value === 'object' && value !== null && !Array.isArray(value)

/** Why the app would refuse a file. Empty when it would import it. */
export function voiceFileProblems(file) {
  if (!isRecord(file) || file.type !== FILE_TYPE || !isRecord(file.voice)) return ['type']
  if (file.version !== FILE_VERSION) return ['version']
  const voice = { ...NO_VOICE_TEXTS, ...LATER_VOICE_PARAMS, ...file.voice }
  const problems = []
  if (typeof voice.name !== 'string' || !voice.name.trim() || voice.name.trim().length > VOICE_NAME_MAX_LENGTH) problems.push('name')
  for (const id of VOICE_TEXT_IDS) if (typeof voice[id] !== 'string' || voice[id].trim().length > VOICE_TEXTS[id]) problems.push(id)
  for (const id of VOICE_PARAM_IDS) {
    const { min, max } = VOICE_PARAM_RANGES[id]
    if (typeof voice[id] !== 'number' || !(voice[id] >= min && voice[id] <= max)) problems.push(id)
  }
  const knobs = voice.quick_knobs
  if (!Array.isArray(knobs) || knobs.length < QUICK_KNOBS.min || knobs.length > QUICK_KNOBS.max || new Set(knobs).size !== knobs.length ||
    !knobs.every((id) => VOICE_PARAM_IDS.includes(id))) problems.push('quick_knobs')
  return problems
}

export const fileNameOf = (name) => `${name.normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'voice'}.json`

const LABELS = {
  pitch_semitones: 'param.pitch', formant_shift: 'param.formant', distortion_drive: 'param.distortion', bubble_rate: 'param.bubbleRate',
  bubble_depth: 'param.bubbleDepth', echo_delay_ms: 'param.echoTime', echo_feedback: 'param.echoRepeat', stereo_spread: 'param.echoSpread',
  reverb_mix: 'param.reverb', radio_mix: 'param.radio', eq_low_db: 'param.low', eq_mid_db: 'param.mid', eq_high_db: 'param.high',
  target_lufs: 'param.leveling', output_gain: 'param.gain'
}
const UNITS = {
  pitch_semitones: ' st', formant_shift: ' st', bubble_rate: '/s', echo_delay_ms: ' ms', eq_low_db: ' dB', eq_mid_db: ' dB', eq_high_db: ' dB', target_lufs: ' LUFS'
}
const BAR = 12

/** How far a control is turned, as a bar and a number. */
export function dial(id, value) {
  const { min, max } = VOICE_PARAM_RANGES[id]
  const filled = Math.round(((value - min) / (max - min)) * BAR)
  const isSigned = min < 0 && max > 0
  const text = UNITS[id] ? `${isSigned && value > 0 ? '+' : ''}${value}${UNITS[id]}` : `${Math.round(value * 100)}%`
  return `${'█'.repeat(filled)}${'░'.repeat(BAR - filled)} ${text}`
}

export function dials(locale, voice) {
  const turned = VOICE_PARAM_IDS.filter((id) => voice[id] !== NEUTRAL[id])
  const label = (id) => say(locale, { en: en[LABELS[id]], pt: pt[LABELS[id]] })
  const width = Math.max(...turned.map((id) => label(id).length))
  return turned.map((id) => `${label(id).padEnd(width)} ${dial(id, voice[id])}`).join('\n')
}

export function buildRecipe(locale, archetype) {
  const file = buildVoiceFile(archetype, locale)
  const filename = fileNameOf(file.voice.name)
  return {
    data: {
      embeds: [{
        title: file.voice.name,
        description: `\`\`\`\n${dials(locale, file.voice)}\n\`\`\``,
        fields: [
          { name: 'Behind the screen', value: archetype.acting.en },
          { name: 'Atrás do escudo', value: archetype.acting.pt },
          {
            name: say(locale, { en: 'To use it', pt: 'Para usar' }),
            value: say(locale, {
              en: `Download the file, then **Liber Azathoth > Voice Creator > ${en.importVoice}**. The app levels it, and you can change everything.`,
              pt: `Baixe o arquivo e vá em **Liber Azathoth > Criador de Vozes > ${pt.importVoice}**. O app nivela o volume, e você pode mudar tudo.`
            })
          }
        ],
        color: COLORS.LAMP
      }],
      attachments: [{ id: 0, filename }]
    },
    files: [{ name: filename, data: `${JSON.stringify(file, null, 2)}\n`, contentType: 'application/json' }]
  }
}

export const voices = {
  commands: [{
    name: 'voice-recipe', description: 'Get a voice for the Voice Creator, ready to import, and how to play it',
    description_localizations: { 'pt-BR': 'Receba uma voz pronta para importar no Criador de Vozes, e como interpretá-la' },
    options: [{
      type: ApplicationCommandOptionType.String, name: 'archetype', description: 'Who is going to speak', description_localizations: { 'pt-BR': 'Quem vai falar' }, required: true,
      choices: [
        ...Object.entries(ARCHETYPES).map(([value, { name }]) => ({ name: name.en, name_localizations: { 'pt-BR': name.pt }, value })),
        { name: 'Let the archives choose', name_localizations: { 'pt-BR': 'Deixe os arquivos escolherem' }, value: 'random' }
      ]
    }]
  }],
  onCommand: {
    'voice-recipe': ({ respond, locale, options, random }) => {
      const { data, files } = buildRecipe(locale, ARCHETYPES[options.archetype] ?? randomArchetype(random))
      return respond.reply(data, files)
    }
  }
}
