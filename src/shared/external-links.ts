import { needsAttribution, SOUND_SOURCES } from './sound-sources.js'

/** Every page that the app opens in the browser. */
export const EXTERNAL_LINKS = {
  menuMusic: 'https://open.spotify.com/intl-pt/track/0I0xut2kS1Z7dUJGpwc0x9',
  // The composer asks for this link wherever the music is used
  menuMusicChannel: 'https://www.youtube.com/@terrafantasy',
  gameIcons: 'https://game-icons.net/',
  gameIconsLicense: 'https://creativecommons.org/licenses/by/3.0/',
  ccBy4: 'https://creativecommons.org/licenses/by/4.0/',
  phosphorIcons: 'https://phosphoricons.com/',
  fontsLicense: 'https://openfontlicense.org/',
  discordDevelopers: 'https://discord.com/developers/applications',
  // A page of the site that leads to the invitation: a new one does not need a new version of the app
  community: 'https://tenebrisona.com/discord',
  releases: 'https://github.com/Tenebrisona/tenebrisona-app/releases'
} as const

const LINKS: ReadonlySet<unknown> = new Set([
  ...Object.values(EXTERNAL_LINKS),
  ...Object.values(SOUND_SOURCES).filter(needsAttribution).map(({ url }) => url)
])

/** The renderer is not trusted: not even another page of the same sites, which could be a download. */
export const isAllowedLink = (url: unknown): url is string => LINKS.has(url)
