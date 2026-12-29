# Tenebrisona Archivist

**English** · [Português (Brasil)](README.pt-BR.md)

The bot of the Tenebrisona community on Discord. It announces releases, looks after the forums and keeps the tools of *Call of Cthulhu* close at hand. It uses the Discord libraries the app already has, so it adds no dependency.

> [!NOTE]
> The bot that plays your table's music in stereo is another one, and lives inside the app: **Settings > Connected Table > Discord**. This one belongs to the community server.

## Commands

It answers in English or Portuguese, following the language of whoever asks.

### For everyone

These are global: they work in the community server, in any other server that has the bot, in private messages and for whoever adds the bot to their own account.

| Command | What it does |
|---|---|
| `/download` | Official links, and how to check the file with `SHA256SUMS.txt` |
| `/manual` | Opens a chapter of the Keeper's manual on the site |
| `/diagnose` | Finds out, step by step, why the table went quiet |
| `/voice-recipe` | A voice for the Voice Creator: a `.json` to import, its dials and how to play it |
| `/roll` | Rolls 1D100 against a skill. A failure can be pushed once, by whoever rolled |
| `/bout` | Rolls a bout of madness and says how to stage it with the app |
| `/sanity` | What a Sanity value sounds like, and what a loss would do |
| `/phobia` and `/mania` | Draw one, with the sound that goes with it |

The lists of phobias and manias, and the texts of the bouts, are ours: the tables of the book belong to Chaosium.

### In the community server

These exist only in the server of `DISCORD_GUILD_ID`. The first four are for everyone. The others need the `Maintainer` or `Tenebrisona Archivist` role, or the Manage Messages permission.

| Command | What it does |
|---|---|
| `/pack-check` | What to check before sharing a pack or a voice |
| `/roles` | Buttons to choose language and notices |
| `/table` | Opens a table in the lounge of its language, with buttons to take a seat, leave and close, a queue and a thread to talk |
| **Report to the team** | On any message, under **Apps**: tells the team in private, in `#server-logs` |
| `/announce` | Official notice: a form, a preview only you see, and then **Publish**, **Publish + Crosspost** or **Cancel** |
| `/news` | The same, for a devlog, a community highlight, *Call of Cthulhu* or open audio |
| `/playtest` | Schedules an event at the Arkham Table and invites the server. The bot reminds, opens and closes it by itself |
| `/track` | Ties a post of the forums to an issue on GitHub |
| **Make an issue on GitHub** | On any message, under **Apps**: gives a link to the bug form already filled in. Nothing is sent until you send the form |
| `/health` | Shows what keeps the bot from working in the server, with a button that repairs what it can |
| **Approve · Sound Alchemist** | On the first message of a post in `#packs-and-voices`, under **Apps**: checks the license and the file, gives the role to the author, marks the post and tells both lounges |

Discord shows these commands only to whoever has Manage Messages. If your maintainers do not have it, open them to the role in **Server Settings > Integrations**.

## What it does by itself

All of this happens only in the server of `DISCORD_GUILD_ID`. In any other, the bot never touches roles, posts or channels.

- **Forums:** it greets each new post with what helps to answer it. When the title looks like a known problem, a button shows what to try. A help request gets a button that marks it as solved, for its author and the team.
- **Posts without an answer:** after one day, a help request or a bug that nobody answered goes to the team in `#server-logs`. One that was answered and went quiet for 5 days gets a question, and closes 3 days later if nobody writes. A post without an answer is never closed.
- **From the bug to the version:** in a post tied with `/track`, the bot tells when the issue is fixed. When the version with the fix comes out, it calls the author and marks the post as solved.
- **Playtests:** one hour before, it reminds whoever chose that notice. It opens the event on time, closes it at the end, and asks in `#session-tales` how the night went.
- **Tables:** one hour before, it calls the Keeper and the players. When somebody leaves, the first of the queue gets the seat and is told. The card closes 6 hours after the start.
- **Its own health:** every 5 minutes it checks its permissions, the roles and the tags, and tells `#server-logs` when something breaks and when it is back.
- **GitHub and site:** every 15 minutes it looks for releases, merges and issues that ask for help, and tells `#github-feed`. A `good first issue` also goes to `#open-source-dev`, and a new pack or voice gets a post in `#packs-and-voices`.
- **Sealed Archive** (`--with-reactions`): a message with five 🕯️ in `#session-tales` or `#soundcraft-and-scenes` is kept in `#sealed-archive`, or in `#keepers-lounge` if that channel does not exist.
- **Arrivals** (`--with-members`): it gives `Keeper` to people and `Automaton` to bots, and writes it down in `#server-logs`. With 8 arrivals in 5 minutes, it warns the team, with a button that pauses the invites for 1 hour. The button needs Manage Server.

