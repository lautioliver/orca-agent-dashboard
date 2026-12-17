// The plugin's worker. It builds one snapshot of the person's bots and live agents:
// - bots and their items come from the `orca` CLI (the plugin host API exposes no bots), run with
//   child_process;
// - live agents come from the host API (`workspace.list` with status, then `agents.list`).
// Nothing about the person is hard-coded: bot names, workspaces and the CLI path are read at
// run time.
import type { OrcaWorkerApi } from 'orca/worker'
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { AgentRow, BotCard, Snapshot } from './protocol'

const STATUS_ITEM = 'needs-you'
const MAX_WORKSPACES = 25
const CLI_TIMEOUT_MS = 20_000
const BOT_CONCURRENCY = 4

type CliSource = 'setting' | 'app-bundle' | 'path'
type Cli = { path: string; source: CliSource }

/** Finds the orca CLI: the person's setting, then the one inside the running app, then PATH. */
export function resolveCli(setting: unknown, resourcesPath: string | undefined, exists = existsSync): Cli {
  if (typeof setting === 'string' && setting.trim() !== '') return { path: setting.trim(), source: 'setting' }
  if (resourcesPath) {
    for (const name of ['orca', 'orca.cmd', 'orca.exe']) {
      const candidate = join(resourcesPath, 'bin', name)
      if (exists(candidate)) return { path: candidate, source: 'app-bundle' }
    }
  }
  return { path: 'orca', source: 'path' }
}

type CliRunner = (cli: string, args: string[]) => Promise<unknown>

/** Runs `orca <args> --json` and returns `result`, or throws with the CLI's own error. */
export const runCli: CliRunner = (cli, args) =>
  new Promise((resolve, reject) => {
    execFile(
      cli,
      [...args, '--json'],
      { timeout: CLI_TIMEOUT_MS, maxBuffer: 8 << 20, shell: process.platform === 'win32' && cli.endsWith('.cmd') },
      (error, stdout, stderr) => {
        let parsed: { ok?: boolean; result?: unknown; error?: { code?: string; message?: string } } | null = null
        try {
          parsed = JSON.parse(String(stdout))
        } catch {
          parsed = null
        }
        if (parsed?.ok) return resolve(parsed.result)
        if (parsed?.error) return reject(new Error(`${parsed.error.code ?? 'error'}: ${parsed.error.message ?? ''}`.trim()))
        const code = (error as NodeJS.ErrnoException | null)?.code
        if (code === 'ENOENT') return reject(new Error(`orca CLI not found (${cli})`))
        reject(new Error(error?.message ?? (String(stderr).trim() || 'orca CLI returned no JSON')))
      }
    )
  })

type RawItem = { number?: number; title?: string; status?: string }
type RawBot = { id: string; name: string; paused?: boolean }

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length)
  let next = 0
  const lanes = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++
      out[i] = await fn(items[i])
    }
  })
  await Promise.all(lanes)
  return out
}

export async function readBots(cli: string, run: CliRunner = runCli): Promise<BotCard[]> {
  const list = (await run(cli, ['bot', 'list'])) as { bots?: RawBot[] }
  const bots = list.bots ?? []
  return mapLimit(bots, BOT_CONCURRENCY, async (bot): Promise<BotCard> => {
    const card: BotCard = {
      id: bot.id,
      name: bot.name,
      paused: Boolean(bot.paused),
      counts: { needsYou: 0, inProgress: 0, waiting: 0 },
      needsYou: [],
      error: null
    }
    try {
      // --status needs_you lists every item that waits on the person (100 is the CLI's page max);
      // `counts` covers all statuses, so one call gives the three numbers.
      const res = (await run(cli, ['bot', 'item', 'list', '--bot', bot.name, '--status', 'needs_you', '--limit', '100'])) as {
        items?: RawItem[]
        counts?: Record<string, number>
      }
      const counts = res.counts ?? {}
      card.counts = {
        needsYou: counts.needs_you ?? 0,
        inProgress: counts.in_progress ?? 0,
        waiting: counts.waiting ?? 0
      }
      card.needsYou = (res.items ?? [])
        .filter((item) => item.status === 'needs_you')
        .map((item) => ({ number: item.number ?? null, title: item.title ?? '(untitled)' }))
    } catch (error) {
      card.error = (error as Error).message
    }
    return card
  })
}

export async function readAgents(orca: OrcaWorkerApi): Promise<{ agents: AgentRow[]; scanned: number; error: string | null }> {
  const { workspaces } = await orca.host.call('workspace.list', { includeStatus: true })
  const live = workspaces
    .filter((w) => (w.status?.terminalCount ?? 0) > 0)
    .sort((a, b) => (b.status?.lastActivityAt ?? 0) - (a.status?.lastActivityAt ?? 0))
    .slice(0, MAX_WORKSPACES)
  const failures: string[] = []
  const rows: AgentRow[] = []
  await mapLimit(live, 6, async (w) => {
    try {
      const { agents } = await orca.host.call('agents.list', { workspaceId: w.id })
      for (const a of agents) {
        rows.push({
          key: `${w.id}:${a.terminalId ?? a.sessionId ?? rows.length}`,
          workspaceId: w.id,
          workspaceName: w.name,
          branch: w.branch,
          terminalId: a.terminalId,
          title: a.title,
          agent: a.agent,
          state: a.state,
          stateStartedAt: a.stateStartedAt,
          task: a.task?.title ?? null
        })
      }
    } catch (error) {
      failures.push(`${w.name}: ${(error as Error).message}`)
    }
  })
  const order = { blocked: 0, waiting: 1, working: 2, done: 3 } as const
  rows.sort((a, b) => order[a.state] - order[b.state] || b.stateStartedAt - a.stateStartedAt)
  return {
    agents: rows,
    scanned: live.length,
    error: failures.length ? `${failures.length} workspace(s) could not be read: ${failures.slice(0, 3).join('; ')}` : null
  }
}

