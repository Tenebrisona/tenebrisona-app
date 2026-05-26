/**
 * Fails when the git index (tracked and staged files) holds environment files, databases,
 * large audio or obvious secrets. A found secret is never printed.
 * Exit codes: 0 clean, 1 findings, 2 git failed.
 */
import { execFileSync } from 'node:child_process'
import { basename } from 'node:path'

const MB = 1024 * 1024
const MAX_AUDIO = MB
const MAX_SCAN = 5 * MB

const SECRETS = [
  ['chave privada', /-----BEGIN [A-Z ]*PRIVATE KEY( BLOCK)?-----/],
  ['chave de acesso da AWS', /\b(AKIA|ASIA)[0-9A-Z]{16}\b/],
  ['token do GitHub', /\b(gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{50,})/],
  ['chave de API de IA', /\bsk-(ant-|proj-)?[A-Za-z0-9_-]{32,}/],
  ['token do Slack', /\bxox[abprs]-[A-Za-z0-9-]{20,}/],
  ['chave de API do Google', /\bAIza[0-9A-Za-z_-]{35}/],
  ['credencial no código', /(client_?secret|refresh_?token|access_?token|api_?key|password)["']?\s*[:=]\s*["'][A-Za-z0-9_+/=-]{20,}["']/i],
  ['credencial em variável', /^\s*(export\s+)?[A-Z0-9_]*(SECRET|TOKEN|PASSWORD|API_KEY)[A-Z0-9_]*\s*[:=]\s*[A-Za-z0-9_+/-]{16,}\s*(#.*)?$/]
]

function git(cwd, args, input) {
  return execFileSync('git', args, { cwd, input, maxBuffer: 256 * MB, stdio: ['pipe', 'pipe', 'pipe'] })
}

function readIndex() {
  const root = git(process.cwd(), ['rev-parse', '--show-toplevel']).toString().trim()
  const entries = git(root, ['ls-files', '-s', '-z']).toString().split('\0').filter(Boolean).map((line) => {
    const tab = line.indexOf('\t')
    const [mode, sha] = line.slice(0, tab).split(' ')
    return { mode, sha, path: line.slice(tab + 1) }
  }).filter(({ mode }) => mode !== '160000') // submodules have no content here
  if (!entries.length) return { root, entries }
  const sizes = git(root, ['cat-file', '--batch-check=%(objectsize)'], entries.map((e) => e.sha).join('\n'))
    .toString().trim().split('\n').map(Number)
  entries.forEach((entry, i) => {
    if (!Number.isInteger(sizes[i])) throw new Error(`git cat-file: ${entry.path}`)
    entry.size = sizes[i]
  })
  return { root, entries }
}

function check() {
  const { root, entries } = readIndex()
  const findings = []
  const skipped = []
  for (const { path, sha, size } of entries) {
    const name = basename(path).toLowerCase()
    if (name.startsWith('.env') && name !== '.env.example') findings.push([path, 'arquivo de ambiente'])
    // Also the -wal and -shm files, and the .db.vN.bak copies the app makes before each migration
    if (/\.(db|sqlite3?)(-(wal|shm|journal))?$|\.(db|sqlite3?)\..*bak$/.test(name)) findings.push([path, 'banco de dados'])
    if (/\.(pfx|p12)$/.test(name)) findings.push([path, 'certificado de assinatura'])
    if (/\.(mp3|wav|ogg|flac|m4a|aac|opus)$/.test(name)) {
      if (size > MAX_AUDIO) findings.push([path, 'áudio grande'])
      continue
    }
    if (size > MAX_SCAN) {
      skipped.push(path)
      continue
    }
    const content = git(root, ['cat-file', 'blob', sha])
    if (content.includes(0)) continue // binary
    content.toString().split(/\r?\n/).forEach((line, i) => {
      for (const [type, rule] of SECRETS) {
        if (rule.test(line)) findings.push([`${path}:${i + 1}`, type])
      }
    })
  }
  return { count: entries.length, findings, skipped }
}

try {
  const { count, findings, skipped } = check()
  for (const path of skipped) console.warn(`Conteúdo não verificado (mais de 5 MB): ${path}`)
  if (findings.length) {
    console.error(`Higiene do repositório: ${findings.length} achado(s)`)
    for (const [where, type] of findings) console.error(`  ${where}  [${type}]`)
    process.exitCode = 1
  } else {
    console.log(`Higiene do repositório: ${count} arquivos no índice, nenhum achado.`)
  }
} catch (error) {
  // The message of a failed git command holds no file content
  console.error(`Higiene do repositório: o git falhou, nada foi verificado.\n${error.message}`)
  process.exitCode = 2
}
