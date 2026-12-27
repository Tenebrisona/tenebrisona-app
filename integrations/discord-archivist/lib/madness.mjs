/** `/bout` and `/sanity`: the rules of the book, and what Tenebrisona does with them. */
import { ApplicationCommandOptionType } from 'discord-api-types/v10'
import { createMind, hasSonicScar, sanityReducer } from '../../../src/state/sanity-rules.ts'
import { rollDie } from './dice.mjs'
import { COLORS, say } from './theme.mjs'

/** The names of the app (src/shared/i18n/): a test compares both. */
export const PATHS = {
  off: { en: 'Still', pt: 'Fixo' },
  pass_behind: { en: 'Cross behind your back', pt: 'Atravessar pelas costas' },
  orbit: { en: 'Prowl 360°', pt: 'Rondar 360°' },
  stalk_nape: { en: 'Creep up to the nape', pt: 'Aproximar pela nuca' },
  retreat: { en: 'Flee into the dark', pt: 'Fugir para o escuro' },
  overhead: { en: 'Over the ceiling', pt: 'Sobre o teto' },
  corners: { en: 'Around the corners', pt: 'Pelos cantos' }
}
export const ACOUSTICS = {
  original: { en: 'Original', pt: 'Original' },
  door: { en: 'Behind the Door', pt: 'Atrás da Porta' },
  gramophone: { en: 'Gramophone 1925', pt: 'Gramofone 1925' },
  telephone: { en: 'Arkham Telephone', pt: 'Telefone de Arkham' },
  rlyeh: { en: "Sunken in R'lyeh", pt: "Submerso em R'lyeh" },
  crypt: { en: 'Muffled Crypt', pt: 'Cripta Abafada' }
}
const LEVELS = { 1: 'I (`Q`)', 2: 'II (`W`)', 3: 'III (`E`)' }

/** A scene to set in the app: `{ level, vacuum, acoustics, path }`, with the hint of when to use the Vacuum. */
export const ambienceField = (locale, { level, vacuum, acoustics, path }) => ({
  name: say(locale, { en: 'How to stage it in Tenebrisona', pt: 'Como ambientar no Tenebrisona' }),
  value: [
    `**Mythos Meter:** ${LEVELS[level]}`,
    `**${say(locale, { en: 'Vacuum', pt: 'Vácuo' })} (\`V\`):** ${say(locale, vacuum)}`,
    `**${say(locale, { en: 'Acoustics', pt: 'Acústica' })}:** ${say(locale, ACOUSTICS[acoustics])}`,
    `**${say(locale, { en: '3D movement', pt: 'Movimento 3D' })}:** ${say(locale, PATHS[path])}`
  ].join('\n')
})

/**
 * In the order of the 1D10. The rules are in our own words. `music` and `path` are what the app does by itself
 * (src/shared/psychological.ts): a test compares both.
 */
