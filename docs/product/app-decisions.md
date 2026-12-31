# Behavior decisions

**English** · [Português (Brasil)](app-decisions.pt-BR.md)

How the app behaves in cases the requirements do not cover, and why. Architecture decisions are in [docs/adr](../adr); the rules of the game are in [cthulhu-mechanics.md](cthulhu-mechanics.md).

## Session and Sanity

- The Echo of the Mythos lasts 3 s, and not the 60 to 90 s of the original requirement: at the table, the previous level seemed never to end.
- Pausing the session only stops the counting of time; the sound goes on.
- The Vacuum also silences recorded voice lines; only the live voice and the hum go on.
- With an investigator change still to be saved, no investigation opens: reading the database again would lose it.
- The investigator chosen in Live stays chosen even when out of play, so that the loss does not go to someone else.
- Releasing the Push the Roll button keeps the suspense; the buttons, the signal in the header or "Stop everything" end it.
- Live has no exit button: you leave through Prep, so that a stray click does not end the session.
- A bout that comes from Foundry counts in any phase and brings the insanity that was missing, without touching Sanity. Undoing a loss does not undo a bout that did not depend on it. Whoever lost all their Sanity has no bouts.
- Ending the day does not count for whoever is absent: their loss of the day goes on until the next session they play.
- A new investigation without a collection shows the whole library in Live. Linking a collection makes it show only that one, unless a repertoire has already been chosen.
- One continuous scene at a time; a sequence runs on top of it, and `Esc` ends the sequence first.
- The microphone closes 50 ms after the click, so that the voice goes away without a pop.
- The Dossier of Live opens for reading: a focused text field would swallow the keys of the session. After a quick note, the focus goes back to the reading for the same reason. A note that does not fit is refused, never cut. It also goes to the timeline, and so to the exported file, as it was written: editing the Dossier later does not change it.
- When the screen fails, the sound goes on until the Keeper stops it: a sudden silence would be worse for the table. Going back to the app leads to the home screen, and "Continue" opens the investigation again, still in Live.
- The timeline is saved within 2 s, and not at each event, so that the ones of the same moment go together.

## Submix and Dialogue Mode

- A muted channel and Dialogue Mode are never saved: they end when the investigation is closed or another one opens. Going to the menu or to the Liber in the middle of the night keeps them.
- Everything that plays in a playlist is music to the Submix, even an ambience. An effect or a voice line inside it follows the channel of its type.
- Recorded voice lines have no channel in the Submix. The previews of the Liber and of Prep do not go through it either: they sound as the file is.
- A muted effect does not lower the music, even with "Lower the music when it plays".

## Shortcuts outside the app

- They come turned off, and the app only holds the keys of the system while an investigation is on the screen. In the menu, in the Liber and in Settings, they go back to the other programs.
- There is no option with only `Ctrl+Alt`: on Windows that is `AltGr`, which types `/` and `?` on Brazilian keyboards.
- The system does not tell when a key is let go. So, outside the app, Push the Roll is not a hold: one press starts it, `S` or `F` answers, and another press gives up.
- A held key repeats. The commands ignore a second press for 1.1 s, so that the Vacuum does not turn on and off. The effects take fast presses, so holding one may play it twice.
- They work even with a dialog of the app open: the Keeper is in another program and does not see it.

## Scenes, stems and transitions

