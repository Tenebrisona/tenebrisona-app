---
name: Tenebrisona
description: Cosmic horror sound for the Keeper, with the clarity of an instrument
colors:
  ink: "#0a1416"
  surface-sunken: "#100d0b"
  leather: "#15110e"
  surface: "#1d1814"
  surface-raised: "#26201a"
  surface-selected: "#3b2f22"
  bone-bright: "#ece2d0"
  bone: "#d8cbb8"
  bone-dim: "#a89a86"
  line-soft: "#3a2f25"
  line: "#4a3b2c"
  line-control: "#806a52"
  brass: "#c0a080"
  brass-bright: "#d3b594"
  brass-dim: "#6b5842"
  lamp: "#e6bd7d"
  sanity-broken: "#ec9a6c"
  sanity-abyss: "#ff8f78"
  mythos-2: "#5c4326"
  mythos-3: "#6e2f20"
  vacuum: "#050403"
  live: "#b8321f"
  live-text: "#fff4ec"
  danger-surface: "#6e2f20"
  danger-line: "#a65b45"
  danger-line-strong: "#c9745b"
  danger-text: "#f0c4b4"
  danger-text-strong: "#fbe6de"
  danger-quiet: "#e0a08c"
  success: "#8fbcae"
typography:
  wordmark:
    fontFamily: "AonCariCeltic, serif"
    fontSize: "clamp(3rem, min(13vw, 32vh), 15rem)"
    lineHeight: 1
  headline:
    fontFamily: "IM Fell English, Georgia, serif"
    fontSize: "2.125rem"
    fontWeight: 400
    lineHeight: 1.2
  title:
    fontFamily: "IM Fell English, Georgia, serif"
    fontSize: "1.375rem"
    fontWeight: 400
    lineHeight: 1.2
  body:
    fontFamily: "Source Sans 3, Segoe UI, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.45
  label:
    fontFamily: "Source Sans 3, Segoe UI, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.45
  numeric:
    fontFamily: "Source Sans 3, Segoe UI, sans-serif"
    fontFeature: "tnum, lnum"
rounded:
  sm: "3px"
  md: "6px"
spacing:
  "1": "0.25rem"
  "2": "0.5rem"
  "3": "0.75rem"
  "4": "1rem"
  "5": "1.5rem"
  "6": "2rem"
components:
  button:
    backgroundColor: "{colors.surface-raised}"
    textColor: "{colors.bone}"
    rounded: "{rounded.md}"
    padding: "0.5rem 1rem"
    height: "2.5rem"
  button-primary:
    backgroundColor: "{colors.brass}"
    textColor: "{colors.leather}"
    rounded: "{rounded.md}"
  button-primary-hover:
    backgroundColor: "{colors.brass-bright}"
  button-danger:
    backgroundColor: "{colors.danger-surface}"
    textColor: "{colors.danger-text-strong}"
    rounded: "{rounded.md}"
  input:
    backgroundColor: "{colors.surface-sunken}"
    textColor: "{colors.bone-bright}"
    rounded: "{rounded.md}"
  badge:
    textColor: "{colors.bone}"
    rounded: "{rounded.sm}"
  microphone-live:
    backgroundColor: "{colors.live}"
    textColor: "{colors.live-text}"
---

# Design System: Tenebrisona

**English** · [Português (Brasil)](DESIGN.pt-BR.md)

Source of truth: `src/shared/assets/styles/tokens.css` (tokens) and `components.css` (components). This file says what they mean. A new color goes there first.

## Overview

**Creative North Star: "The grimoire on the table, by lamplight"**

The background is an almost black petrol, with mist and amber light. The modules are dark leather over it, with bronze on the edges and bone in the letters. Titles have the irregularity of old print; controls are sober and exact, because the Keeper uses them in the dark, in a hurry.

The atmosphere lives in the background and in the titles. Inside a working panel there is no glow, texture or ornament: what draws attention there is the state of the game.

**Characteristics:** dark because the table needs it · one accent color · tones of leather instead of shadows · state always with text or shape besides color.

## Colors

Leather, bronze and bone; red is rare and means something.

### Primary
- **Brass** (`--color-brass`): main action, selection, focus of attention. One primary button per screen or modal.
- **Lamp** (`--color-lamp`): what is happening now (playing, running) and the focus ring. `--ring-track` is the unlit lamp, in the part of the progress ring that is still to come.

