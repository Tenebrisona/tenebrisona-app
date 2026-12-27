<div align="center">

<img src="docs/assets/logo.png" alt="" width="128">

# Tenebrisona

**Free, open-source cosmic horror soundboard, adaptive music and voice studio for *Call of Cthulhu* 7th Edition tables.**

### [tenebrisona.com](https://tenebrisona.com)

[![CI](https://github.com/Tenebrisona/tenebrisona-app/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Tenebrisona/tenebrisona-app/actions/workflows/ci.yml)
[![Security](https://github.com/Tenebrisona/tenebrisona-app/actions/workflows/security.yml/badge.svg?branch=main)](https://github.com/Tenebrisona/tenebrisona-app/actions/workflows/security.yml)
[![Latest release](https://img.shields.io/github/v/release/Tenebrisona/tenebrisona-app?label=release)](https://github.com/Tenebrisona/tenebrisona-app/releases)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue)](LICENSE)
![Platform: Windows 11, Linux experimental](https://img.shields.io/badge/platform-Windows%2011%20%7C%20Linux%20(experimental)-555)

**English** · [Português (Brasil)](README.pt-BR.md)

[Download](#download) · [Features](#features) · [Run from source](#run-from-source) · [Contribute](#contribute)

</div>

The Keeper narrates; the app takes care of music, effects and tension. Tenebrisona knows the Sanity rules of the game: when an investigator breaks, the music breaks with them. Everything runs on your computer, with no account, and the interface is in English and Brazilian Portuguese.

## Features

**The rules shape the sound**

- **Group Sanity:** as the table loses its mind, the music detunes, echoes, skips and sinks, in real time.
- **The 10 bouts of madness of Table VII:** each has its own sounds and its own deformation of the music, until the Keeper ends it.
- **Mythos Meter and Vacuum:** three levels of tension, and one key to drop everything to near silence.
- **Pushed rolls:** hold to build the suspense, release for relief or disaster.
- **Chase conductor:** a score that speeds up and closes in with the distance, over four terrains.

**A mixing desk for one busy Keeper**

- **Continuous Scenes with stems:** layers that follow the Mythos Meter, and music that changes on the bar, with harmonic crossfades.
- **Live voice changer with dual routing:** speak as a Deep One or through a 1920 radio, with the table and the Keeper's headphones on different devices.
- **Private headphones over the LAN:** players scan a QR code, and only they hear the whispers and bouts of their investigator.
- **Discord streaming:** a bot of your own plays the session in a voice channel.
- **Foundry VTT bridge:** Sanity, pushed rolls, combat and scenes of the CoC7 system reach the app. See the [module guide](integrations/foundry-tenebrisona/README.md) (in Portuguese).

Your original audio files are never changed: cut, volume, BPM and key are only metadata. What was checked, and what still needs a real table, is in [docs/status.md](docs/status.md) (in Portuguese). Spotify integration is planned and does not exist yet.

## Download

Tenebrisona is free, with no paid version. Get it from **[tenebrisona.com](https://tenebrisona.com)** or **[GitHub Releases](https://github.com/Tenebrisona/tenebrisona-app/releases)**. If the releases page is still empty, the first public version is not out yet: [run it from source](#run-from-source).

> [!NOTE]
> **Windows SmartScreen:** the installer has no paid signing certificate, so Windows may say that the publisher is unknown. Download only from the addresses above, compare the file with `SHA256SUMS.txt` in the release, and choose **More info > Run anyway**.

Packages built by GitHub use synthesized sounds, because the licenses of some recordings do not allow them in the repository. The Linux AppImage has not been tested by hand, and macOS has no official package.

## Run from source

You need [Git](https://git-scm.com) and [Node.js](https://nodejs.org) 24.15 or newer in the 24 line. Windows 11 is the main environment.

```powershell
git clone https://github.com/Tenebrisona/tenebrisona-app.git
cd tenebrisona-app
npm ci
npm run dev
```

`npm run dev` serves the interface at `http://localhost:6767` and opens the app. The first run downloads Electron, which can take a few minutes. No `.env`, database or account is needed.

The project's `.npmrc` sets `ignore-scripts=true`. Keep it: the dependencies already ship ready-made binaries, and without it npm would try to compile `better-sqlite3` and ask for Visual Studio.

| Command | What it does |
|---|---|
| `npm run typecheck` | Types of the renderer and of Electron |
| `npm run lint` | ESLint |
| `npm run test` | Unit tests |
| `npm run e2e` | Tests the real app, with temporary data |
| `npm run build` | Interface bundle |
| `npm run dist:win` | Windows installer and portable version |

Setup problems are covered in [Common problems](README.pt-BR.md#problemas-comuns) (in Portuguese).

## Contribute

Keepers, players, translators, sound designers and developers are all welcome.

- Start with [CONTRIBUTING.md](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md).
- Ask questions and share ideas in [GitHub Discussions](https://github.com/Tenebrisona/tenebrisona-app/discussions).
- Report bugs in [Issues](https://github.com/Tenebrisona/tenebrisona-app/issues), and vulnerabilities [in private](.github/SECURITY.md).

## License and legal notice

The code is under the [Apache License 2.0](LICENSE). Third-party fonts, icons and sounds keep their own licenses, listed in the app under Settings > Credits.

Tenebrisona is free fan-made software for the community. It is not published, endorsed by or affiliated with Chaosium Inc. *Call of Cthulhu* is a registered trademark of Chaosium Inc. The app does not include the text of the rulebooks, and does not replace them.