- Stems change music together: they enter on the same bar of the previous music, and the key of the change comes from the first one that is heard. Their speed never changes, so that they do not drift apart.
- Stems are the music of the scene: another track or playlist takes the place of all of them, and the other way around. Two scenes with a stem in common continue the same music; with none in common, the new one starts from the beginning.
- A silent stem keeps playing in silence and does not count as an active layer. Files that differ by up to 0.1 s are cut to the length of the shortest; with more than that, the form warns that they will drift apart.
- Up to 15 minutes in total, stems stay decoded in memory (about 350 MB in the worst case); above that, they are read little by little. A file of more than 10 minutes that only the browser can read comes in with a few milliseconds of difference.
- The scene that replaces the Mythos layers keeps the ambience of Level I and only silences those of Levels II and III. If none of its files exist, the drone returns.
- The change at the end of a track lasts the whole bars closest to the time requested: with 3 s, one or two; with 10 s at 120 BPM, five. A short track gives up at most half of itself.
- Only music and ambience overlap in a playlist. Voice lines and effects are heard to the end.
- Only music played from memory (with a short cut) adjusts its tempo during the change. In a file played whole, the seam of the loop counts samples and allows no other speed.
- The button that stops a sound cuts in 30 ms, unless the sound has its own fade-out. The "Stop loop" step of a scene stays at 0.8 s.
- The filter of the change is always in the path of the loop, open: connecting it on the spot gave a rare pop.
- A playlist returns to the track where it was, from its beginning. So do the stems of a scene: they return together, from the beginning, at the current level.
- What the Keeper changes in the Atmosphere lasts until the scene ends and is never saved. Starting the scene again, saving it in Prep or going to another one brings back what was prepared, the pause of the stings included.
- Macro-Intensity at 50% is the scene as it was prepared. At 0%, the layers and the stings have a quarter of the volume, and the wait between stings is 2.5 times longer; at 100%, 1.6 times the volume, never above 100%, and the wait falls to 0.4. The track or the playlist of the scene does not change: the Submix is there for it.
- A stem turned off in the Atmosphere goes on in silence, to come back in step with the others. An ambience turned off stops, and comes back from its beginning.
- Pausing the stings only stops the drawn ones: one that the Keeper asks for by name plays. In the Vacuum, none does.
- The GO only counts while the scene waits for a cue; pressed before, it skips nothing. The wait of the next step counts from it.
- The step that changes the Continuous Scene does not restart the one that already plays. Canceling the sequence leaves the new scene playing. Deleting a scene removes the steps that went to it.
- The key of the GO is `O`: `G` belongs to the chase, and the space bar would press the focused button.

## Chase

- At the end of a chase, only the music that it took away returns. If the Keeper changed scene or music halfway, their choice stays; an ambience they stopped stays stopped.
- "Caught" and "Escaped" end the Vacuum, also when they come from the VTT: without that, the strike would not be heard.
- At 800x600, the four action buttons of the chase are stacked beside the steps, because side by side the text would not fit.

## Sound in 3D movement

- A moving sound becomes mono before it moves: a point in the air has no sides. A stereo ambience loses its width.
- The browser reads the measurements of the ears (about 0.2 s) when the first moving sound is prepared. As the bouts move automatically, that happens when the app opens.
- The wait for those measurements uses a silent corner of the `AudioContext` itself. With an `OfflineAudioContext`, Chromium froze the page now and then when reloading it (1 in 157 reloads; after the change, 0 in 660).
- With movement, "Side" only chooses which side the sound comes from; in the center, the side is drawn at each shot.
- In a slot that must stay low, such as the hum, movement lowers the sound by 6 dB, because one ear may raise the highs.

## At death's door

- The app does not count hit points: it only knows who is at death's door, for how many rounds they have held on and whether they were stabilized (`src/state/vital-rules.ts`). The rolls stay at the table.
- Failing CON while dying kills at once, and so it asks for a confirmation. Failing once stabilized brings death's door back. Medicine only counts after First Aid.
- Whoever is dying is unconscious and loses no Sanity, in the app and on the phone. Once stabilized, they can lose it again: the rolls stay in the place of the ten numbers, because the risk of death comes first, and the loss goes through the "Other" field.
- Taking the **Dead** mark away brings the investigator back to where they were, with the rounds that they held.
- There is only one heart for the table: the one of who has held the longest. If someone dies while another is still dying, the silence comes before the next heart.
- The heart is synthesized and has no slot in the sounds of the app: its rhythm is the rule. "Stop everything" silences it until another falls, and the Vacuum suspends it.

## Epilogue

- The rules are in `src/state/epilogue-rules.ts`. The app shows only what is of use to the chosen investigator, rolls the dice that are missing or takes the ones of the table, and nothing counts before **Apply**.
- A loss in the epilogue never brings a bout: it goes in as a correction by the Keeper. If Sanity reaches 0, the insanity is permanent.
- The app does not count the months, and does not stop a treatment from being repeated. The line "No progress in the next month either" is a reminder.
- When the indefinite insanity ends, the Sonic Scar is gone.
- Ending the chapter counts for everyone alive, also who is away: it closes the day, ends the temporary insanity and the pending bout, and takes them away from death's door. The indefinite insanity goes on.
- The chapter goes from one `chapter_closed` of the Timeline to the next. The summary and the "done" marks come from there. An epilogue cannot be undone; the sheet still corrects the Sanity.