### Neutral
- **Surfaces**: `--surface-sunken` (fields, tracks), `--color-leather` (modals, messages), `--surface` (panel), `--surface-raised` (buttons, cards), `--surface-selected` (chosen).
- **Text**: `--color-bone-bright` (titles and values), `--color-bone` (body), `--color-bone-dim` (support; do not use over `--danger-surface` or `--live`).
- **Layers without content**: `--backdrop` (behind everything), `--veil` (under a modal), `--tint` (highlight on hover).
- **Finish**: `--frame-line` (frame of a module and of a tab), `--rule-brass` and `--rule-brass-center` (a rule that fades at the end), `--brass-face` (primary button), `--tag-face` (badge background) and `--plaque-face` (leather plaque).
- **Lines**: `--line-soft` and `--line` separate content; `--line-control` draws buttons and fields (3:1).

### States of the game

| State | How it appears |
|---|---|
| Group Sanity 50 or more | `--sanity-normal`, "clean sound" |
| Below 50 | `--sanity-stressed`, "shaken sound" |
| Below 20 | `--sanity-broken`, "broken sound" |
| Below 10 | `--sanity-abyss`, "in the abyss", with its own border |
| Mythos I / II / III | neutral selection / `--mythos-2` / `--mythos-3`, always with the numeral |
| Vacuum | `--vacuum` background, bone border, text "Vacuum on"; visible anywhere in Live |
| Pushed roll under way | `--color-lamp` outline; in Prep, a die and "Rolling" in the place of the Vacuum signal (the two never coincide) |
| Open microphone | full `--live` background, icon and "Microphone open", or "End recording" in the Voice Creator; no other element uses this red |
| Dialogue Mode | `--color-lamp` outline of double thickness on its button, and "Dialogue: reduced" on the music row, in the Submix |
| Submix channel changed | a seal in the corner of the "Submix" button: down arrow with a volume below 100%, crossed speaker with a muted channel |
| Sonic scar | text and icon of its own beside the group Sanity |
| Error and destruction | `--danger-*` |
| Done | `--success` |

The color comes from the state worked out in `src/state/`; the screen never compares points of Sanity.

### Named Rules
**The rule of the signal.** Color is never the only warning: every state has a word, an icon or a shape.

## Typography

**Wordmark:** Aon Cari Celtic, only in the `TENEBRISONA` of the home screen.
**Titles:** IM Fell English, normal weight.
**Interface:** Source Sans 3, for everything else.

### Hierarchy
- **Headline** (`--text-3xl`): name of the screen. In the session, `--text-2xl`, to save height.
- **Title** (`--text-xl`): sections, cards, modals.
- **Emphasis** (`--text-l`): names on the large buttons of Live.
- **Body** (`--text-m`): texts and controls; up to 70ch in paragraphs.
- **Label** (`--text-s`): support and badges. Nothing smaller than this.

### Named Rules
**The rule of the number.** Sanity, BPM, time, volume, count and duration use `.numeric`: aligned digits, which do not dance when they change. IM Fell does not write game numbers.
**No text above the title.** The title stands on its own; there is no small overline.

## Layout

- Spaces from `--space-1` to `--space-6`: tight inside a group, loose between groups.
- The module fills the window, minus the console below. Nothing goes past the width; only lists scroll.
- **Prep:** tabs, one subject at a time. From `78rem` on, the header has one row and the signals sit at the end of the row of tabs; below that, on the second row of the header. **Live:** three stations, "Table and Sanity", "Sound stage" and the tension one, each with a full frame (`.station`). The first two have a compact title; the third has in its place the tabs "Tension" and "Chase", with no page scrolling, from 800×600 up. A set with nothing for today (scenes, playlists, loops, voice) takes no space. Nothing changes place when the state changes. The exits of the investigation only exist in Prep, away from the mode buttons: a stray click does not end the session.
- Targets: 40 px at least; 44 px or more in Live; the trigger ones, larger.
- Breakpoint at `60rem`. Live goes to compact mode earlier, with less than `75rem` of width or `43rem` of height: scenes, playlists and loops share one panel. The size of the stations does not depend on the state of the game.
- **Foot of Prep** (`Readiness`): one line says what Live is going to have, and each item leads to its tab; missing files lead to Liber Azathoth, already filtered. In a small window, only in the Dossier.

## Elevation & Depth

