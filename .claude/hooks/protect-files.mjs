// PreToolUse hook: blocks file-tool edits to secrets, lockfiles and .git/.
// Exit code 2 denies the call and sends stderr to Claude.
import { readFileSync } from 'node:fs'

const LOCKFILES = ['package-lock.json', 'yarn.lock', 'pnpm-lock.yaml']

function reasonToBlock(filePath) {
  const parts = filePath.toLowerCase().split(/[\\/]+/)
  const name = parts.at(-1)
  if (name.startsWith('.env')) return 'environment files hold secrets; ask the user to edit them'
  if (LOCKFILES.includes(name)) return 'lockfiles change only through npm commands'
  if (parts.includes('.git')) return '.git/ changes only through git commands'
  return null
}

let input
try {
  input = JSON.parse(readFileSync(0, 'utf8')).tool_input ?? {}
} catch {
  console.error('protect-files: could not read the hook input')
  process.exit(2)
}

const filePath = input.file_path ?? input.notebook_path
const reason = filePath ? reasonToBlock(filePath) : null
if (reason) {
  console.error(`Blocked ${filePath}: ${reason}.`)
  process.exit(2)
}
