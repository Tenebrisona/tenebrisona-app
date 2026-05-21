/**
 * Diagnoses the development machine. Prints versions and states only: no secrets and no
 * environment variables. Installs, downloads and starts nothing.
 * Exit code 1 when something required is missing.
 */
import { execSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { createServer } from 'node:net'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..', '..')
const require = createRequire(join(root, 'package.json'))
let failed = false

const report = (state, name, detail = '') => {
  if (state === 'FALHA') failed = true
  console.log(`${state.padEnd(6)} ${name}${detail ? `: ${detail}` : ''}`)
}

/** First line of the output of a fixed command, or null. */
function run(command) {
  try {
    return execSync(command, { cwd: root, stdio: ['ignore', 'pipe', 'ignore'], timeout: 20_000 })
      .toString().trim().split('\n')[0]
  } catch {
    return null
  }
}

/** Covers the forms used in package.json: `^a.b.c` and `>=a.b.c`, joined by `||`. */
function satisfies(version, range) {
  const parse = (text) => text.split('.').map(Number)
  const compare = (a, b) => a[0] - b[0] || (a[1] ?? 0) - (b[1] ?? 0) || (a[2] ?? 0) - (b[2] ?? 0)
  const current = parse(version)
  return range.split('||').map((part) => part.trim()).some((part) => {
    const wanted = parse(part.replace(/^(\^|>=)/, ''))
    return compare(current, wanted) >= 0 && (!part.startsWith('^') || current[0] === wanted[0])
  })
}

const { engines } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const node = process.versions.node
report(satisfies(node, engines.node) ? 'OK' : 'FALHA', 'Node', `${node} (pedido: ${engines.node})`)

for (const [name, command] of [['npm', 'npm --version'], ['git', 'git --version']]) {
  const version = run(command)
  report(version ? 'OK' : 'FALHA', name, version ?? 'não encontrado')
}

if (!existsSync(join(root, 'node_modules'))) {
  report('FALHA', 'dependências', 'rode npm ci')
} else {
  report('OK', 'dependências', 'node_modules presente')
  try {
    const Database = require('better-sqlite3')
    new Database(':memory:').close()
    report('OK', 'better-sqlite3', 'abre um banco em memória')
  } catch {
    report('FALHA', 'better-sqlite3', 'não carrega nesta plataforma; rode npm ci aqui')
  }
  // Requiring `electron` would download the binary, so only the files are checked
  const electron = join(root, 'node_modules', 'electron')
  const pathFile = join(electron, 'path.txt')
  const ready = existsSync(pathFile) && existsSync(join(electron, 'dist', readFileSync(pathFile, 'utf8')))
  report(ready ? 'OK' : 'AVISO', 'binário do Electron', ready ? 'presente' : 'será baixado na primeira execução')
}

const portFree = await new Promise((resolve) => {
  const server = createServer()
  server.once('error', () => resolve(false))
  server.listen(6799, 'localhost', () => server.close(() => resolve(true)))
})
report(portFree ? 'OK' : 'AVISO', 'porta 6799 (testes isolados)', portFree ? 'livre' : 'em uso')

console.log('\nOpcionais:')
const docker = run('docker --version')
report(docker ? 'OK' : 'AVISO', 'Docker', docker ?? 'não encontrado')
if (docker) {
  report(run('docker compose version') ? 'OK' : 'AVISO', 'Docker Compose')
  const daemon = run('docker info --format "{{.ServerVersion}}"')
  report(daemon ? 'OK' : 'AVISO', 'daemon do Docker', daemon ?? 'parado ou inacessível')
}
for (const tool of ['gh', 'actionlint', 'hadolint', 'yamllint']) {
  const version = run(`${tool} --version`)
  report(version ? 'OK' : 'AVISO', tool, version ?? 'não encontrado')
}

process.exitCode = failed ? 1 : 0