Depth by tone: each level is a lighter leather. Shadow only on what floats, always neutral and offset: `--shadow-raised` (console, panel) and `--shadow-overlay` (modal). No colored halo.

**Controls as parts of a 1920 instrument.** A key has a thread of light at the top (`--key-light`); what is pressed, chosen or a text field has a shadow inside (`--key-sunk`). That is all: no texture or stronger relief. In Live the controls are flat: `.feature-session.is-live` turns these tokens off, so that nothing competes with the state of the game.

**Rules.** The header of a screen, the title of a modal and the section titles have below them a brass rule that fades to the right (`.has-rule` or `--rule-brass`). One per title, never between the items of a list: those use `--line-soft`.

## Shapes

Corners of `--radius` (controls, panels) and `--radius-s` (badges). Borders of 1 px all around; never a stripe on one side only. Dashed means "drop here" or "not yet".

## Components

Classes in `components.css`, with zero specificity (`:where`).

- **Button**: `button`; `.is-primary`, `.is-quiet`, `.is-danger`, `.is-quiet.is-danger` (opens the confirmation), `.is-icon` (requires `aria-label`). On: `aria-pressed`, with a lit background and a border of double thickness.
- **Progress ring** (`src/shared/ui/playback-ring`): the border of the button of a sound that is playing. The lamplight starts at the top, clockwise, and moves at the same speed on every side; the part still to come is in `--ring-track`. For an effect, a voice line or a track, one lap goes to the end, or until the next track enters; for a loop, it is one cycle, and the introduction has a lap of its own. An effect fired again restarts the ring. It applies to effects, loops and playlists, in Prep and in Live, and to the preview in the Liber row. It is only a drawing (`aria-hidden`): icon, background and text color already say that it plays. It sits before the cover, 2 px inside, and does not change the size of the button. With reduced motion, it moves in 12 marks, like the hours of a clock.
- **Tab**: `.index-tab`, in IM Fell, like the dividers of an index; the open one uses `--surface-selected` and a brass border. It applies in the Liber, in Prep and in Settings, always through `src/shared/ui/index-tabs`.
- **Plaque**: `src/shared/ui/plaque-button`, a small seal with the name on a leather plaque. In the corners of the home screen and in the bottom bar ("Main menu" and "Stop everything"), always outside the panel. "Stop everything" has the ember ring and the `--danger-line` border; never `--live`.
- **Single choice**: `.segments` with `aria-pressed`.
- **Field**: `.field` with a `label`; error with `aria-invalid` and text linked by `aria-describedby`.
- **Badge**: `.badge`, for short facts (type, BPM, key, insane or dead investigators), with an icon when it helps to tell them apart.
- **Message**: `.message`, `.is-error` (with `role="alert"`), `.is-success`.
- **Empty**: `.empty-state`: what is going to appear here and the button to start.
- **Modal**: `src/shared/ui/modal` (native `<dialog>`: `Esc`, focus trapped and given back), with `.actions` at the end: Cancel, then the action. When the content scrolls, the actions and the error right above them stay at the bottom, always in sight.
- **Volume**: `src/shared/ui/volume-slider`.
- **Dialogue Mode and Submix** (`SubmixControls`), between Sanity and the main volume in Live and in wide Prep; in narrow Prep, at the end of the first row, above the volume. They are two buttons 44 px high and of fixed width. Up to `100rem` they are only the icon, with the `L` key below on the Dialogue one; its name returns in Live from `75rem`, and that of the Submix above `100rem`. The seal of the Submix sits over the corner and does not change the width.
- **Submix panel**: a leather plaque (`--color-leather`, `--frame-line`) anchored to the button, on the top layer (`popover`), without moving anything. One row per channel, with mute button, name and volume; the second line of the name always exists, for "Muted" or "Dialogue: reduced". `Esc` closes only the panel and gives the focus back, without canceling the scene. A click outside closes it and still does what it would do: when live, nobody clicks twice. "Restore balance" is `aria-disabled` when there is nothing to restore, so that the focus is not lost.
- **Dossier in Live** (`LiveDossier`): the name of the investigation, in the header, is the button that opens it, with the `J` key; Live gets no other control, and the width of the button does not change with the Vacuum. The panel covers exactly the Sound stage: the Sanity, the tension and the microphone stay in sight and in reach. It opens for reading, so that the keys of the session work, and only "Edit" brings the text field. A click outside does not close it; `J`, `Esc` and the X do, and `Esc` does not cancel the scene. The notices of the stage show inside it.
- **Cover**: `SoundCover`, in the list and in the editor of the Liber: a thumbnail with a fixed place, even without an image, and with no name of its own, because the title is beside it.
- **Cover backdrop on trigger buttons** (`CoverBackdrop`), in Prep and in Live: the cover of the sound behind the text of the button, as atmosphere, never as information. The rules are in [Cover backdrop](#cover-backdrop-on-trigger-buttons).
- **Library row** (`rows.css`): fixed columns, in the same order for every sound: selection, cover that plays the preview, title, facts, volume, favorite and actions. From `75rem`, a single line; below that, two. A tag is a button that filters, with a target taller than its drawing.
- **Batch bar**: it only exists with sounds selected, above the list, and says how many of them the filters hide. Remove comes last and opens the confirmation with the uses and what is lost.
- **Filters**: the search and the types always in sight; the rest in a panel that the "Filters (n)" button opens. Each chosen tag becomes a piece that is removed with one click.
- **Grimoire card**: a drawer (`<details>`) closed in the editor, only with the fields of the type of the sound. The color of the marker (`data-accent`) always comes with its name, and in Prep it appears as a small square, never as a stripe.
- **Tooltip**: the visible name comes first; a tooltip only complements icons of the console, beside the bar, without covering the module.
- **On stage now** (`NowPlaying`): a box of fixed height at the top of the Sound stage, with what plays and four buttons that never vanish: Atmosphere, strike a sting, end the scene and next track. Ending does the same as `Esc`: with two scenes, the Sequential one ends first, and the name of the button tells which. The GO only has a place when a scene of the night has a cue, and lights up (lamp, double border) when it waits; up to `60rem`, it takes the place of the drawn strike, and the stings are still in the Atmosphere. Without room for everything, the scene keeps the first line and the loops become a count; the screen reader gets the names.
- **Scene**: Continuous with `PiWavesBold`, Sequential with `PiListNumbersBold`; the icon always goes with the name. When active, the Continuous one says how many layers are heard at the current level, and the Sequential one shows the step.
- **Levels of a sound in the scene**: three keys `I`, `II`, `III` (`.segments.layer-levels`) on the row of each stem, ambience and sting. They are independent, each with `aria-pressed` and the name of the level; the last one on is `aria-disabled`, because a sound without a level would never play. In a narrow list, the name goes above and the controls below.
- **Continuous Scene card**: a sound that does not play at every level carries its levels in parentheses, "(II–III)" or "(I, III)". With the scene on, "Try level" changes the Mythos Meter right there; it is the last row, so that no button leaves its place. In Live, what changes the level is the meter itself.
- **Atmosphere panel** (`AtmosphereMix`): like the one of the Submix, anchored to its button and in the top layer, moving nothing; `Esc` closes only the panel. It has the Macro-Intensity, a row for each layer (on, name, volume) and the stings by name. A mark on the corner of the button says that the scene is not as it was prepared, with the pause sign if the automatic stings are paused.
- **Meeting of tracks** (`HarmonyLink`, only in Prep): between two pieces of music in a row in a playlist, a line with an icon and a word says how they meet. It is never only color, nor an alert: keys that clash also play, with the veil.
- **Sort by harmony**: a common action of the playlist card, from three pieces of music with BPM or key. It is off when they are already in order.
- **Transition between tracks**: a slider with the value written beside it; at zero, it says "Hard cut".
- **3D movement**: always a `<select>` with the name of the path written ("Creep up to the nape"), with no map or animation. In the editor, the two controls of reach and speed only exist with a path chosen, and a hint recalls that "Side" becomes where the sound comes from. In a bout on "The bout's own", the path it uses is written beside it. Live shows none of this: the movement is prepared earlier.
- **Choosing a sound** (`SoundPickerModal`): search, favorites, type, collection and era, with a preview on the row. It applies to scenes, playlists, the repertoire and the effects of the Liber, in the place of a `<select>` with the whole library.
- **Out of Live**: a dashed card, for what is kept in Prep and for the absent investigator.
- **Tabs of the right station** (`TensionStation`): `.segments` of 44 px, with "Tension" open on entering. Both panels are always mounted, and the closed one only gets `display: none`: changing tabs restarts nothing and does not move the other stations. The second line of each tab has a fixed place and shows what is on in the hidden tab: microphone and pushed roll in "Tension", the distance in "Chase".
- **Chase** (`src/features/chase/`): five steps of distance on the left, from "Far" at the top to "At the heels" at the bottom, and the actions on the right. The current step has a number, a name and a double border, besides the color: lamp from 5 to 2 and `--danger` at 1. Before it starts, the bone outline marks where it is going to start from. Buttons that are of no use now stay in place, off. The foot replaces "Start chase" with "Escaped" and "Caught", in the same space; the outcomes only answer to a click, because a bumped key would end the scene. In Prep, the header gains a signal that leads to the Tension tab.
- **Icons**: filled Phosphor (`react-icons/pi`, ending in `Fill` or `Bold`), with `aria-hidden`. Seals, including those in the corners, use only Game Icons (`react-icons/gi`), at 37% of the size of the seal, or 48% on the small ones; on buttons, icons of 1.25rem. No emoji or Unicode signs as icons.
- **Shortcut key outside a button**: the drawing of a key (`kbd` with border and relief, in `components.css`) and a word for what it does, such as "`C` switches". A letter without a frame only exists inside a button. Every shortcut appears in Settings > Library & Shortcuts > Shortcuts and follows the mode chosen there.
- **Tabs of Settings**: four, with the component of the Liber: Audio & Voice, Connected Table, Library & Shortcuts, and System & About. Each has two columns, or one in a narrow window. A problem with a device, Discord, the VTT, the database or the backups puts the lamp warning on its tab, so that the others do not hide it.
- **Devices and VTT Integration** (Settings): common fields. The state of the bridge (`.settings-indicator`) always has an icon and a word, never only color. The token does not appear on screen: it goes straight to the clipboard.
- **Direct stream to Discord** (Settings > Connected Table): the state uses the same `.settings-indicator`, with an icon and a word. The token field is a password one and vanishes after it is saved; "Change token" and "Remove token" remain. A channel without permission stays in the list, off, with the reason written. The guide to creating the bot is closed (`<details>`).
- **Discord signal** (`.signal-discord`): in Prep, together with the other signals, with the name of the channel in the tooltip. It is a `<p>`, not a button, because it only informs. Live does not show it; an outage appears as a message over the decks, without moving anything.
- **Table headphones** (Prep): closed, the room is a button; open, a strip above the cards, and each card gains the row of the phone (connected, weak signal or no phone, "QR and link", "Whisper"). Where hallucinations start playing is chosen in Settings > Connected Table.
- **Import the VTT party** (Investigators): a secondary button, only when the table has actors without an investigator. It opens a list in which each actor becomes a new investigator, is linked to one that already exists or is left out; nothing is created before confirming.
- **At death's door** (`features/vital`): in Live, a heart button of 44 px in the row of the actions of the bout, with border and icon in `--color-lamp` while the person is not well. On the sheet of Prep, the same button is beside +1, and gives the sheet no height. The rolls take exactly the place of the ten numbers, because who is unconscious does not lose Sanity: no control moves. Failing CON turns the button itself into "Confirm death", which goes back when it loses the focus. On the card, life comes before the mind.
- **Epilogue** (`features/epilogue`): a wide window with the people on top, what they do on the left and the dice on the right. The number from before is crossed out beside the new one, as on a paper sheet, before it counts. The place of the result and of **Apply** does not change from one choice to another. Ending the chapter asks for a second screen, with its name.
- **QR code** (`SeatModal`): the first leaf of the tome of the player, with "This tome belongs to", the name and the code in ink over `--tome-page` (7.5:1, because the camera needs the contrast). It is the only light area of the app, with the cards that come from the phones. It has a margin of 4 modules and the link written beside it.
- **News from a phone** (`PhoneNews`): a card of the same leaf, over the stage and never over the Sanity, the tension or the microphone. A change of Sanity leaves by itself in 8 s; a letter waits for "Put away" or "Reply" and goes first. It pushes nothing.
- **Whisper in Live**: a button with an ear, 44x44, beside the actions of the bout. Its place exists while the room or the VTT bridge is open, with or without a listener: whoever enters or leaves moves nothing.
- **Bouts on the phone** (`whisper-omens.ts`, `whisper-omen-shaders.ts`): one effect for each bout, drawn in WebGL behind the text; only the mist and the dark of the faint go in front; in that dark, the first touch only wakes, without pressing a button. The dial is part of each scene: it is the pupil, the throat, the face, the door at the end of the corridor. The drawing darkens behind the name and the words, and nothing of it takes a touch from the buttons. The colors come from the tokens. On a slow phone, the drawing loses resolution before it loses frames; with reduced motion, it is a still picture; without WebGL, only the color of the page and the sentence remain. They only show during the bout; at death's door, the heart goes first.
- **Phone page** (`whisper-page.ts`, `whisper-page-style.ts`, `whisper-tome.ts`): a tome. Closed, the leather cover with the emblem of 99 marks and a single button; the touch opens it in 1.5 s. Open, the same emblem becomes the dial: one mark for each point of Sanity, full, lost or taken by the Mythos, and in blood the ones about to be lost. The page decays with the range of Sanity (`data-mood`) and turns to night in a bout, in the abyss and at the end. The state of the connection and the volume stay at the foot, outside of the book. The colors repeat `tokens.css`, with a test that compares the two. With reduced motion, everything changes without animation. It never says which sound is playing.

### Cover backdrop on trigger buttons

`src/features/soundboard/CoverBackdrop.tsx`, with the choice of the image in `button-cover.ts`. It applies to effects, voice lines, loops, playlists and scenes, and to the title of the cards of scenes and playlists in Prep. It does not apply to common actions, seals or the list of investigations.

**Which cover**
- Effect, voice line and loop: that of the sound itself.
- Playlist: that of the track playing; when stopped, that of the first track that has a cover. A track without a cover leaves the button plain: the image of another would tell the wrong music.
- Continuous Scene: the first ambience that is on and has a cover; then the track or the playlist; lastly, the stings. Sequential Scene: the first sound it plays that has a cover.
- Without a cover, or if the image fails, the button stays as it always was, with no broken icon and no empty space.

**States**

| State | Image | Veil |
| --- | --- | --- |
| Still | `--cover-rest` | `--cover-veil`, from leather to ink |
| Hover or focus | full | the same |
| Playing | `--cover-on`, also under the cursor | `--cover-veil-on`, warm, with the progress ring on top (in scenes, the double border of the lamp) |

**Rules**
- `--cover-tone` darkens and desaturates every image, so that leather, brass and bone go on being the colors of the screen.
- Text and `kbd` have 4.5:1 or more even over an all-white cover, in every state. `e2e/button-covers.e2e.mjs` measures it pixel by pixel; if you change a `--cover-*` token, run that suite.
- The layer is absolute, `aria-hidden` and without a cursor: with or without a cover, the button has the same size and the same name.
- The progress of the scene (`.scene-progress`) sits over the cover and under the text.
- The cover is the last child of the button. The only animation is the opacity, which `data-motion='reduced'` turns off.

### Interface sounds
`data-ui-sound` marks what navigates: `key` on the seals of the console, `small` on plaques, tabs, segments, open, back and modal buttons. Do not use it on a slider, on a button that fires audio or on an action that repeats, such as −1 Sanity. In Live, none plays.

### Motion
From 150 to 250 ms, with `--ease-out`, only to show a change of state. Nothing enters by itself inside a module. `:root[data-motion='reduced']` turns it off. The WebGL background stops with a module open.

- **Opening:** the first frame comes out with the console, the corners and the title invisible. The opacity comes from the clock of the scene (`intro-vars.ts`), never from an effect after the paint.
- **Console:** from the menu to the bar and back, each seal travels in 440 ms from where it is (`console-morph.tsx`), also if the trip is interrupted. The texts vanish before it shrinks and return after it grows. With reduced motion, the change is direct.
- **A still cursor does not point:** after the change, a seal that arrived under the cursor only lights up when the cursor moves (`data-still`, in `use-last-input.ts`). The focus ring only appears for whoever used the keyboard.

## The tome on the phone

The page of the player is an object, not a panel. Texture, light and ornament are allowed here; the rules of reading do not change.

- **Matter:** leather, brass and paper come from photos in the public domain. The light is a candle, high and to the left, in all the scenes.
- **One bout, one image:** each one can be told in a sentence, uses the whole page and does not repeat the idea of another.
- **Transition:** the colors of the page change in 1.5 s. The effect comes in 1.6 s, leaves in 1.3 s and, when another one follows, is gone in 0.7 s before it.
- **Reading:** the picture makes room for the name, the Sanity and the text of the bout, with no visible cut. Buttons and fields have a ground of their own.
- **No physical shock:** nothing flashes more than 3 times per second. With reduced motion, there is one still picture.

## Do's and Don'ts

- **Do** make the state that changes the sound appear without searching.
- **Do** make errors say what happened and what to do.
- **Don't** use neon, glass, colored glow on a panel, gradient text or a side stripe.
- **Don't** create a grid of identical cards when a list will do.
- **Don't** use a raw color in the CSS of a screen.

### Approved exceptions of the home screen
Requested by the product owner and restricted to `src/shared/ui/title-logo`, `src/shared/ui/abyss`, `src/shared/ui/seal`, `src/shared/ui/keeper-console` and `src/features/home`. Never inside a panel; of the same family, only the plaques are in the bottom bar of the modules.

**The scene.** A fall between stars and clouds until something enormous hides them, all black. An eye opens in it, and the pupil grows until it becomes an eclipse with tentacles, the background at rest. It takes 9 s the first time in each window, with no text and no empty screen; any click or key leads to the eclipse in 1 s, without going through the eye. Nothing flashes. Afterwards the eye returns now and then, and whenever an option is pointed at: it looks at it, even when it was chosen by keyboard. The light follows the volume of the menu music.

The eye of the eclipse has a slit pupil, with sharp ends; fibers that leave from it; an ember ring around it; and only a thread of reflection on the cornea, which moves less than the pupil. The eyelids are the dark itself around it: they open evenly, in a single movement, and the light of the iris comes with them; almost closed, the eye shows no stripe. Neither has an outline, a fold or a shadow of its own. A black ring, sharply cut, holds the iris. The skin around it is matte and dark like that of the tentacles: on the body, only the iris shines.

The tentacles and the eclipse are a single body: the bases are wide, the skin stretches between them without any corner, and the same lamp shades everything. The light that escapes from behind follows that outline, with a lit thread on the edge.

**Seals** (`seal.tsx`), in the place of common buttons: a medallion, with a rim of cast brass, graduated and lit from above, and a concave dish of obsidian with invented runes. Inside, all are equal: the runes, a ring and the icon, with no figure. What changes is the light. The eclipse takes the same color.

| Seal | Light |
|---|---|
| Investigations | amber, `--aura-lantern` |
| Liber Azathoth | sea green, `--aura-depths` |
| Settings | violet, `--aura-astral` |
| Quit | ember, `--aura-dusk`; never `--live` |

- Asleep, it is all brass. With the cursor, the focus, on or open, the runes and the ring light up, and the runes turn. With the cursor or the focus, the medallion also rises, and its siblings darken.
- On a click, only the dish sinks inside the rim, in 65 ms, and releases a ring of light.
- The four seals have the same rim and are the largest stars of a constellation: thin lines pass behind them and link seven small stars, which twinkle. The lines stop before each star, also when it is lit. The stars float a few pixels and take the lines with them, and every ten seconds a light runs the whole path and lights them one by one. With reduced motion, everything is still. Investigations and Settings sit a little higher. With a seal pointed at, its color lights the two neighboring stars and runs along the lines to it. In the opening, each line is drawn together with its seal. When a module opens, the constellation fades at the same size. A borderless shadow behind the seals keeps the text readable.
- In the corners, the name is on a plaque of dark leather with a brass rule, which comes out from behind the seal. Only Continue has no plaque: the text is loose, with a shadow.
- The target is the whole button, with only the name written below, without a description or ornament, and it does not move with the seal. In the modules and in the corners, the seals are small and without runes.
- The movement may go a little past the point and return. With reduced motion, the seal only lights up.

**The title** is bone with light on top and cold shadow below, the only exception to the rule about gradient text. Near the edge of the eclipse, the letters take its color. The letters are only letters: the only eye on the screen is that of the eclipse. From time to time, a flash passes over the letters. The shadow and the warmth around them are drawn once per size (`title-glow.ts`): large blurs in `text-shadow` stop the screen at every return to the menu.

**The change of screen.** What leaves fades in 0.2 s, and what enters starts shortly before the end of that. Only `opacity` and `transform` change, without blur. The eclipse stands still during the change and moves again 0.6 s after the return to the menu. The wordmark, the grain and the "Quit" seal do not leave the page: they are hidden, without focus or click, because recreating them is expensive right in the middle of the movement.

The colors of the scene are in `scene.ts`, because they serve nothing else. A layer of grain and vignette covers only the background of the home screen, never the letters, and can be turned off.
