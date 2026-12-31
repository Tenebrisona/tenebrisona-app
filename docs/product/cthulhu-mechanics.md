# Call of Cthulhu mechanics

**English** · [Português (Brasil)](cthulhu-mechanics.pt-BR.md)

> Source: [original backlog](../archive/Backlog%20do%20Projeto%20Tenebrisona.md) (in Portuguese). What already works is in [status.md](../status.md).

## 2.1. Keeper's Voice Modulator (Inside the Investigation)

*Embody the entities of the Mythos with your own voice, in real time.*

**Overview** A performance tool for NPCs and monsters. It takes the Keeper's voice from the microphone, processes it live and returns it, completely distorted, through the speakers of the table, for full immersion when playing inhuman creatures.

**Keeper's Tools (Features)**

* **Mythos Entity Presets:** Saved settings. The "Deep One" preset gives a bubbling, underwater voice, while "Nyarlathotep" makes your voice echo in stereo from every corner of the room.
* **Personality Knobs:** Customize the monster on the spot. Quickly adjust 2 or 3 parameters (such as "Echo depth" or "Bubble speed") without leaving the base preset, creating vocal variations for different cultists or gods.

## 2.2. Sanity Control (Sanity Distortion) (Inside the Investigation)

*The soundtrack goes mad along with the investigators.*

**Overview** A system of auditory decay tied to the mental state of the characters. As the Sanity of the table collapses, the music that the players hear suffers severe and progressive distortions, wrapping the physical room in the same panic the characters feel.

**Keeper's Tools (Features)**

* **Weighted Sanity:** The system works out an average of the table, but you can base the decay on the individual Sanity of whoever is worst off.
* **Behavior by Threshold:**
  * Below 50: The music goes slightly out of tune and gains a persistent echo.
  * Below 20: The music skips like a scratched record, and small random whispers rise in the background.
* **Acoustic Isolation (Panic Attack):** When Sanity falls below 10, the main music is extremely muffled (like being underwater), while the "whispers" become sharp and clear, as if they were inside the player's head.
* **Traumatic Recovery:** When the investigators regain Sanity, the music does not return to normal at once. It hesitates and "tries" to recover slowly, reflecting how hard it is to heal a real trauma.

## 2.3. The Mythos Tension Meter (Mythos Meter) (Inside the Investigation)

*The heart rate control of your narrative.*

**Overview** A 3-stage controller designed to escalate the danger of an investigative scene without interrupting the music or causing abrupt cuts. The tension of the sound grows organically and unnoticed until it explodes into an encounter.

**Keeper's Tools (Features)**

* **Escalation in 3 Levels:**
  * *Level 1:* Normal investigative ambience.
  * *Level 2:* Adds a continuous, disturbing low drone.
  * *Level 3 (Encounter):* Brings an oppressive heartbeat over a dark ambience, which takes the place of the drone. The industrial beats left on December 24, 2026, at the Keeper's request.
* **Seamless Transitions:** The app helps you choose music in compatible keys in *Liber Azathoth*, so that the Levels come in without an accidental dissonant cacophony.
* **"Vacuum" Trigger (Drop to Silence):** With a shortcut, go from the chaos of Level 3 to absolute silence instantly (leaving only an almost inaudible hum). Perfect for the microsecond before the monster attacks.
* **Echo of the Mythos:** When the tension goes down (fleeing from the monster), the heavy audio of the previous level fades in 3 seconds. The retreat of 60 to 90 seconds was abandoned on December 23, 2026: at the table, it felt as if the previous level had never ended.

## 2.4. "Bouts of Madness" Triggers (Inside Sanity Control)

*The sound of a mind grasping cosmic horror.*

**Overview** Extreme audio macros, programmed in advance to reflect the exact rules of Sanity failure in the system. More than simple "scare buttons", this module automates the dreaded Intelligence (INT) roll, deciding the auditory fate of the character procedurally and overriding the normal atmosphere at once.

**Keeper's Tools (Features)**

