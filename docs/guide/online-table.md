# Phones, Discord and Foundry

**English** · [Português (Brasil)](online-table.pt-BR.md)

[Guide index](README.md) · Before: [Voices and outputs](voices-and-outputs.md) · Next: [Shortcuts and help](shortcuts-and-help.md)

Three ways to reach the players, and you can use them together.

| Where the players are | Use | What they hear |
|---|---|---|
| At your table, on the same Wi-Fi | [Table headphones](#whisper-to-one-players-phone) | Private whispers and bouts, on their phone |
| In a voice call | [Discord bot](#play-the-session-in-discord) | The whole soundtrack, in stereo |
| In Foundry VTT | [Foundry module](#connect-foundry-vtt) | Private whispers and bouts, in the browser |

> [!NOTE]
> These three were tested with simulated phones, a simulated Discord and a simulated Foundry, and still need a real table. Try them before the night of the session, and [tell us](https://github.com/Tenebrisona/tenebrisona-app/issues) what happened.

## Whisper to one player's phone

Only one person hears footsteps behind them. The others see their face. It is the best effect in the app, and it costs one QR code.

![Investigators tab with the headphones room open and the phones connected](../assets/screens/en-US/headphones.webp)

1. In Prep, on the **Investigators** tab, press **Open table phones**. If Windows Firewall asks, allow private networks.
2. On the card of the investigator, open **QR and link**. The player scans the code with the camera, puts on headphones and taps **Open the tome**: the cover opens on the page of their investigator.
3. Press **Test phone**. The player should hear it.
4. Use **Whisper** to send a sound, in Prep or in Live. The favorites are at hand, and **Choose another sound** searches all your effects and voices. Bouts can also play only on the phone: **Settings > Connected Table > Table headphones (LAN)** says how each investigator starts.

With the session open, the page of the tome is also where the player can:

- **See their own mind:** the Sanity in a dial of 99 marks, the limit that the Mythos has already taken, the insanity and the bout of the moment. The less Sanity, the more the page decays.
- **Feel the bout:** during a bout, the page changes in a different way for each of the ten, such as mist, punches, eyes or an endless corridor. Touching it is worth it.
- **Change their own Sanity:** **I lost Sanity** or **I regained**, and how many points. The same rule as your buttons applies, with shock, INT roll and bout. A card tells you, and **Ctrl+Z** undoes the loss.
- **Answer the INT roll**, when a loss of 5 or more asks for it.
- **Trade letters:** in **Whisper**, write in the page of the player, and the sentence shows up in ink on their phone. They answer in **Write to the Keeper**, and only you read it.

Would you rather change the Sanity yourself? Uncheck **Players change their own Sanity by phone**, in the headphones room. The letters go on. Who is away today also only reads and writes letters.

Good to know:

- Phones and computer must be on the same Wi-Fi.
- The phone can stay with the screen off. On older iPhones, the sound stops with the screen.
- If nobody is listening, a private bout plays on the table. A whisper does not, because it would give the secret away.
- The page uses plain http. Someone who eavesdrops on your Wi-Fi could hear the whispers. Choose your cultists carefully.

## Play the session in Discord

A bot of your own joins the voice channel and plays the soundtrack, without the noise filter that Discord applies to microphones.

1. Open **Settings > Connected Table > Direct stream to Discord** and follow **How to prepare the bot**. In the Developer Portal, create an application, open **Bot** and click **Reset Token**.
2. Paste the token in the app and press **Save and connect**.
3. Press **Copy invite link**, open it in the browser and add the bot to your server.
4. Choose the server and the voice channel, and press **Join the channel**.

> [!CAUTION]
> The token is the password of the bot. Do not paste it in chats, screenshots or issues. The app encrypts it and never shows it again. If it leaks, reset it in the Developer Portal.

Do you also hear the bot in the call? Turn on **Silence the table on this computer during the stream**, or lower the bot to 0% just for you. And if you send your modulated voice through the bot, mute your microphone in Discord, or there will be two of you. In this game, that is rarely good news.

## Connect Foundry VTT

With the `CoC7` system, a Sanity loss on the sheet changes the music by itself. Pushed rolls, combat, chases and maps also reach the app.

1. In **Settings > Connected Table > VTT integration**, turn on **Turn on the local bridge (127.0.0.1)** and press **Copy token**.
2. Press **Export Foundry VTT module** and choose Foundry's `Data/modules` folder. Restart Foundry.
3. In the world, activate the **Tenebrisona** module, open **Set up bridge and cast** in its settings, paste the token and check **Connect to Tenebrisona**.
4. With the investigation in **Live**, say who each sheet is in the list of the cast of that window and press **Import / Sync the cast with Tenebrisona**. The **Import the VTT party** button, in Prep, also creates and links the investigators.

Open Foundry on the same computer as the app, in the Foundry app or at `http://localhost:30000`. The app never writes on your sheets.

The console, the keys, the Regions, the buttons in Journals and the limits are in the [module guide](../../integrations/foundry-tenebrisona/README.md).

Next: [Shortcuts and help](shortcuts-and-help.md)
