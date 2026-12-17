# Agent Dashboard

An Orca plugin (spike, `0.1.0`): a right-sidebar panel that shows every Orca bot you have and
what each one is doing, plus the agents running in your workspaces.

- **One card per bot** with how many items are *Needs you*, *In progress* and *Waiting*, and
  the titles of the *Needs you* ones. Bots with nothing open share one line.
- **Live agents** in every workspace with open terminals: state (`working`, `blocked`,
  `waiting`, `done`), workspace and branch, and how long it has been in that state.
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
status bar item's initial text and the setting names stay in English. Relative times are drawn
by Orca in Orca's own language.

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
| `workspace:read` | `workspace.list`, `agents.list` per workspace |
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