/** Timers of the running worker, cleared by `deactivate`. */
const timers = new Set<() => void>()

export default function activate(orca: OrcaWorkerApi): void {
  start(orca)
}

/** `activate` with the CLI runner and app path injectable, for tests. */
export function start(orca: OrcaWorkerApi, deps: { run?: CliRunner; resourcesPath?: string } = {}): void {
  const run = deps.run ?? runCli
  const resourcesPath = deps.resourcesPath ?? (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath
  let last: Snapshot | null = null
  let building: Promise<Snapshot> | null = null
  let again = false
  let debounce: ReturnType<typeof setTimeout> | null = null
  let poll: ReturnType<typeof setInterval> | null = null

  async function build(): Promise<Snapshot> {
    const settingPath = await orca.settings.get('orcaCliPath').catch(() => undefined)
    const cli = resolveCli(settingPath, resourcesPath)
    const [bots, agents] = await Promise.all([
      readBots(cli.path, run).then(
        (value) => ({ value, error: null as string | null }),
        (error: Error) => ({ value: null, error: error.message })
      ),
      readAgents(orca).catch((error: Error) => ({ agents: [], scanned: 0, error: error.message }))
    ])
    return {
      generatedAt: Date.now(),
      bots: bots.value,
      botsError: bots.error,
      cli,
      agents: agents.agents,
      agentsError: agents.error,
      workspacesScanned: agents.scanned
    }
  }

  async function updateStatusBar(snapshot: Snapshot): Promise<void> {
    const waiting = (snapshot.bots ?? []).filter((b) => b.counts.needsYou > 0)
    const items = waiting.reduce((n, b) => n + b.counts.needsYou, 0)
    const text = waiting.length === 0 ? 'Bots: all clear' : `${waiting.length} bot${waiting.length === 1 ? '' : 's'} need${waiting.length === 1 ? 's' : ''} you`
    const tooltip = snapshot.botsError
      ? `Agent Dashboard: ${snapshot.botsError}`
      : waiting.length === 0
        ? 'No bot is waiting on you'
        : waiting.map((b) => `${b.name}: ${b.counts.needsYou}`).join('\n') + `\n(${items} item${items === 1 ? '' : 's'})`
    await orca.host
      .call('statusBar.update', {
        id: STATUS_ITEM,
        text: snapshot.botsError ? 'Bots: ?' : text,
        tone: snapshot.botsError ? 'neutral' : waiting.length ? 'warning' : 'neutral',
        tooltip
      })
      .catch((error: Error) => orca.log(`statusBar.update failed: ${error.message}`))
  }

  /** Rebuilds once at a time; a request that lands mid-build runs one more build after it. */
  function refresh(): Promise<Snapshot> {
    if (building) {
      again = true
      return building
    }
    building = (async () => {
      try {
        let snapshot: Snapshot
        do {
          again = false
          snapshot = await build()
        } while (again)
        last = snapshot
        orca.panels.post('dashboard.updated', snapshot)
        await updateStatusBar(snapshot)
        return snapshot
      } finally {
        building = null
      }
    })()
    return building
  }

  const stopDebounce = () => debounce && clearTimeout(debounce)
  const stopPoll = () => poll && clearInterval(poll)

  function refreshSoon(): void {
    if (debounce) clearTimeout(debounce)
    timers.add(stopDebounce)
    debounce = setTimeout(() => {
      debounce = null
      timers.delete(stopDebounce)
      void refresh().catch((error: Error) => orca.log(`refresh failed: ${error.message}`))
    }, 1500)
  }

  async function startPolling(): Promise<void> {
    if (poll) clearInterval(poll)
    poll = null
    const seconds = Number(await orca.settings.get('refreshSeconds').catch(() => 60))
    if (Number.isFinite(seconds) && seconds > 0) {
      poll = setInterval(refreshSoon, Math.max(15, seconds) * 1000)
      timers.add(stopPoll)
    }
  }

  orca.panels.handle('dashboard.get', async () => last ?? refresh())
  orca.panels.handle('dashboard.refresh', async () => refresh())
  orca.commands.register('refresh', async () => {
    const s = await refresh()
    const n = (s.bots ?? []).filter((b) => b.counts.needsYou > 0).length
    return s.botsError ? `Agent Dashboard: ${s.botsError}` : `Agent Dashboard refreshed: ${n} bot(s) need you`
  })
  orca.events.on('agent.status.changed', () => refreshSoon())
  orca.settings.onDidChange(({ key }) => {
    if (key === 'refreshSeconds') void startPolling()
    refreshSoon()
  })

  void startPolling()
  refreshSoon()
}

export function deactivate(): void {
  for (const stop of timers) stop()
  timers.clear()
}
