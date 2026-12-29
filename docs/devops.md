# DevOps: CI, containers and release

**English** · [Português (Brasil)](devops.pt-BR.md)

Day-to-day development stays on Windows, with `npm run dev`. Nothing here is needed to use the app. The reasons are in [ADR 0004](adr/0004-docker-and-ci.md).

## Local diagnosis

| Command | What it does | Exit code |
|---|---|---|
| `node scripts/devops/verify-env.mjs` | Checks Node, dependencies and optional tools. It shows neither variables nor secrets | 1 if something required is missing |
| `node scripts/devops/check-repo-hygiene.mjs` | Looks for `.env`, databases, certificates, audio above 1 MB and secrets in the Git index | 1 if it finds something, 2 if Git fails |
| `node scripts/devops/validate-devops.mjs` | Validates JSON, YAML, `.gitattributes` and the compose file, and lists what it did not validate | 1 if there is an error |

## Containers

Docker must be running. The code is copied into the image; only the result comes back, in `dist/docker/`. No port is published.

```text
docker compose --profile checks run --rm --build checks
docker compose --profile e2e run --rm --build e2e
docker compose --profile build-linux run --rm --build build-linux
docker compose --profile build-win run --rm --build build-win
```

- `checks`: types, lint, tests and build on Linux.
- `e2e`: the real app on a virtual screen, with log and captures in `dist/docker/e2e`.
- `build-linux` and `build-win`: AppImage and Windows installer, the latter through Wine and unsigned. To distribute, prefer the one from GitHub Actions, made on Windows.
- Each container uses up to 2 CPUs and 4 GB. The image build has no such limit: do not run it while measuring the performance of the app.
- The base images are fixed. When changing Node, update `.nvmrc`, `Dockerfile.ci` and `Dockerfile.archivist` together; `validate-devops.mjs` reports the difference.
- The `.devcontainer/` is for checks and tests. The window and the sound of the app belong to Windows.

## E2E in parallel

`npm run e2e` prepares the app once and runs several suites at the same time, each with its own Electron, port and temporary folder. The log of each one is in `.cache/e2e-logs/`.

| Measured on December 23, 2026 (i5-9300H, 8 threads, 32 GB) | Time |
|---|---|
| One at a time, 23 suites | 1,509 s |
| 4 at the same time, 26 suites (3 new) | 857 s |

- The `loops` suite took 791 s in that run and sets the total time: more suites at once do not help until it is split.
- Sound is generated in real time. With a busy processor, `loops` may report gaps of milliseconds that vanish when it runs alone: in the run above, two tests failed that way and passed on a second try. Before investigating, run `npm run e2e -- loops`.
- `--retries=1` repeats a suite that failed and says so in the summary.

## GitHub Actions

| Workflow | When | What it does |
|---|---|---|
| `ci.yml` | PR and `main` | Checks on Linux and Windows |
| `security.yml` | PR, `main` and Mondays | `npm audit` and a search for secrets in the history |
| `release-package.yml` | `main`, `v*` tag or by hand | Publishes a release when `main` gets a new version. On a tag, a draft. By hand, only the packages, for 7 days |

The `e2e-linux` job left `ci.yml` on December 24, 2026, because it still failed. E2E on Linux only runs by hand, with `docker compose --profile e2e run --rm --build e2e`. To bring the job back, take it from the history of the file after several green runs in the container.

### E2E on Linux

Measured on December 23, 2026 in the container, with 2 CPUs, in 16 minutes: 76 of 85 tests pass, with the `--enable-unsafe-swiftshader` option in `e2e/driver.mjs`. Without it there is no WebGL, and the tests that accept no warnings on the page fail. The 9 failures:

| File | Tests | What was seen |
|---|---|---|
| `cockpit` | 5 | At 800x600, the text of two buttons is 1 px taller than its box. In the others, the rule is in a different state than expected; it may be an effect of the first failure |
| `navigation` | 3 | The background draws fewer frames than the minimum of the test, and a lost WebGL warning is left over for the next test |
| `database` | 1 | The "Investigations" button did not answer in 10 s |

The causes were not investigated.

On December 26, 2026, outside Docker, in an Ubuntu container with 4 CPUs, all 41 suites passed. Electron does not open as root: run it as a regular user, with `xvfb-run -a npm run e2e`. The sound output there is 44.1 kHz, and `loops` and `long-loops` write their files at the rate the app uses. `waveform` needs `ffmpeg`, because Electron on Linux does not record AAC. It has not been repeated in the project's container.

## Release

A pull request that changes what people use brings the new version with it:

1. `npm version minor --no-git-tag-version` for a new feature, or `patch` for a fix. It changes `package.json` and `package-lock.json`.
2. The text of the version at the top of `CHANGELOG.md` and `CHANGELOG.pt-BR.md`, as `## [0.2.0] - 2027-01-31`. The tests fail without it.

