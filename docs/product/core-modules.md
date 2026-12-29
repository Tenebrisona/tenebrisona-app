# Core modules

**English** · [Português (Brasil)](core-modules.pt-BR.md)

> Source: [original backlog](../archive/Backlog%20do%20Projeto%20Tenebrisona.md) (in Portuguese). These are the requirements as they were written; what already works, and what changed on the way, is in [status.md](../status.md) and [app-decisions.md](app-decisions.md).

## 1.1. Investigation Manager (Home Screen)

*The control panel and the memory of your campaign of horrors.*

**Overview** The Keeper's entry point. This is where you organize the global state of your campaigns and active sessions. More than a simple menu, it tracks the mental decline of your group, and manages everything from quick *one-shots* to massive campaigns in one place.

**Keeper's Tools (Features)**

* **Organizing Adventures:** Create, edit and categorize your sessions (One-shot or Campaign).
* **Investigators Panel:** Register the players, character names, survival status and, most critically, the **Current Sanity** of each one.
* **Emotional Map of the Session (Timeline):** The system keeps an automatic, chronological log in the background (e.g. "The Sanity of the group fell to 40", "Bout of Paranoia started", "Track X played"). At the end, you have a report of the rhythm of tension of the session, perfect for preparing the recap of the next one.

### In detail

#### **1. Overview**

The Investigation Manager is the narrative command center and the Keeper's main entry point. It orchestrates the global state of the active adventures, and makes sure that the atmosphere, the progress and the mental wear of the characters stay integrated. More than an organizer of menus, it is the context engine that dictates how the audio system reacts to the drastic and traumatic changes of the session.

#### **2. Main Features**

* **Organizing Adventures (CRUD):** A complete interface to create, read, update and archive investigations. Narratives are easily categorized as short "One-shot" adventures (such as *The Haunting*) or long-term projects defined as a "Campaign" (such as the extensive sessions of *Masks of Nyarlathotep*).
* **Managing Investigators:** Registering and following the cast of the table, constantly monitoring essential metrics: Player Name, Character Name, Current Sanity and Survival Status (Alive, Dead or Insane).
* **Session Timeline (Emotional Map):** A chronological log that runs silently in the background, recording critical events automatically. It captures the exact moment when an investigator's Sanity plummets, crosses it with the soundtrack or ambience that was playing, and notes which bouts of madness were triggered. At the end of the session, it hands the Keeper an "emotional map" of the game, excellent for analyzing the rhythm of tension and perfectly exportable as a session recap.

#### **3. Architecture and Technical Implementation**

The separation of responsibilities in this module keeps performance solid, with no audio stutters during the game:

* **Data Storage (Local Backend):** All persistence of campaigns and characters happens in Electron's *Main* process, through a **SQLite** database.
* **State Management (Frontend):** In the *Renderer* process, the vital data of the session, centered on Sanity and on the status of the investigators, goes into a global state with **Zustand**.
* **Reactive Audio:** The module acts as a reactive controller. As soon as the interface receives a change in the global Sanity state, triggers are fired automatically towards the *Web Audio API* nodes, readjusting the filters dynamically without the Keeper touching the audio tabs.

#### **4. Roadmap and Future Expansions**

* **Sheet Integration through a VTT:** A communication bridge to synchronize the status of the characters with virtual tabletops (such as Roll20 or Foundry VTT). A Sanity loss made in the VTT updates the state immediately and triggers the audio responses automatically.
* **Advanced Log Export:** Compile the "Session Timeline" into friendly reading formats (Markdown or PDF), as the skeleton of the Keeper's diary or a direct record for the players to relive the traumatic losses of the night before.

## 1.2. Liber Azathoth (Library and Downloads) (Home Screen)

*The auditory grimoire and central repository of your campaign.*

**Overview** The Keeper's *asset* management area. It unites the search for external audio and the organization of local files in a single ecosystem, so that your horror tracks and sound effects are always catalogued and ready for the exact moment of tension.

**Keeper's Tools (Features)**