export const BOUTS = Object.freeze([
  {
    kind: 'amnesia', name: { en: 'Amnesia', pt: 'Amnésia' },
    rule: { en: 'The last hours are gone. The investigator only remembers the last place where they felt safe, and does not know how they got here.', pt: 'As últimas horas sumiram. O investigador só lembra do último lugar em que se sentiu seguro, e não sabe como chegou aqui.' },
    music: { level: 0.15, muffled: true, distorted: false }, path: 'retreat',
    vacuum: { en: 'for the second in which they ask who you are', pt: 'no segundo em que a pessoa pergunta quem são vocês' }, level: 1, acoustics: 'door'
  },
  {
    kind: 'psychosomatic_disability', name: { en: 'Psychosomatic Disability', pt: 'Deficiência Psicossomática' },
    rule: { en: 'The body gives up without a wound: the eyes, the ears or a limb stop answering.', pt: 'O corpo desiste sem ferida nenhuma: os olhos, os ouvidos ou um membro param de responder.' },
    music: { level: 0.5, muffled: true, distorted: false }, path: 'off',
    vacuum: { en: 'when the sense goes away, before the ringing', pt: 'quando o sentido se apaga, antes do zumbido' }, level: 2, acoustics: 'rlyeh'
  },
  {
    kind: 'violence', name: { en: 'Violence', pt: 'Violência' },
    rule: { en: 'Everything near becomes a target, friends included. There is no plan, only fury.', pt: 'Tudo o que está perto vira alvo, inclusive os amigos. Não há plano, só fúria.' },
    music: { level: 0.9, muffled: false, distorted: true }, path: 'stalk_nape',
    vacuum: { en: 'only at the end, when they see what they did', pt: 'só no fim, quando a pessoa vê o que fez' }, level: 3, acoustics: 'original'
  },
  {
    kind: 'paranoia', name: { en: 'Paranoia', pt: 'Paranoia' },
    rule: { en: 'Everybody is part of it. The investigator hides, accuses and trusts nobody.', pt: 'Todos fazem parte disso. O investigador se esconde, acusa e não confia em ninguém.' },
    music: { level: 0.12, muffled: true, distorted: false }, path: 'pass_behind',
    vacuum: { en: 'no: the app already leaves the table almost silent, and the Vacuum would hold the steps back', pt: 'não: o app já deixa a mesa quase muda, e o Vácuo seguraria os passos' }, level: 1, acoustics: 'door'
  },
  {
    kind: 'significant_person', name: { en: 'Significant Person', pt: 'Pessoa Significativa' },
    rule: { en: 'Somebody in the scene becomes the person who matters most to the investigator, who treats them as such.', pt: 'Alguém na cena vira a pessoa mais importante da vida do investigador, que a trata como tal.' },
    music: { level: 0.35, muffled: true, distorted: false }, path: 'stalk_nape',
    vacuum: { en: 'when the wrong name is said out loud', pt: 'quando o nome errado é dito em voz alta' }, level: 1, acoustics: 'gramophone'
  },
  {
    kind: 'faint', name: { en: 'Faint', pt: 'Desmaio' },
    rule: { en: 'The mind turns off the light, and the investigator falls.', pt: 'A mente apaga a luz, e o investigador cai.' },
    music: { level: 0.2, muffled: true, distorted: false }, path: 'off',
    vacuum: { en: 'as the body hits the floor', pt: 'quando o corpo bate no chão' }, level: 2, acoustics: 'rlyeh'
  },
  {
    kind: 'flee', name: { en: 'Flee in Panic', pt: 'Fuga em Pânico' },
    rule: { en: 'Away from here, by any way, even in the only car and without the others.', pt: 'Para longe daqui, por qualquer meio, mesmo no único carro e sem os outros.' },
    music: { level: 0.9, muffled: false, distorted: true }, path: 'retreat',
    vacuum: { en: 'no: open the Chase tab (`P`) and keep the pulse', pt: 'não: abra a aba Perseguição (`P`) e mantenha o pulso' }, level: 3, acoustics: 'original'
  },
  {
    kind: 'hysteria', name: { en: 'Hysterics', pt: 'Histeria' },
    rule: { en: 'Laughter, tears or screams that do not stop, and that anything near can hear.', pt: 'Riso, choro ou gritos que não param, e que qualquer coisa por perto pode ouvir.' },
    music: { level: 0.45, muffled: true, distorted: false }, path: 'orbit',
    vacuum: { en: 'when the laughter stops by itself', pt: 'quando o riso para sozinho' }, level: 2, acoustics: 'crypt'
  },
  {
    kind: 'phobia', name: { en: 'Phobia', pt: 'Fobia' },
    rule: { en: 'A new fear, and what causes it seems to be right there. `/phobia` suggests one.', pt: 'Um medo novo, e o que o causa parece estar ali. O `/phobia` sugere um.' },
    music: { level: 0.4, muffled: true, distorted: false }, path: 'stalk_nape',
    vacuum: { en: 'before they turn around to look', pt: 'antes de a pessoa se virar para olhar' }, level: 2, acoustics: 'crypt'
  },
  {
    kind: 'mania', name: { en: 'Mania', pt: 'Mania' },
    rule: { en: 'A new compulsion, which has to be obeyed now. `/mania` suggests one.', pt: 'Uma compulsão nova, que precisa ser obedecida agora. O `/mania` sugere uma.' },
    music: { level: 0.9, muffled: false, distorted: true }, path: 'orbit',
    vacuum: { en: 'when somebody interrupts the ritual', pt: 'quando alguém interrompe o ritual' }, level: 2, acoustics: 'gramophone'
  }
])