After the merge, `release-package.yml` sees that the version was never published, runs the checks, makes the packages, creates the tag and publishes the release, with the notes from the two changelogs. Then it tells [tenebrisona.com](https://tenebrisona.com) to publish itself again. That uses the `SITE_TOKEN` secret: a [fine-grained token](https://github.com/settings/personal-access-tokens/new) of the organization, only for `tenebrisona-web`, with **Actions: Read and write**. Without it, or when it expires, the release still comes out, and the site depends on its own schedule, which GitHub may delay for hours. Without a new version, as in a change to the documents, nothing is published.

Nobody opens these installers before they are published: follow the list below before the merge, with `npm run dist:win`.

### How the app updates itself

The installed app reads `latest.yml` (Windows) or `latest-linux.yml` (AppImage) from the latest release, downloads the package named there and checks its SHA-512, with [electron-updater](https://www.electron.build/auto-update). The `.blockmap` lets it download only what changed. The workflow publishes these files with the packages, and stops if a list points to a package that is not there. Do not rename or delete them in a published release.

Without a signing certificate, the check proves that the package is the one in the release, not who made it: whoever can publish in this repository can update every copy. Keep two-factor authentication on in the accounts with that access.

### The first release

While there is no published release, a merge publishes nothing. The first one is made by hand:

1. Create and push the tag: `git tag v0.1.0` and `git push origin v0.1.0`. The workflow makes a draft.
2. Download the installer from the draft, check `SHA256SUMS.txt` and follow the list below.
3. Publish the draft by hand on GitHub. From then on, the releases are automatic.

Without a certificate, Windows shows the SmartScreen warning. That is expected.

### Discord notice

At the end, the workflow announces the release in the community server, with the [Archivist](../integrations/discord-archivist/README.md): the notes in `#changelog` and an invitation in `#announcements`. It needs two secrets of this repository:

- `DISCORD_BOT_TOKEN`: the token of the bot, from the [Discord Developer Portal](https://discord.com/developers/applications).
- `DISCORD_GUILD_ID`: the id of the server.

They are optional. Without them, or if Discord fails, the release still comes out and the run shows a warning. To announce by hand, set both variables and run `npm run archivist:announce -- --tag v0.2.0`. It does not repeat what is already there.

With the [autopilot](../integrations/discord-archivist/README.md#autopilot) on, the bot checks 20 minutes later and posts what is missing.

### Menu music and recordings

The files are in the private repository [tenebrisona-audio](https://github.com/Tenebrisona/tenebrisona-audio), because the licenses allow the sounds inside the app, but not the files on their own. It must stay private. The workflow copies them to `resources/audio/`, and stops if one is missing: no release leaves with fewer sounds.

- It reads them with the `AUDIO_TOKEN` secret of this repository: a [fine-grained token](https://github.com/settings/personal-access-tokens/new) of the organization, only for `tenebrisona-audio`, with **Contents: Read-only**. When it expires, the packages fail until there is a new one.
- To change a sound, send the file to that repository with the same name, as in [the README of the audio](../resources/audio/README.md).
- Before the first release, check that the [terms of the music](../resources/audio/README.md#terms-of-the-music) still allow it.

### Check on Windows

- [ ] The installer and the portable version open.
- [ ] A database from the previous version opens with its data, after a backup.
- [ ] Import a sound, play on each bus and use **Stop everything**.
- [ ] The microphone works in the Keeper's voice.
- [ ] Prep and Live fit in 800x600.
- [ ] Closing and reopening keeps the session.

## The community bot in the cloud

`Dockerfile.archivist` runs the [Archivist](../integrations/discord-archivist/README.md) day and night. It uses the same Node image as `Dockerfile.ci`, runs without root, opens no port and keeps its memory in `/data`.

```powershell
docker build -f Dockerfile.archivist -t tenebrisona-archivist .
docker run -d --name archivist --restart unless-stopped --env-file ../archivist.env -v archivist-data:/data tenebrisona-archivist
```

- It is a process that stays connected, not a website: do not use an HTTP Web Service that sleeps without visits. Run only one copy.
- The list of `src/` and `scripts/` files in the Dockerfile must follow what the bot imports. A test of the bot compares the two.
- The variables and the steps for Railway, Fly.io and a server with `systemd` are in [the README of the bot](../integrations/discord-archivist/README.md#run-it-day-and-night).

## Only the repository owner can do

- **Dependabot:** turn on the security updates in *Settings*.
- **Certificate:** register `CSC_LINK` and `CSC_KEY_PASSWORD` in the Actions secrets. Without them, the package comes out unsigned.
