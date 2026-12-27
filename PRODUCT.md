# Product

**English** · [Português (Brasil)](PRODUCT.pt-BR.md)

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

The Keeper of a *Call of Cthulhu* table (7th edition): they narrate, act and run the sound alone, at night, in low light, looking more at the players than at the screen. Before the session they prepare sounds and sheets calmly; during the session they have one or two seconds per action. The players hear the app, but do not use it.

## Product Purpose

Sound design that follows the state of the game: the Sanity of the table, the Mythos Meter and the bouts change the music with no manual adjustment. It works when the Keeper fires the sound or records the loss without interrupting the narration.

## Positioning

It is not a generic soundboard: it knows the Sanity rules of the Keeper Rulebook (a loss of 5 or more, a fifth in a day, Table VII) and deforms the sound accordingly.

## Operating Context

- Electron desktop app, Windows 11; the window goes from 800×600 to full screen.
- Two moments: **Prep** (import, cut, build playlists and scenes, register sheets) and **Live** (fire, adjust volume, record Sanity, change the tension).
- The table is noisy and dark; mouse, keyboard and sometimes a touch screen.

## Capabilities and Constraints

- Modules: Investigations, Liber Azathoth (library), Session (soundboard, playlists, scenes, Sanity, bouts, Mythos Meter, Push the Roll, voice) and Timeline.
- Everything is local: SQLite and files on the computer. The original file is never changed; cut, volume, BPM and key are metadata.
- A single `AudioContext`; game rules in `src/state/`; the screen sends events and shows state.
- Sanity is in points, never in percentage. The terms are those of the game: Keeper, investigator, bout of madness, Cthulhu Mythos skill.
- Every text exists in Brazilian Portuguese and English.

## Brand Commitments

- Name and wordmark `TENEBRISONA` on the home screen, in the Aon Cari Celtic font.
- IM Fell English for titles.
- Cosmic horror of archive and grimoire: petrol, leather, bronze, amber and bone.
- What the product owner refuses: generic SaaS dashboard, neon, decorative glass, small text above titles, grids of identical cards.

## Evidence on Hand

- Requirements in `docs/product/`, decisions in `docs/adr/`, state in `docs/status.md`.
- There is no user research, usage metrics or testimonials: do not make them up.

## Product Principles

1. When live, the eye finds it and the hand hits it: obvious state, large target, nothing moves under the cursor.
2. The state that changes the sound is always visible: tension, Vacuum, Sanity, scar, microphone.
3. Nothing destructive when live; in Prep, whatever deletes asks for confirmation and says what is lost.
4. The rule of the game belongs to the book, not to the interface.
5. Atmosphere in the background and the titles; clarity in the controls.

## Accessibility & Inclusion

- WCAG 2.2 AA: text 4.5:1, controls 3:1, focus always visible, everything by keyboard, state never by color alone.
- Reduced motion: automatic from the system or chosen in Settings.
