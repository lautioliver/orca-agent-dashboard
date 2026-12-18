// Runs the worker over a mock host with a fake orca CLI: no real CLI or bot is touched.
import { assert, hostError, mockHost, mountWorker, test } from 'orca/testing'
import { CliNotFound, deactivate, needsShell, pickBotChat, readProject, readQuestion, resolveCli, start } from './worker'
import type { Snapshot } from './protocol'

const items: Record<string, unknown> = {
  'Docs bot': {
    items: [{ number: 7, title: 'Approve the release notes draft', status: 'needs_you', lastActivityAt: 1_700_000_000_000, question: { eventId: 'e1', text: 'Ship it?\n   - Yes\n   - No' }, chat: { id: 'chat-task', kind: 'chat', title: 'Release notes' }, links: [{ kind: 'dispatch', ref: 'ctx_1' }, { kind: 'pr', ref: 'example-org/handbook#12' }] }],
    counts: { needs_you: 1, in_progress: 2, waiting: 1, done: 9 }
  },
  'Triage bot': { items: [], counts: { in_progress: 1 } }
}

function fakeCli(calls: string[][]) {
  return async (_cli: string, args: string[]) => {
    calls.push(args)
    if (args.join(' ') === 'bot list') return { bots: [{ id: 'b1', name: 'Docs bot' }, { id: 'b2', name: 'Triage bot' }, { id: 'b3', name: 'Broken bot' }] }
    if (args.join(' ') === 'bot chats --bot Docs bot') {
      return { chats: [{ id: 'chat-old', home: true, homeOf: 'owner', closed: true }, { id: 'chat-task', home: false }, { id: 'chat-home', home: true, homeOf: 'owner', closed: false }] }
    }
    if (args.join(' ') === 'bot chats --bot Triage bot') return { chats: [] }
    if (args.join(' ') === 'bot chats --bot Broken bot') return { chats: [{ id: '--environment=elsewhere', home: true }] }
    if (args[0] === 'bot' && args[1] === 'chats' && args[2] === 'open') return { opened: true }
    if (args[0] === 'bot' && args[1] === 'item') {
      const name = args[args.indexOf('--bot') + 1]
      if (!(name in items)) throw new Error('invalid_argument: No bot named ' + name)
      return items[name]
    }
    throw new Error('unexpected ' + args.join(' '))
  }
}

const host = () =>
  mockHost({
    results: {
      'workspace.list': {
        truncated: false,
        workspaces: [
          { id: 'ws-1', kind: 'worktree', name: 'fix-login', path: '/x/fix-login', branch: 'fix-login', hostId: 'local', status: { state: 'working', unread: false, terminalCount: 1, lastActivityAt: 2 } },
          { id: 'ws-2', kind: 'worktree', name: 'idle', path: '/x/idle', branch: 'idle', hostId: 'local', status: { state: 'inactive', unread: false, terminalCount: 0, lastActivityAt: 1 } },
          { id: 'ws-3', kind: 'worktree', name: 'Release notes worker', path: '/x/rn', branch: 'release-notes', hostId: 'local', status: { state: 'working', unread: false, terminalCount: 0, lastActivityAt: 7 } }
        ]
      },
      'agents.list': { agents: [{ terminalId: 't1', title: 'claude', agent: 'claude', state: 'blocked', stateStartedAt: 5, task: { title: 'Fix it' } }] },
      'statusBar.update': { ok: true }
    }
  })

