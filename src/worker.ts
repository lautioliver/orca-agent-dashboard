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
import type { AgentRow, BotCard, CliError, ItemQuestion, OpenResult, OpenTarget, Snapshot } from './protocol'
import { botsDirs, findAvatars, readAvatar, type AvatarFile } from './avatars'
import { pickLang, translator, type Lang } from './i18n'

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

/** The CLI could not be started at all: nothing at that path (or not on PATH). */
export class CliNotFound extends Error {
  constructor(readonly path: string) {
    super(`orca CLI not found (${path})`)
  }
}

export function cliError(error: unknown): CliError {
  if (error instanceof CliNotFound) return { kind: 'not_found', path: error.path }
  return { kind: 'failed', detail: error instanceof Error ? error.message : String(error) }
}

/** A `.cmd` script on Windows only runs through a shell. Windows paths ignore case, so `ORCA.CMD`
 * counts too. */
export function needsShell(cli: string, platform: NodeJS.Platform = process.platform): boolean {
  return platform === 'win32' && cli.toLowerCase().endsWith('.cmd')
}

/** Runs `orca <args> --json` and returns `result`, or throws with the CLI's own error. */
export const runCli: CliRunner = (cli, args) =>
  new Promise((resolve, reject) => {
    execFile(
      cli,
      [...args, '--json'],
      { timeout: CLI_TIMEOUT_MS, maxBuffer: 8 << 20, shell: needsShell(cli) },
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
        if (code === 'ENOENT') return reject(new CliNotFound(cli))
        reject(new Error(error?.message ?? (String(stderr).trim() || 'orca CLI returned no JSON')))
      }
    )
  })

type RawItem = { number?: number; title?: string; status?: string; lastActivityAt?: number; question?: unknown; chat?: { id?: unknown } | null; links?: unknown }

/** The decisions an item's `question` holds. Newer hosts send the ask itself (`ask.questions`, each
 * with `prompt` and `options[].label`); every host sends `text`, where Orca writes the context, then
 * each decision as its question line followed by one "   - label" line per option. Without
 * either, the text alone is the question. */
export function readQuestion(raw: unknown): ItemQuestion | null {
  if (!raw || typeof raw !== 'object') return null
  const q = raw as { text?: unknown; ask?: { questions?: unknown } }
  if (Array.isArray(q.ask?.questions)) {
    const decisions = q.ask.questions
      .map((d: { prompt?: unknown; options?: unknown }) => ({
        prompt: typeof d?.prompt === 'string' ? d.prompt.trim() : '',
        options: Array.isArray(d?.options) ? d.options.map((o: { label?: unknown }) => (typeof o?.label === 'string' ? o.label.trim() : '')).filter(Boolean) : []
      }))
      .filter((d) => d.prompt)
    if (decisions.length) return decisions
  }
  const text = typeof q.text === 'string' ? q.text.trim() : ''
  if (!text) return null
  const OPTION = /^\s+- (.+?)(?: \(recommended\))?(?:: .*)?$/
  const decisions = text
    .split(/\n\s*\n/)
    .map((block) => block.split('\n').filter((line) => line.trim()))
    .filter((lines) => lines.length > 1 && lines.slice(1).every((line) => OPTION.test(line)))
    .map(([head, ...rest]) => ({ prompt: head.trim().replace(/^\d+\.\s+/, ''), options: rest.map((line) => line.match(OPTION)![1].trim()) }))
  return decisions.length ? decisions : [{ prompt: text, options: [] }]
}
const REPO = /^([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)#\d+$/
const GITHUB_URL = /^https?:\/\/(?:www\.)?github\.com\/([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+?)(?:\.git)?(?:[/?#]|$)/

/** The repository an item is about (`owner/repo`), from its links: a linked PR first, then a
 * worker's PR, then a GitHub URL. null when no link names one. */
export function readProject(links: unknown): string | null {
  if (!Array.isArray(links)) return null
  const refs = (pick: (l: { kind?: unknown; ref?: unknown; pr?: { ref?: unknown } | null }) => unknown) =>
    links.map((l) => (l && typeof l === 'object' ? pick(l) : null)).filter((r): r is string => typeof r === 'string')
  const fromPr = [...refs((l) => (l.kind === 'pr' ? l.ref : null)), ...refs((l) => (l.kind === 'dispatch' ? l.pr?.ref : null))]
  for (const ref of fromPr) {
    const m = ref.match(REPO) ?? ref.match(GITHUB_URL)
    if (m) return m[1]
  }
  for (const ref of refs((l) => (l.kind === 'url' ? l.ref : null))) {
    const m = ref.match(GITHUB_URL)
    if (m) return m[1]
  }
  return null
}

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
        .map((item) => ({
          number: item.number ?? null,
          title: item.title?.trim() ?? '',
          at: typeof item.lastActivityAt === 'number' ? item.lastActivityAt : null,
          question: readQuestion(item.question),
          chatId: typeof item.chat?.id === 'string' && item.chat.id ? item.chat.id : null,
          project: readProject(item.links)
        }))
    } catch (error) {
      card.error = (error as Error).message
    }
    return card
  })
}

