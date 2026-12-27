/** `/announce` and `/news`: a form, a preview that only the author sees, and then the message. */
import { ApplicationCommandOptionType, ComponentType, TextInputStyle } from 'discord-api-types/v10'
import { isSteward, STEWARD_PERMISSIONS } from './guild.mjs'
import { canCrosspost, crosspost, mention, messageUrl, send } from './messages.mjs'
import { button, clip, COLORS, EPHEMERAL, linkButton, LIMITS, row, safeUrl, say } from './theme.mjs'

/** The key travels in the ids of the buttons. */
export const DESTINATIONS = Object.freeze({
  announcements: 'announcements',
  changelog: 'changelog',
  lounge: 'keepers-lounge',
  salao: 'salao-dos-guardioes'
})
export const PINGS = Object.freeze({ none: null, releases: '🔔 Releases', packs: '🔔 Packs & Voices', playtests: '🔔 Playtests' })
export const SEALS = Object.freeze({ lamp: COLORS.LAMP, brass: COLORS.BRASS, crimson: COLORS.LIVE_CRIMSON, patina: COLORS.SUCCESS_PATINA })
const KINDS = Object.freeze({
  official: 'Official notice · Comunicado oficial',
  devlog: 'Devlog · Diário de desenvolvimento',
  community: 'From the community · Da comunidade',
  mythos: 'Call of Cthulhu news · Notícias de Call of Cthulhu',
  audio: 'Open audio · Áudio aberto'
})

/** Two languages of this size, the title and the footer stay under the 6000 characters of one message. */
const MAX_BODY = 2700
const MAX_TITLE = 200

const STRING = ApplicationCommandOptionType.String
export const channelOption = {
  type: STRING, name: 'channel', description: 'Where to publish', description_localizations: { 'pt-BR': 'Onde publicar' },
  choices: Object.entries(DESTINATIONS).map(([value, name]) => ({ name: `#${name}`, value }))
}
export const pingOption = {
  type: STRING, name: 'ping', description: 'Opt-in role to mention', description_localizations: { 'pt-BR': 'Cargo opcional a mencionar' },
  choices: Object.entries(PINGS).map(([value, name]) => ({ name: name ?? 'None · Nenhum', value }))
}
const sealOption = {
  type: STRING, name: 'seal', description: 'Color of the seal', description_localizations: { 'pt-BR': 'Cor do selo' },
  choices: [['Lamp · Lampião', 'lamp'], ['Brass · Latão', 'brass'], ['Crimson · Carmesim', 'crimson'], ['Patina · Pátina', 'patina']].map(([name, value]) => ({ name, value }))
}

const label = (locale, text, component, hint) => ({
  type: ComponentType.Label, label: say(locale, text), ...(hint && { description: say(locale, hint) }), component: { type: ComponentType.TextInput, ...component }
})

export function buildForm(locale, { kind, channel, seal, ping }) {
  const oneIsEnough = { en: 'Leave one of the two languages empty to publish only the other.', pt: 'Deixe um dos dois idiomas vazio para publicar só o outro.' }
  const optional = { style: TextInputStyle.Short, required: false, max_length: 500, placeholder: 'https://' }
  return {
    custom_id: `announce_form:${kind}:${channel}:${seal}:${ping}`,
    title: say(locale, { en: `Notice for #${DESTINATIONS[channel]}`, pt: `Aviso para #${DESTINATIONS[channel]}` }),
    components: [
      label(locale, { en: 'Title', pt: 'Título' }, { custom_id: 'title', style: TextInputStyle.Short, required: true, max_length: MAX_TITLE }),
      label(locale, { en: 'Text in English', pt: 'Texto em inglês' }, { custom_id: 'en', style: TextInputStyle.Paragraph, required: false, max_length: MAX_BODY }, oneIsEnough),
      label(locale, { en: 'Text in Portuguese', pt: 'Texto em português' }, { custom_id: 'pt', style: TextInputStyle.Paragraph, required: false, max_length: MAX_BODY }),
      label(locale, { en: 'Link (optional)', pt: 'Link (opcional)' }, { custom_id: 'link', ...optional }),
      label(locale, { en: 'Image address (optional)', pt: 'Endereço da imagem (opcional)' }, { custom_id: 'image', ...optional })
    ]
  }
}

/** What was written in a form, by the id of each field. */
export const formValues = (data) =>
  Object.fromEntries((data.components ?? []).flatMap(({ component, components }) => (component ? [component] : components ?? [])).map(({ custom_id, value }) => [custom_id, (value ?? '').trim()]))

export function buildNotice({ title, en, pt, link, image }, { kind, seal, channel }) {
  const texts = (channel === 'salao' ? [pt, en] : [en, pt]).filter(Boolean)
  const url = safeUrl(link)
  const picture = safeUrl(image)
  return texts.map((description, i) => ({
    ...(i === 0 && { title: clip(title, LIMITS.title), ...(url && { url }) }),
    description,
    color: SEALS[seal] ?? SEALS.brass,
    ...(i === texts.length - 1 && { ...(picture && { image: { url: picture } }), footer: { text: KINDS[kind] ?? KINDS.official } })
  }))
}

/** Discord returns the embeds of the preview with fields of its own. */
export const noticeFromPreview = (embeds) => embeds.map(({ title, url, description, color, image, footer }) => ({
  ...(title && { title }), ...(url && { url }), description, color, ...(image && { image: { url: image.url } }), ...(footer && { footer: { text: footer.text } })
}))

const REFUSED = {
  en: 'Only those who carry the **Archivist** or the **Maintainer** seal may do this.',
  pt: 'Só quem tem o selo de **Archivist** ou de **Maintainer** pode fazer isto.'
}