function musicText(locale, { level, muffled, distorted }) {
  const parts = [say(locale, { en: `at ${Math.round(level * 100)}%`, pt: `a ${Math.round(level * 100)}%` })]
  if (muffled) parts.push(say(locale, { en: 'muffled', pt: 'abafada' }))
  if (distorted) parts.push(say(locale, { en: 'distorted', pt: 'distorcida' }))
  return parts.join(', ')
}

export function buildBout(locale, { number, rounds }) {
  const bout = BOUTS[number - 1]
  return {
    embeds: [{
      title: `${say(locale, { en: 'Table VII', pt: 'Tabela VII' })}, ${number}: ${say(locale, bout.name)}`,
      description: say(locale, bout.rule),
      fields: [
        { name: say(locale, { en: 'How long', pt: 'Quanto dura' }), value: say(locale, { en: `${rounds} ${rounds === 1 ? 'round' : 'rounds'} (1D10)`, pt: `${rounds} ${rounds === 1 ? 'rodada' : 'rodadas'} (1D10)` }), inline: true },
        { name: say(locale, { en: 'Music during the bout', pt: 'Música durante o surto' }), value: musicText(locale, bout.music), inline: true },
        ambienceField(locale, bout)
      ],
      color: COLORS.LIVE_CRIMSON,
      footer: { text: say(locale, {
        en: 'In Live, choose this bout and press Start bout: the music and the strikes follow by themselves until you end it.',
        pt: 'No Ao Vivo, escolha este surto e aperte Iniciar surto: a música e os golpes seguem sozinhos até você encerrar.'
      }) }
    }]
  }
}

/** The limits of the app (src/state/group-sanity.ts): a test compares both. */
const TIERS = [
  { from: 50, id: 'normal', name: { en: 'Clean sound', pt: 'Som limpo' }, color: COLORS.SUCCESS_PATINA, sound: { en: 'The music plays as it was recorded.', pt: 'A música toca como foi gravada.' } },
  { from: 20, id: 'stressed', name: { en: 'Shaken', pt: 'Abalado' }, color: COLORS.LAMP, sound: { en: 'A little out of tune, with an echo that stays.', pt: 'Um pouco desafinada, com um eco que fica.' } },
  { from: 10, id: 'broken', name: { en: 'Broken', pt: 'Quebrado' }, color: COLORS.SANITY_BROKEN, sound: { en: 'It skips like a scratched record, with whispers underneath.', pt: 'Falha como um disco riscado, com sussurros por baixo.' } },
  { from: 0, id: 'abyss', name: { en: 'In the abyss', pt: 'No abismo' }, color: COLORS.LIVE_CRIMSON, sound: { en: 'The music sinks, and the whispers come close.', pt: 'A música afunda, e os sussurros chegam perto.' } }
]
export const tierOf = (points) => TIERS.find(({ from }) => points >= from)

/** What one loss does to a mind that starts the day with these points, by the rules of the app itself. */
export function explainLoss(points, loss) {
  const mind = sanityReducer(createMind(points), { type: 'sanity_lost', amount: loss })
  const { phase } = mind
  if (phase.name === 'permanent') return { left: mind.sanity, result: 'permanent' }
  if (hasSonicScar(mind)) return { left: mind.sanity, result: 'indefinite' }
  return { left: mind.sanity, result: phase.name === 'int_check' ? 'int_check' : 'none' }
}

