# Tenebrisona for Foundry VTT

**English** · [Português (Brasil)](README.pt-BR.md)

It tells Tenebrisona what happens at the table: Sanity, bouts, Cthulhu Mythos, combat, chases and pushed rolls. A map or a Region can play a Scene, and the Keeper has a console, keybindings, macros and buttons in Journals. It works with the `CoC7` system, on Foundry 12 or newer; CoC7 9.2 requires 13. On the way back, it brings the state of the session to the Keeper and the private sounds to each player: nothing you do in Tenebrisona, not even undoing, changes the sheets in Foundry. The module only writes on them the mark of who takes part in the cast.

## Install

1. In Tenebrisona, open Settings, turn on the VTT bridge and copy the token.
2. Save the module with Tenebrisona's button in Foundry's `Data/modules` folder and restart Foundry. If Foundry uses the default folder, the window already opens there.
3. In the world, activate the **Tenebrisona** module. In *Configure Settings*, open **Set up bridge and cast**, paste the token and check **Connect to Tenebrisona**.

Already had an earlier version? Save it again on top and restart Foundry. Tenebrisona warns, in its settings, when the connected module is older than its own.

### Bridge & Cast Setup

The same window tells why the bridge does not connect, the versions of the app and of the module, and the open investigation, which you can open or change from there. To link the sheets to the investigators:

1. In Tenebrisona, open the investigation and go to **Live**, or open it from Diagnosis in this window.
2. In the list of the cast, say who each sheet is: an investigator that exists, a new one, or nobody. The names do not need to match.
3. Press **Import / Sync the cast with Tenebrisona**.

The list has every sheet of the Investigator type. The ones that a player owns take part without you choosing; the others, only once chosen. The choice is kept on the sheet, in a field of the module. A sheet without Sanity creates nobody, but it can be linked: the Sanity of Tenebrisona counts until you fill in the one of the sheet. The list also warns when the token on the map is not linked to the sheet, and tells when the player can already hear whispers. The console and the seal of the sheets have a button that opens this window.

The token stays only in your browser. Only the active Keeper of Foundry (`game.users.activeGM`) sends, and their browser must be on the same computer as Tenebrisona.

### The address of Foundry matters

The bridge only answers on `127.0.0.1`, and the browser decides who can get there:

| How you open Foundry | Does it work? |
|---|---|
| In the Foundry app, or at `http://localhost:30000` | Yes. This is the recommended way. |
| `https://…` (The Forge, your own server) | Chrome and Edge ask for permission to access apps on this device: accept. Safari does not open `ws://127.0.0.1` on an https page. |
| `http://192.168.…:30000` | Current Chrome denies without asking, because the page is not secure. Use `localhost` on the Keeper's computer. |

## What it sends by itself

