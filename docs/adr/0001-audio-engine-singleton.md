# 0001. One AudioEngine with four buses

**English** · [Português (Brasil)](0001-audio-engine-singleton.pt-BR.md)

**Status:** accepted and implemented

## Context

Ducking, Sanity, the Mythos Meter and the voice act on the same sounds. With separate audio contexts, they cannot coordinate.

## Decision

- `src/audio/AudioEngine.ts` is the only place that creates an `AudioContext`. If Tone.js is ever used, it receives this context through `Tone.setContext`.
- Local audio goes through `ambientBus`, `sfxBus`, `voiceBus` or `madnessBus`, and from there to `masterOutput`.
- Each effect controls a `GainNode` of its own, in series on the bus. No effect writes to the gain of another.
- Both outputs (the table and the Keeper's headphones) are born from the same context. The table is its destination, moved with `ctx.setSinkId`. The headphones are a second branch, taken from the end of each bus, with their own volume and limiter, up to an `<audio>` with its own `setSinkId`. A second `AudioContext` would have another clock, and the two would drift apart over time.
- The live microphone enters through `liveVoiceInput`, outside `voiceBus`, and only reaches the headphones if the Keeper asks: hearing your own voice late makes it hard to speak. Recorded voice lines stay on `voiceBus`.

## Consequences

- An effect enters the bus with `AudioEngine.insertEffect`, which replaces the direct route to `masterOutput` with the route in series.
- Music and ambience play from a media element, which reads the file in parts: a decoded one-hour track would take more than 1 GB. Effects and voice lines are decoded in memory, to fire without delay.
- A loop with a cut is the exception: if the file is up to 10 minutes long, it is decoded and only the excerpt stays in memory, to restart on the exact sample. The other loops use two media elements that take turns: the next one starts early, waits in an AudioWorklet (`loop-splicer.worklet.ts`) and enters on the exact sample. With an introduction marked (`intro_end_ms`), the first pass plays from the start of the cut and the next ones return to the end of the introduction, on both paths. The elements are reused, because Chromium does not release their audio nodes.
- MP3 and raw AAC (`.aac`) have no time index: the media element guesses the position from the bit rate and misses by milliseconds or even minutes. The editor preview and, for files with a cut, the session read these files on their own (`src/audio/peaks/`), on the exact sample.
- The menu music (`MenuMusic.ts`) connects straight to `masterOutput`, outside the buses: no session effect changes it, and it never plays with an investigation open.
- Perceived loudness (LUFS, BS.1770) is measured by the same reader as the waveform, in a worker, without holding the page. The result only becomes a volume: the file does not change. Above 10 minutes, 20 excerpts of 15 s are measured.
- Without headphones on another device, the headphones branch does not exist and costs nothing. If a device disappears, the table goes back to the system default and the headphones go silent; the choice does not change, and applies again when the device returns.
- The main volume is only for the table. The menu music, connected straight to `masterOutput`, does not go to the headphones.
- The waveform of an MP3 is measured in excerpts of 15 s, decoded in parallel by an `OfflineAudioContext`. It only decodes; no sound comes out of it.
- Files reach the renderer through `tenebris-asset://asset/<id>`. The main process only serves files registered in the database, and the path is never part of the address.
