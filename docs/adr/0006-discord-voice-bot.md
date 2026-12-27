# 0006. The app's sound enters Discord through a bot of the Keeper

**English** · [Português (Brasil)](0006-discord-voice-bot.pt-BR.md)

**Status:** accepted and implemented; still to be checked with a real Discord server

## Context

People who play over a call could only hear the music through a virtual cable, which Discord treats as a microphone: mono, with the noise filter and automatic gain on top of the music. A bot sends its own sound, in stereo and unfiltered.

Since March 2026, [Discord only accepts in voice those who speak end-to-end encryption](https://support.discord.com/hc/en-us/articles/38749827197591-A-V-E2EE-Enforcement-for-Non-Stage-Voice-Calls) (DAVE), except on stages; without it, the connection drops with code 4017. And the project compiles nothing at install time (`ignore-scripts`, no Visual Studio).

## Decision

- **The bot belongs to the Keeper.** Each one creates their own in the Developer Portal. There is no server of ours, nor a token that serves everyone.
- **All the conversation with Discord stays in the main process** (`electron/services/discord/`): Gateway, voice and the bot's picture. The page's CSP did not change.
- **The token only goes in.** It is encrypted with `safeStorage` (`secret-setting.ts`, the same as for the cover keys), and the page only gets `hasToken`. Network errors become a code, so that no message carries the token or an address to the log.
- **The browser encodes.** The `AudioEngine` sums the four buses in a branch of its own (`setBroadcast`), an AudioWorklet gathers blocks of 20 ms, and Chromium's `AudioEncoder` makes stereo Opus at 128 kbps. The main process only forwards the packets. The worklet, the nodes and the encoder exist only while the bot is in a channel.
- **Libraries without compilation:** `@discordjs/voice` with AES-256-GCM from Node itself and DAVE through `@snazzah/davey`, which ships a ready N-API binary for each system. `@discordjs/ws` and `@discordjs/rest` in place of the whole `discord.js`. The only intents are `Guilds` and `GuildVoiceStates`, neither of them privileged.
- **Only local audio is captured.** Spotify does not go through the `AudioContext` (ADR 0003) and does not reach the call.

## Consequences

- A queue of 80 ms covers the delays between the processes, and never goes past 240 ms: what arrives late is dropped, so that the call does not drift from the table.
- `createAudioResource` looks for `ffmpeg` on the computer and freezes the app for a moment. The resource is assembled directly, because the packets are already done.
- `@discordjs/ws` 2.0.4 cannot destroy a connection that is waiting to try again: a bot turned off during an outage would come back by itself. `discord-gateway.ts` cuts the next attempt.
- The installer made in Docker runs on Linux, and npm only installs the binary of the system it runs on. `Dockerfile.dist-win` also fetches the Windows one; without it, Discord would refuse the bot.
- When closing, the app waits up to 1.5 s for the bot to say goodbye (`will-quit`). If the process is killed, the bot vanishes on its own in about a minute.
- The tests use a fake Discord on this computer (`e2e/fake-discord.mjs`), which does not speak DAVE. `TENEBRISONA_DISCORD_API` points to it and only accepts `http://127.0.0.1`.

## Alternatives

- **The whole `discord.js`:** it brings a cache and commands that nobody would use.
- **`@discordjs/opus` or `sodium-native`:** they compile at install time.
- **Encoding in the main process:** it would mean sending PCM, ten times more data, and a native encoder.
