# Status

**English** · [Português (Brasil)](status.pt-BR.md)

This file says how the app is today. What each phase delivered, as noted at the time, is in the [phase log](archive/phase-log.md) (in Portuguese); the reason for each behavior is in [app-decisions.md](product/app-decisions.md).

- **Version:** 1.4.3, with module 2.0.1 for Foundry (console, settings, Regions, keys and sheets). 0.3.0, of December 27, 2026, was the first that updates itself.
- **Code:** [Tenebrisona/tenebrisona-app](https://github.com/Tenebrisona/tenebrisona-app), public, under Apache-2.0. `main` only receives PRs with a green CI.
- **Site:** [tenebrisona.com](https://tenebrisona.com), still without a published page on December 26, 2026.

## What works

| Module | State |
|---|---|
| Investigations, investigators and Timeline | Done, with export to Markdown and JSON |
| Liber Azathoth | Done: import, cut, volume, tags, collections, covers, BPM and key |
| Prep and Live | Done: effects, loops, playlists, Continuous Scenes (with a live mixer) and Sequential ones (with GO), Submix, Dossier over the stage |
| Sanity, bouts and scar | Done, with undo for the last loss; each bout has its own blow, sequence and rhythm, not heard in a session yet, and can have the musics of the Keeper |
| At death's door | Done, in the app and on the phone; the heart was only measured, it still has to be heard in a session |
| Epilogue (development phase) | Done, checked against the Keeper Rulebook; it still has to be used at the end of a real chapter |
| Mythos Meter, Vacuum and Push the Roll | Done |
| Shortcuts outside the app | Done, off by default; checked with system keys on Linux (X11), still to be checked on Windows |
| Chase | Done; each terrain has its own recordings |
| Keeper's voice and Voice Creator | Done; still to be checked with a real microphone |
| Settings | Done, in four tabs; on December 29, 2026, the E2E suites that go through them were run on Linux, and Windows is still to be checked |
| Table headphones | Done; still to be checked with real phones |
| Foundry VTT (CoC7) | Done; the sync of the cast was checked in Foundry 13.350, the rest is still to be checked |
| Discord | Done; still to be checked in a real channel |
| Community bot ([Archivist](../integrations/discord-archivist/README.md)) | On the real server since 2026-12-27, where it could not write in `#github-feed`, and the announcements of 0.3.0 and 0.3.1 failed for lack of permission. The self-check and the autopilot answer that; tested only with a fake Discord, still to be turned on there |
| Update inside the app | Done. On Windows, a test copy of the installer updated itself and opened again with its data; still to be checked with a real release, and with the AppImage on Linux |
| Backups | Done: one for each day of use, before deleting an investigation and in another folder, with restoration. Tested on Linux; still to check on Windows, with OneDrive and a USB drive |
| Log of failures | Done, in `logs/`, with a button to copy the diagnostics |
| Spotify | Does not exist yet ([ADR 0003](adr/0003-spotify-and-local-audio.md)) |

## Next task

To be chosen. The next version comes out by itself, as in [devops.md](devops.md#release).

## For the project owner to decide

- **Menu music:** it goes into the first release. The composer allows free use in non-commercial projects, with credit ([terms](../resources/audio/README.md#terms-of-the-music)). If the app ever makes money, ask him first.
- **Installers from GitHub:** they take the music and the recordings from a private repository, and need the `AUDIO_TOKEN` secret ([devops.md](devops.md#menu-music-and-recordings)).
- **Digital signature:** the installer has none; it requires buying a certificate.
- **Font of the wordmark:** Aon Cari Celtic, by Cari Buziak. On December 27, 2026, [Font Meme](https://fontmeme.com/fontes/fonte-aon-cari-celtic/) listed it as free, with the tag "commercial use". Neither that page nor the font file has the text of a license, or says whether the file may be redistributed in an app, in a repository or on a site. The project owner accepted this for 0.1.0. To settle it, ask the author through [the official site](https://aon-celtic.com/).

## Still broken or to be checked

### In the app

- A long MP3 or AAC played in the first moments after being imported still waits for the whole file to be read: from 0.2 to 0.8 s for a 3 h one.
- In Live, very long names of scenes, playlists and investigators (these, at 800x600) end in an ellipsis; the whole name is in the tooltip.
- The long list of the Liber only keeps on the page the rows near the view. It still has to be checked with Narrator, whose reading mode depends on the scrolling to follow.
- BPM and key were only checked on synthesized signals. The octave of the tempo comes out right in 54 of 61 rhythms that were not used for tuning (it was 44), with no loss in waltzes and in music without percussion; the `polyrhythm 70` rhythm got worse. The editor corrects it with one click (½ and ×2).
- With the processor at its maximum for several seconds, a long loop may still have a gap at the seam: the sound is decoded in real time. A loop of less than about 0.1 s does not have its clock checked and may gain up to 11 ms of silence.
- Reopening the app in the same fraction of a second in which it closes: the app now waits up to 2.45 s for the lock and the folder. It still has to be checked on Windows whether that is enough for Chromium to release the folder.
- Repeated trigger does not apply to effects played inside a playlist, which plays one item at a time.
- The bar is counted from the start of the cut or, if it is silent, from the first sound, with a fixed BPM. An introduction without a beat, or a wrong BPM, still changes off the bar: an error of 0.2 BPM is already more than half a beat in 3 minutes. The cut and the BPM are corrected in the editor. Music analyzed before migration 23 only gains this measurement with a new analysis: clear the BPM and the key in the editor and use "Analyze".
- Commons has no adult filter: the app refuses images with a list of words, which may let something through. The first image of an ambiguous title may have nothing to do with the sound.
- The cover sources were tested with simulated answers; no real search was made on the internet. The `User-Agent` carries the public address of the repository.
- The stone echo, the old machine and the 3D movement were only checked by measurement. They still have to be heard. The movement is only convincing with headphones: on speakers, what remains is the passage from one side to the other.
- The real `yt-dlp` was not tested, only a simulated one. On Windows, cancelling a download uses `taskkill`, also only simulated.
- Restoring a backup closes the app and opens it again: the automatic reopening was not checked in the packages, above all in the portable one.
- The screen that stays on during Live was only checked by the request that the app makes to the system, and not with a real monitor.
- The dependencies of the packaging changed (`glob`, `minimatch` and `tar`): the AppImage was built; on Windows, so were the contents of the package, but the whole installer still has to be built and installed.

### Discord, phones and Foundry

- The Foundry module has to be exported and installed again (2.0.1). The new module needs app 0.6.0: with an older one, only the earlier commands work. The app warns when the connected one is older.
- Discord: only a fake Discord was tested, and it does not speak end-to-end encryption (DAVE). The library loads and the Windows package carries the right binary, but a real voice channel is missing.
- Chrome denies the bridge to a Foundry page opened at `http://192.168…`. The bridge already answers with `Access-Control-Allow-Private-Network`, but current Chrome only asks for permission on secure pages, and no header changes that. The module warns; use `http://localhost:30000` or HTTPS.
- The formats of the CoC7 cards were read in the code of the system, and in a real Foundry only the sync of the cast was tested. Before Foundry 13, private sound depends on the server respecting `recipients`, which is not in the documentation: without that, the packet reaches the other browsers, which discard it without playing.
- The Foundry browsers trust each other. A player who writes code in the console can pose as someone else and make a colleague hear a sound or stop hearing; they cannot hear what belongs to another. It is a limit of Foundry 13: the query between browsers arrives without saying who sent it.

### Tests

- Accessibility: the suite `accessibility` runs axe-core over the home screen, Settings, the Liber, Prep and Live, at 800x600 and 1280x720, and fails with any WCAG 2.2 AA problem that it finds. Two exceptions have more in the name than fits on the screen: the round of the chase and the investigator in Sanity. Axe does not see everything: the test with a screen reader is still missing.
- E2E on Linux: on December 26, 2026, in a container without a graphics card and with 4 CPUs, all 41 suites passed, 38 of them three at a time. On the same day they passed again with the 3D movement, 40 of them three at a time. The `e2e-linux` job stays out of the CI until several green runs in the project's container, which was not tested after receiving `ffmpeg`. `menu-music` and `sound-shaping` used to fail now and then with a busy processor; they did not fail in this round, nor did `menu-music` with four processes keeping the CPUs busy, so the cause was not found. Everything still has to run on Windows. Docker, CI and release: [devops.md](devops.md).
- With three suites at the same time on 4 CPUs, two tests of `home` (the ones of "Continue") fail now and then, and they already failed in 0.6.5. Alone, the suite passes. The cause was not found.

## Manual test on Windows

Nothing below was verified: the tests simulate the save window and the microphone, and run without sound.

1. `npm run dist:win`: install `dist/Tenebrisona Setup 0.1.0.exe`, preferably over 0.0.0, check that the data came along, open it, import a sound, close, reopen and uninstall. Without a digital signature, Windows may warn that the publisher is unknown.
2. Export the timeline through the Windows save window, in Markdown and JSON.
3. Drag files from Explorer to Liber Azathoth.
4. Listen: the music of a bout, with a long MP3, when it comes in, when the bout ends and with "Stop everything"; the 10 bouts (on 2026-12-31, 18 sounds changed and 5 of the phone are new, only measured) and the Sanity shocks (their character, and whether the tension is tiring after minutes), sounds with a filter and another pitch, the ranges of Sanity, the Vacuum (with a recorded line and with the microphone), levels I to III, Push the Roll twice in a row and the seam of the loops.
5. Real microphone: the five voices, loud and without feedback with the voice volume at 100%; closing it in the middle of a sentence, without a pop; unplugging the device while it is open. Speak with music playing on the speakers and with headphones, also with the app minimized.
6. Windows scaling at 125% and 150%, on the graphics card of the table: texts, menu animation and Live without cropping.
7. Leave a scene running with the app minimized for more than 2 minutes.
8. Play sounds, close the app right after and check the timeline.
9. Go through Prep and Live with Narrator.
10. Grimoire v2: fetch real covers for a piece of music, an ambience and an effect; paste an image with `Ctrl+V`; import from a link with `yt-dlp` installed; export a pack and import it on another computer.
11. Build a Continuous Scene with rain, music and stings: listen to the transition to another scene, the rhythm of the stings and the Vacuum in the middle of it.
12. Build a scene with real stems of the same music (same length and BPM), one per level: listen to the level changes, the Vacuum in the middle, and whether 15 minutes of decoded stems weigh on the computer of the table.
13. Listen to the five acoustics, a loop with an introduction and two leveled sounds, one after the other.
14. Outputs: the table on a virtual cable (VB-CABLE) and the Keeper's headphones on another device; speak live and check that the voice does not return in the headphones; unplug the headphones and plug them in again with music playing. Measure by ear the delay between the two outputs.
15. Table headphones with an Android and an iPhone on the same network: accept the Windows Firewall warning, scan the QR code (ink over parchment, also in low light), open the tome, lose Sanity by phone, trade letters, hear a private bout and turn the Wi-Fi off in the middle of a bout. With the screen off: wait 15 minutes unplugged from power and whisper; pause and play from the lock screen; take a call; unplug the headphones.
16. Real Foundry with CoC7: save the module, paste the token, take Sanity on the sheet, push a roll (simple, combined and opposed) and start a combat. Import the party. A Sanity roll through to the end of the bout, raising Cthulhu Mythos, a chase of the system, activating a map with a Scene, a button in a Journal, the console, the setup window, a Region with each action, the keys, dragging to the macro bar and to a Journal, the menu of the editor, the plate of the Playlists, the seals of the sheet and of the Sanity card, and a token without a link, in Foundry 13 and 14, with and without Dice So Nice. With a player on another computer: a private bout and a whisper, which only they should hear.
17. Listen to the acoustics "Muffled Crypt", "Submerged in R'lyeh" and "Gramophone 1925", the copy of the "1920 Radio" voice beside the original, and another voice with "Old radio". Close and reopen the app as fast as possible.
18. Transitions: with two pieces of music whose BPM and key were checked, change in Live between keys that match and that do not, let a playlist go to its next track, and press "Stop everything" in the middle of the change.
19. Chase: listen to the four terrains from distance 5 to 1, on speakers and headphones, with and without music; the strikes of stumble, capture and relief; the return of the music in 3 s. The weight of each sound was only measured, not heard.
20. Submix: with a Continuous Scene on, enter and leave Dialogue Mode while the table talks (are 15 dB enough?), and mute each channel, on the speakers of the table.
21. Real Discord: run `npm install`, create the bot following the guide on screen, paste the token, invite the bot and join the channel. On another computer or phone: listen to the music in stereo for a few minutes, with and without the live voice; remove the bot from the channel in Discord; turn the internet off for 10 s; close the app and see the bot leave at once.
22. Shortcuts outside the app: turn on `Alt+Shift` in Settings, open an investigation and, with Foundry and then the PDF reader in focus, use each key; hold `Alt+Shift+V` for 3 s (the Vacuum must not flicker); check that the menu of the other program does not open when `Alt` is let go, and that the keyboard language does not change.
23. Atmosphere: with a scene of rain and stings on, move the Macro-Intensity from 0% to 100% and hear if both ends convince; pause the stings in a monologue. A scene with a GO in the middle of a conversation.
