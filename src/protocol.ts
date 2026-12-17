// The panel <-> worker contract, declared once: src/panel.tsx and src/worker.ts both read it.
export {}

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
   * (`lastActivityAt` from `orca bot item list`), null when the CLI gave none. */
  needsYou: { number: number | null; title: string; at: number | null; question: ItemQuestion | null }[]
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
  /** Workspaces with open terminals that were asked for agents (capped). */
  workspacesScanned: number
}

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
  }
  interface PluginPanelEvents {
    /** Posted to every open panel after each rebuild. */
    'dashboard.updated': Snapshot
  }
}
