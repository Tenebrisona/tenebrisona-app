# Menu music

**English** · [Português (Brasil)](README.pt-BR.md)

The app looks here for `menu-theme.ogg` or `menu-theme.mp3`. The file has an owner and does not go into Git: without it, the menu is silent and nothing else changes. With it here, `npm run dist:win` includes it in the installer.

The version in use came from the original recording, kept in `source/` (also outside Git), with the volume adjusted and the ends removed: the silence at the start and the ending, where the music fades away:

```text
ffmpeg -ss 0.58 -to 175 -i "source/Call of Cthulhu.mp3" -map 0:a -map_metadata -1 -af volume=-4.81dB -ar 48000 -c:a libvorbis -q:a 6 menu-theme.ogg
```

The original measures -13.2 LUFS with a peak of +0.8 dBTP. The result is close to -18 LUFS and -4 dBTP. The seam of the loop is made by the app, in `src/audio/MenuMusic.ts`.

**The first public release should ship with this music.** See [Release](../../docs/devops.md#release).

## Terms of the music

"Call of Cthulhu" is by Steven Settinger (Terra Fantasy). On December 27, 2026, the description of [his channel](https://www.youtube.com/@terrafantasy) allowed free use in non-commercial projects, with his name and the link of the channel as credit. Commercial use has to be agreed with him.

- The credit is in Settings → Credits, with the link. Do not remove it while the music is in the app.
- The Apache-2.0 license of the project does not cover the music. Whoever sells a version of the app has to take it out or ask the composer.
- The file stays outside Git, because the terms speak of using the music in a project, not of handing out the file on its own.

# Sounds of the app

The `native/` folder keeps the recordings of the base sounds, one per slot, with its name: `native/mythos.level2_drone.ogg`. In `native/stingers/` are the 38 stings of the app, three for each bout and for each Sanity shock, and five for the faint: `native/stingers/phobia_01.ogg`. In `native/phone/` are the 5 sounds that the Keeper sends to a phone. Without a file, the app plays the synthesizer of that slot.

- `src/shared/native-recordings.ts`: the volume and the sources of each slot.
- `src/shared/app-stingers.ts`: the stings, with the volume of each list.
- `src/shared/sound-sources.ts`: title, author, license and address of each source. What is CC BY appears with a link in Settings → Credits, and the license requires it.

The files stay outside Git: the license of Mixkit allows using the sounds inside the app, but not distributing them on their own. `npm run dist:win` includes them in the installer. `TENEBRISONA_NATIVE_SOUNDS` changes the folder when running from source; a path that does not exist turns the recordings off.

The sounds of the chase (`chase.*`) are CC0 only. `native/chase.pulse_loop.ogg` is the one on foot, and the other terrains have their name at the end: `.vehicle`, `.underground` and `.cosmic`. The escape (`chase.escape_relief`) is the same in all of them.

The others come from audio pack v4: `design_layers_v4.py` builds the layers, `master_pack.py` masters them and `contextual_validator.py --strict` checks them. To replace one:

- Ogg Vorbis at 48 kHz. The final volume is limited per slot in `src/audio/native-sound-slots.ts`.
- A loop starts with a copy of its last 10 ms, which the app uses to join the end to the start.
- If the source changed, update the three tables above.