* **Hybrid Collection:** Quickly import local files by dragging them to the screen (*drag-and-drop*), or fetch and download audio from external sources directly in the app.
* **Safe, Non-Destructive Editing:** Adjust the base volume and mark cut points (start and end time) to remove unwanted silences and create perfect loops. All of it without changing or damaging the original file.
* **Automatic Analysis:** When you import a track, the app reads its BPM (beats per minute) and dominant musical key. This prepares the ground for the *Mythos Meter* to make smooth and coherent transitions, avoiding musical clashes that break the immersion of the table.

### In detail

#### **1. Overview**

Liber Azathoth is the auditory grimoire and central repository of the app. It is directly responsible for all the media logistics: integration of streaming services, local ingestion, cataloguing and preparation of tracks before they reach the table. Designed to save the Keeper's time, this module would unite Spotify's vast library with the arsenal of local files and effects in a single ecosystem, so that orchestral soundtracks and immersive horror effects are always ready, standardized and organized for the narrative.

#### **2. Main Features**

* **Spotify API Integration:** A dedicated area for the Keeper to log in with their Spotify Premium account, search Spotify's catalogue, access personal playlists and save tracks (URIs) in the campaign's database for instant use during the session. *Planned, and limited by [ADR 0003](../adr/0003-spotify-and-local-audio.md).*
* **Hybrid Asset Management:** It supports both tracks from the cloud (Spotify) and the import of local files (by *drag-and-drop* or yt-dlp), for heavy sound effects and tracks that need extreme manipulation (the Keeper chooses whether a new item is music or a sound effect).
* **Non-Destructive Editing and Metadata:** Built-in controls to prepare the audio for the session. They define the ideal base volume of each track and set the cut points (start and end time).
* **Automatic BPM and Key Analysis (Harmony of the Mythos):** (For local files) At import, the system analyzes the track to estimate its beats per minute (BPM) and its dominant key, creating a basis for musically coherent *crossfades* in the Mythos Meter.

#### **3. Architecture and Technical Implementation**

* **OAuth Authentication (Electron Backend):** Electron's *Main* process manages the login flow and keeps the tokens. They never reach the *Renderer*.
* **Hybrid Playback (The Great Technical Challenge):** Spotify tracks cannot have their raw audio extracted, because of DRM. Only local files (One-Shots, Drones, Whispers) go through the *Sanity Distortion* filters (Pitch Shift and Reverb), which need full access to the audio. The original plan played Spotify inside the app with its Web Playback SDK and ducked it under local sounds; [ADR 0003](../adr/0003-spotify-and-local-audio.md) replaced it.
* **Downloads in the Background:** The interface can ask the *Main* process to use the `child_process` module and download a track with `yt-dlp`.

#### **4. Roadmap and Future Expansions**

* **Automatic Tome Synchronization (Spotify Playlists Sync):** The Keeper pastes the URL of a Spotify playlist and the app mirrors its structure in the local database, loading the metadata (album cover, durations) for offline access in the interface.
* **Waveform Preview:** A visual renderer of the sound wave in the non-destructive editor, so that the Keeper makes the start and end cuts visually, for perfect loops.

## 1.3. Playlists and Immersive Soundboard (Ducking) (Inside the Investigation)

*The dynamic performance deck for the climaxes of the session.*

**Overview** The main screen for running the game. Designed for absolute fluidity, it blends continuous atmospheric textures (rain, drones, background music) with high-impact, one-off sound effects. The focus is narrative automation: the machine manages the volumes so that the Keeper can put 100% into acting and into the story.

**Keeper's Tools (Features)**

