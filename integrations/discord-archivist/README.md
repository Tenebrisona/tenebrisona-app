# Tenebrisona Archivist

**English** · [Português (Brasil)](README.pt-BR.md)

The bot of the Tenebrisona community on Discord. It announces releases, looks after the forums and keeps the tools of *Call of Cthulhu* close at hand. It uses the Discord libraries the app already has, so it adds no dependency.

> [!NOTE]
> The bot that plays your table's music in stereo is another one, and lives inside the app: **Settings > Discord**. This one belongs to the community server.

## Commands

It answers in English or Portuguese, following the language of whoever asks.

### For everyone

| Command | What it does |
|---|---|
| `/download` | Official links, and how to check the file with `SHA256SUMS.txt` |
| `/manual` | Opens a chapter of the Keeper's manual on the site |
| `/diagnose` | Finds out, step by step, why the table went quiet |
| `/voice-recipe` | A voice for the Voice Creator: a `.json` to import, its dials and how to play it |
| `/pack-check` | What to check before sharing a pack or a voice |
| `/roles` | Buttons to choose language and notices |
| `/roll` | Rolls 1D100 against a skill. A failure can be pushed once, by whoever rolled |
| `/bout` | Rolls a bout of madness and says how to stage it with the app |
| `/sanity` | What a Sanity value sounds like, and what a loss would do |
| `/phobia` and `/mania` | Draw one, with the sound that goes with it |

The lists of phobias and manias, and the texts of the bouts, are ours: the tables of the book belong to Chaosium.

### For the team

These need the `Maintainer` or `Tenebrisona Archivist` role, or the Manage Messages permission.

| Command | What it does |
|---|---|
| `/announce` | Official notice: a form, a preview only you see, and then **Publish**, **Publish + Crosspost** or **Cancel** |
| `/news` | The same, for a devlog, a community highlight, *Call of Cthulhu* or open audio |
| `/playtest` | Schedules an event at the Arkham Table and invites the server |
| **Approve · Sound Alchemist** | On the first message of a post in `#packs-and-voices`, under **Apps**: checks the license and the file, gives the role to the author, marks the post and tells both lounges |

Discord shows these commands only to whoever has Manage Messages. If your maintainers do not have it, open them to the role in **Server Settings > Integrations**.

## What it does by itself

- **Forums:** it greets each new post with what helps to answer it. A help request gets a button that marks it as solved, for its author and the team.
- **GitHub and site:** every 15 minutes it looks for releases, merges and issues that ask for help, and tells `#github-feed`. A `good first issue` also goes to `#open-source-dev`, and a new pack or voice gets a post in `#packs-and-voices`.
- **Sealed Archive** (`--with-reactions`): a message with five 🕯️ in `#session-tales` or `#soundcraft-and-scenes` is kept in `#sealed-archive`, or in `#keepers-lounge` if that channel does not exist.
- **Arrivals** (`--with-members`): it gives `Keeper` to people and `Automaton` to bots, and writes it down in `#server-logs`.

The first time it looks at GitHub, it only takes note of what is there. Nothing old is posted.

## Set up and run

1. In the [Discord Developer Portal](https://discord.com/developers/applications), open the application. In **Bot**, choose **Reset Token** and copy the token. It never goes into Git.
2. Invite the bot, with your application's id in place of `YOUR_APP_ID`:
   `https://discord.com/oauth2/authorize?client_id=YOUR_APP_ID&permissions=2269692917050432&scope=bot%20applications.commands`
3. In **Server Settings > Roles**, put the bot's role above the ones it gives: `Keeper`, `Automaton`, `Sound Alchemist`, languages and notices.
4. At the root of the project, with `npm ci` done:

```powershell
$env:DISCORD_BOT_TOKEN = "your_token"
npm run archivist
```

The bot works while that window is open. Run one copy at a time, or the notices come out twice.

### Options

Put them after `--`, as in `npm run archivist -- --with-members`.

| Option | What it does |
|---|---|
| `--post-roles-panel` | Posts and pins the role buttons in `#welcome-and-rules`. Only needed once |
| `--with-members` | Turns on the arrivals. It needs **Server Members Intent** in the portal, under **Bot** |
| `--with-reactions` | Turns on the Sealed Archive |
| `--no-github` | Turns off the GitHub and site notices |
| `--poll-minutes=30` | Changes the interval between looks at GitHub. The minimum is 10 |

### Variables

| Variable | What it is for |
|---|---|
| `DISCORD_BOT_TOKEN` | Required |
| `DISCORD_GUILD_ID` | Limits the setup to one server. Without it, the bot prepares every server it is in, and sends the GitHub notices to the first |
| `GITHUB_TOKEN` | Optional. Without it, GitHub accepts 60 requests an hour, which is enough for the default interval |

## Announce a release

The release workflow does this by itself, as in [DevOps](../../docs/devops.md#discord-notice). By hand, with `DISCORD_BOT_TOKEN` and `DISCORD_GUILD_ID` set:

```powershell
npm run archivist:announce -- --tag v0.1.0 --dry-run
npm run archivist:announce -- --tag v0.1.0
```

The first command only shows what would be sent. The second posts the notes of both changelogs in `#changelog` and an invitation in `#announcements`, and sends both to the servers that follow those channels. Running it again does not repeat what is already there.

## Limits

- Channels and roles are found by name. Renaming one in Discord turns off what depends on it, and the bot says so in the terminal.
- Without **Message Content Intent**, the Sealed Archive shows only the author and the link, without an excerpt.
- What was already posted is kept in `.cache/archivist-state.json`. Without this file, the bot starts again from now.
- The tests use a fake Discord. See [the status](../../docs/status.md) for what was checked on the real one.

## Where things are

- `index.mjs`: the bot that stays connected.
- `cli.mjs`: the release notice, without a connection that stays open.
- `lib/bot.mjs`: the commands, and who answers each event.
- `lib/`: one file per subject, with the tests beside them. Run them with `npx vitest run integrations/discord-archivist`.

Voices, their limits and the Sanity rules come from the app's own code in `src/`.
