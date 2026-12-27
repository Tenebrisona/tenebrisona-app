/**
 * Decides whether a push to main becomes a release, and writes its notes from the changelogs.
 * The version of package.json is the trigger: a new one, never published, is a release.
 */
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..', '..')

/** `published` has the tags of the releases that anyone can see, without the drafts. */
export function planRelease(version, published) {
  const tag = `v${version}`
  // The first one needs the menu music and a check by hand (docs/devops.md)
  if (!published.length) return { tag, publish: false, reason: 'The first release is made by hand, from a tag. The next ones are automatic.' }
  if (published.includes(tag)) return { tag, publish: false, reason: `${tag} is already published. A new version in package.json makes a new release.` }
  return { tag, publish: true, reason: `${tag} will be published.` }
}

/** The text of one version in a Keep a Changelog file, without its heading. */
export function changelogSection(markdown, version) {
  const section = markdown.replaceAll('\r\n', '\n').split(/^## /m).slice(1).find((text) => text.startsWith(`[${version}]`))
  const body = section?.slice(section.indexOf('\n') + 1).trim()
  if (!body) throw new Error(`The changelog has nothing about ${version}`)
  return body
}

export function releaseNotes(version, english, portuguese) {
  return `${changelogSection(english, version)}

---

## Português

${changelogSection(portuguese, version)}

---

- The installer is not signed, so Windows SmartScreen warns about an unknown publisher: **More info > Run anyway**. Compare the file with \`SHA256SUMS.txt\`.
- *O instalador não tem assinatura, e o Windows SmartScreen avisa que o editor é desconhecido: **Mais informações > Executar assim mesmo**. Compare o arquivo com o \`SHA256SUMS.txt\`.*
- These packages come without the recordings and the menu music, which cannot be in Git: the app uses its synthesized sounds. The Linux package was never tested by hand.
- *Estes pacotes saem sem as gravações e sem a música do menu, que não podem ficar no Git: o app usa os sons sintetizados. O pacote de Linux nunca foi testado à mão.*
`
}

if (import.meta.main) {
  const read = (path) => readFileSync(join(root, path), 'utf8')
  const { version } = JSON.parse(read('package.json'))
  const [command, argument] = process.argv.slice(2)
  if (command === 'plan') {
    // Standard input: gh release list --exclude-drafts --json tagName
    const { tag, publish, reason } = planRelease(version, JSON.parse(readFileSync(0, 'utf8')).map(({ tagName }) => tagName))
    console.log(`::notice::${reason}`)
    if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `tag=${tag}\npublish=${publish}\n`)
  } else if (command === 'notes' && argument) {
    writeFileSync(argument, releaseNotes(version, read('CHANGELOG.md'), read('CHANGELOG.pt-BR.md')))
  } else {
    console.error('Use: release-plan.mjs plan < releases.json, or release-plan.mjs notes <file>')
    process.exitCode = 1
  }
}
