# Development

**English** · [Português (Brasil)](development.pt-BR.md)

How to run, change and test Tenebrisona from the source code. The rules of a PR are in the [contribution guide](../CONTRIBUTING.md).

## Setup

Windows 11 is the main environment. You need:

- [Git](https://git-scm.com)
- [Node.js](https://nodejs.org) 24.15 or newer in the 24 line (check with `node -v`)

In PowerShell:

```powershell
git clone https://github.com/Tenebrisona/tenebrisona-app.git
cd tenebrisona-app
npm ci
npm run dev
```

`npm run dev` serves the interface at `http://localhost:6767` and opens the window of the app. On the first run, Electron downloads its own binary, which can take a few minutes.

You do not need to create a `.env`, a database or an account in any service.

The project's `.npmrc` uses `ignore-scripts=true`. Keep it: the dependencies already ship ready-made binaries, and without it npm would try to compile `better-sqlite3` and ask for Visual Studio.

## During development

- Changes in `src/` appear in the window by themselves. Changes in `electron/` require stopping and running `npm run dev` again.
- In the window of the app, `F12` opens the DevTools and `Ctrl+R` reloads.
- Closing the window does not stop Vite. Use `Ctrl+C` in the terminal.
- After a `git pull` that changes `package-lock.json`, run `npm ci` again.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Opens the app in development |
| `npm run typecheck` | Checks the types of the renderer and of Electron |
| `npm run lint` | Runs ESLint |
| `npm run test` | Runs the tests once |
| `npx vitest run path/to/file.test.ts` | Runs a single test |
| `npm run e2e` | Tests the real app, in temporary data folders, without sound and with several suites at the same time. It can run with `npm run dev` open |
| `node e2e/screens.mjs <folder>` | Captures every screen at 800x600 and 1280x720, and the main ones at 1920x1080. Run `npm run transpile:electron` first |
| `node e2e/docs-screens.mjs <language>` | Makes the pictures of the guides again in `docs/assets/screens/`, in `pt-BR` or `en-US`. The animated demo uses FFmpeg |
| `npm run build` | Checks the types of the interface and makes the bundle in `dist-react/` |
| `npm run transpile:electron` | Compiles `electron/` to `dist-electron/` |
| `npm run dist:win` | Makes the installer and the portable version for Windows in `dist/` |

Before each code commit, run `typecheck`, `lint`, `test` and `build`.

There are also `dist:linux`, which makes an AppImage, and `dist:mac` (Apple Silicon), not tested yet.

## Local data

The database `tenebrisona.db` is in `%APPDATA%\Tenebrisona`. Up to version 0.0.0, it was in `%APPDATA%\tenebrisona-app`; the first time it opens, the app copies everything from there. To make a backup, close the app and copy the folder. To start from zero, close the app and rename both folders. Imported audio stays where it is, unless you turn on the copy in Settings.

## Extras

Nothing here is needed to use what already works.

- **Import from a link:** install [yt-dlp](https://github.com/yt-dlp/yt-dlp/wiki/Installation) and [FFmpeg](https://ffmpeg.org/download.html) and leave both in the `PATH`.
- **Recorded sounds and menu music:** they stay outside Git. See [resources/audio](../resources/audio/README.md). Without them, the app uses the synthesizer and the menu is silent.
- **Spotify:** the integration does not exist yet. The plan is in [ADR 0003](adr/0003-spotify-and-local-audio.md).

## Common problems

| Symptom | What to do |
|---|---|
| `Port 6767 is already in use` | Another run was left open. Stop it with `Ctrl+C` in its terminal, or choose another port: `$env:TENEBRISONA_PORT = 6768` |
| PowerShell says that running scripts is disabled | Use `npm.cmd` instead of `npm`, or the Command Prompt |
| `npm ci` fails with `node-gyp rebuild` or `find VS` | Your copy does not have the project's `.npmrc`. Run `git pull` and `npm ci` again. You do not need to install Visual Studio |
| `npm ci` warns `EPERM` when deleting `node_modules` | Some program is using the folder. Close the app, the editor and other terminals, and run it again |
| `'npm-run-all' is not recognized` | `npm ci` did not finish. Solve its error first |
| The download of Electron fails | Check the connection or the proxy and run `npm run dev` again |
| `dist:win` fails when creating a symbolic link | Turn on Windows Developer Mode or use an administrator terminal |
| The app says that it could not open the database | Follow the message: Settings > System & About restores the ones in `backups/`. The copies `tenebrisona.db.vN.bak`, made before each update of the database, are in the same folder |
| The app does not open a second window | That is expected: only one copy runs at a time, and the second brings the first to the front |