const RESULTS = {
  none: { en: 'No bout. The loss is a small shock, and the day goes on.', pt: 'Sem surto. A perda é um abalo, e o dia segue.' },
  int_check: { en: 'Five or more at once: roll INT. **Passing** is the bad result: temporary insanity for 1D10 hours, starting with a bout (`/bout`).', pt: 'Cinco ou mais de uma vez: role INT. **Passar** é o resultado ruim: insanidade temporária por 1D10 horas, começando por um surto (`/bout`).' },
  indefinite: { en: 'A fifth of the Sanity of the day: indefinite insanity, starting with a bout (`/bout`). The app leaves a **Sonic Scar** under the music.', pt: 'Um quinto da Sanidade do dia: insanidade indefinida, começando por um surto (`/bout`). O app deixa uma **Cicatriz Sonora** sob a música.' },
  permanent: { en: 'Nothing is left. The investigator now belongs to the Keeper.', pt: 'Não sobrou nada. O investigador agora pertence ao Guardião.' }
}

export function buildSanity(locale, points, loss) {
  const outcome = loss ? explainLoss(points, loss) : null
  const left = outcome?.left ?? points
  const tier = tierOf(left)
  const fifth = Math.max(1, Math.ceil(points / 5))
  return {
    embeds: [{
      title: `${say(locale, { en: 'Sanity', pt: 'Sanidade' })}: ${outcome ? `${points} → ${left}` : points}`,
      description: `**${say(locale, tier.name)}.** ${say(locale, tier.sound)}`,
      fields: [
        ...(outcome ? [{ name: say(locale, { en: `A loss of ${loss}`, pt: `Uma perda de ${loss}` }), value: say(locale, RESULTS[outcome.result]) }] : []),
        ...(!outcome && points > 0 ? [{
          name: say(locale, { en: 'What to watch today', pt: 'O que vigiar hoje' }),
          value: say(locale, {
            en: `**5** at once asks for INT. **${fifth}** in one day, a fifth of ${points}, is indefinite insanity.`,
            pt: `**5** de uma vez pede INT. **${fifth}** em um dia, um quinto de ${points}, é insanidade indefinida.`
          })
        }] : [])
      ],
      color: tier.color,
      footer: { text: say(locale, {
        en: 'The sound follows the Sanity of the group. The limits of 50, 20 and 10 are of the app, not of the book. Ctrl+Z undoes the last loss.',
        pt: 'O som segue a Sanidade do grupo. Os limites de 50, 20 e 10 são do app, não do livro. Ctrl+Z desfaz a última perda.'
      }) }
    }]
  }
}

const { Integer: INTEGER } = ApplicationCommandOptionType
export const madness = {
  commands: [
    {
      name: 'bout', description: 'Roll a bout of madness (Table VII) and see how to stage it',
      description_localizations: { 'pt-BR': 'Sorteia um surto de loucura (Tabela VII) e mostra como ambientar' },
      options: [{ type: INTEGER, name: 'number', description: 'A result you already have (1 to 10)', description_localizations: { 'pt-BR': 'Um resultado que você já tem (1 a 10)' }, min_value: 1, max_value: 10 }]
    },
    {
      name: 'sanity', description: 'See what a Sanity value sounds like, and what a loss would do',
      description_localizations: { 'pt-BR': 'Mostra como uma Sanidade soa, e o que uma perda faria' },
      options: [
        { type: INTEGER, name: 'points', description: 'Sanity at the start of the day (0 to 99)', description_localizations: { 'pt-BR': 'Sanidade no início do dia (0 a 99)' }, required: true, min_value: 0, max_value: 99 },
        { type: INTEGER, name: 'loss', description: 'Points lost at once', description_localizations: { 'pt-BR': 'Pontos perdidos de uma vez' }, min_value: 1, max_value: 99 }
      ]
    }
  ],
  onCommand: {
    bout: ({ respond, locale, options, random }) => respond.reply(buildBout(locale, { number: options.number ?? rollDie(10, random), rounds: rollDie(10, random) })),
    sanity: ({ respond, locale, options }) => respond.reply(buildSanity(locale, options.points, options.loss))
  }
}
