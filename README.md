<div align="center">

<p align="center"><img src="docs/assets/og-image.png" alt="Tenebrisona: free, open-source horror soundboard for Call of Cthulhu" width="800"></p>

**The soundboard that loses its mind along with your players.**

Adaptive music, sound effects and a voice studio for *Call of Cthulhu* 7th Edition.<br>
Free, open source, and no dark rituals involved (probably).

### [tenebrisona.com](https://tenebrisona.com) · [Discord](https://tenebrisona.com/discord)

[![CI](https://github.com/Tenebrisona/tenebrisona-app/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Tenebrisona/tenebrisona-app/actions/workflows/ci.yml)
[![Security](https://github.com/Tenebrisona/tenebrisona-app/actions/workflows/security.yml/badge.svg?branch=main)](https://github.com/Tenebrisona/tenebrisona-app/actions/workflows/security.yml)
[![Latest release](https://img.shields.io/github/v/release/Tenebrisona/tenebrisona-app?label=release)](https://github.com/Tenebrisona/tenebrisona-app/releases)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue)](LICENSE)
![Platform: Windows 11, Linux experimental](https://img.shields.io/badge/platform-Windows%2011%20%7C%20Linux%20(experimental)-555)
![Rituals: none (probably)](https://img.shields.io/badge/dark%20rituals-none%20(probably)-5b2a2a)

**English** · [Português (Brasil)](README.pt-BR.md)

[Download](#download) · [See it](#see-it) · [Features](#features) · [User guide](docs/guide/README.md) · [Run from source](#run-from-source) · [Contribute](#contribute)

</div>

## What is this?

It is Friday night. You are the Keeper. You have a monster to voice, four players to scare, a rulebook open on the wrong page and a video site about to play an ad for car insurance in the middle of the ritual.

Tenebrisona takes care of the sound, so that you can take care of the doom. It is a desktop app that knows the Sanity rules of the game: **when an investigator breaks, the music breaks with them.** You record the loss; the soundtrack goes out of tune, echoes, skips and sinks by itself.

It started as a small project to make my own sessions more immersive. It got out of hand, as these things do when you read one book too many.

Everything runs on your computer, with no account and no subscription, in English and Brazilian Portuguese.

## See it

<div align="center">

<img src="docs/assets/screens/en-US/demo.webp" alt="Live mode going from a calm scene to an Omen, a chase, an Encounter and the Vacuum" width="860">

*A normal evening in Arkham, from "what a lovely house" to "RUN".*

</div>

| Prepare with coffee | Run in the dark |
|---|---|
| ![Scenes tab of Prep](docs/assets/screens/en-US/prep-scenes.webp) | ![Live mode](docs/assets/screens/en-US/live.webp) |
| **Prep** has everything: sheets, playlists, scenes, voices. | **Live** has only what the scene needs, in large buttons. |
| ![Liber Azathoth, the sound library](docs/assets/screens/en-US/library.webp) | ![A bout of madness under way in Live](docs/assets/screens/en-US/live-bout.webp) |
| **Liber Azathoth** keeps your sounds. Safe to read. | A **bout of madness**, with its own sound. Less safe. |

## Features

### The rules shape the sound

| | |
|---|---|
| 🧠 **Group Sanity** | Below 50, the music goes out of tune. Below 20, it skips and whispers. Below 10, you hear it from the bottom of something. |
| 🌀 **The 10 bouts of madness** | Each result of Table VII has its own sounds and its own way of ruining the music, until you end it. |
| 🌘 **Mythos Meter** | Three levels of tension: Investigation, Omen and Encounter. Or, in the language of players: "hm", "guys?" and "I check my sheet". |
| 🕳️ **Vacuum** | One key drops everything to near silence. Nobody at the table breathes. |
| 🎲 **Push the Roll** | Hold while the dice roll and a heartbeat speeds up. Release for relief, or for the other thing. |
| 🏃 **Chase conductor** | The music speeds up as the distance shrinks, on foot, by 1920s car, underground or somewhere geometry gave up. |

### A mixing desk for one busy Keeper

| | |
|---|---|
| 🌧️ **Scenes** | Rain, music, wind and a creak now and then, in a single button. Layers can follow the Mythos Meter. |
| 🎼 **Playlists that behave** | Tracks change on the bar, and clashing keys are softened. The only dissonance is on purpose. |
| 🐟 **Live voices** | Speak as a Deep One, a Shoggoth or a 1920 radio. Your throat will send flowers. |
| 🎧 **Two outputs** | The table hears one device, and you hear another. |
| 📱 **Private whispers** | A player scans a QR code, and only they hear the footsteps. The others watch their face. |
| 💬 **Discord** | A bot of your own plays the session in the voice channel, in stereo. |
| 🗺️ **Foundry VTT** | Sanity, pushed rolls, combat and chases of CoC7 reach the app by themselves. [Module guide](integrations/foundry-tenebrisona/README.md). |
| ↩️ **Undo** | `Ctrl+Z` gives Sanity back. In real life it still does not. |

<details>
<summary><b>How does a lost point of Sanity become sound?</b></summary>
<br>

```mermaid
flowchart LR
    A["The Keeper records a loss"] --> R["Rules of the 7th Edition"]
    F["Foundry VTT"] --> R
    R -->|"new Sanity of the group"| M["The music deforms"]
    R -->|"5 or more, and INT passed"| B["Bout of madness"]
    R -->|"a fifth in one day"| S["Sonic Scar"]
    M --> T(["Speakers of the table"])
    B --> T
    S --> T
    B -.->|"in private"| P(["Phone of one player"])
```

The rules live apart from the interface and have tests of their own. The reasons are in the [architecture decisions](docs/README.md#architecture-decisions).

</details>

> [!NOTE]
> **What still needs a real table:** phones, Discord and Foundry were tested with simulations, not in a real session yet. The honest list is in [docs/status.md](docs/status.md). Spotify is planned and does not exist yet.

## Download

Tenebrisona is free. There is no paid version, and we do not accept souls. Get it from **[tenebrisona.com](https://tenebrisona.com)** or **[GitHub Releases](https://github.com/Tenebrisona/tenebrisona-app/releases)**.

If the releases page is empty, the stars are not right yet and the first public version is not out: [run it from source](#run-from-source).

<details>
<summary><b>Windows says the publisher is unknown. Is this the cult?</b></summary>
<br>

No. A signing certificate is paid, and the installer does not have one, so Windows SmartScreen warns you. Download only from the addresses above, compare the file with `SHA256SUMS.txt` in the release, and choose **More info > Run anyway**.

</details>

<details>
<summary><b>What about Linux and macOS?</b></summary>
<br>

There is an AppImage for Linux, not tested by hand yet. macOS has no official package. Packages built by GitHub use synthesized sounds, because the licenses of some recordings do not allow them in the repository.

</details>

## Your first five minutes

1. Open **Liber Azathoth** and drag in a sound. Rain is a classic.
2. In **Investigations**, create one and open it.
3. Add the investigators, with their Sanity. Do not get attached.
4. Switch to **Live**, press your sound, then `W`.
5. Take 6 points of Sanity from someone. Listen.

The [illustrated guide](docs/guide/README.md) goes on from there:

| [First sound](docs/guide/first-sound.md) | [Prepare the night](docs/guide/prepare-the-night.md) | [Run it live](docs/guide/live-session.md) |
|---|---|---|
| **[Voices and outputs](docs/guide/voices-and-outputs.md)** | **[Phones, Discord, Foundry](docs/guide/online-table.md)** | **[Shortcuts and help](docs/guide/shortcuts-and-help.md)** |

## Run from source

You need [Git](https://git-scm.com) and [Node.js](https://nodejs.org) 24.15 or newer in the 24 line. Windows 11 is the main environment.

```powershell
git clone https://github.com/Tenebrisona/tenebrisona-app.git
cd tenebrisona-app
npm ci
npm run dev
```

This summoning circle has four lines, and no chalk. The first run downloads Electron, which can take a few minutes. No `.env`, database or account is needed.

Commands, local data and common problems are in [docs/development.md](docs/development.md).

**Made with** Electron, React 19, TypeScript, the Web Audio API, Zustand and SQLite.

## Questions from the other side

<details>
<summary><b>Do I need to know music or sound?</b></summary>
<br>

No. If you can press `W` when something bad is about to happen, you are the sound designer.

</details>

<details>
<summary><b>Does it come with music?</b></summary>
<br>

It comes with its own sounds for tension, bouts and chases. The music, ambience and effects are yours to bring: only use what you have the right to. Your original files are never changed.

</details>

<details>
<summary><b>Does it work with other games?</b></summary>
<br>

The soundboard, scenes, playlists and voices work for anything. The Sanity rules are those of *Call of Cthulhu* 7th Edition. In a cozy farming game, the Mythos Meter may cause questions.

</details>

<details>
<summary><b>Does it replace the rulebook?</b></summary>
<br>

No. It has no text from the books, and you need them to play.

</details>

<details>
<summary><b>Where does my data go?</b></summary>
<br>

Nowhere. Investigations, sheets and sounds stay on your computer. The app uses the internet to look for sound covers, using words from the titles, to ask GitHub if there is a new version when it opens (you can turn it off in Settings), and for what you turn on, such as Discord.

</details>

<details>
<summary><b>Is it haunted?</b></summary>
<br>

All known noises are [documented](docs/README.md). If you hear one that is not, please open an [issue](https://github.com/Tenebrisona/tenebrisona-app/issues), from outside the house.

</details>

## Contribute

Keepers, players, translators, sound designers and developers are all welcome. Cultists too, if they write tests.

- Start with [CONTRIBUTING.md](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md).
- Ask questions and share ideas in [Discussions](https://github.com/Tenebrisona/tenebrisona-app/discussions).
- Report bugs in [Issues](https://github.com/Tenebrisona/tenebrisona-app/issues), and vulnerabilities [in private](.github/SECURITY.md).
- See where it is going in the [roadmap](docs/product/vision-and-roadmap.md), and what works for whom in [Accessibility](docs/accessibility.md).
- Everything else is in the [documentation index](docs/README.md).

If the app scared someone at your table, a ⭐ helps other Keepers find it.

## License and legal notice

The code is under the [Apache License 2.0](LICENSE). Third-party fonts, icons and sounds keep their own licenses, listed in the app under **Settings > System & About > Credits**. The menu music is "Call of Cthulhu", by Steven Settinger ([Terra Fantasy](https://www.youtube.com/@terrafantasy)), used with credit under his terms for non-commercial projects.

Tenebrisona is free fan-made software for the community. It is not published, endorsed by or affiliated with Chaosium Inc. *Call of Cthulhu* is a registered trademark of Chaosium Inc. The app does not include the text of the rulebooks, and does not replace them.

<div align="center">
<br>
<sub>No investigators were harmed in the making of this software. Several were harmed in the testing.</sub>
</div>
