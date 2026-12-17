# Agent Dashboard

An Orca plugin (spike, `0.1.0`): a right-sidebar panel (and a tab, see below) that shows every Orca bot you have and
what each one is doing, plus the agents running in your workspaces.

- **Counts at the top**: items that need you (amber), items in progress (green), bots and
  finished agents. A zero count stays grey. The filter does not change them.
- **Needs you first**: every item any bot is waiting on you for, across all bots, as amber
  cards with the bot and when the item last moved (its `lastActivityAt`), at most 5 per bot,
  then "N more". When nothing is waiting, one green line says so.
- **What the bot asks**: a card whose item has a question (`--ask`, with its `--option`s) shows
  it under the title, cut short: the first 2 decisions, 140 characters each, and up to 4
  options as badges, then "+N". The worker reads the item's `question`: its `ask` when the
  host sends it, else the text Orca writes for it (each question line followed by
  "   - option" lines), else that text alone. An item with no question keeps its card as is.
- **Live agents** in every workspace with open terminals, blocked and waiting ones first: state
  (`working` in green, `blocked`, `waiting`, `done`), workspace and branch, and how long it has
  been in that state.
- **One card per busy bot** with badges for *needs you*, *in progress* and *waiting* (only the
  counts that are not zero).
- **Folds at the end**: bots with nothing open ("Nothing open · N") and finished agents
  ("Finished · N").
- **Filter**: narrows the cards to the ones whose title, bot, agent or workspace contains what
  you type (case and accents ignored). It only hides what is already listed.
- The tab lays the cards out in a grid (2 columns for needs-you and agents, 3 for bots on a
  wide tab); the sidebar panel uses one column.
- **Workers without a terminal**, such as a bot's worker: `agents.list` does not report them, so
  a workspace that Orca marks *working* (or waiting for a permission) with no terminal open gets
  one row, named after the workspace, with "no terminal" and its last activity (Orca gives no
  start time for that state).
- **Refreshes** when any agent changes status (`agent.status.changed`, debounced), every
  `refreshSeconds` (default 60), and from the refresh button or the
  *Agent Dashboard: Refresh* command.
- **Status bar item**: "N bots need you" (warning tone), or "Bots: all clear".

Nothing about you is in the code: bot names, workspaces and the CLI path are read at run time.

## Languages

English and Spanish. The panel follows Orca's UI language (`env.locale`); the worker, for the
status bar and the command, uses the language of the last open panel, else the system's. The
`language` setting (`auto`, `en`, `es`) overrides both. Strings live in `src/i18n.ts`, and
`src/i18n.test.ts` fails when a key or placeholder is missing in one language.

Orca's plugin API has no way to translate a plugin's own strings (language packs translate Orca
itself), and manifest fields are not translated, so the panel title, the command title, the
status bar item's initial text and the setting names stay in English. Relative times ("3 min
ago") are written by the plugin in the same language as the rest, not by Orca's own
`RelativeTime` (which follows Orca's language); the panel redraws them every 30 seconds.

## How it gets the data

The plugin host API has no bots, items or bot chats, so the worker runs the `orca` CLI with
`child_process.execFile`:

- `orca bot list --json`
- `orca bot item list --bot <name> --status needs_you --limit 100 --json` (its `counts` give
  all three numbers in one call)

It finds the CLI in this order: the `orcaCliPath` setting; `<process.resourcesPath>/bin/orca`
(the CLI inside the running Orca app, which is what the worker process is); `orca` on `PATH`.
The worker's `PATH` does not include Orca's CLI folder, so the last fallback usually fails;
the panel then says so and points to the setting.

Live agents come from the host API: `workspace.list({ includeStatus: true })`, then
`agents.list({ workspaceId })` for each workspace with open terminals (at most 25, most recent
first).

## Access it asks for

| Asks for | Why |
| --- | --- |
| `trusted-worker` (Node worker) | to run the `orca` CLI and poll |
| `workspace:read` | `workspace.list` (with status: also finds workers without a terminal), `agents.list` per workspace |
| `agent:read` | `agent.status.changed` events |
| `settings:own` | `language`, `orcaCliPath`, `refreshSeconds` |

## Develop

```sh
npm install                 # only typescript and @types/node, for `npm run typecheck`
orca plugin types .
npm run typecheck
orca plugin test .          # panel and worker tests, with a fake CLI and a mock host
orca plugin check .         # renders the panel in the scenarios of src/panel.check.ts
orca plugin validate .
orca plugin dev watch . --check --shot ./.orca/shots --json
orca plugin dev request . dashboard.refresh --timeout-ms 90000 --json
```

Tests and checks use made-up data (`src/fixtures/snapshot.ts`) and never run the real CLI.

See `SPIKE.md` (Spanish) for what this spike proved and what is still open, and
`docs/orca-api-request.md` for the native bots API this plugin would rather use.

## Open it in a tab

The dashboard also opens as a tab in the main editor area, wider than the sidebar (two columns
from about 820 px). Use the tab bar's **+** menu (or the command palette) → **Agent Dashboard**.

That tab is a custom editor for `.agentdash` files, because Orca's plugin API has no other way to
put a plugin page in a tab. So:

- **It creates a file in your workspace.** The + menu writes an empty `untitled.agentdash` (then
  `untitled-2.agentdash`…) at the root of the active workspace, so it shows in `git status` while
  it exists. Orca deletes it when you close the tab, as long as it is still empty. The dashboard
  never writes to it. To keep one around, add `*.agentdash` to your `.gitignore`.
- The tab belongs to that workspace, its title is the file name, and the editor bar shows Orca's
  **Source** toggle (the file's empty text).
- There is no one-click way from the status bar or a command: opening a file needs a path inside
  a workspace and the `workspace:write` access, which this plugin does not ask for.

**Bot photos (tab only).** In the tab, a bot whose photo you uploaded in Orca shows it, small and
round, on its card and on its "Needs you" cards; bots with a mascot or no photo keep the icon.
The worker reads `avatar.png` from the bot's folder in Orca's data folder (`ORCA_USER_DATA_PATH`
or `~/.orca`, under `bots/`). Snapshots carry only a short key per photo; the tab asks for each
photo once per key and shrinks it to 64 px, so a refresh never sends it again. The sidebar panel
cannot show them: Orca's `Image` component only takes image files that ship inside the plugin.

Both entries show the same thing: `src/view.ts` works out what to show (order, grouping, counts,
texts) and `src/panel.tsx` draws it with Orca's components, `src/tab/editor.ts` with HTML styled
from Orca's theme variables (custom editors cannot use the components).