* **Hybrid Interface:** On one side, the continuous loop players (music and mood). On the other, the grid of tactical buttons (*One-Shots*) categorized by tags (Gunshots, Monsters, Doors) for quick improvisation.
* **Cinematic Ducking Effect:** When an impact sound (such as a gunshot) is fired, the volume of the background music goes down smoothly and automatically. As soon as the effect ends, the music returns, so that the scare is heard with crystal clarity.
* **"Prep" vs. "Live" Mode:** An anti-distraction system. In *Prep Mode*, you have complex controls to build and test playlists. In *Live Mode* (during the game), the interface is radically cleaned, leaving only huge trigger buttons to avoid wrong clicks at the moment of tension.
* **Effects Queue (Scene Sequencer):** Create narrative macros. Instead of clicking frantically, prepare a block such as: *\[Silence 2s\] → \[Creaking Door\] → \[Footsteps\] → \[Knock on Wood\]*. During the scene, press a single button and let the app do the choreography while you narrate the moment. A step can wait for your cue (GO), and another changes the Continuous Scene in the background.
* **Continuous Scenes:** The atmosphere of a place in one button: layers of ambience, music, Mythos level and strikes drawn now and then. It stays until the Keeper ends it or goes to another scene, with a smooth transition. The volume of each layer applies only to the scene, and in Live the layers and the intensity of the whole can be changed until the scene ends.
* **Musical Transitions:** One piece of music gives way to another on the bar, with no gap or jump in volume, and a veil separates keys that clash. In Prep, the playlist shows how the tracks meet, sorts them by harmony and keeps the length of the transition. "Stop everything" and the Vacuum never wait for the bar.
* **Session Repertoire:** In Prep, the Keeper chooses the sounds, scenes, playlists, voices and investigators of the night; Live shows only that.

### In detail

#### **1. Overview**

The *Playlists and Soundboard* panel is the Keeper's dynamic performance deck during the session. It was designed as a fluid interface, blending continuous atmospheric textures (mood, background music) with high-impact, one-off sound effects. What sets this module apart is its narrative automation and its protection against operating errors, which keep the Keeper's focus on acting and on running the mystery, without micromanaging volumes at climactic moments.

#### **2. Main Features**

* **Hybrid, Tactile Interface:** Continuous loop players manage music and mood, and a grid of quick trigger buttons (categorized by tags such as Gunshots, Monsters, Doors) is ideal for quick improvisation in *one-shots*.
* **Cinematic Ducking Effect:** Whenever an impact sound (e.g. a gunshot or a roar) is fired in the Soundboard, the volume of the background playlists goes down smoothly and automatically (*ducking*). As soon as the sound effect ends, the music gradually returns to its original volume, so that traumatic events pierce the tension with crystal clarity, exactly as in a film mix.
* **Operating Modes (Prep vs. Live):** A safety system against distractions. In **Prep Mode** (before the session), the Keeper has full access to complex settings, playlist building and rhythm tests. In **Live Mode** (during the game), the interface is radically reduced: editing panels disappear and only the essential controls (play, pause, soundboard triggers and large visual meters) stay visible, minimizing the risk of wrong clicks in the heat of the moment.

#### **3. Architecture and Technical Implementation**

* **Web Audio API and Signal Routing (Ducking):** *Ducking* is manual gain automation: when an effect is fired, the system uses `GainNode.gain.linearRampToValueAtTime` on the node of the playlists to lower the volume, and schedules a smooth return to the original volume based on the total duration of the effect.
* **Precise Scheduling:** The effects queue does not depend on imprecise JavaScript timers (`setTimeout` or `setInterval`). It uses the high-precision internal clock of the audio engine (`AudioContext.currentTime`). The sequencer works out the start time of each event in the queue and schedules the `start(time)` calls of the corresponding *AudioBuffers*, so that the rhythm of footsteps or silences is flawless even if the interface has rendering bottlenecks.
* **Interface Management in React:** The switch between "Prep" and "Live" is a conditional rendering at the top of the component tree. Heavy interface components leave the DOM in Live Mode, which also helps weaker machines during the game.

#### **4. Roadmap and Future Expansions**

* **"Scene" Buttons (Aleatoric Spawning):** Turn static mood buttons into "Biome Generators". A "Haunted House" button can create small random sounds (cracking wood, wind, rats) at unpredictable intervals and varied positions around the table, for an organically disturbing ambience with no obvious repetition. *Done, as Continuous Scenes.*