/** Answers whoever may not go on. */
export async function refuseOutsiders({ interaction, directory, respond, locale }) {
  if (await isSteward(interaction, directory)) return false
  await respond.whisper(say(locale, REFUSED))
  return true
}

const openForm = (defaults) => async (ctx) => {
  if (await refuseOutsiders(ctx)) return
  await ctx.respond.modal(buildForm(ctx.locale, { ...defaults, ...ctx.options }))
}

async function preview({ interaction, args: [kind, channel, seal, ping], directory, respond, locale }) {
  const values = formValues(interaction.data)
  if (!values.en && !values.pt) {
    return respond.whisper(say(locale, { en: 'Write the text in at least one of the languages.', pt: 'Escreva o texto em pelo menos um dos idiomas.' }))
  }
  const target = await directory.channel(interaction.guild_id, DESTINATIONS[channel])
  const pinged = PINGS[ping]
  const ignored = ['link', 'image'].filter((field) => values[field] && !safeUrl(values[field]))
  await respond.reply({
    flags: EPHEMERAL,
    content: [
      say(locale, {
        en: `Preview, only for you. It goes to #${DESTINATIONS[channel]}${pinged ? ` and mentions **${pinged}**` : ', and mentions nobody'}.`,
        pt: `Prévia, só para você. Vai para #${DESTINATIONS[channel]}${pinged ? ` e menciona **${pinged}**` : ', e não menciona ninguém'}.`
      }),
      ...(ignored.length ? [say(locale, { en: `Left out, because it is not an https address: ${ignored.join(', ')}.`, pt: `Ficou de fora, por não ser um endereço https: ${ignored.join(', ')}.` })] : [])
    ].join('\n'),
    embeds: buildNotice(values, { kind, seal, channel }),
    components: [row(
      button(say(locale, { en: '✅ Publish', pt: '✅ Publicar' }), `announce_go:publish:${channel}:${ping}`, 3),
      ...(canCrosspost(target) ? [button(say(locale, { en: '📣 Publish + Crosspost', pt: '📣 Publicar + Crosspost' }), `announce_go:crosspost:${channel}:${ping}`, 1)] : []),
      button(say(locale, { en: '✖️ Cancel', pt: '✖️ Cancelar' }), 'announce_go:cancel')
    )]
  })
}

async function publish(ctx) {
  const { interaction, args: [action, channel, ping], rest, directory, respond, locale, once } = ctx
  const close = (content) => ({ content, embeds: [], components: [] })
  if (action === 'cancel') return respond.update(close(say(locale, { en: 'Burned. Nobody read it.', pt: 'Queimado. Ninguém leu.' })))
  if (await refuseOutsiders(ctx)) return
  // Two quick clicks are two interactions
  if (!once(`notice:${interaction.message.id}`)) return respond.deferUpdate()

  await respond.deferUpdate()
  let sent
  try {
    const target = await directory.channel(interaction.guild_id, DESTINATIONS[channel])
    if (!target) throw new Error(`no #${DESTINATIONS[channel]}`)
    const embeds = noticeFromPreview(interaction.message.embeds)
    const role = PINGS[ping] ? await directory.role(interaction.guild_id, PINGS[ping]) : undefined
    const link = embeds[0].url
    sent = await send(rest, target.id, { ...mention(role), embeds, ...(link && { components: [row(linkButton('Open · Abrir', link))] }) })
    if (action === 'crosspost' && canCrosspost(target)) await crosspost(rest, target.id, sent.id)
  } catch (error) {
    ctx.warn('A notice failed:', error.message)
    if (!sent) {
      once.forget(`notice:${interaction.message.id}`)
      return respond.fail(say(locale, { en: 'Discord did not accept the notice. The preview is still here: try again.', pt: 'O Discord não aceitou o aviso. A prévia continua aqui: tente de novo.' }))
    }
    return respond.edit(close(say(locale, {
      en: `Published, but it did not reach the servers that follow the channel. Use **Publish** in the message itself: ${messageUrl(interaction.guild_id, sent.channel_id, sent.id)}`,
      pt: `Publicado, mas não chegou aos servidores que seguem o canal. Use **Publicar** na própria mensagem: ${messageUrl(interaction.guild_id, sent.channel_id, sent.id)}`
    })))
  }
  const url = messageUrl(interaction.guild_id, sent.channel_id, sent.id)
  await respond.edit(close(say(locale, { en: `Published: ${url}`, pt: `Publicado: ${url}` })))
}

export const announcements = {
  commands: [
    {
      name: 'announce', description: 'Write an official notice and preview it before it goes out',
      description_localizations: { 'pt-BR': 'Escreve um comunicado oficial, com prévia antes de publicar' },
      default_member_permissions: STEWARD_PERMISSIONS, options: [channelOption, sealOption, pingOption]
    },
    {
      name: 'news', description: 'Share a devlog, a community highlight or news about Call of Cthulhu and open audio',
      description_localizations: { 'pt-BR': 'Compartilha um devlog, um destaque da comunidade ou notícias do hobby' },
      default_member_permissions: STEWARD_PERMISSIONS,
      options: [
        {
          type: STRING, name: 'kind', description: 'What it is about', description_localizations: { 'pt-BR': 'Sobre o que é' }, required: true,
          choices: ['devlog', 'community', 'mythos', 'audio'].map((value) => ({ name: KINDS[value], value }))
        },
        channelOption, sealOption, pingOption
      ]
    }
  ],
  onCommand: {
    announce: openForm({ kind: 'official', channel: 'announcements', seal: 'lamp', ping: 'none' }),
    news: openForm({ kind: 'devlog', channel: 'announcements', seal: 'brass', ping: 'none' })
  },
  onModal: { announce_form: preview },
  onComponent: { announce_go: publish }
}
