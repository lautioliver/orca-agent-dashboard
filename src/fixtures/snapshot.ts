// Made-up data for tests, checks and screenshots. No real bot, workspace or path.
import type { Snapshot } from '../protocol'

// Times are relative to when the fixture loads, so checks and screenshots read "3 min ago".
const now = Date.now()

export const populated: Snapshot = {
  generatedAt: now - 20_000,
  cli: { path: '/Applications/Orca.app/Contents/Resources/bin/orca', source: 'app-bundle' },
  botsError: null,
  bots: [
    {
      id: 'bot-1',
      name: 'Docs bot',
      paused: false,
      counts: { needsYou: 2, inProgress: 1, waiting: 0 },
      needsYou: [
        {
          number: 7,
          title: 'Approve the release notes draft',
          at: now - 2 * 60_000,
          question: [{ prompt: 'Publish it with the known issues section, or wait for QA?', options: ['Publish now', 'Wait for QA'] }],
          chatId: 'chat-docs-home',
          project: 'example-org/handbook'
        },
        { number: 5, title: 'Pick a name for the new guide, the one that explains how to set up a bot from scratch', at: now - 25 * 60_000, question: null }
      ],
      error: null
    },
    {
      id: 'bot-2',
      name: 'Triage bot',
      paused: false,
      counts: { needsYou: 0, inProgress: 3, waiting: 1 },
      needsYou: [],
      error: null
    },
    {
      id: 'bot-3',
      name: 'Weekend bot',
      paused: true,
      counts: { needsYou: 0, inProgress: 0, waiting: 0 },
      needsYou: [],
      error: null
    }
  ],
  agents: [
    {
      key: 'ws-1:t1',
      workspaceId: 'ws-1',
      workspaceName: 'fix-login',
      branch: 'fix-login',
      terminalId: 't1',
      title: 'claude',
      agent: 'claude',
      state: 'blocked',
      stateStartedAt: now - 3 * 60_000,
      task: 'Fix the login redirect',
      source: 'terminal'
    },
    {
      key: 'ws-2:t2',
      workspaceId: 'ws-2',
      workspaceName: 'docs-site',
      branch: 'main',
      terminalId: 't2',
      title: 'codex',
      agent: 'codex',
      state: 'working',
      stateStartedAt: now - 2 * 3600_000,
      task: null,
      source: 'terminal'
    },
    {
      key: 'ws-3:t3',
      workspaceId: 'ws-3',
      workspaceName: 'release-notes',
      branch: 'release-notes',
      terminalId: 't3',
      title: 'claude',
      agent: 'claude',
      state: 'done',
      stateStartedAt: now - 5 * 3600_000,
      task: 'Draft the release notes',
      source: 'terminal'
    },
    {
      key: 'ws-4:workspace',
      workspaceId: 'ws-4',
      workspaceName: 'Weekly report',
      branch: 'weekly-report',
      terminalId: null,
      title: null,
      agent: null,
      state: 'working',
      stateStartedAt: now - 40_000,
      task: null,
      source: 'workspace'
    }
  ],
  agentsFailed: null,
  workspacesScanned: 2
}

export const cliMissing: Snapshot = {
  ...populated,
  bots: null,
  botsError: { kind: 'not_found', path: 'orca' },
  cli: { path: 'orca', source: 'path' }
}

export const empty: Snapshot = { ...populated, bots: [], agents: [], workspacesScanned: 0 }

/** Nothing needs the person and no agent is working: only a finished one. */
export const calm: Snapshot = {
  ...populated,
  bots: populated.bots!.map((b) => ({ ...b, counts: { ...b.counts, needsYou: 0 }, needsYou: [] })),
  agents: [populated.agents[2]]
}
