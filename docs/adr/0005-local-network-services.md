# 0005. VTT bridge and whisper room in the main process

**English** · [Português (Brasil)](0005-local-network-services.pt-BR.md)

**Status:** accepted and implemented

## Context

The VTT has to tell the app what happens at the table, and each player's phone has to receive sounds meant only for them. Both need a server, and a server is an open door on the Keeper's computer.

## Decision

- Two separate servers, on top of `node:http` and with a WebSocket (RFC 6455) of our own, with no new dependency. They start off and only open when the Keeper asks.
- **VTT bridge** (`vtt-bridge.service.ts`): only on `127.0.0.1`, with a 192-bit token in the header or in the first message, never in the URL. The `Origin` must be http or https, but there is no closed list: Foundry runs at any address. The token is what authenticates. Five errors block the origin that made them, and not the others.
- Events go through `vtt-event.ts` (schema) and reach the same stores as the buttons (`src/state/vtt-link.ts`). That is why Ctrl+Z, the timeline, shocks and bouts work without code of their own. With no session on screen, the bridge refuses the event.
- The party sent by the VTT only links actors to investigators that already exist. Whoever is missing stays in memory, and the Keeper decides in **Import the VTT party** whether to create, link or ignore each one. Nothing is created without that click.
- **Whisper room** (`whisper-lan.service.ts`): it only listens on the chosen network address, with a random link per investigator, which dies with the room. The HTML of the page only has the name of the character, and the sounds arrive with neutral codes. A file only leaves with a signed, single-use ticket, tied to the seat and to the sound fired at that moment.
- **Page of the tome** (`whisper-tome.ts`): the sheet of the investigator arrives by the WebSocket, only in their own seat. The renderer works it out with the rules already applied (`src/state/phone-link.ts`), and the page knows none. What the player does goes back as a request (`whisper-protocol.ts` checks its shape), one at a time, and only counts once the stores accept it. Without an answer in 5 s, the request is refused.
- A private bout that the phone does not confirm, or that gets lost halfway, plays on the table right away. A manual whisper does not: playing it on the table would give the secret away.
- **Whispers through the VTT** (`vtt-whispers.ts`): people who play over the internet cannot reach the Keeper's computer. The app hands the sound to the module in the Keeper's browser, through the connection that already exists, and the module passes it over Foundry's socket only to the owners of the actor who are not Keepers. The module tells the app who can listen: the player must have clicked on the page once, because no browser plays before that. A phone in the room takes priority, and the two never play together. A file leaves through `GET /api/v1/whisper/<ticket>`, with the same checks of `Host`, `Origin` and token, only once and up to 8 MB, and goes to the players in pieces of 240 KB.
- The player is the same in both places (`whisper-player.ts`). The phone page receives its code, and the app writes it to `scripts/player.mjs` when it exports the module.

## Consequences

- The room uses plain http: there is no certificate for a home address. Whoever eavesdrops on the Wi-Fi can hear the whispers and copy the links. With a link, they can also change the Sanity of that investigator and write to the Keeper; that is why each change gives notice, can be undone and can be turned off.
- The phone plays with the screen off. The page keeps a 10 s `<audio>` in a loop with a 20 Hz tone too low to hear: pure silence does not count as media, and the system freezes the page. On the iPhone it asks for the `playback` audio session, which Safari requires for Web Audio to go on in the background since iOS 17.5 ([WebKit 261554](https://bugs.webkit.org/show_bug.cgi?id=261554)). On an older iPhone, the sound stops with the screen, and the seat has no headphones.
- The server asks the page itself, every 2 s, whether it is still running. The WebSocket ping is not enough: the browser answers for a frozen page. Three questions without an answer take the phone out of the seat, and the sound goes to the table.
- Pausing on the lock screen, unplugging the headphones or taking a call also takes the phone out of the seat, until the sound returns.

## Alternatives for the connection

- **WebRTC**: encrypted and with little delay, but the iPhone may cut a `MediaStream` when the screen is off (reported in [MeditateIt](https://github.com/marcfs31/MeditateIt/pull/1)), which is exactly what we want to avoid.
- **Radio over HTTP or HLS**: the most resistant with the screen off, but seconds late, and with one more encoder. A scare cannot arrive late.
- **Native app**: the only one guaranteed in the background, but every player would have to install something.
- **https with a real certificate**: it would hide the whispers from anyone eavesdropping on the Wi-Fi, but it requires a domain, and internet for the first connection.

## Details worth knowing

- The shock of the loss and the tension before the bout stay on the table, and so does the deformation of the music. Only the strikes of the bout are private.
- On the phone and in Foundry, a file plays with the same cut, volume, pitch, filter, side, fades, echo and hiss as in the app, and a strike of the app goes as a file. If it cannot be read, the device plays the strike that it makes itself.
- In Foundry 13, each sound goes through [`User#query`](https://foundryvtt.com/api/classes/foundry.documents.User.html), only to the recipient. Before it, the module asks the server for the same with the socket's `recipients` option, which we did not find documented. If the server ignores it, the packet reaches the other players without a title or the name of the sound, with the identifier of the actor, and their module does not play it; a player who opens the browser tools can see it.
- The bridge answers the private network request (`Access-Control-Allow-Private-Network`), but current Chrome replaced that rule with the local network permission, which only exists on secure pages ([documentation](https://developer.chrome.com/docs/modern-web-guidance/guides/security/local-network-access)). A page at `http://192.168…` still cannot reach the bridge: use `http://localhost:30000`, the Foundry app or https. The module warns when that is the case.