## Headphones, VTT and Discord

- Details of the bridge and of the room: [ADR 0005](../adr/0005-local-network-services.md). Of the two outputs: [ADR 0001](../adr/0001-audio-engine-singleton.md).
- The VTT never creates an investigator by itself: without the click on "Import the VTT party", it only links actors to the ones that already exist.
- A phone in the seat takes priority over the Foundry browser, and the two never play together.
- The Foundry pause only stops the clock of the session, like the button in Live. The party never brings anyone back to life: only the condition on the sheet does, when it changes.
- When the sheet and the app disagree, it is the Keeper who corrects the Sanity, with **Import / Sync the cast** or the seal of the sheet. When connecting, only the losses of the day and the insanities are aligned.
- The Keeper whispers any effect or voice of the Liber; the favorites are only closer at hand. That window has no preview: it would play at the table and give the secret away.
- A whisper that Foundry asks for only plays if the player is listening; it never goes to the table.
- The keys of the module are the ones of the shortcuts outside the app, so that each one does the same whoever answers it.
- Combat in the VTT only changes the Meter if the Keeper turns the option on, and it respects the Vacuum.
- A player only changes their own investigator, and only with the session on screen. The change goes through the same stores as the buttons of the Keeper, who decides whether it is allowed (`whisper_players_edit`, on by default). Who is away today only reads and writes letters. Each INT or CON roll made on the phone tells the Keeper for a few seconds.
- The phone only shows what the player already knows from their own sheet, and the name of the bout that they will act out. Never the name of a sound, of another investigator or of what comes next.
- Each bout has an effect of its own in the page of the player, which passes when the bout ends. The code of the page numbers the effects and does not bring their names: whoever opens it does not find out what may still happen.
- A letter of the Keeper stays in the page until the next one, also for a phone that comes back. A new link erases it: whoever had the old one is not who it was for.
- Leaving the investigation closes the headphones room, and the old links stop working.
- The stream volume does not depend on the main volume. Previews, menu music and interface sounds go to the call, as they go to the table.
- With "Silence the table" on, the table hears again while the bot reconnects or while Discord has it muted: silence everywhere would look like a defect.
- If the stream drops, the app tries to come back for 1 minute and then warns. It only joins by itself at startup when the option is on.
- After 1 s of silence, the app stops sending packets, as Discord asks, until the next sound.
- On a stage, the bot asks to speak; a moderator has to accept. Until then, the screen says that it is muted.
- The Discord signal in the header only informs: leaving the channel is in Settings, away from a stray click.

## Liber Azathoth

- The fade-out of a sound ends before the stone echo, which dies away by itself afterwards.
- The Pexels and Pixabay keys stay in the main process, encrypted by the system (`safeStorage`), and never return to the screen. On a Linux without a keyring, they are stored as plain text in the local database.
- Leveling only lowers the volume: a sound below the target stays as it is.
- The default type at import is still "Music"; "Automatic (detect type)" is an option.
- A number in the search matches the start of the word: "192" finds "1920", and "20" does not.
- The automatic search for covers only sends to the internet words taken from the title (and, for music, the artist and the album). `TENEBRISONA_COVER_SEARCH=off` turns it off; there is no option on screen. `OPENVERSE_TOKEN` is optional: without it, Openverse states 10 searches a day. If one site fails, the others go on.
- Fades, pitch, filter, pan and variation apply to a file in an effect of the app; "Repeated trigger" and the lowering of the ambience only apply in the campaign.
- An imported pack does not turn on the ambience of level I by itself.

## Home screen

- The eclipse, the seals and the wordmark of the home screen are exceptions in [DESIGN.md](../../DESIGN.md); the detector points them out in `dist-react/`.
- The home screen no longer has "Ready to investigate" or "Credits and shortcuts": credits and shortcuts are in Settings, and "Continue" only appears when there is an investigation to continue.
- The background of the home screen takes about 11 ms per frame on an Intel UHD 630 at 1600x900, the largest size at which it is drawn; if the card cannot keep up, it shrinks by itself (`draw-quality.ts`). The measurement is of the previous design; the current one, with the new eye, costs almost the same on a computer without a graphics card, and has not been measured on the UHD 630.

