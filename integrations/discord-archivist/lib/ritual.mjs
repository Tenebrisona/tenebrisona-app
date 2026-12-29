/** A challenge of sound for each week, in #soundcraft-and-scenes. The places and the rules are ours. */
import { send } from './messages.mjs'
import { COLORS } from './theme.mjs'

const DAY = 24 * 3_600_000

const PLACES = [
  ['A lighthouse that still turns, with nobody inside', 'Um farol que ainda gira, sem ninguém dentro'],
  ['The archive of a hospital that burned down', 'O arquivo de um hospital que pegou fogo'],
  ['A night train that does not stop where it should', 'Um trem noturno que não para onde deveria'],
  ['A fishing village on the morning after the festival', 'Uma vila de pescadores na manhã depois da festa'],
  ['The basement of a library, three floors too deep', 'O porão de uma biblioteca, três andares fundo demais'],
  ['A tent in the ice, with the radio on', 'Uma barraca no gelo, com o rádio ligado'],
  ['The wake of a man who left no friends', 'O velório de um homem que não deixou amigos'],
  ['A theater during a rehearsal for an empty house', 'Um teatro em um ensaio para a plateia vazia'],
  ['A well in the middle of a dry field', 'Um poço no meio de um campo seco'],
  ['The switchboard of a hotel, at four in the morning', 'A central telefônica de um hotel, às quatro da manhã'],
  ['A clock shop where every clock agrees', 'Uma relojoaria em que todos os relógios concordam'],
  ['A river ferry in the fog, with one passenger too many', 'Uma balsa na neblina, com um passageiro a mais'],
  ['The greenhouse of somebody who has been away for years', 'A estufa de alguém que está fora há anos']
]
const RULES = [
  ['Use only three sounds.', 'Use só três sons.'],
  ['The threat is never heard: only what goes quiet when it comes.', 'A ameaça nunca é ouvida: só o que se cala quando ela chega.'],
  ['One everyday sound must come back wrong.', 'Um som do dia a dia precisa voltar errado.'],
  ['No music at all.', 'Nenhuma música.'],
  ['Something must come closer without getting louder.', 'Algo precisa chegar mais perto sem ficar mais alto.'],
  ['Start from the end: the silence after it.', 'Comece pelo fim: o silêncio depois de tudo.'],
  ['Include a voice that says only one word.', 'Inclua uma voz que diz uma palavra só.']
]

/** 13 places and 7 rules have no common divisor, so 91 weeks pass before one comes back. */
export const challengeOf = (week) => ({ place: PLACES[week % PLACES.length], rule: RULES[week % RULES.length] })

/** Thursday, 15:00 UTC. The first of January of 1970 was a Thursday. */
export const weekOf = (time) => Math.floor((time - 15 * 3_600_000) / (7 * DAY))

export function buildChallenge(week) {
  const { place, rule } = challengeOf(week)
  return {
    embeds: [
      { title: 'A scene for this week', description: `**${place[0]}.**\n${rule[0]}\n\nBuild it in Tenebrisona or describe it here: which sounds, in what order, and what the table feels. Five 🕯️ take it to the Sealed Archive.`, color: COLORS.LAMP },
      { title: 'Uma cena para esta semana', description: `**${place[1]}.**\n${rule[1]}\n\nMonte no Tenebrisona ou descreva aqui: quais sons, em que ordem, e o que a mesa sente. Cinco 🕯️ a levam para o Arquivo Selado.`, color: COLORS.BRASS }
    ]
  }
}

export async function callRitual({ rest, directory, state, communityGuildId, now }) {
  const week = weekOf(now())
  const last = state.note('ritual', 'last')
  if (last?.week === week) return
  // After days away, it waits for the next Thursday. A new bot starts on its first one too
  if (last && now() - (week * 7 * DAY + 15 * 3_600_000) < 2 * DAY) {
    const channel = await directory.channel(communityGuildId, 'soundcraft-and-scenes')
    if (!channel) throw new Error('The server has no #soundcraft-and-scenes')
    await send(rest, channel.id, buildChallenge(week))
  }
  await state.write('ritual', 'last', { week })
}
