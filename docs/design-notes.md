# Design notes

What the original spike (Orca 1.4.309, macOS) proved, and the choices behind the plugin. Kept for
contributors; the user-facing description is in the [README](../README.md).

## Can a plugin worker run the `orca` CLI?

Yes, but `orca` is not on the worker's `PATH`, so it has to be called by path.

Tested inside Orca with a probe plugin (`orca plugin dev load` + `orca plugin dev request`) whose
`trusted-worker` ran `execFile` and returned the result:

1. `child_process` works, but `command -v orca` finds nothing.
2. `execFile('orca', ['bot', 'list', '--json'])` fails with `spawn orca ENOENT`. The worker inherits
   the login `PATH`, not Orca's CLI folder, and its environment carries only `ORCA_USER_DATA_PATH`
   (none of the `ORCA_*` variables an Orca terminal has).
3. The worker runs inside the app (`process.execPath` is Orca's helper process) and
   `process.resourcesPath` points to `Orca.app/Contents/Resources`.
   `execFile(process.resourcesPath + '/bin/orca', ['bot', 'list', '--json'])` returns
   `{"ok": true, "result": {"bots": [...]}}`; an unknown bot name returns
   `{"ok": false, "error": {"code": "invalid_argument", ...}}`.

A full refresh (one `bot list`, one `bot item list` per bot, plus the host API) took about 0.5 s
with a handful of bots. `agent.status.changed` triggers a rebuild after a 1.5 s debounce.

## Known gaps

- **No bots in the plugin API.** Everything about bots depends on the CLI's `--json` output, which
  is not a plugin contract: a format change in `orca bot item list` breaks the panel silently. The
  proposal for a native API is in [orca-api-request.md](orca-api-request.md).
- **CLI path.** `<process.resourcesPath>/bin/orca` is a macOS packaging detail. Linux and Windows
  are untested (the plugin also looks for `orca.cmd` and `orca.exe` there). Otherwise it falls back
  to `orca` on `PATH`, which usually fails, and the panel asks for the `orcaCliPath` setting.
- **Remote Orca (SSH or paired server):** the CLI runs without `--environment`, so it reads the
  local Orca's bots. Untested.
- **Structured sessions are missing from `agents.list`.** Bot workers and orchestration workers
  that do not run in a terminal are not listed. Workaround: `workspace.list({ includeStatus: true })`
  marks their workspace `working` (or `permission`) with `terminalCount: 0`, so the dashboard shows
  one row per such workspace. It cannot tell how many agents run there, which bot owns them, or
  when the state began.
- **Clicks.** The plugin API cannot open bot chats, so a click on a bot or an item runs
  `orca bot chats open <chat-id> --bot <name> --focus` (the same CLI dependency as above, and it
  changes Orca's window from outside the plugin contract). A bot opens its Home chat (the person's
  first, from `orca bot chats --bot <name>`), else its newest open chat. An item opens its
  `chat.id` from `orca bot item list`: Orca has no command to open an item's own view, so that is
  the closest supported thing, and an item without a chat is not clickable. Agents use the host
  API: `terminal.focus`, falling back to `workspace.open` when there is no terminal or it is gone;
  both need `workspace:write`. The worker only opens ids from its last snapshot.
- More than 100 needs-you items per bot are cut (the cursor is not followed).
- `agents.list` is called once per workspace (up to 25), so many workspaces mean many calls.

## Languages

The plugin API does not translate a plugin's own strings (language packs translate Orca itself),
so `src/i18n.ts` holds an English and Spanish table. Manifest fields are not translated: the panel
title, command title, the status bar item's initial text and setting names stay in English.
Relative times are written by the plugin (`Intl.RelativeTimeFormat` in `src/view.ts`) instead of
Orca's `RelativeTime` component, so they follow the plugin's language, not Orca's.

## Why a tab needs a `.agentdash` file

The plugin API has no way to open a plugin page in an editor tab. A custom editor is the only
route, and custom editors open files:

- The tab's title is the file name, it belongs to the active workspace, and the editor bar shows
  Orca's **Source** toggle.
- The **+** menu entry (`newFiles`) writes a real `untitled.agentdash` at the workspace root. Read
  in Orca 1.4.309's client code: without a `template`, Orca deletes the file when the tab closes if
  it is still empty and untouched; with a `template` it never does. So the entry has no template.
- Opening the tab from a command or the status bar would need `editor.open({ workspaceId, path })`,
  which takes a path inside a workspace and the `workspace:write` capability. There are no
  virtual files.
- A custom editor is an HTML page: the components that panels use (`ui: "components"`) are not
  available. So `src/view.ts` computes what to show once, `src/panel.tsx` draws it with Orca's
  components and `src/tab/editor.ts` draws it in HTML styled with Orca's theme variables.
- The API cannot close an editor tab (`terminal.close` closes terminals only).

## Bot photos

- `orca bot list --json` does not include the photo (fields: `id`, `name`, `agent`, `paused`,
  `linked`, `specialty`, `chats`). It lives in the bot's folder inside Orca's data folder
  (`bots/<folder>/`): `bot.json` has `avatar`, either `upload:<id>` (the photo is `avatar.png`, a
  512×512 PNG of a few hundred KB) or `mascot:<code>` (drawn by Orca, no file to read).
- **Panel: not possible.** The components `Image` only accepts a file shipped inside the plugin:
  Orca validates `src` with `isPluginDeclarativeImagePath`, which rejects any `scheme:` (including
  `data:`) and anything longer than 512 characters. Copying photos into the plugin folder at run
  time would change the installed plugin's files. Orca would need to accept an image sent by the
  worker, or expose the photo through a bots API.
- **Tab: possible with no new capability.** The worker (`src/avatars.ts`) finds bot folders under
  `ORCA_USER_DATA_PATH/bots` and `~/.orca/bots`, matches each `bot.json` to a bot by `id`, and puts
  only a short key per photo in the snapshot (avatar id, revision, file size and date). The tab
  asks for each photo once per key with `dashboard.avatar`, shrinks it to 64 px with a canvas and
  keeps it in memory, so a refresh never resends it. Files over 2 MB (checked when the photo is found and
  again on the bytes read, in case the file grew) or not starting like a PNG are skipped.

## Screenshots and light theme

`orca plugin shot --theme light` paints Orca with the light theme the person has configured, so
there is no way to pick a light theme just for a screenshot. The images in `docs/images/` use the
made-up data in `src/fixtures/snapshot.ts`.
