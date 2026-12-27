/**
 * Validates the DevOps files with whatever the machine has, and says what it could not validate.
 * Builds no image and starts nothing. Exit code 1 only on a real error.
 */
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..', '..')
const passed = []
const failed = []
const skipped = []

const read = (path) => readFileSync(join(root, path), 'utf8')
const run = (command, args, input) => spawnSync(command, args, { cwd: root, input, encoding: 'utf8', timeout: 60_000 })
const has = (command) => run(command, ['--version']).status === 0

function check(name, test) {
  try {
    test()
    passed.push(name)
  } catch (error) {
    failed.push(`${name}: ${error.message.trim()}`)
  }
}
const expect = (condition, message) => {
  if (!condition) throw new Error(message)
}

for (const path of ['package.json', 'electron-builder.json', '.devcontainer/devcontainer.json']) {
  check(`JSON ${path}`, () => JSON.parse(read(path)))
}

check('.gitattributes: atributos esperados', () => {
  for (const [file, eol] of [['a.ts', 'lf'], ['a.yml', 'lf'], ['Dockerfile.ci', 'lf'], ['Dockerfile.archivist', 'lf'], ['a.ps1', 'crlf']]) {
    const output = execFileSync('git', ['check-attr', 'eol', '--', file], { cwd: root, encoding: 'utf8' })
    expect(output.trim().endsWith(`: ${eol}`), `${file} deveria usar ${eol}`)
  }
  const output = execFileSync('git', ['check-attr', 'text', '--', 'a.png'], { cwd: root, encoding: 'utf8' })
  expect(output.trim().endsWith(': unset'), 'a.png deveria ser binário')
})

check('índice do git sem CRLF', () => {
  const output = execFileSync('git', ['ls-files', '--eol'], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  const wrong = output.split('\n').filter((line) => /^i\/(crlf|mixed)/.test(line))
  expect(!wrong.length, wrong.join('\n'))
})

const DOCKERFILES = ['Dockerfile.ci', 'Dockerfile.dist-win', 'Dockerfile.archivist']
const nodeImage = (path) => /^FROM\s+(node:\S+)/m.exec(read(path))?.[1]

check('.nvmrc igual ao Node do Dockerfile.ci e do Dockerfile.archivist', () => {
  const version = read('.nvmrc').trim()
  for (const path of ['Dockerfile.ci', 'Dockerfile.archivist']) {
    expect(nodeImage(path)?.startsWith(`node:${version}-`), `${path} não usa o Node ${version}`)
  }
  expect(nodeImage('Dockerfile.ci') === nodeImage('Dockerfile.archivist'), 'Dockerfile.archivist não usa a mesma imagem do Dockerfile.ci')
})

check('imagens base fixadas por digest', () => {
  for (const path of DOCKERFILES) {
    const stages = new Set()
    for (const [, image, stage] of read(path).matchAll(/^FROM\s+(\S+)(?:\s+AS\s+(\S+))?/gim)) {
      expect(stages.has(image) || /@sha256:[a-f0-9]{64}$/.test(image), `${path}: ${image} sem digest`)
      if (stage) stages.add(stage)
    }
  }
})

const yamlFiles = ['docker-compose.yml']
if (existsSync(join(root, '.github'))) {
  for (const file of readdirSync(join(root, '.github'), { recursive: true })) {
    if (/\.ya?ml$/.test(file)) yamlFiles.push(join('.github', file).replaceAll('\\', '/'))
  }
}

/** js-yaml when it is reachable in node_modules, else Python with PyYAML, else nothing. */
function yamlParser() {
  try {
    const yaml = createRequire(join(root, 'package.json'))('js-yaml')
    return ['js-yaml', (text) => yaml.loadAll(text)]
  } catch {
    const python = ['python3', 'python'].find((name) => run(name, ['-I', '-c', 'import yaml']).status === 0)
    if (!python) return null
    return ['PyYAML', (text) => {
      const result = run(python, ['-I', '-c', 'import sys, yaml; list(yaml.safe_load_all(sys.stdin.buffer))'], text)
      expect(result.status === 0, result.stderr)
    }]
  }
}

const parser = yamlParser()
for (const path of yamlFiles) {
  if (parser) check(`YAML ${path} (${parser[0]})`, () => parser[1](read(path)))
  else skipped.push(`YAML ${path}: sem js-yaml nem PyYAML`)
}

if (run('docker', ['compose', 'version']).status === 0) {
  for (const profile of ['checks', 'e2e', 'build-linux', 'build-win']) {
    check(`docker compose config (${profile})`, () => {
      const result = run('docker', ['compose', '--profile', profile, 'config', '-q'])
      expect(result.status === 0, result.stderr)
    })
  }
} else {
  skipped.push('docker compose config: Docker Compose ausente')
}

function lint(tool, args, what) {
  if (!has(tool)) return skipped.push(`${what}: ${tool} ausente`)
  check(`${what} (${tool})`, () => {
    const result = run(tool, args)
    expect(result.status === 0, result.stdout + result.stderr)
  })
}
lint('hadolint', ['--failure-threshold', 'error', ...DOCKERFILES], 'lint dos Dockerfiles')
lint('actionlint', [], 'semântica dos workflows')
lint('yamllint', ['-d', '{extends: relaxed, rules: {new-lines: disable}}', ...yamlFiles], 'estilo do YAML')

skipped.push(
  'build das imagens e execução dos contêineres: fora do escopo deste script',
  'E2E em Linux: rode o perfil e2e do compose; as falhas conhecidas estão em docs/devops.pt-BR.md',
  'devcontainer.json contra o esquema: só a sintaxe JSON'
)

const print = (title, items) => {
  console.log(`\n${title} (${items.length})`)
  for (const item of items) console.log(`  - ${item}`)
}
print('Validado', passed)
print('Falhou', failed)
print('NÃO validado', skipped)
process.exitCode = failed.length ? 1 : 0
