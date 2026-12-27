import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import packageJson from '../../../package.json' with { type: 'json' }
import { run } from '../cli.mjs'
import { fakeDiscord, GUILD } from './fake-discord'
import { announceRelease, buildRelease, highlights, splitMarkdown, versionOf } from './releases.mjs'

const english = '# Changelog\r\n\r\n## [0.2.0] - 2027-01-31\r\n\r\n### At the table\r\n- Rain. With thunder.\r\n- Wind\r\n\r\n### Library\r\n- See [the guide](docs/guide/README.md)\r\n\r\n## [0.1.0]\r\n- Old\r\n'
const portuguese = '# Mudanças\n\n## [0.2.0] - 2027-01-31\n\n### Na mesa\n- Chuva. Com trovão.\n\n## [0.1.0]\n- Velho\n'
const changelogs = { english, portuguese }
const release = (change = {}) => ({ guildId: GUILD, tag: 'v0.2.0', changelogs, log: () => {}, ...change })
const role = { id: '9' }

it('takes only the tag of a release', () => {
  expect(versionOf('v0.2.0')).toBe('0.2.0')
  expect(versionOf('v1.0.0-beta.1')).toBe('1.0.0-beta.1')
  for (const tag of ['0.2.0', 'v0.2', 'v0.2.0 ', 'v0.2.0/../x', '', undefined]) expect(() => versionOf(tag), String(tag)).toThrow('tag')
})

it('writes the chronicle in both languages, with only the text of the version', () => {
  const { chronicle } = buildRelease('v0.2.0', changelogs, role)
  expect(chronicle.map(({ embeds }) => embeds[0].footer.text)).toEqual(['Tenebrisona v0.2.0 · EN · 1/1', 'Tenebrisona v0.2.0 · PT-BR · 1/1'])
  expect(chronicle[0].embeds[0].description).toContain('- Rain. With thunder.')
  expect(chronicle[0].embeds[0].description).not.toContain('Old')
  expect(chronicle[1].embeds[0].description).toContain('Chuva')
  expect(chronicle[0].embeds[0].description).toContain('(https://github.com/Tenebrisona/tenebrisona-app/blob/v0.2.0/docs/guide/README.md)')
})

it('invites with the highlights, the three links and only the role of the releases', () => {
  const { invitation } = buildRelease('v0.2.0', changelogs, role)
  expect(invitation).toMatchObject({ content: '<@&9>', allowed_mentions: { roles: ['9'] } })
  expect(invitation.embeds[0].description).toContain('- Rain.\n')
  expect(invitation.components[0].components.map(({ url }: { url: string }) => url)).toEqual([
    'https://tenebrisona.com/download/',
    'https://github.com/Tenebrisona/tenebrisona-app/releases/tag/v0.2.0',
    'https://github.com/Tenebrisona/tenebrisona-app/releases/download/v0.2.0/SHA256SUMS.txt'
  ])
})

it('does not announce a version that a changelog does not have', () => {
  expect(() => buildRelease('v0.3.0', changelogs)).toThrow('0.3.0')
  expect(() => buildRelease('v0.2.0', { english, portuguese: '## [0.1.0]\n- Velho' })).toThrow('0.2.0')
})

it('cuts a long text between sections, and loses nothing', () => {
  expect(splitMarkdown('### A\n- 1\n\n### B\n- 2', 12)).toEqual(['### A\n- 1', '### B\n- 2'])
  const long = `### A\n${Array.from({ length: 50 }, (_, i) => `- item ${i}`).join('\n')}\n${'x'.repeat(250)}`
  const chunks = splitMarkdown(long, 100)
  expect(Math.max(...chunks.map((chunk) => chunk.length))).toBeLessThanOrEqual(100)
  expect(chunks.join('').replace(/\s/g, '')).toBe(long.replace(/\s/g, ''))
  expect(highlights('### A\n### B\n- b')).toEqual(['b'])
})

it('fits the changelog of today in what Discord accepts', () => {
  const [en, pt] = ['CHANGELOG.md', 'CHANGELOG.pt-BR.md'].map((path) => readFileSync(path, 'utf8'))
  const { chronicle, invitation } = buildRelease(`v${packageJson.version}`, { english: en, portuguese: pt }, role)
  // 10 crossposts an hour in each channel
  expect(chronicle.length).toBeLessThanOrEqual(10)
  for (const { embeds } of [...chronicle, invitation]) {
    for (const { description } of embeds) expect(description.length).toBeLessThanOrEqual(4096)
    expect(JSON.stringify(embeds).length).toBeLessThan(6000)
  }
})

it('posts, crossposts, and does not repeat what is already there', async () => {
  const discord = await fakeDiscord()
  await announceRelease({ ...discord, ...release() })
  expect(discord.sentTo('changelog')).toHaveLength(2)
  expect(discord.sentTo('announcements')).toMatchObject([{ content: '<@&r-🔔 Releases>', allowed_mentions: { roles: ['r-🔔 Releases'] } }])
  expect(discord.sentTo('changelog')[0].allowed_mentions).toEqual({ parse: [] })
  expect(discord.crossposts()).toHaveLength(3)

  // The run stopped after the first message, which was not crossposted yet; somebody else copied the second
  const [first, second] = discord.sentTo('changelog')
  const again = await fakeDiscord({
    'get /channels/c-changelog/messages': [{ id: 'old', author: { id: 'bot' }, flags: 0, embeds: first.embeds }, { id: 'copy', author: { id: 'x' }, embeds: second.embeds }],
    'get /channels/c-announcements/messages': [{ id: 'done', author: { id: 'bot' }, flags: 1, embeds: discord.sentTo('announcements')[0].embeds }]
  })
  await announceRelease({ ...again, ...release() })
  expect(again.sentTo('changelog')).toHaveLength(1)
  expect(again.sentTo('announcements')).toEqual([])
  expect(again.crossposts()).toEqual(['/channels/c-changelog/messages/old/crosspost', '/channels/c-changelog/messages/m1/crosspost'])
})

it('stops before the first message when a channel is missing', async () => {
  const discord = await fakeDiscord({ 'get /guilds/1/channels': [{ id: 'c-changelog', name: 'changelog', type: 5 }] })
  await expect(announceRelease({ ...discord, ...release() })).rejects.toThrow('#announcements')
  expect(discord.sentTo('changelog')).toEqual([])
})

it('has a command that shows everything without a token, and needs one to post', async () => {
  const printed: string[] = []
  const tag = `v${packageJson.version}`
  await run(['announce-release', '--tag', tag, '--dry-run'], {}, { log: (text: string) => printed.push(text) })
  expect(JSON.parse(printed[0]).chronicle.length).toBeGreaterThan(1)
  await expect(run(['announce-release', '--tag', tag], {})).rejects.toThrow('DISCORD_BOT_TOKEN')
  await expect(run(['announce-release'], {})).rejects.toThrow('Use:')
  const discord = await fakeDiscord()
  await run(['announce-release', '--tag', tag], { DISCORD_BOT_TOKEN: 'x', DISCORD_GUILD_ID: GUILD }, { rest: discord.rest, log: () => {} })
  expect(discord.sentTo('announcements')).toHaveLength(1)
})
