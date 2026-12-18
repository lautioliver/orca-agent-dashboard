// The panel <-> worker contract, declared once: src/panel.tsx and src/worker.ts both read it.

/** Live workspaces (those with open terminals) asked for agents per build, the most recent first. */
export const MAX_WORKSPACES = 25
/** Items per bot that `orca bot item list` gives in one page: the needs-you list stops here. */
export const NEEDS_PAGE = 100

/** Bot item statuses as `orca bot item list` reports them. */
export type ItemStatus = 'needs_you' | 'in_progress' | 'waiting' | 'planned' | 'done' | 'cancelled'

/** What a needs-you item asks the person: each decision with its quick-reply labels. Read from
 * the item's `question` (`--ask` / `--option`); a question without decisions is one entry with
 * its text and no options. null when the item asks nothing. */
export type ItemQuestion = { prompt: string; options: string[] }[]

export interface BotCard {
  id: string
  name: string
  paused: boolean
  counts: { needsYou: number; inProgress: number; waiting: number }
  /** The items that need the person, newest change first. `at` is the item's last activity
   * (`lastActivityAt` from `orca bot item list`), null when the CLI gave none. `chatId` is the
   * bot chat the item belongs to (`chat.id`), which is what clicking the item opens; null when
   * the CLI gave none. `project` is the repository the item is about (`owner/repo`), read from
   * its linked PRs, workers' PRs and GitHub URLs; null when none names one. */
  needsYou: { number: number | null; title: string; at: number | null; question: ItemQuestion | null; chatId?: string | null; project?: string | null }[]
  /** Set when this bot's items could not be read; the card still shows. */
  error: string | null
  /** Changes when the bot's uploaded photo does; null for a mascot or no photo. The tab asks
   * `dashboard.avatar` for the image itself (the panel cannot draw it). */
  avatar?: string | null
}

export interface AgentRow {
  key: string
  workspaceId: string
  workspaceName: string
  branch: string | null
  terminalId: string | null
  title: string | null
  agent: string | null
  state: 'working' | 'blocked' | 'waiting' | 'done'
  stateStartedAt: number
  task: string | null
  /** `terminal`: from agents.list. `workspace`: a workspace Orca marks working with no terminal
   * open (a bot's worker, for one), known only from workspace.list; its time is the last activity. */
  source: 'terminal' | 'workspace'
}

/** Why bots could not be read; the panel words it in the person's language. */
export type CliError = { kind: 'not_found'; path: string } | { kind: 'failed'; detail: string }

export interface Snapshot {
  generatedAt: number
  /** null when the orca CLI could not be run: `botsError` says why. */
  bots: BotCard[] | null
  botsError: CliError | null
  /** Which orca CLI the worker ran, and how it found it. */
  cli: { path: string; source: 'setting' | 'app-bundle' | 'path' } | null
  agents: AgentRow[]
  /** Workspaces whose agents could not be read, with the first errors. */
  agentsFailed: { count: number; detail: string } | null
  /** Workspaces with open terminals that were asked for agents (capped at MAX_WORKSPACES). */
  workspacesScanned: number
  /** Workspaces with open terminals left unread because of the cap; 0 or absent when none. */
  workspacesSkipped?: number
}

/** What a click asks the worker to open. Each names things by the ids of the last snapshot; the
 * worker checks them against it before acting.
 * - `bot`: the bot's Home chat (`orca bot chats open … --focus`).
 * - `item`: the bot chat the item belongs to (Orca has no command to open an item by itself).
 * - `agent`: the agent's terminal (`terminal.focus`), or its workspace (`workspace.open`) when it
 *   has none or the terminal cannot be focused. */
export type OpenTarget =
  | { kind: 'bot'; botId: string }
  | { kind: 'item'; botId: string; chatId: string }
  | { kind: 'agent'; workspaceId: string; terminalId: string | null }

/** `opened` says what was shown; `error` is the CLI's or host's message, for the panel to word. */
export type OpenResult = { ok: true; opened: 'chat' | 'terminal' | 'workspace' } | { ok: false; error: string }

declare module 'orca' {
  interface PluginRequests {
    /** The last snapshot, or a fresh one when there is none yet. `locale` is the panel's
     * language, which the worker then uses for the status bar. */
    'dashboard.get': { input: { locale?: string }; output: Snapshot }
    /** Rebuilds the snapshot now and posts it to every open panel. */
    'dashboard.refresh': { input: { locale?: string }; output: Snapshot }
    /** A bot's uploaded photo as a PNG data URL, or null. `key` is the one the snapshot gave, so
     * a stale request gets null instead of another photo. */
    'dashboard.avatar': { input: { botId: string; key: string }; output: { dataUrl: string | null } }
    /** Opens what the person clicked: a bot's chat, an item's chat, or an agent's terminal or
     * workspace. Never throws for a failed open: `ok: false` carries why. */
    'dashboard.open': { input: OpenTarget; output: OpenResult }
  }
  interface PluginPanelEvents {
    /** Posted to every open panel after each rebuild. */
    'dashboard.updated': Snapshot
  }
}
