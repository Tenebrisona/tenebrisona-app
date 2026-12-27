# Documentation

**English** · [Português (Brasil)](README.pt-BR.md)

## For whoever plays

- [User guide](guide/README.md): from the first sound to a whole session, with pictures.
- [Foundry VTT module](../integrations/foundry-tenebrisona/README.md): installation, buttons in Journals and macros.
- [Accessibility](accessibility.md): what the app does, its known limits and how to report a problem.
- [Changes](../CHANGELOG.md): what is new in each version.

## For whoever develops

- [Development](development.md): setup, commands, local data and common problems.
- [Contributing](../CONTRIBUTING.md) and [Code of Conduct](../CODE_OF_CONDUCT.md).
- [Status](status.md): what works, what is broken and what comes next.
- [DevOps](devops.md): CI, containers and release.
- [Tenebrisona Archivist](../integrations/discord-archivist/README.md): the bot of the community server.
- [Security](../.github/SECURITY.md): how to report a vulnerability.
- [Base sounds and menu music](../resources/audio/README.md): files that stay outside Git.

## Product and design

- [Product](../PRODUCT.md): who the app is for, and its principles.
- [Design](../DESIGN.md): colors, type, components and the home screen.
- [Vision and roadmap](product/vision-and-roadmap.md)
- [Core modules](product/core-modules.md): the requirements of modules 1.1 to 1.3.
- [Call of Cthulhu mechanics](product/cthulhu-mechanics.md): modules 2.1 to 2.6 and the rules of the game.
- [Behavior decisions](product/app-decisions.md): why the app does what it does.

## Architecture decisions

| | Decision |
|---|---|
| [0001](adr/0001-audio-engine-singleton.md) | One AudioEngine with four buses |
| [0002](adr/0002-fsm-game-state.md) | Game state as an explicit state machine |
| [0003](adr/0003-spotify-and-local-audio.md) | Spotify and local audio take turns |
| [0004](adr/0004-docker-and-ci.md) | Docker only for tests and packages |
| [0005](adr/0005-local-network-services.md) | VTT bridge and whisper room |
| [0006](adr/0006-discord-voice-bot.md) | A Discord bot of the Keeper |

## How the documents are organized

- Every document has two versions: `X.md` in English and `X.pt-BR.md` in Portuguese. Change both in the same commit.
- [archive/](archive) keeps the original documents, in Portuguese only. They are history, not reference.
- The pictures of the guides come from `node e2e/docs-screens.mjs en-US` (or `pt-BR`), after `npm run transpile:electron`. They use invented data.