* **The Intelligence Trigger (Auto-Bout):** When an investigator loses 5 or more points of Sanity at once, they roll INT. If they *pass* the roll (grasping the horror), you simply click the bout button. The system itself draws the type of trauma (from the 1D10 table of the Keeper Rulebook) and fires the exact sound at the same moment, saving you from rolling dice and looking for sounds at the climax.
* **Bouts Specific to the System:** Each result has its own chaotic sound signature.
  * *Paranoia:* Cuts the music to deadly silence, followed by quick footsteps circling the table.
  * *Psychosomatic Blindness/Deafness:* Severely muffles all the audio of the app, leaving only a deafening high-pitched ringing.
  * *Violence/Flight:* Fires a heartbeat at 180 BPM with heavy distortion over the music.
* **Temporary vs. Indefinite Insanity:** The app tells the two levels of trauma apart. A Temporary bout is a short burst of sound. But if the panel detects that the player reached *Indefinite Insanity* (lost 20% of their Sanity in a day), the system ties a "Sonic Scar" to the character: an unintelligible whisper at 1% volume that plays forever under the soundtrack until the campaign ends or they are committed to an asylum.
* **Focused Hallucinations (For Headphones/Online):** If the table uses headphones, the Keeper can route the sound of the bout only to the affected player. Only they hear the invisible footsteps and the voices, which creates the purest psychological dread while the rest of the table hears the normal music.

## 2.5. Suspense Effect for "Push the Roll" (Inside the Investigation)

*The sound of the most dangerous bet in the game.*

**Overview** An audio mechanic based on a classic concept of the system (the pushed roll). It turns the moment of rolling the dice again, at the risk of death, into an escalation of tension that everyone in the room can feel.

**Keeper's Tools (Features)**

* **Continuous Interaction (Hold for Tension):** Press and hold the button while the player shakes the dice in their hands. The music goes down, and a heartbeat with panting breath starts to rise in volume and speed continuously.
* **The Resolution of the Roll:** Releasing the button upwards (Success) dissolves the heartbeat into a gentle chord of relief. Releasing it downwards (Failure) silences the room and fires a violent *jumpscare* or a funeral bell.

## 2.6. Chase Conductor (Chase Mode) (Inside the Investigation)

*The sound of running with something behind you.*

**Overview** The chases of chapter 7 of the Keeper Rulebook become a score that reacts to distance. The Keeper only says what happened at the table; the app speeds up, closes in and ends.

**Keeper's Tools (Features)**

* **Distance on the route (1 to 5):** from 5 (Far) to 1 (At the heels). The smaller it is, the faster the pulse (from 108 to 172 BPM), the more open the sound of the pursuer and the closer it circles the table.
* **Roles:** in an Escape, the investigators run; in a Hunt, they pursue. A stumble always harms the investigators: it shortens the distance in an Escape and lengthens it in a Hunt, if the option "Stumbles and barriers also change the distance" is on.
* **Terrains:** On foot, 1920s vehicle, Underground and Cosmic, each with its own pulse, its own pursuer and its own strikes.
* **Barriers and hazards:** "Stumble / Hazard" drops the ambience for 220 ms and hits; "Barrier cleared" gives a push without cutting the music.
* **Music:** keep that of the scene, play a playlist or a track, chosen in Prep and saved in the investigation.
* **Outcomes:** "Escaped" gives back in 3 s the music and the Mythos level from before. "Caught" cuts in 40 ms, strikes and goes to level 3. Canceling and "Stop everything" end it in 0.4 s, without a strike.

## Reference rules (7th edition)

A summary checked against the Keeper Rulebook, p. 155 to 157 of the Portuguese edition. It prevails over the text above when the two disagree.

- **Sanity is in points, not in percentage.** The maximum is 99 minus the Cthulhu Mythos skill. The app's thresholds of 50, 20 and 10 are a design choice, not a rule of the book.
- **Temporary insanity:** a loss of 5 or more points from a single source calls for an INT roll. If the roll **succeeds**, the investigator is insane for 1D10 hours. If it fails, the memory is repressed.
- **Indefinite insanity:** a loss of a fifth or more of **current** Sanity in one game "day", as defined by the Keeper.
- **Permanent insanity:** Sanity 0. The investigator stops being a player character.
- **Underlying insanity:** after the bout and until recovery, any new loss brings another bout, with no INT roll.
- **Bout of madness:** it is the first phase of both cases and lasts 1D10 rounds in real time. During the bout, the investigator loses no more Sanity.
- **At death's door** (p. 120 to 122): with 0 hit points and a major wound, a CON roll at the end of each round, and a failure kills. Only First Aid stabilizes. Once stabilized, the roll is every hour, a failure brings death close again, and Medicine ends the risk.
- **Development phase** (p. 94, 95 and 164 to 169), for each month of the game:

| What is done | Roll | Result |
|---|---|---|
| Reward | Dice of the Keeper | Added to Sanity |
| Skill at 90% | 2D6 | Added to Sanity |
| Private care | 1D100: up to 95, progress | +1D3 and a Sanity roll, which ends the indefinite insanity. From 96 to 100, −1D6 |
| Institution | 1D100: up to 50, or from 5 to 95 as the Keeper decides | The same as private care. Above the progress and up to 95, nothing |
| Psychotherapy | Psychoanalysis of who treats | +1D3. On a fumble, −1D6 |
| Self-help | Sanity, with a bonus die on the key connection | +1D6, or −1. With the key connection, a success ends the indefinite insanity, and a failure loses the connection |

Decisions of the app, where the book does not say:

- The fifth is compared without rounding, with the Sanity at the start of the day: with 44, it takes a loss of 9.
- If a loss reaches the fifth of the day, the insanity is indefinite straight away, without asking for INT.
- "Below 50" excludes 50: 50 is still normal. The same goes for 20 and 10.
- The dead and the permanently insane do not count in the value of the group.
- A correction of the value by the Keeper causes no bout and restarts the count of the day.
- The sound of a bout lasts until the Keeper ends it, and not for 1D10 rounds: it opens with a strike, deforms the music and goes on with other short sounds, with a wait drawn between the two limits of the bout. What opens a bout, such as the fall of a faint, does not repeat in it. With several bouts, the newest one decides the music, and the table never hears more than two strikes at the same time.
- Each bout can have musics of the Keeper, which take the place of the soundtrack and repeat until it ends. Without one, the bout deforms the soundtrack that is playing.
- Entering the session in the middle of a bout, or clearing "Dead", brings back the deformation and the following strikes, without the opening one.
- "Stop everything" silences the bouts and the tension of that moment until there is a new one, also when it is a step of a scene. Leaving the session and coming back restores them.
- The Vacuum holds the strikes; pausing the session does not change the sound.
- A shock is the loss of 1 to 4 points. A trauma is the loss of 5 or more at once, the one that completes a fifth of the day or the one that leads to permanent insanity. Once the fifth has been reached, a small loss on the same day is a shock again.
- The default shape of each bout is below. The rhythm takes the wait from one limit to the other in 2 minutes, always with a bit of chance.

| Bout | Start | After it | First wait | Interval | Rhythm |
|---|---|---|---|---|---|
| Amnesia | Music box or void | Clock, hum, whispers, void | 10 s | 14–40 s | Spreads out |
| Psychosomatic disability | Ringing ears | Short breath, shivers, ringing | 8 s | 12–26 s | Irregular |
| Violence | Furniture breaking or a blow | Heart, growl, metal | 6 s | 8–20 s | Irregular |
| Paranoia | Door | Steps, whispers | 12 s | 15–45 s | Irregular |
| Significant person | Sob | Distant crying, violin, wind | 10 s | 16–36 s | Irregular |
| Faint | The fall, once | Breath and heart | 5 s | 9–24 s | Spreads out |
| Flee in panic | Door thrown open | Running, breath | 5 s | 8–18 s | Speeds up |
| Hysterics | Breaking glass | Laughter, crying, voices | 6 s | 9–24 s | Irregular |
| Phobia | Scare of strings or piano | Scratches, another scare | 8 s | 12–32 s | Speeds up |
| Mania | Whispers or the pulse | Writing, clocks, the pulse | 6 s | 7–24 s | Speeds up |

| 1D10 | Bout in real time (Table VII) |
|---|---|
| 1 | Amnesia |
| 2 | Psychosomatic disability (blindness, deafness or loss of a limb) |
| 3 | Violence |
| 4 | Paranoia |
| 5 | Significant person |
| 6 | Faint |
| 7 | Flee in panic |
| 8 | Physical hysterics or emotional outburst |
| 9 | Phobia |
| 10 | Mania |