test('builds bot cards from the CLI and agents from the host, and updates the status bar', async () => {
  const calls: string[][] = []
  const h = host()
  const worker = await mountWorker({ default: (orca) => start(orca, { run: fakeCli(calls), systemLocale: 'en-US', botsDirs: [] }), deactivate }, { host: h, events: ['agent.status.changed'], commands: ['refresh'] })
  const snap = (await worker.request('dashboard.refresh')) as Snapshot
  assert.equal(snap.botsError, null)
  const [docs, triage, broken] = snap.bots ?? []
  assert.deepEqual(docs.counts, { needsYou: 1, inProgress: 2, waiting: 1 })
  assert.deepEqual(docs.needsYou, [
    { number: 7, title: 'Approve the release notes draft', at: 1_700_000_000_000, question: [{ prompt: 'Ship it?', options: ['Yes', 'No'] }], chatId: 'chat-task', project: 'example-org/handbook' }
  ])
  assert.deepEqual(triage.counts, { needsYou: 0, inProgress: 1, waiting: 0 })
  assert.match(broken.error ?? '', /No bot named Broken bot/)
  // Only the workspace with terminals is asked for agents.
  assert.deepEqual(h.callsOf('agents.list'), [{ workspaceId: 'ws-1' }])
  assert.equal(snap.agents.length, 2)
  assert.equal(snap.agents[0].task, 'Fix it')
  assert.equal(snap.agents[0].workspaceName, 'fix-login')
  // A workspace working with no terminal (a bot's worker) shows from its own status.
  assert.deepEqual(
    { name: snap.agents[1].workspaceName, state: snap.agents[1].state, at: snap.agents[1].stateStartedAt, source: snap.agents[1].source },
    { name: 'Release notes worker', state: 'working', at: 7, source: 'workspace' }
  )
  assert.equal(worker.posts.at(-1)?.event, 'dashboard.updated')
  const bar = h.callsOf('statusBar.update').at(-1) as { text: string; tone: string }
  assert.equal(bar.text, '1 bot needs you')
  assert.equal(bar.tone, 'warning')
  // A panel in Spanish switches the status bar to Spanish.
  await worker.request('dashboard.get', { locale: 'es-AR' })
  const barEs = h.callsOf('statusBar.update').at(-1) as { text: string }
  assert.equal(barEs.text, '1 bot te necesita')
  assert.equal(await worker.command('refresh'), 'Agent Dashboard actualizado: 1 bot te necesita')
  assert.deepEqual(worker.refusals, [])
  await worker.deactivate()
})

test('reports a missing CLI instead of failing the whole snapshot', async () => {
  const worker = await mountWorker(
    { default: (orca) => start(orca, { run: async () => { throw new CliNotFound('orca') }, botsDirs: [] }), deactivate },
    { host: host(), events: ['agent.status.changed'], commands: ['refresh'] }
  )
  const snap = (await worker.request('dashboard.refresh')) as Snapshot
  assert.equal(snap.bots, null)
  assert.deepEqual(snap.botsError, { kind: 'not_found', path: 'orca' })
  assert.equal(snap.agents.length, 2)
  await worker.deactivate()
})

test('resolveCli prefers the setting, then the app bundle, then PATH', () => {
  assert.deepEqual(resolveCli(' /opt/orca ', '/App/Resources', () => true), { path: '/opt/orca', source: 'setting' })
  assert.deepEqual(resolveCli('', '/App/Resources', (p) => p === '/App/Resources/bin/orca'), { path: '/App/Resources/bin/orca', source: 'app-bundle' })
  assert.deepEqual(resolveCli(undefined, '/App/Resources', () => false), { path: 'orca', source: 'path' })
  assert.deepEqual(resolveCli(undefined, undefined), { path: 'orca', source: 'path' })
})

