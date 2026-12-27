# Contributing to Tenebrisona

**English** · [Português](#português)

Thank you for helping. You do not need to write code: bug reports from a real table, translations, sound design and documentation are just as useful. By taking part, you agree to the [Code of Conduct](CODE_OF_CONDUCT.md).

- **Question or early idea:** [Discussions](https://github.com/Tenebrisona/tenebrisona-app/discussions).
- **Bug or defined proposal:** [Issues](https://github.com/Tenebrisona/tenebrisona-app/issues). Look for `good first issue` and `help wanted`.
- **Vulnerability:** [in private](.github/SECURITY.md), never in an issue.

For a large change, open an issue first, so nobody works in vain.

## Setup

Windows 11 is the main environment. With Git and Node.js 24.15 or newer in the 24 line:

```powershell
git clone https://github.com/<your-user>/tenebrisona-app.git
cd tenebrisona-app
npm ci
npm run dev
```

Keep `ignore-scripts=true` in `.npmrc`: dependencies ship ready-made binaries. Audio recordings are not in the repository; without them the app plays its synthesizers, which is expected.

## Architecture

| Folder | What it holds |
|---|---|
| `electron/` | Main process: window, IPC handlers, SQLite, files, network |
| `src/audio/` | The `AudioEngine`, its buses and effects |
| `src/state/` | Game rules and shared state |
| `src/features/` | One folder per module of the product |
| `src/shared/` | Types, interface pieces and texts |

The reasons are in [docs/adr/](docs/adr). Internal documents are in Portuguese; you can write issues and PRs in English or Portuguese. Code and commits are in English.

## Rules that every change keeps

1. **One `AudioContext`.** Only `src/audio/AudioEngine.ts` creates it, and local audio goes through one of its buses.
2. **Game rules live in `src/state/`**, as pure and tested code. Components never compare Sanity values.
3. **IPC has a validated contract.** A new channel needs its type in `src/shared/types/ipc.ts`, the preload and a handler in the same commit. The handler treats the data as untrusted.
4. **Disk, SQLite and external processes stay in `electron/`.** Secrets never reach the renderer.
5. **Every visible text exists in `pt-BR` and `en-US`**, in `src/shared/i18n/`.
6. **Interface follows [DESIGN.md](DESIGN.md)**, works from 800x600 and by keyboard, and never tells a state only by color.
7. **Original audio files are never changed.**

## Before the pull request

```text
npm run typecheck
npm run lint
npm run test
npm run build
npm run e2e -- home voice    only the suites you touched
```

- Work in a branch and open the PR against `main`. CI must pass on Linux and Windows.
- Use [Conventional Commits](https://www.conventionalcommits.org/): `feat(audio): ...`, `fix(ui): ...`, `docs: ...`. One subject per commit.
- Say what you checked and what you could not check.
- Sign commits with your own identity, without automatic signatures of AI tools. You answer for what you send.

**Never commit** secrets, `.env`, databases, book PDFs, or text copied from rulebooks. Audio, fonts and images need a license that allows redistribution, with its source in the PR.

Contributions are accepted under the project's license, [Apache-2.0](LICENSE).

> `package.json` keeps `"private": true` on purpose. It only prevents publishing to the npm registry by accident, and does not affect the source license.

---

# Português

Obrigado por ajudar. Não é preciso programar: relatos de uma mesa real, traduções, sound design e documentação valem tanto quanto. Ao participar, você concorda com o [Código de Conduta](CODE_OF_CONDUCT.md).

- **Dúvida ou ideia inicial:** [Discussions](https://github.com/Tenebrisona/tenebrisona-app/discussions).
- **Problema ou proposta definida:** [Issues](https://github.com/Tenebrisona/tenebrisona-app/issues). Procure por `good first issue` e `help wanted`.
- **Vulnerabilidade:** [em particular](.github/SECURITY.md), nunca em uma issue.

Antes de uma mudança grande, abra uma issue, para ninguém trabalhar à toa.

## Ambiente

O ambiente principal é o Windows 11, com Git e Node.js 24.15 ou mais recente da linha 24. Faça um fork, clone-o e rode `npm ci` e `npm run dev`. Mantenha `ignore-scripts=true` no `.npmrc`. As gravações de áudio não estão no repositório; sem elas, o app toca os sintetizadores, e isso é esperado. Erros comuns estão no [README](README.pt-BR.md#problemas-comuns).

## Arquitetura

- `electron/`: processo principal, com janela, IPC, SQLite, arquivos e rede.
- `src/audio/`: o `AudioEngine`, os barramentos e os efeitos.
- `src/state/`: regras do jogo e estado compartilhado.
- `src/features/`: uma pasta por módulo do produto.
- `src/shared/`: tipos, peças de interface e textos.

Os motivos estão em [docs/adr/](docs/adr). Issues e PRs podem ser em português ou inglês; código e commits, em inglês.

## Regras que toda mudança respeita

1. **Um só `AudioContext`**, criado em `src/audio/AudioEngine.ts`. O áudio local passa por um barramento.
2. **Regras do jogo ficam em `src/state/`**, puras e testadas. Componentes nunca comparam valores de Sanidade.
3. **O IPC tem um contrato validado.** Um canal novo exige tipo, preload e handler no mesmo commit, e o handler desconfia dos dados.
4. **Disco, SQLite e processos externos só em `electron/`.** Segredos nunca chegam ao renderer.
5. **Todo texto visível existe em `pt-BR` e `en-US`**, em `src/shared/i18n/`.
6. **A interface segue o [DESIGN.md](DESIGN.md)**, cabe em 800x600, funciona pelo teclado e nunca mostra um estado só pela cor.
7. **Arquivos de áudio originais nunca são alterados.**

## Antes do pull request

- Rode `npm run typecheck`, `npm run lint`, `npm run test`, `npm run build` e as suítes de `npm run e2e` que você tocou.
- Trabalhe em uma branch e abra o PR para a `main`. O CI precisa passar em Linux e Windows.
- Use [Conventional Commits](https://www.conventionalcommits.org/pt-br/), um assunto por commit.
- Diga o que conferiu e o que não conseguiu conferir.
- Assine os commits com a sua identidade, sem assinaturas automáticas de ferramentas de IA. Você responde pelo que envia.

**Nunca envie** segredos, `.env`, bancos, PDFs de livros nem textos copiados deles. Áudios, fontes e imagens precisam de uma licença que permita redistribuir, com a origem indicada no PR.

As contribuições entram sob a licença do projeto, [Apache-2.0](LICENSE).
