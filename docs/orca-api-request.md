# Plugin API: read bots and their items natively (bots.list, bot items, item events)

## Summary

Plugins can read workspaces, agents, sessions and automations through the host API, but not
**bots**. A plugin that wants to show "which of my bots need me, and for what" has to run the
`orca` CLI from a `trusted-worker` with `child_process` and parse its `--json` output. That works
today, but it is fragile, needs more access than the feature should, and does not work for
panels at all. This asks for a small read-only bots API for plugins.

## Use case

A sidebar panel (an "agent dashboard") that shows:

- one card per bot, with how many of its items are *Needs you*, *In progress* and *Waiting*,
  and the titles of the *Needs you* ones;
- every live agent with its state and workspace;
- a status bar item such as "2 bots need you".

The agent half is covered by `workspace.list({ includeStatus: true })`, `agents.list` and
`agent.status.changed`. The bot half has no host API.

## What a plugin has to do today

From a `trusted-worker`:

1. Find the CLI. The worker's `PATH` does not include Orca's CLI folder, so
   `execFile('orca', ['bot', 'list', '--json'])` fails with `spawn orca ENOENT`. The plugin has to
   guess the bundled path (`<process.resourcesPath>/bin/orca` on macOS; untested on Linux and
   Windows) and offer a setting for the path as a fallback.
2. Run `orca bot list --json`, then `orca bot item list --bot <name> --status needs_you --json`
   once per bot: N + 1 processes per refresh.
3. Poll, because nothing tells the worker that an item changed. `agent.status.changed` fires
   often, but an item can change status without any agent status change.

## Why depending on the CLI's JSON is fragile

- **It is not a plugin contract.** The CLI's `--json` output is meant for scripts and agents. It
  has no `pluginApi` version, no `host.has()` feature check and no `engines.orca` floor. A
  renamed field or status breaks every plugin that reads it, silently, and `orca plugin validate`
  cannot warn about it.
- **Finding the binary is guesswork.** The bundled path is a packaging detail that differs per
  platform and may change; `orca` on `PATH` is optional, and the worker's environment does not
  carry it.
- **It needs more access than the feature does.** Reading bot items should be a read capability
  the person approves, like `automation:read` or `history:read`. Today it requires
  `trusted-worker` plus spawning processes, which is harder for people to trust and for catalog
  reviewers to check.
- **Panels can't do it.** A `sandboxed-ui` panel cannot read bots at all; a worker is required
  only to shell out.
- **Cost and staleness.** One process per bot per refresh, plus polling to catch item changes.
- **Remote hosts.** A CLI spawned by the worker talks to the local Orca unless the plugin
  reproduces the CLI's environment and pairing selection; the host API already knows which host
  owns what.

## Proposal

A read capability, for example `bots:read` ("Read your bots and their items: names, item titles,
statuses and counts"), available to workers and panels:

- `bots.list()` →
  `{ bots: { id, name, agent, paused, specialty?: string | null }[]; truncated: boolean }`
- `bot.items.list({ botId, status?: ItemStatus[], limit?, cursor? })` →
  `{ items: { id, number, title, status, updatedAt, chatId?: string | null }[]; counts: Record<ItemStatus, number>; nextCursor?: string }`
  where `ItemStatus` is `'needs_you' | 'in_progress' | 'waiting' | 'planned' | 'done' | 'cancelled'`.
  `counts` covering every status in one call lets a dashboard show its numbers without paging.
- An event, `bot.item.changed`:
  `{ botId, itemId, number, title, status, previousStatus?: ItemStatus | null }`, so plugins can
  stop polling.

Optional, in the same spirit:

- `bot.open({ botId, chatId? })` (with `workspace:write`) to show a bot's chat from a panel, the
  way `workspace.open` shows a workspace.

## Related gap: structured sessions are missing from `agents.list`

Bot runs and orchestration workers that run as structured sessions (not in a terminal pane) do
not appear in `agents.list` for their workspace. A dashboard therefore shows "0 live agents" while several of them are
working. It would help if `agents.list` and `agent.status.changed` included them, with `terminalId: null`
and, if possible, a `kind` such as `'terminal' | 'structured'` plus the bot or coordinator that
owns them.

Workaround in this plugin: `workspace.list({ includeStatus: true })` marks such a workspace
`working` (or `permission`) with `terminalCount: 0`, so the dashboard shows one row per workspace,
named after it, with its `lastActivityAt`. It cannot tell how many agents run there, which bot owns
them, or when the state began.

## Notes

- Everything proposed is read-only except the optional `bot.open`.
- Happy to adjust names and shapes to match the existing `automation.*` and `agent.*` methods.
