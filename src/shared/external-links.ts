/** Every page that the app opens in the browser. */
export const EXTERNAL_LINKS = {
  menuMusic: 'https://open.spotify.com/intl-pt/track/0I0xut2kS1Z7dUJGpwc0x9',
  gameIcons: 'https://game-icons.net/',
  gameIconsLicense: 'https://creativecommons.org/licenses/by/3.0/',
  phosphorIcons: 'https://phosphoricons.com/',
  fontsLicense: 'https://openfontlicense.org/',
  releases: 'https://github.com/Jeraross/Tenebrisona/releases'
} as const

const HOSTS = new Set(Object.values(EXTERNAL_LINKS).map((link) => new URL(link).host))

/** The renderer is not trusted: only https, and only the sites of the list. `host` has the port, if there is one. */
export function isAllowedLink(url: unknown): url is string {
  if (typeof url !== 'string' || !URL.canParse(url)) return false
  const { protocol, host, username, password } = new URL(url)
  return protocol === 'https:' && HOSTS.has(host) && username === '' && password === ''
}
