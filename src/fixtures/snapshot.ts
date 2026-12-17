// Made-up data for tests, checks and screenshots. No real bot, workspace or path.
import type { Snapshot } from '../protocol'

const now = Date.UTC(2026, 0, 1, 12, 0, 0)

export const populated: Snapshot = {
  generatedAt: now,
  cli: { path: '/Applications/Orca.app/Contents/Resources/bin/orca', source: 'app-bundle' },
  botsError: null,
  bots: [
    {
      id: 'bot-1',
      name: 'Docs bot',
      paused: false,
      counts: { needsYou: 2, inProgress: 1, waiting: 0 },
      needsYou: [
        { number: 7, title: 'Approve the release notes draft' },
        { number: 5, title: 'Pick a name for the new guide' }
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
      stateStartedAt: now - 4 * 60_000,
      task: 'Fix the login redirect'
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
      stateStartedAt: now - 30_000,
      task: null
    }
  ],
  agentsError: null,
  workspacesScanned: 2
}

export const cliMissing: Snapshot = {
  ...populated,
  bots: null,
  botsError: 'orca CLI not found (orca)',
  cli: { path: 'orca', source: 'path' }
}

export const empty: Snapshot = { ...populated, bots: [], agents: [], workspacesScanned: 0 }