export async function readAgents(orca: OrcaWorkerApi): Promise<{ agents: AgentRow[]; scanned: number; failed: Snapshot['agentsFailed'] }> {
  const { workspaces } = await orca.host.call('workspace.list', { includeStatus: true })
  // A workspace that Orca marks working (or waiting for a permission) with no terminal open is
  // an agent Orca runs outside a terminal, such as a bot's worker: agents.list does not report
  // those, so they get one row from the workspace's own status.
  const headless = workspaces.filter((w) => (w.status?.terminalCount ?? 0) === 0 && (w.status?.state === 'working' || w.status?.state === 'permission'))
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
          task: a.task?.title ?? null,
          source: 'terminal'
        })
      }
    } catch (error) {
      failures.push(`${w.name}: ${(error as Error).message}`)
    }
  })
  for (const w of headless) {
    rows.push({
      key: `${w.id}:workspace`,
      workspaceId: w.id,
      workspaceName: w.name,
      branch: w.branch,
      terminalId: null,
      title: null,
      agent: null,
      state: w.status?.state === 'permission' ? 'waiting' : 'working',
      // Orca gives the workspace's last activity, not when this state began.
      stateStartedAt: w.status?.lastActivityAt ?? Date.now(),
      task: null,
      source: 'workspace'
    })
  }
  const order = { blocked: 0, waiting: 1, working: 2, done: 3 } as const
  rows.sort((a, b) => order[a.state] - order[b.state] || b.stateStartedAt - a.stateStartedAt)
  return {
    agents: rows,
    scanned: live.length,
    failed: failures.length ? { count: failures.length, detail: failures.slice(0, 3).join('; ') } : null
  }
}

type RawChat = { id?: unknown; home?: boolean; homeOf?: string; closed?: boolean }

/** The chat a click on a bot opens: its Home chat (the person's own first), else its newest open
 * chat. null when the bot has no open chat. */
export function pickBotChat(chats: RawChat[]): string | null {
  const open = chats.filter((c) => typeof c.id === 'string' && c.id && !c.closed)
  const home = open.find((c) => c.home && c.homeOf === 'owner') ?? open.find((c) => c.home)
  return ((home ?? open[0])?.id as string | undefined) ?? null
}

/** Opens what the person clicked. Every id is checked against the snapshot the panel drew from,
 * so a click can only open a bot, chat, workspace or terminal the dashboard listed. */
export async function openTarget(orca: OrcaWorkerApi, target: OpenTarget, snapshot: Snapshot | null, cli: string, run: CliRunner): Promise<OpenResult> {
  const fail = (error: unknown): OpenResult => ({ ok: false, error: error instanceof Error ? error.message : String(error) })
  if (!snapshot) return fail('nothing listed yet')
  try {
    if (target.kind === 'agent') {
      const row = snapshot.agents.find((a) => a.workspaceId === target.workspaceId && (target.terminalId === null || a.terminalId === target.terminalId))
      if (!row) return fail('that agent is no longer listed')
      if (row.terminalId && target.terminalId) {
        try {
          await orca.host.call('terminal.focus', { terminalId: row.terminalId })
          return { ok: true, opened: 'terminal' }
        } catch (error) {
          orca.log(`terminal.focus failed, opening the workspace: ${(error as Error).message}`)
        }
      }
      await orca.host.call('workspace.open', { workspaceId: row.workspaceId })
      return { ok: true, opened: 'workspace' }
    }
    const bot = (snapshot.bots ?? []).find((b) => b.id === target.botId)
    if (!bot) return fail('that bot is no longer listed')
    let chatId: string | null
    if (target.kind === 'item') {
      chatId = bot.needsYou.some((item) => item.chatId === target.chatId) ? target.chatId : null
      if (!chatId) return fail('that item is no longer listed')
    } else {
      const listed = (await run(cli, ['bot', 'chats', '--bot', bot.name])) as { chats?: RawChat[] }
      chatId = pickBotChat(listed.chats ?? [])
      if (!chatId) return fail(`${bot.name} has no open chat`)
    }
    // Ids come from the CLI itself; still, never pass one that the CLI could read as a flag.
    if (!/^[A-Za-z0-9][\w:.-]*$/.test(chatId)) return fail(`not a chat id: ${chatId}`)
    await run(cli, ['bot', 'chats', 'open', chatId, '--bot', bot.name, '--focus'])
    return { ok: true, opened: 'chat' }
  } catch (error) {
    return fail(error instanceof CliNotFound ? `orca CLI not found (${error.path})` : error)
  }
}