The first time it looks at GitHub, it only takes note of what is there. Nothing old is posted.

### Autopilot

With `--autopilot` (`ARCHIVIST_AUTOPILOT=1`), the bot also takes care of the server:

- **Repairs:** it opens for itself the channels where it works, and makes the roles that people choose and the tags of the forums when they are missing. It never changes what another person or role may do, and never deletes anything.
- **Releases:** 20 minutes after a version comes out, it checks the announcement and posts what the workflow did not. It leaves alone a version older than 7 days.
- **Board:** a pinned message in `#welcome-and-rules` with the latest version, the next events and the tables that have a seat. It is edited, so it calls nobody.
- **The week:** on Mondays at 15:00 UTC, one summary in each lounge. A week without news has no message.
- **The scene of the week:** on Thursdays at 15:00 UTC, a place and a rule in `#soundcraft-and-scenes`, for whoever wants to build a scene. There are 91 before one repeats.
- **AutoMod:** it turns on two rules of Discord, against spam and against more than 6 mentions in a message, with a notice in `#server-logs`. Discord applies them even while the bot is off. If the server already has a rule of the same type, the bot does not touch it.
- It also turns on `--post-roles-panel` and `--ensure-channels`.

## Set up and run

1. In the [Discord Developer Portal](https://discord.com/developers/applications), open the application. In **Bot**, choose **Reset Token** and copy the token. It never goes into Git.
2. Invite the bot, with your application's id in place of `YOUR_APP_ID`:
   `https://discord.com/oauth2/authorize?client_id=YOUR_APP_ID&permissions=2269727276788800&scope=bot%20applications.commands`
   For `--ensure-channels`, use `permissions=2269795996265552`, which adds Manage Channels and private threads.
   For the autopilot, use `permissions=2269795996396656`, which also adds Manage Server, for AutoMod, and Mention Everyone. Discord asks for the last one to call a role that is closed to mentions: the bot only calls the role of the notice, and never `@everyone`.
   If the bot is already in the server, open the link again: the permissions are updated, and nothing is lost.
3. In the portal, in **Installation**, leave **User Install** and **Guild Install** on. Without both, Discord refuses the global commands.
4. In **Server Settings > Roles**, put the bot's role above the ones it gives: `Keeper`, `Automaton`, `Sound Alchemist`, languages and notices.
5. At the root of the project, with `npm ci` done:

```powershell
$env:DISCORD_BOT_TOKEN = "your_token"
$env:DISCORD_GUILD_ID = "server_id"
npm run archivist
```

The bot works while that window is open. To keep it on day and night, see [Run it day and night](#run-it-day-and-night). Run one copy at a time, or the notices come out twice.

### Options

Put them after `--`, as in `npm run archivist -- --with-members`. In the cloud, use the variable with the value `1`. If both are there, the option wins.

| Option | Variable | What it does |
|---|---|---|
| `--post-roles-panel` | `ARCHIVIST_POST_ROLES_PANEL` | Posts and pins the role buttons in `#welcome-and-rules`. Only needed once |
| `--with-members` | `ARCHIVIST_MEMBERS_INTENT` | Turns on the arrivals. It needs **Server Members Intent** in the portal, under **Bot** |
| `--with-reactions` | `ARCHIVIST_REACTIONS_INTENT` | Turns on the Sealed Archive |
| `--ensure-channels` | `ARCHIVIST_ENSURE_CHANNELS` | Creates `#sealed-archive` in the category `🏛️ THE VOID ARCHIVES`, with its permissions and read-only for everyone, if the channel does not exist |
| `--autopilot` | `ARCHIVIST_AUTOPILOT` | Turns on the [autopilot](#autopilot) |
| `--no-github` | `ARCHIVIST_NO_GITHUB` | Turns off the GitHub and site notices |
| `--poll-minutes=30` | `ARCHIVIST_POLL_MINUTES=30` | Changes the interval between looks at GitHub. The minimum is 10 |

### Variables

| Variable | What it is for |
|---|---|
| `DISCORD_BOT_TOKEN` | Required |
| `DISCORD_GUILD_ID` | The community server. Without it, only the global commands work, and everything of the community stays off |
| `GITHUB_TOKEN` | Optional. Without it, GitHub accepts 60 requests an hour, which is enough for the default interval |
| `ARCHIVIST_STATE_PATH` | Where to keep what was already posted. The default is `.cache/archivist-state.json` |

## Run it day and night

The bot keeps one connection open to Discord and opens no port. It needs a machine that is always on, a disk for its memory, and **only one copy** running. Do not use a hosting plan for websites that sleeps without visits (a free HTTP Web Service, for example): it would sleep, and the bot would leave the server.

`Dockerfile.archivist`, at the root of the project, has only what the bot needs. Its memory stays in `/data`, and when it stops it writes what is pending before it leaves.

Set the token in the panel of the service, or in a file outside the project that only you can read. The variables below go in the same place:

```text
DISCORD_BOT_TOKEN=your_token
DISCORD_GUILD_ID=server_id
ARCHIVIST_MEMBERS_INTENT=1
ARCHIVIST_REACTIONS_INTENT=1
ARCHIVIST_AUTOPILOT=1
```

### Docker

On any machine with Docker, with the variables in `archivist.env`, in the folder above the project:

```powershell
docker build -f Dockerfile.archivist -t tenebrisona-archivist .
docker run -d --name archivist --restart unless-stopped --env-file ../archivist.env -v archivist-data:/data tenebrisona-archivist
docker logs -f archivist
```

To update, build again, run `docker rm -f archivist` and repeat the second command. The memory stays in the volume.

### Railway

1. Create a service from the repository, and add a volume in `/data`.
2. In **Variables**, put the ones above, `RAILWAY_DOCKERFILE_PATH=Dockerfile.archivist` and `RAILWAY_RUN_UID=0`. Railway mounts the volume as root, and without the last one the bot cannot write.
3. Keep one replica, **Serverless** off and no public domain.

### Fly.io

Create `fly.toml` outside Git, without `http_service`, so that nothing puts the machine to sleep:

```toml
app = "your-app-name"
primary_region = "gru"

[build]
  dockerfile = "Dockerfile.archivist"

[mounts]
  source = "archivist_data"
  destination = "/data"
```

Then create the app and the volume, set the variables with `fly secrets set`, and run `fly deploy --ha=false`, which keeps a single machine.

### A server with systemd

With Node 24, the project in `/opt/tenebrisona-app`, `npm ci --omit=dev` done there and a user called `archivist`, create `/etc/systemd/system/archivist.service`:

```ini
[Unit]
Description=Tenebrisona Archivist
Wants=network-online.target
After=network-online.target

[Service]
User=archivist
WorkingDirectory=/opt/tenebrisona-app
EnvironmentFile=/etc/archivist.env
Environment=NODE_ENV=production ARCHIVIST_STATE_PATH=/var/lib/archivist/archivist-state.json
StateDirectory=archivist
ExecStart=/usr/bin/node integrations/discord-archivist/index.mjs
Restart=always
RestartSec=30

[Install]
WantedBy=multi-user.target
```

Protect the variables with `chmod 600 /etc/archivist.env`, start with `systemctl enable --now archivist` and read the messages with `journalctl -u archivist -f`.

## Announce a release

The release workflow does this by itself, as in [DevOps](../../docs/devops.md#discord-notice). By hand, with `DISCORD_BOT_TOKEN` and `DISCORD_GUILD_ID` set:

```powershell
npm run archivist:announce -- --tag v0.1.0 --dry-run
npm run archivist:announce -- --tag v0.1.0
```

The first command only shows what would be sent. The second posts the notes of both changelogs in `#changelog` and an invitation in `#announcements`, and sends both to the servers that follow those channels. Running it again does not repeat what is already there.

## Limits

- Channels and roles are found by name. Renaming one in Discord turns off what depends on it, and the bot says so in `#server-logs` and in `/health`.
- With **Message Content Intent** on in the portal, under **Bot**, the Sealed Archive shows an excerpt of up to 600 characters. Without it, Discord delivers the message empty, and the bot shows only the author and the link.
- The bot keeps no text of messages and no name of people. For the posts it follows, it keeps the id and the dates; for the week, the links; for an open table, what its card says and the ids of who sits there, until it closes; for a report, the id of the message and of who sent it, so as not to repeat it.
- Reports only work while `#server-logs` is closed to those who are not of the team.
- What was already posted is kept in the file of `ARCHIVIST_STATE_PATH`. Without this file, the bot starts again from now.
- The tests use a fake Discord. See [the status](../../docs/status.md) for what was checked on the real one.

## Where things are

- `index.mjs`: the bot that stays connected.
- `cli.mjs`: the release notice, without a connection that stays open.
- `lib/commands.mjs`: which commands are global, and which are only of the community.
- `lib/bot.mjs`: who answers each event.
- `lib/rounds.mjs`: what is done every 5 minutes. `lib/health.mjs`, `care.mjs`, `bridge.mjs`, `almanac.mjs`, `tables.mjs`, `ritual.mjs` and `wards.mjs` are its parts.
- `lib/`: one file per subject, with the tests beside them. Run them with `npx vitest run integrations/discord-archivist`.

Voices, their limits and the Sanity rules come from the app's own code in `src/`.