- The installed app looks for a new version once, when it opens, and only lights the version seal: no window, no sound, and nothing in Live mode. The download starts with a click, and the restart with another. Whoever closes the app without restarting also gets the new version.
- Restarting to update closes the window by the same path as its button, so the session is saved first, and a refusal to close also cancels the update.
- The portable copy and macOS do not update themselves: they open the releases page.

## Sounds of the app

- The 31 sounds of the app are recordings, in `resources/audio/native/`, outside Git (see [its README](../../resources/audio/README.md)). Without the files, each one goes back to the synthesizer. In a chase, each terrain has its own (`chase.pulse_loop.vehicle.ogg`), except for the escape, which is the same in all of them. The recording without a terrain in its name is the one on foot. When a terrain has no file, its synthesizer plays, and not the recording of another one. A file that the Keeper gave to the slot plays in all of them.
- Each bout and each Sanity shock has 3 stings of the app, and the faint has 5. In a bout, each sound of the app has a moment: only the start, only after it, or any (`src/shared/app-stingers.ts` and `BOUT_SLOT_MOMENTS`). What happens once, such as a fall, only opens the bout. A moment without a sting of the Keeper plays the ones of the app; a file that the Keeper gave to the slot plays in all of them. They take turns with the sound of the slot until the Keeper adds their own. The volume of the slot applies to all of them; turning the slot off turns off the stings of the app.
- Level III of the Mythos: only a heart and a cave ambience, without industrial beats. The ambience can be turned off in Native Effects.
- Pack v4 passed the three filters of the validator. 8 sounds changed after it was listened to (`sanity.whispers_mid`, `madness.sensory_tinnitus`, `psychosomatic_disability_02`, `violence_02`, `flee_02`, `flee_03`, `hysteria_02` and `mania_02`) and were only checked by measurement.
- On a player's phone and in Foundry, the bout plays a sting of the app or the recording of the slot, cut and with a soft end. The five sounds sent by hand are recordings too (`native/phone/`). The synthesized sound only plays without the files.
- The music of a bout (`src/audio/BoutMusic.ts`) plays in the place of the soundtrack, without what the bout does to it; the sound effects are still deformed. The musics and the ambiences of the table go on in silence, also the ones that the Keeper starts during the bout, and come back wherever they are. The volume and the mute of the Music channel, the Dialogue Mode, the Sanity of the group and the Vacuum apply to it.
- With several bouts, the music of the newest one that has one plays; when it ends, the one of the other goes on from where it was. A file that does not open gives its place to another of the same bout or, without another, to the soundtrack. "Stop the music of the bout" is only for the bouts of that moment.
- The music of a bout always plays at the table, never on a phone. It does not go into the exported pack of effects: it is usually a commercial music, and a pack is made to be handed to other people.

## Backups and the log of failures

- Each backup is the whole database in one file, in `backups/`, in the data folder. It has investigations, library, settings and the pasted keys, which Windows encrypts for its user. Sounds, covers and recordings are not in it: restoring does not bring back a deleted file, and a sound without its file shows as missing.
- There is one for each day of use. The first is made when the app opens; when it closes, one with what was done takes its place. The ones of the last 10 days of use stay, with 5 from before deleting an investigation and 3 from before restoring. The app never deletes the ones that the Keeper asks for.
- Without the backup, an investigation is not deleted. A daily backup that fails does not stop the app from opening: Settings tells.
- The folder on another disk is in `backups.json`, outside the database, so that it holds even with a broken database. The app creates a folder of its own inside it, and does not create it again if it disappears: it would be a disk that is not connected. It is brought up to date the next time.
- Restoring replaces everything, and not only one investigation. The app checks the backup, closes in the usual way and makes the change in the next opening, before the database opens. The database from before becomes a backup or, if it is damaged, stays beside with `damaged` in its name.
- The log of failures is in `logs/`, in two files of up to about 1 MB, without the name of the user in the path of the folder. Nothing is sent: the Keeper copies and pastes.
- The screen stays on while Live is on, also when paused and with the menu on the screen.
- The download of a link stops after 30 minutes or when the Keeper cancels. What already came stays in `downloads/`, for `yt-dlp` to go on from there.