test('sends each bot’s uploaded photo key with the snapshot and the photo only on request', async () => {
  const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const root = mkdtempSync(join(tmpdir(), 'agent-dashboard-bots-'))
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('fake image body')])
  const bot = (folder: string, meta: object, photo?: Buffer) => {
    mkdirSync(join(root, folder))
    writeFileSync(join(root, folder, 'bot.json'), JSON.stringify(meta))
    if (photo) writeFileSync(join(root, folder, 'avatar.png'), photo)
  }
  bot('docs', { id: 'b1', avatar: 'upload:abc', avatarRevision: 2 }, png)
  bot('triage', { id: 'b2', avatar: 'mascot:D1' }, png) // a mascot: Orca draws it, no photo
  mkdirSync(join(root, 'not-a-bot'))
  try {
    const worker = await mountWorker(
      { default: (orca) => start(orca, { run: fakeCli([]), botsDirs: [join(root, 'missing'), root] }), deactivate },
      { host: host(), events: ['agent.status.changed'], commands: ['refresh'] }
    )
    const snap = (await worker.request('dashboard.refresh')) as Snapshot
    const [docs, triage, broken] = snap.bots ?? []
    assert.match(docs.avatar ?? '', /^upload:abc:2:/)
    assert.equal(triage.avatar, null)
    assert.equal(broken.avatar, null)
    assert.ok(!JSON.stringify(snap).includes('base64'), 'no image data in the snapshot')
    const photo = (await worker.request('dashboard.avatar', { botId: 'b1', key: docs.avatar! })) as { dataUrl: string | null }
    assert.equal(photo.dataUrl, `data:image/png;base64,${png.toString('base64')}`)
    assert.deepEqual(await worker.request('dashboard.avatar', { botId: 'b1', key: 'upload:old' }), { dataUrl: null })
    assert.deepEqual(await worker.request('dashboard.avatar', { botId: 'b2', key: 'mascot:D1' }), { dataUrl: null })
    await worker.deactivate()
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('looks for bots in Orca’s data folder, then ~/.orca', async () => {
  const { botsDirs } = await import('./avatars')
  assert.deepEqual(botsDirs({ ORCA_USER_DATA_PATH: '/data/orca' }, '/home/x'), ['/data/orca/bots', '/home/x/.orca/bots'])
  assert.deepEqual(botsDirs({}, '/home/x'), ['/home/x/.orca/bots'])
  assert.deepEqual(botsDirs({ ORCA_USER_DATA_PATH: '/home/x/.orca' }, '/home/x'), ['/home/x/.orca/bots'])
})

test('reads what an item asks: the ask itself, the text Orca writes for it, or plain text', () => {
  // A host that sends the ask: its decisions and option labels.
  assert.deepEqual(
    readQuestion({ eventId: 'e', text: 'ignored', ask: { context: 'QA is out.', questions: [{ prompt: 'Merge now?', options: [{ label: 'Merge', detail: 'today' }, { label: 'Wait' }], recommended: 1 }] } }),
    [{ prompt: 'Merge now?', options: ['Merge', 'Wait'] }]
  )
  // The text Orca writes for an ask: context, then each decision with "   - label" lines.
  const text = 'The reviewer is out until Monday.\n\n1. Merge without the review?\n   - Merge now\n   - Wait for Monday (recommended): safer\n\n2. Tag a release?\n   - Yes\n   - No'
  assert.deepEqual(readQuestion({ eventId: 'e', text }), [
    { prompt: 'Merge without the review?', options: ['Merge now', 'Wait for Monday'] },
    { prompt: 'Tag a release?', options: ['Yes', 'No'] }
  ])
  // A question with no options is its text.
  assert.deepEqual(readQuestion({ eventId: 'e', text: 'Which logo do you prefer?' }), [{ prompt: 'Which logo do you prefer?', options: [] }])
  // No question.
  assert.equal(readQuestion(null), null)
  assert.equal(readQuestion(undefined), null)
  assert.equal(readQuestion({ eventId: 'e', text: '  ' }), null)
})

test('a click on a bot opens its Home chat, and one on an item opens the item’s chat', async () => {
  const calls: string[][] = []
  const worker = await mountWorker({ default: (orca) => start(orca, { run: fakeCli(calls), botsDirs: [] }), deactivate }, { host: host(), events: ['agent.status.changed'], commands: ['refresh'] })
  await worker.request('dashboard.refresh')
  const opens = () => calls.filter((args) => args[1] === 'chats').map((args) => args.join(' '))

  calls.length = 0
  assert.deepEqual(await worker.request('dashboard.open', { kind: 'bot', botId: 'b1' }), { ok: true, opened: 'chat' })
  // The open Home chat, not the closed one or the task chat.
  assert.deepEqual(opens(), ['bot chats --bot Docs bot', 'bot chats open chat-home --bot Docs bot --focus'])

  calls.length = 0
  assert.deepEqual(await worker.request('dashboard.open', { kind: 'item', botId: 'b1', chatId: 'chat-task' }), { ok: true, opened: 'chat' })
  assert.deepEqual(opens(), ['bot chats open chat-task --bot Docs bot --focus'])

  // Only ids the dashboard listed: an unknown chat, bot, or a bot with no chat opens nothing.
  calls.length = 0
  const notListed = (await worker.request('dashboard.open', { kind: 'item', botId: 'b1', chatId: 'chat-elsewhere' })) as { ok: boolean }
  assert.equal(notListed.ok, false)
  assert.equal(((await worker.request('dashboard.open', { kind: 'bot', botId: 'nope' })) as { ok: boolean }).ok, false)
  assert.deepEqual(opens(), [])
  const noChat = (await worker.request('dashboard.open', { kind: 'bot', botId: 'b2' })) as { ok: boolean; error: string }
  assert.deepEqual(noChat, { ok: false, error: 'Triage bot has no open chat' })
  assert.deepEqual(opens(), ['bot chats --bot Triage bot'])
  // A chat id that reads like a flag is never passed on.
  calls.length = 0
  assert.equal(((await worker.request('dashboard.open', { kind: 'bot', botId: 'b3' })) as { ok: boolean }).ok, false)
  assert.deepEqual(opens(), ['bot chats --bot Broken bot'])
  assert.deepEqual(worker.refusals, [])
  await worker.deactivate()
})

test('a click on an agent focuses its terminal, else opens its workspace', async () => {
  const h = host()
  const worker = await mountWorker({ default: (orca) => start(orca, { run: fakeCli([]), botsDirs: [] }), deactivate }, { host: h, events: ['agent.status.changed'], commands: ['refresh'] })
  await worker.request('dashboard.refresh')

  h.respond('terminal.focus', { focused: true })
  h.respond('workspace.open', { opened: true })
  assert.deepEqual(await worker.request('dashboard.open', { kind: 'agent', workspaceId: 'ws-1', terminalId: 't1' }), { ok: true, opened: 'terminal' })
  assert.deepEqual(h.callsOf('terminal.focus'), [{ terminalId: 't1' }])
  assert.deepEqual(h.callsOf('workspace.open'), [])

  // A worker with no terminal: its workspace.
  assert.deepEqual(await worker.request('dashboard.open', { kind: 'agent', workspaceId: 'ws-3', terminalId: null }), { ok: true, opened: 'workspace' })
  assert.deepEqual(h.callsOf('workspace.open'), [{ workspaceId: 'ws-3' }])

  // A terminal that cannot be focused (closed since the snapshot): its workspace instead.
  h.respond('terminal.focus', () => {
    throw hostError('action_failed', 'no such terminal')
  })
  assert.deepEqual(await worker.request('dashboard.open', { kind: 'agent', workspaceId: 'ws-1', terminalId: 't1' }), { ok: true, opened: 'workspace' })
  assert.deepEqual(h.callsOf('workspace.open').at(-1), { workspaceId: 'ws-1' })

  // A workspace or terminal the dashboard did not list opens nothing.
  const acts = () => h.calls.filter((c) => c.method === 'terminal.focus' || c.method === 'workspace.open').length
  const before = acts()
  assert.equal(((await worker.request('dashboard.open', { kind: 'agent', workspaceId: 'ws-2', terminalId: null })) as { ok: boolean }).ok, false)
  assert.equal(((await worker.request('dashboard.open', { kind: 'agent', workspaceId: 'ws-1', terminalId: 't9' })) as { ok: boolean }).ok, false)
  assert.equal(acts(), before)
  assert.deepEqual(worker.refusals, [])
  await worker.deactivate()
})

test('pickBotChat prefers the person’s open Home chat, then the newest open chat', () => {
  assert.equal(pickBotChat([{ id: 'a' }, { id: 'h2', home: true, homeOf: 'someone' }, { id: 'h', home: true, homeOf: 'owner' }]), 'h')
  assert.equal(pickBotChat([{ id: 'a' }, { id: 'h2', home: true, homeOf: 'someone' }]), 'h2')
  assert.equal(pickBotChat([{ id: 'h', home: true, closed: true }, { id: 'a' }]), 'a')
  assert.equal(pickBotChat([{ id: 'h', home: true, closed: true }]), null)
  assert.equal(pickBotChat([]), null)
})

test('reads the project an item is about from its links: a PR, a worker’s PR, then a GitHub URL', () => {
  assert.equal(readProject([{ kind: 'url', ref: 'https://github.com/org/from-url/issues/3' }, { kind: 'pr', ref: 'org/from-pr#4' }]), 'org/from-pr')
  assert.equal(readProject([{ kind: 'url', ref: 'https://github.com/org/from-url/issues/3' }, { kind: 'dispatch', ref: 'ctx_1', pr: { ref: 'org/worker-pr#9' } }]), 'org/worker-pr')
  assert.equal(readProject([{ kind: 'url', ref: 'https://example.com/a/b' }, { kind: 'url', ref: 'https://github.com/org/repo.git' }]), 'org/repo')
  assert.equal(readProject([{ kind: 'pr', ref: 'https://github.com/org/pr-url/pull/2' }]), 'org/pr-url')
  // Nothing that names a repository: no project.
  assert.equal(readProject([{ kind: 'dispatch', ref: 'ctx_1', pr: null }, { kind: 'file', ref: '/tmp/x.html' }, { kind: 'url', ref: 'https://example.com' }]), null)
  assert.equal(readProject(undefined), null)
  assert.equal(readProject([null, 'x']), null)
})

test('a refresh asked mid-build gets a build that read the CLI after it was asked', async () => {
  let builds = 0
  let release: () => void = () => {}
  let title = 'Old title'
  const run = async (_cli: string, args: string[]) => {
    if (args.join(' ') === 'bot list') return { bots: [{ id: 'b1', name: 'Docs bot' }] }
    if (args[0] === 'bot' && args[1] === 'item') {
      builds += 1
      const seen = title
      // The first build has read the items and stops here until the test lets it go.
      if (builds === 1) await new Promise<void>((resolve) => (release = resolve))
      return { items: [{ number: 1, title: seen, status: 'needs_you' }], counts: { needs_you: 1 } }
    }
    throw new Error('unexpected ' + args.join(' '))
  }
  const worker = await mountWorker({ default: (orca) => start(orca, { run, botsDirs: [] }), deactivate }, { host: host(), events: ['agent.status.changed'], commands: ['refresh'] })
  const first = worker.request('dashboard.refresh') as Promise<Snapshot>
  while (builds === 0) await new Promise((resolve) => setTimeout(resolve, 1))
  // The item changed after the first build read it: a request made now must see the change.
  title = 'New title'
  const second = worker.request('dashboard.refresh') as Promise<Snapshot>
  const third = worker.request('dashboard.refresh') as Promise<Snapshot>
  release()
  const [a, b, c] = await Promise.all([first, second, third])
  // The caller that started the first build gets that build, without waiting for the next one.
  assert.equal(a.bots?.[0].needsYou[0].title, 'Old title')
  assert.ok(a.generatedAt <= b.generatedAt)
  assert.equal(b.bots?.[0].needsYou[0].title, 'New title')
  assert.equal(c.bots?.[0].needsYou[0].title, 'New title')
  assert.equal(builds, 2, 'requests during one build share one more build')
  await worker.deactivate()
})

test('runs a .cmd CLI through a shell on Windows, whatever its case', () => {
  assert.equal(needsShell('C:\\Orca\\bin\\orca.cmd', 'win32'), true)
  assert.equal(needsShell('C:\\Orca\\bin\\ORCA.CMD', 'win32'), true)
  assert.equal(needsShell('C:\\Orca\\bin\\orca.exe', 'win32'), false)
  assert.equal(needsShell('/opt/orca.cmd', 'darwin'), false)
})

test('does not send a photo that grew past the limit after it was found', async () => {
  const { mkdtempSync, writeFileSync, rmSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const { MAX_AVATAR_BYTES, readAvatar } = await import('./avatars')
  const root = mkdtempSync(join(tmpdir(), 'agent-dashboard-avatar-'))
  const path = join(root, 'avatar.png')
  const header = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  try {
    writeFileSync(path, Buffer.concat([header, Buffer.from('small')]))
    assert.match((await readAvatar({ path, key: 'k' })) ?? '', /^data:image\/png;base64,/)
    writeFileSync(path, Buffer.concat([header, Buffer.alloc(MAX_AVATAR_BYTES)]))
    assert.equal(await readAvatar({ path, key: 'k' }), null)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('the first caller waits for one build only, even when a refresh lands mid-build', async () => {
  let builds = 0
  let release: () => void = () => {}
  const run = async (_cli: string, args: string[]) => {
    if (args.join(' ') === 'bot list') return { bots: [{ id: 'b1', name: 'Docs bot' }] }
    if (args[0] === 'bot' && args[1] === 'item') {
      builds += 1
      // The second build never ends: a caller that waited for it would never resolve.
      if (builds === 1) await new Promise<void>((resolve) => (release = resolve))
      else await new Promise(() => {})
      return { items: [], counts: {} }
    }
    throw new Error('unexpected ' + args.join(' '))
  }
  const worker = await mountWorker({ default: (orca) => start(orca, { run, botsDirs: [] }), deactivate }, { host: host(), events: ['agent.status.changed'], commands: ['refresh'] })
  const first = worker.request('dashboard.refresh') as Promise<Snapshot>
  while (builds === 0) await new Promise((resolve) => setTimeout(resolve, 1))
  void worker.request('dashboard.refresh')
  release()
  const done = await Promise.race([first.then(() => 'first resolved'), new Promise((resolve) => setTimeout(() => resolve('first still waiting'), 200))])
  assert.equal(done, 'first resolved')
  await worker.deactivate()
})

test('starting again stops the earlier start’s timers', async () => {
  const calls: string[][] = []
  const earlier: string[][] = []
  const opts = { host: host(), events: ['agent.status.changed'], commands: ['refresh'] }
  // Each start asks for a refresh 1.5 s after it begins.
  const a = await mountWorker({ default: (orca) => start(orca, { run: fakeCli(earlier), botsDirs: [] }) }, opts)
  const b = await mountWorker({ default: (orca) => start(orca, { run: fakeCli(calls), botsDirs: [] }), deactivate }, { ...opts, host: host() })
  await new Promise((resolve) => setTimeout(resolve, 1700))
  assert.deepEqual(earlier, [], 'the first start built nothing after the second began')
  assert.ok(calls.length > 0, 'the second start did build')
  await b.deactivate()
  await a.deactivate()
})

test('counts the workspaces with terminals left unread past the cap', async () => {
  const { MAX_WORKSPACES } = await import('./protocol')
  const many = Array.from({ length: MAX_WORKSPACES + 2 }, (_, i) => ({ id: `ws-${i}`, kind: 'worktree', name: `w${i}`, path: `/x/${i}`, branch: `b${i}`, hostId: 'local', status: { state: 'working', unread: false, terminalCount: 1, lastActivityAt: i } }))
  const h = mockHost({ results: { 'workspace.list': { truncated: false, workspaces: many }, 'agents.list': { agents: [] }, 'statusBar.update': { ok: true } } })
  const worker = await mountWorker({ default: (orca) => start(orca, { run: fakeCli([]), botsDirs: [] }), deactivate }, { host: h, events: ['agent.status.changed'], commands: ['refresh'] })
  const snap = (await worker.request('dashboard.refresh')) as Snapshot
  assert.equal(snap.workspacesScanned, MAX_WORKSPACES)
  assert.equal(snap.workspacesSkipped, 2)
  await worker.deactivate()
})