- **Sanity:** the difference in `system.attribs.san.value` of the sheets of the cast. Correcting the sheet by hand also counts as a loss or a gain. A token not linked to the sheet counts for the character that it copies.
- **Cthulhu Mythos:** when the skill changes on the sheet. Points taken by the new maximum (99 minus Mythos) do not count as a loss.
- **CoC7 9 Sanity card:** the INT roll, the bout (type and rounds, read from the system's table in Portuguese or English) and its end. If the table brings a bout that Tenebrisona does not know, it draws the type. A summarized bout starts and ends at once.
- **Conditions of the sheet:** death and return, start and end of temporary and indefinite insanity, and end of the day, when the losses of the day go back to zero. All of this follows the Sanity setting.
- **CoC7 9 chase:** start, distance (the smallest between a hunter and the prey, from 1 to 5), obstacles and end. It ends in "caught" if someone was reached, in "escaped" if the prey was at the last location with *include escaped* on, and without an outcome in the other cases. A chase that was already under way when you connect is followed, but does not start by itself. Tenebrisona also has a setting to ignore the tracker; macros always count.
- **Pause (off at first):** pausing Foundry stops the clock of the session. The sound goes on.
- **Combat:** when a combat starts and when the last one is deleted.
- **Pushed roll:** when the card of a CoC7 roll gets its second roll, of a single person, combined or opposed. The result goes 2.5 s later; with Dice So Nice, when the dice of that card stop, within 8.5 s. In a combined roll without the "all" or "any" rule, with rolls that ended differently, the result is up to the Keeper.
- **Party:** when connecting, the sheets of the cast, to link each one to the investigator of the same name. It also sends Sanity, the losses of the day, the insanities, the Cthulhu Mythos skill, whether they are dead and the name of the player, for the **Import the VTT party** button of Prep mode. Nobody is created without that click.

Each one has a setting to turn it off, except the party.

## Maps

In the configuration of a map, only the Keeper sees three fields: the Tenebrisona **Scene**, chosen from a list or typed, the **Mythos level** and whether the **Foundry playlist** should stop. They apply when the map is *activated*, not when it is only viewed. The playlist only stops if a Scene or a level is chosen and a session is open.

## Regions (Foundry 13 or newer)

In Foundry 12, the type may show in the list of behaviors, but it does not work.

In a Region, add the **Tenebrisona: Sound Trigger** behavior. It answers when a token enters, leaves or starts its turn there, and plays a Scene, fires an effect, turns the Vacuum or Dialogue mode on or off, or whispers only to the player of the token. At first, only tokens of players count.

## Buttons in Journals and in the chat

In the editor, the **Tenebrisona** menu writes the button for you. You can also drag a Scene, an effect, a playlist or a loop from the console to the text, or to the macro bar.

Write in the text, with or without the label in braces:

| Text | What it does |
|---|---|
| `@Tenebrisona[scene:The Cellar]{Go down}` | Plays the Scene. |
| `@Tenebrisona[mythos:2]` | Mythos level, from 1 to 3. |
| `@Tenebrisona[vacuum:on]` or `off` | Vacuum. |
| `@Tenebrisona[dialogue:on]` or `off` | Dialogue mode. |
| `@Tenebrisona[effect:Scream]` | Fires the effect. |
| `@Tenebrisona[playlist:Jazz]`, `@Tenebrisona[loop:Rain]` | Plays it, or stops it if it is playing. |
| `@Tenebrisona[sting]` | The sting of the Continuous Scene on the air. |
| `@Tenebrisona[chase:foot:3]` | Starts the chase: `foot`, `vehicle`, `underground` or `cosmic`, and the distance, which is optional. |
| `@Tenebrisona[chase:end]` | Ends without an outcome. With `chase:end:escaped` or `chase:end:caught`, with one. |
| `@Tenebrisona[stop]` | Stops everything. |

Players do not see the button, but whoever can edit the page reads the original text. In the chat, only what a Keeper wrote works. On a page that a player edits, check the action by hovering over it: the label is whatever they like.

## Keeper's console

In the token controls, the button with the masks opens the console. At the top are the group Sanity, Dialogue mode, the three mutes, the pause and "Stop everything". The tabs are **Stage** (Scenes, effects, playlists and loops), **Tension & Chase** (Mythos, Vacuum, pushed roll and chase) and **Cast & Madness** (Sanity, INT, bouts and whispers). Without an open session, it offers the investigations of the app. It works in the browser that is connected to Tenebrisona.

The module also puts a plate on top of the Playlists tab, a seal in the header of the players' sheets, to whisper, to start a bout and to send the Sanity, and a confirmation in the Sanity cards, where you can send the bout again with another sound. The confirmation lasts until you reload the page.

| Keys | What they do |
|---|---|
| `Alt+Shift+K` | Opens or closes the console |
| `Alt+Shift+Q`, `W`, `E` | Mythos I, II and III |
| `Alt+Shift+V` | Vacuum |
| `Alt+Shift+L` | Dialogue mode |
| `Alt+Shift+R` | Holds the pushed roll; again, gives it up |
| `Alt+Shift+X` | Sting of the Scene |
| `Alt+Shift+0` | Stops everything |

Change them in *Configure Controls*. They are the same keys as the shortcuts outside the app, in Tenebrisona: with those on, the app is the one that answers, and the effect is the same.

## Sounds that only one player hears

A bout with private audio and Tenebrisona's **Whisper** button play in the browser of whoever owns the character (*Owner* permission on the actor), and never in the Keepers'. If the investigator has a phone connected in the Table Headphones, the sound goes to the phone.

- Each player has to click once on the Foundry page after opening it: before that, the browser plays nothing, and Tenebrisona does not count them as a listener.
- The volume is in *Configure Settings*, under **Whisper volume**. Ask for headphones.
- If nobody hears a private bout, it plays on the table. A manual whisper does not play on the table.
- Files of up to 8 MB. The app waits for the sound according to its size: from 6 s to 38 s for the largest.
- The browsers of the table trust each other: a player who writes code in the console can pose as someone else, and make a colleague hear a sound or stop hearing. They cannot hear what belongs to another.

## Macros

```js
const t = game.tenebrisona
await t.loseSanity(token.actor, 5)          // actor, uuid of the actor or name of the character
await t.gainSanity('Harvey Walters', 2)
await t.intCheck('Harvey Walters', true)    // passed the INT roll
await t.bout('Harvey Walters', { kind: 'paranoia', rounds: 4 })   // or without both: the app draws them
                                            // works in any phase, even on someone sane; not on someone who already lost all their Sanity
await t.endBout('Harvey Walters')
await t.startPush(); await t.endPush('fail')   // 'success', 'fail' or nothing
await t.setMythosLevel(2)                   // from 1 to 3
await t.setVacuum(true)
await t.playScene('Cellar')                 // name or number of the scene
await t.stopAll()
await t.setPaused(true)                     // the clock of the session, not the sound
await t.cue('effect:Scream')                // what goes between the brackets of a button
await t.sting(); await t.stopScene()
await t.setDialogue(true)
await t.setMuted('music', true)             // 'music', 'ambience' or 'sfx'
await t.setVolume('sfx', 0.5)               // from 0 to 1
await t.whisper('Harvey Walters', { bout: 'phobia' })   // only the player hears; or { assetId }, or nothing: the bout of now
await t.openInvestigation(t.lobby.investigations[0].id)
await t.importParty()
t.openPanel()
await t.chase.start()                       // chase: see below
t.state                                     // the session, or null
```

Each call returns a promise, which fails with the reason if Tenebrisona does not accept it. `t.send({ type: … })` sends any event. At each change, the `tenebrisona.state` hook runs.

### Chase

The CoC7 9 tracker works by itself. Without it, use macros. This example starts an escape by car, with the hunter three locations away:

```js
const { chase } = game.tenebrisona
await chase.start({ role: 'flee', style: 'vehicle', distance: 3 })
```

| Call | What it does |
|---|---|
| `chase.start({ role, style, distance })` | Starts. `role`: `'flee'` (the investigators run) or `'pursue'` (they hunt). `style`: `'foot'`, `'vehicle'`, `'underground'` or `'cosmic'`. `distance`: from 1 (within reach) to 5. What is missing stays as it is in Tenebrisona. |
| `chase.setDistance(2)` | Sets the distance to a value from 1 to 5. |
| `chase.moveDistance(-1)` | One location closer (`-1`) or farther (`1`). |
| `chase.obstacle('failed', { movesDistance: true })` | Obstacle: `'failed'` or `'cleared'`. With `movesDistance`, the investigators also lose or gain a location; without it, Tenebrisona's setting applies. |
| `chase.end('escaped')` | Ends: `'escaped'` (the prey escaped), `'caught'` (it was reached) or `'aborted'` (canceled). |

The progress is in `game.tenebrisona.state.chase`: `isActive`, `role`, `style`, `distance` and `round`. For other programs, the events are `chase.start`, `chase.distance` (with `delta` or `distance`, never both), `chase.obstacle` and `chase.end`, with the same fields.

## Other programs

From any language, send the token in the `Authorization` header, as `Bearer` followed by it. In PowerShell:

```powershell
$token = Read-Host 'Token'
$event = @{ type = 'sanity.loss'; characterName = 'Harvey Walters'; points = 3 } | ConvertTo-Json
Invoke-RestMethod http://127.0.0.1:6768/api/v1/event -Method Post -Headers @{ Authorization = "Bearer $token" } -ContentType 'application/json' -Body $event
```

`202` means accepted, `409` means that no session is open, and `GET /api/v1/status` returns the state. By WebSocket, number each request in `requestId`; the answer has the same number in `id`. Up to 30 events per second and 16 KB each. Five wrong tokens in a minute block, for one minute, the page or the program that got them wrong.

### Roll20

Roll20 has no API for this in the free plans, and the API of the paid ones runs on their server, which cannot reach your computer. The connection can only leave from the Keeper's browser, through a userscript (Tampermonkey, for example). This example **was not tested**, and it reads the Roll20 page, which may change:

```js
// ==UserScript==
// @name   Tenebrisona on Roll20
// @match  https://app.roll20.net/editor/*
// @grant  none
// ==/UserScript==
// The script sends what is said in the chat: write "!san Harvey Walters 3".
const token = 'YOUR_TOKEN'
const isOld = new WeakSet(document.querySelectorAll('#textchat .message'))
new MutationObserver(() => {
  for (const message of document.querySelectorAll('#textchat .message')) {
    if (isOld.has(message)) continue
    isOld.add(message)
    const match = /!san (.+) (\d+)\s*$/.exec(message.textContent)
    if (!match) continue
    fetch('http://127.0.0.1:6768/api/v1/event', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'sanity.loss', characterName: match[1].trim(), points: Number(match[2]) })
    }).catch(console.error)
  }
}).observe(document.body, { childList: true, subtree: true })
```

Any player who writes that in the chat fires the event, and the token is readable by the scripts of the Roll20 page. If that bothers you, make a new token at the end of the session.

## What was not verified

- In a real Foundry (13.350), only the connection and the sync of the cast were checked. The reading of the sheet and of the roll card comes from the code of the CoC7 9.2 system; in versions 7.24 the sheet keeps Sanity in the same place.
- The Sanity card, the obstacle card, the chase item and the conditions follow the code of CoC7 9.2. The console, the settings, the plate, the seal of the sheets, the buttons and the fields of the map were tested on a simulated page; the menu of the editor, the Regions, the keys and the macro bar, with stand-ins for the classes of Foundry, and not in the interface of Foundry 13 or 14.
- CoC7 9.2 does not offer pushing the roll on the chase obstacle card. The module already understands it, if a future version offers it.
- The combined and opposed cards and those of CoC7 7 also come from the code of the system (7.20, 7.24 and 9.2), without a real world. If one fails, use `startPush` and `endPush`.
- Private sounds were tested with the real module in three browsers, but on a simulated table, without the Foundry server. From Foundry 13 on, each sound goes only to its recipient. In 12, if the server ignores the list of recipients, the packet reaches the other players without a title, and they do not hear it.
- Chrome's permission and Safari's block come from the documentation, not from a test.
