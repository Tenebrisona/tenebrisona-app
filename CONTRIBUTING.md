# Contributing to Tenebrisona

**English** · [Português (Brasil)](CONTRIBUTING.pt-BR.md)

Thank you for helping. You do not need to write code: bug reports from a real table, translations, sound design and documentation are just as useful. By taking part, you agree to the [Code of Conduct](CODE_OF_CONDUCT.md).

- **Question or early idea:** [Discussions](https://github.com/Tenebrisona/tenebrisona-app/discussions).
- **Bug or defined proposal:** [Issues](https://github.com/Tenebrisona/tenebrisona-app/issues). Look for `good first issue` and `help wanted`.
- **Vulnerability:** [in private](.github/SECURITY.md), never in an issue.

For a large change, open an issue first, so nobody works in vain.

## What to expect

- **Where the project is going:** the [roadmap](docs/product/vision-and-roadmap.md) and the [status](docs/status.md), with what is missing and what still has to be tested on a real table.
- **What helps most now:** tests with real phones, a real Foundry, a real Discord channel and screen readers. None of them needs code.
- **When you get an answer:** the project is kept in free time. Expect a first answer in about a week. After two weeks of silence, comment again: it was forgotten, not refused.
- **What may be refused:** what goes against the [principles](docs/product/vision-and-roadmap.md#principles), such as a distraction in Live mode or a change to the original files. We say why.

## Setup

Windows 11 is the main environment. With Git and Node.js 24.15 or newer in the 24 line:

```powershell
git clone https://github.com/<your-user>/tenebrisona-app.git
cd tenebrisona-app
npm ci
npm run dev
```

Keep `ignore-scripts=true` in `.npmrc`: dependencies ship ready-made binaries. Audio recordings are not in the repository; without them the app plays its synthesizers, which is expected. Commands, local data and common problems are in [docs/development.md](docs/development.md).

## Architecture

| Folder | What it holds |
|---|---|
| `electron/` | Main process: window, IPC handlers, SQLite, files, network |
| `src/audio/` | The `AudioEngine`, its buses and effects |
| `src/state/` | Game rules and shared state |
| `src/features/` | One folder per module of the product |
| `src/shared/` | Types, interface pieces and texts |

The reasons are in [docs/adr/](docs/adr). You can write issues and PRs in English or Portuguese. Code and commits are in English.

## Rules that every change keeps

1. **One `AudioContext`.** Only `src/audio/AudioEngine.ts` creates it, and local audio goes through one of its buses.
2. **Game rules live in `src/state/`**, as pure and tested code. Components never compare Sanity values.
3. **IPC has a validated contract.** A new channel needs its type in `src/shared/types/ipc.ts`, the preload and a handler in the same commit. The handler treats the data as untrusted.
4. **Disk, SQLite and external processes stay in `electron/`.** Secrets never reach the renderer.
5. **Every visible text exists in `pt-BR` and `en-US`**, in `src/shared/i18n/`.
6. **Interface follows [DESIGN.md](DESIGN.md)**, works from 800x600 and by keyboard, and never tells a state only by color. See [Accessibility](docs/accessibility.md).
7. **Original audio files are never changed.**
8. **Every document has two versions:** `X.md` in English and `X.pt-BR.md` in Portuguese. Change both. If you only speak one of the languages, say so in the PR and somebody will help with the other.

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
