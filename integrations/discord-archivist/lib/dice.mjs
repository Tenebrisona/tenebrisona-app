/** `/roll`: 1D100 against a skill, with the rules of the 7th edition, and the pushed roll. */
import { randomInt } from 'node:crypto'
import { ApplicationCommandOptionType } from 'discord-api-types/v10'
import { button, COLORS, plainText, row, say } from './theme.mjs'

/** Like `Math.random`, but nobody can guess the next roll from the last ones. */
export const chance = () => randomInt(2 ** 32) / 2 ** 32

export const rollDie = (sides, random = chance) => 1 + Math.floor(random() * sides)

export const thresholds = (skill) => ({ regular: skill, hard: Math.floor(skill / 2), extreme: Math.floor(skill / 5) })

/** 01 always succeeds. A skill under 50 fumbles from 96 on, and the others only with 100. */
export function outcomeOf(roll, skill) {
  if (![roll, skill].every(Number.isInteger) || roll < 1 || roll > 100 || skill < 1 || skill > 99) throw new RangeError(`Cannot compare ${roll} with ${skill}`)
  const { hard, extreme } = thresholds(skill)
  if (roll === 1) return 'critical'
  if (roll === 100 || (skill < 50 && roll >= 96)) return 'fumble'
  if (roll <= extreme) return 'extreme'
  if (roll <= hard) return 'hard'
  return roll <= skill ? 'regular' : 'failure'
}

export const canPush = (outcome) => outcome === 'failure'

const OUTCOMES = {
  critical: { en: 'Critical success', pt: 'Sucesso crítico', color: COLORS.LAMP },
  extreme: { en: 'Extreme success', pt: 'Sucesso extremo', color: COLORS.SUCCESS_PATINA },
  hard: { en: 'Hard success', pt: 'Sucesso bom', color: COLORS.SUCCESS_PATINA },
  regular: { en: 'Regular success', pt: 'Sucesso regular', color: COLORS.BRASS },
  failure: { en: 'Failure', pt: 'Falha', color: COLORS.SANITY_BROKEN },
  fumble: { en: 'Fumble', pt: 'Desastre', color: COLORS.LIVE_CRIMSON }
}

const numbers = (skill) => {
  const { regular, hard, extreme } = thresholds(skill)
  return `${regular} / ${hard} / ${extreme}`
}
const nameOf = (locale, name) => (name ? plainText(name) : say(locale, { en: 'Skill', pt: 'Perícia' }))

/** The name comes back from the title of the first roll, already safe to show. */
export function buildRoll(locale, { roll, skill, name, userId }) {
  const outcome = outcomeOf(roll, skill)
  const { color, ...text } = OUTCOMES[outcome]
  const isPushable = canPush(outcome)
  return {
    embeds: [{
      title: `${nameOf(locale, name)} · ${String(roll).padStart(2, '0')}`,
      description: `**${say(locale, text)}**`,
      fields: [{ name: say(locale, { en: 'Regular / hard / extreme', pt: 'Regular / bom / extremo' }), value: numbers(skill), inline: true }],
      color,
      ...(isPushable && { footer: { text: say(locale, {
        en: 'To push it, say what you do differently, and let the Keeper say what a failure will cost. Luck, Sanity and combat rolls are never pushed.',
        pt: 'Para forçar, diga o que você faz de diferente, e deixe o Guardião dizer o que uma falha vai custar. Sorte, Sanidade e combate nunca se forçam.'
      }) } })
    }],
    components: isPushable ? [row(button('🎲 Forçar a Rolagem / Push the Roll', `roll_push:${userId}:${skill}:${roll}`, 4))] : []
  }
}

export function buildPushedRoll(locale, { roll, first, skill, title }) {
  const outcome = outcomeOf(roll, skill)
  const isSuccess = outcome !== 'failure' && outcome !== 'fumble'
  const { color, ...text } = OUTCOMES[outcome]
  return {
    embeds: [{
      title: `${title} · ${String(first).padStart(2, '0')} → ${String(roll).padStart(2, '0')}`,
      description: [
        `**${say(locale, { en: 'Pushed roll', pt: 'Rolagem forçada' })}: ${say(locale, text)}**`,
        '',
        isSuccess
          ? say(locale, { en: 'It worked this time. Do not get used to it.', pt: 'Desta vez deu certo. Não se acostume.' })
          : say(locale, { en: 'The price was agreed before the dice fell, and now the Keeper collects it. It is much worse than the first failure.', pt: 'O preço foi combinado antes de os dados caírem, e agora o Guardião cobra. É bem pior do que a primeira falha.' })
      ].join('\n'),
      fields: [{ name: say(locale, { en: 'Regular / hard / extreme', pt: 'Regular / bom / extremo' }), value: numbers(skill), inline: true }],
      color,
      footer: { text: say(locale, {
        en: 'In Tenebrisona, hold R while the second die rolls. Then S for success, or F for failure.',
        pt: 'No Tenebrisona, segure R enquanto o segundo dado corre. Depois, S para sucesso ou F para falha.'
      }) }
    }],
    components: []
  }
}

const userOf = (interaction) => (interaction.member?.user ?? interaction.user).id

async function push({ interaction, args: [owner, skill, first], respond, locale, random, once }) {
  if (userOf(interaction) !== owner) {
    return respond.whisper(say(locale, { en: 'Only who rolled can push it.', pt: 'Só quem rolou pode forçar.' }))
  }
  // A roll is pushed once, also for who clicks twice
  if (!once(`push:${interaction.message.id}`)) return respond.deferUpdate()
  const title = interaction.message.embeds[0].title.replace(/ · \d+$/, '')
  await respond.update(buildPushedRoll(locale, { roll: rollDie(100, random), first: Number(first), skill: Number(skill), title }))
}

export const dice = {
  commands: [{
    name: 'roll', description: 'Roll 1D100 against a skill, by the rules of the 7th edition',
    description_localizations: { 'pt-BR': 'Rola 1D100 contra uma perícia, pelas regras da 7ª edição' },
    options: [
      { type: ApplicationCommandOptionType.Integer, name: 'skill', description: 'Value of the skill (1 to 99)', description_localizations: { 'pt-BR': 'Valor da perícia (1 a 99)' }, required: true, min_value: 1, max_value: 99 },
      { type: ApplicationCommandOptionType.String, name: 'name', description: 'Which skill, such as Spot Hidden', description_localizations: { 'pt-BR': 'Qual perícia, como Encontrar' }, max_length: 60 }
    ]
  }],
  onCommand: {
    roll: ({ interaction, options, respond, locale, random }) =>
      respond.reply(buildRoll(locale, { roll: rollDie(100, random), skill: options.skill, name: options.name, userId: userOf(interaction) }))
  },
  onComponent: { roll_push: push }
}
