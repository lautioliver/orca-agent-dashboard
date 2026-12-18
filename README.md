# Agent Dashboard for Orca

An [Orca](https://github.com/stablyai/orca) plugin that shows, in one place, every Orca bot you
have and what each one is doing, plus the agents running in your workspaces. It opens as a
right-sidebar panel or as a tab in the editor area.

Status: early (`0.2.0`), tested on macOS only. English and Spanish.

![The dashboard in a tab, with made-up data](docs/images/tab.png)

<p align="center">
  <img src="docs/images/panel.png" alt="The sidebar panel, with made-up data" width="320">
</p>

## What it shows

- **Counts at the top**: items that need you (amber), items in progress (green), bots and
  finished agents. Each count is a button: the first click goes to its section (the tab scrolls
  there and moves the keyboard to it; the panel, which cannot scroll, outlines it), a second click
  on the same count shows only that section, and a third shows everything again. While one section
  is shown alone, clicking another count switches to that one, and a *Show everything* button
  clears it. *In progress* goes to the bots with something in progress. The tooltip says what the
  next click does.
- **Needs you first**: every item any bot is waiting on you for, across all bots. Each card leads
  with the project it is about (the repository of its linked PR or GitHub URL; the bot's name
  when no link names one), then shows the bot and when the item last moved (at most 5 per bot, then "N more"). When the bot asked a question
  (`--ask` with `--option`s), the card shows it and its options. When nothing is waiting, one
  green line says so.
- **Live agents** in every workspace with open terminals, blocked and waiting ones first: state,
  workspace and branch, and how long it has been in that state. Workspaces where Orca reports a
  worker running without a terminal (for example a bot's worker) get one row each.
- **One card per busy bot** with badges for *needs you*, *in progress* and *waiting*.
- **Folds at the end** for bots with nothing open and finished agents.
- **Filter** by title, bot, project, the question a bot asks and its options, agent (its task,
  terminal title or kind, such as `claude`), state (`blocked`, `waiting`, in the plugin's language
  or in English) or workspace. Case and accents are ignored. It searches every needs-you item the
  CLI returned, not only the 5 shown per bot.
- **Notes when something was left out**: agents are read from the 25 most recently active
  workspaces with terminals, and at most 100 needs-you items per bot; past either cap a short note
  says so.
- **Updating**: while a refresh runs, the time under the title reads *Updating…*.
- **Status bar item**: "N bots need you", or "Bots: all clear".
- **Bot photos** (tab only): a bot whose photo you uploaded in Orca shows it on its cards.

## What a click does

In the panel, click (or Tab to and press Enter on) a card's title; in the tab, the whole card is
the button (Enter or Space), with what it does as its tooltip.

| Click | Opens |
| --- | --- |
| A bot | Its Home chat (`orca bot chats open … --focus`), or its newest open chat when it has no Home chat open. |
| An item, including the *Needs you* cards | The bot chat the item belongs to. Orca has no command to open an item on its own, so an item the CLI gives no chat for is not clickable. |
| An agent | Its terminal (`terminal.focus`), which also shows its workspace. A row without a terminal (a worker without one, or a finished agent whose terminal is gone) opens its workspace (`workspace.open`). |

A click only opens a bot, chat, workspace or terminal from the last snapshot; when something can
no longer be opened (an item answered meanwhile, a bot with no open chat), the dashboard says so.
That message stays, even as new snapshots arrive, until the next click or until you dismiss it.

It refreshes when any agent changes status, every `refreshSeconds` (default 60), and from the
refresh button or the *Agent Dashboard: Refresh* command.

## Install

Requires Orca 1.4.259 or later with plugins turned on.

```sh
orca plugin install lautioliver/orca-agent-dashboard
```

The plugin runs code (a worker), so Orca asks you to approve it: the first run prints what it
would be granted and the exact command to re-run with `--approve <fingerprint>`. Then open
**Agent Dashboard** from the right sidebar.

To install from a local clone instead: `orca plugin install /path/to/orca-agent-dashboard`.

### Open it in a tab

Use the tab bar's **+** menu (or the command palette) → **Agent Dashboard**. See the limitations
below: the tab is backed by a file.

## Settings

| Setting | Default | What it does |
| --- | --- | --- |
| `language` | `auto` | `auto` follows Orca's language; `en` or `es` forces one. |
| `orcaCliPath` | empty | Path to the `orca` CLI. Empty: the CLI inside the running Orca app, then `orca` on `PATH`. |
| `refreshSeconds` | `60` | How often to re-read bot items. `0` turns polling off; 1 to 14 count as 15, the shortest interval. |

## Access it asks for, and why

| Asks for | Why |
| --- | --- |
| `trusted-worker` (a Node.js worker) | The plugin API has no bots yet, so the worker runs the `orca` CLI (`child_process.execFile`) to read them, and reads bot photos from Orca's data folder. |
| `workspace:read` | `workspace.list` and `agents.list`, to list live agents and workers without a terminal. |
| `workspace:write` | `terminal.focus` and `workspace.open`, so clicking an agent shows its terminal or workspace. It uses nothing else this grants. |
| `agent:read` | `agent.status.changed` events, to refresh when an agent changes state. |
| `settings:own` | Its own settings: `language`, `orcaCliPath`, `refreshSeconds`. |

It does not write to your workspaces (except the `.agentdash` file Orca creates when you open the
tab, see below) and makes no network requests.

The CLI commands it runs to read:

- `orca bot list --json`
- `orca bot item list --bot <name> --status needs_you --limit 100 --json` (one per bot)

And only when you click a bot or an item:

- `orca bot chats --bot <name> --json` (a bot: to find its Home chat)
- `orca bot chats open <chat-id> --bot <name> --focus --json`

## Known limitations

- **It depends on the CLI's JSON output.** Orca's plugin API has no bots, so bot data comes from
  `orca bot ... --json`, which is not a plugin contract. A change in that format can break the
  bots part of the dashboard without warning. A native API is proposed in
  [stablyai/orca#65941](https://github.com/stablyai/orca/issues/65941)
  (draft: [docs/orca-api-request.md](docs/orca-api-request.md)).
- **The CLI path is tested only on macOS.** The worker looks for the CLI inside the Orca app
  (`<process.resourcesPath>/bin/orca`). On Linux and Windows this is untested; if it is not found,
  set `orcaCliPath`.
- **The tab creates a `.agentdash` file.** Plugins can only open a tab as a custom editor for a
  file type, so the **+** menu writes an empty `untitled.agentdash` at the root of the active
  workspace. It shows in `git status` while it exists; Orca deletes it when you close the tab if
  it is still empty. The dashboard never writes to it. Add `*.agentdash` to your `.gitignore` to
  keep one around.
- **Photos only in the tab.** The sidebar panel's image component only accepts images shipped
  inside the plugin, so the panel shows icons. Bots with an Orca mascot instead of an uploaded
  photo keep the icon everywhere.
- **Workers without a terminal** are shown per workspace: Orca does not say how many there are,
  which bot owns them, or when their state began.
- **Remote Orca** (SSH or a paired server) is untested: the CLI reads the local Orca's bots.
- **Opening bot chats goes through the CLI.** `orca bot chats open` is not a plugin contract
  either, and it changes Orca's window from outside the plugin API.
- **An item opens its chat, not the item.** There is no command to open an item's own view.
- At most 100 needs-you items per bot are read, and agents from at most 25 workspaces with
  terminals; the dashboard says when either cap left something out.
- **Panel cards cannot show a tooltip.** Orca's panel badges take none, so the panel writes the
  project's full `owner/repo` next to its name; the tab shows it as a tooltip.

More background in [docs/design-notes.md](docs/design-notes.md).

## Develop

```sh
npm install                 # typescript and @types/node 24 for the typecheck, happy-dom for the tab's tests
orca plugin types .
npm run typecheck
orca plugin test .          # panel, tab and worker tests, with a fake CLI, a mock host and a fake DOM
orca plugin check .         # renders the panel in the scenarios of src/panel.check.ts
orca plugin validate .
orca plugin dev watch . --check --shot ./.orca/shots --json
orca plugin dev request . dashboard.refresh --timeout-ms 90000 --json
```

Tests, checks and screenshots use made-up data (`src/fixtures/snapshot.ts`) and never run the
real CLI.

How the code is laid out:

- `src/worker.ts` builds the snapshot (CLI + host API), refreshes it and updates the status bar.
- `src/avatars.ts` finds bot photos for the tab.
- `src/view.ts` works out what to show (order, grouping, counts, texts) for both entries.
- `src/panel.tsx` draws the sidebar panel with Orca's components; `src/tab/editor.ts` draws the
  tab in HTML styled from Orca's theme variables (custom editors cannot use the components). The
  tab's top (title, buttons, filter field) is made once; only the body below it is drawn again.
- `src/i18n.ts` holds the English and Spanish strings; `src/i18n.test.ts` fails when a key or
  placeholder is missing in one language.

## En español

Un plugin de Orca que muestra todos tus bots (lo que te espera, lo que está en curso) y los
agentes vivos de tus workspaces, en el panel lateral o en una pestaña. Se instala con
`orca plugin install lautioliver/orca-agent-dashboard` y sigue el idioma de Orca (o el setting
`language`). Al hacer clic en un bot se abre su chat; en un item, el chat del bot donde está; en un
agente, su terminal (o su workspace si no tiene). Los totales de arriba son botones: el primer
clic va a su sección, el segundo muestra solo esa sección y el tercero vuelve a mostrar todo. El
filtro también busca en la pregunta del bot y sus opciones, en el estado del agente (`bloqueado`,
`blocked`) y en su tipo (`claude`). Una nota avisa cuando quedaron workspaces (más de 25) o items
(más de 100 por bot) sin leer, y mientras actualiza dice *Actualizando…*. Si un clic no pudo abrir
algo, el aviso queda hasta el próximo clic o hasta cerrarlo, aunque lleguen datos nuevos. Depende del JSON del CLI de `orca`, la ruta del CLI solo se probó en macOS, la
pestaña crea un archivo `.agentdash` en el workspace y las fotos de los bots solo se ven en la
pestaña.

![La pestaña en español, con datos de ejemplo](docs/images/tab-es.png)

## License

[MIT](LICENSE)