/** Timers of the running worker, cleared by `deactivate`. */
const timers = new Set<() => void>()

export default function activate(orca: OrcaWorkerApi): void {
  start(orca)
}

/** `activate` with the CLI runner and app path injectable, for tests. */
export function start(
  orca: OrcaWorkerApi,
  deps: { run?: CliRunner; resourcesPath?: string; systemLocale?: string; botsDirs?: string[] } = {}
): void {
  const run = deps.run ?? runCli
  const resourcesPath = deps.resourcesPath ?? (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath
  let last: Snapshot | null = null
  let building: Promise<Snapshot> | null = null
  let again = false
  let debounce: ReturnType<typeof setTimeout> | null = null
  let poll: ReturnType<typeof setInterval> | null = null
  /** Bot id → uploaded photo, from the last build. */
  let avatars = new Map<string, AvatarFile>()

  async function build(): Promise<Snapshot> {
    const settingPath = await orca.settings.get('orcaCliPath').catch(() => undefined)
    const cli = resolveCli(settingPath, resourcesPath)
    const [bots, agents] = await Promise.all([
      readBots(cli.path, run).then(
        (value) => ({ value, error: null as CliError | null }),
        (error: unknown) => ({ value: null, error: cliError(error) })
      ),
      readAgents(orca).catch((error: Error) => ({ agents: [], scanned: 0, failed: { count: 0, detail: error.message } })),
      findAvatars(deps.botsDirs ?? botsDirs())
        .then((found) => (avatars = found))
        .catch(() => undefined)
    ])
    for (const bot of bots.value ?? []) bot.avatar = avatars.get(bot.id)?.key ?? null
    return {
      generatedAt: Date.now(),
      bots: bots.value,
      botsError: bots.error,
      cli,
      agents: agents.agents,
      agentsFailed: agents.failed,
      workspacesScanned: agents.scanned
    }
  }

  /** The language for the status bar and command: the setting, else the last panel's, else the system's. */
  let panelLocale: string | null = null
  async function lang(): Promise<Lang> {
    const setting = await orca.settings.get('language').catch(() => undefined)
    return pickLang(setting, panelLocale, deps.systemLocale ?? Intl.DateTimeFormat().resolvedOptions().locale, process.env.LANG)
  }

  async function updateStatusBar(snapshot: Snapshot): Promise<void> {
    const t = translator(await lang())
    const waiting = (snapshot.bots ?? []).filter((b) => b.counts.needsYou > 0)
    const error = snapshot.botsError
    const detail = error ? (error.kind === 'not_found' ? `orca CLI not found (${error.path})` : error.detail) : ''
    await orca.host
      .call('statusBar.update', {
        id: STATUS_ITEM,
        text: error ? t('status.unknown') : waiting.length ? t('status.needs', { count: waiting.length }) : t('status.allClear'),
        tone: !error && waiting.length ? 'warning' : 'neutral',
        tooltip: error
          ? t('status.tooltipError', { detail })
          : waiting.length
            ? waiting.map((b) => t('status.tooltipLine', { bot: b.name, count: b.counts.needsYou })).join('\n')
            : t('status.tooltipClear')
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

  const notePanel = (input: { locale?: string } | undefined) => {
    if (input?.locale && input.locale !== panelLocale) {
      panelLocale = input.locale
      if (last) void updateStatusBar(last)
    }
  }
  orca.panels.handle('dashboard.avatar', async ({ botId, key }) => {
    const file = avatars.get(botId)
    if (!file || file.key !== key) return { dataUrl: null }
    return { dataUrl: await readAvatar(file).catch(() => null) }
  })
  orca.panels.handle('dashboard.open', async (target) => {
    const cli = resolveCli(await orca.settings.get('orcaCliPath').catch(() => undefined), resourcesPath)
    return openTarget(orca, target, last, cli.path, run)
  })
  orca.panels.handle('dashboard.get', async (input) => {
    notePanel(input)
    return last ?? refresh()
  })
  orca.panels.handle('dashboard.refresh', async (input) => {
    notePanel(input)
    return refresh()
  })
  orca.commands.register('refresh', async () => {
    const s = await refresh()
    const t = translator(await lang())
    if (s.botsError) return t('command.failed', { detail: s.botsError.kind === 'not_found' ? `orca CLI not found (${s.botsError.path})` : s.botsError.detail })
    return t('command.refreshed', { count: (s.bots ?? []).filter((b) => b.counts.needsYou > 0).length })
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
