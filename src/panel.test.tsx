// `orca plugin test .` runs this in Node with the same runtime and checks Orca uses.
import { assert, mockHost, mount, test } from 'orca/testing'
import * as panel from './panel'
import { calm, cliMissing, empty, populated } from './fixtures/snapshot'

/** Text drawn anywhere: children, or a Card/ListItem title prop. */
const shows = (view: { tree(): unknown }, text: string) => JSON.stringify(view.tree()).includes(JSON.stringify(text))

/** The counters at the top: the buttons in their toolbar. */
const counters = (view: Awaited<ReturnType<typeof mount>>) => {
  const bar = view.find({ type: 'Toolbar' })
  return bar ? view.findAll({ type: 'Button' }).filter((b) => b.path.startsWith(bar.path)) : []
}

test('puts what needs the person first, then the live agents, then each busy bot with its counts', async () => {
  const host = mockHost({ requests: { 'dashboard.get': () => populated, 'dashboard.refresh': () => populated } })
  const view = await mount(panel, { host })
  const tree = JSON.stringify(view.tree())
  for (const text of ['Needs you', '#7 Approve the release notes draft', 'Docs bot', '2 need you', '3 in progress', '1 waiting', 'Bots · 3', 'Fix the login redirect', 'BLOCKED', 'Live agents · 3', 'Finished · 1', 'Nothing open · 1', 'Weekend bot', 'Paused']) {
    assert.ok(shows(view, text), text)
  }
  // Order on screen, as in the tab: needs-you, live agents, bots, then the folds.
  const at = (text: string) => tree.indexOf(JSON.stringify(text))
  assert.ok(at('#7 Approve the release notes draft') < at('Live agents · 3'), 'needs-you before agents')
  assert.ok(at('Live agents · 3') < at('Bots · 3'), 'agents before bots')
  assert.ok(at('Bots · 3') < at('Nothing open · 1'), 'bots before the folds')
  // A zero count draws no badge.
  assert.ok(!shows(view, '0 waiting'), 'no zero badges')
  assert.ok(!shows(view, '0 in progress'), 'no zero badges')
  assert.deepEqual(view.errors, [])
  assert.deepEqual(view.refusals, [])
  await view.unmount()
})

test('lists blocked agents before working ones', async () => {
  const working = { ...populated.agents[1], key: 'w', task: 'Working one', stateStartedAt: populated.generatedAt - 1000 }
  const blocked = { ...populated.agents[0], key: 'b', task: 'Blocked one', stateStartedAt: populated.generatedAt - 9000 }
  const snap = { ...populated, agents: [working, blocked] }
  const view = await mount(panel, { host: mockHost({ requests: { 'dashboard.get': () => snap } }) })
  const tree = JSON.stringify(view.tree())
  assert.ok(tree.indexOf('"Blocked one"') < tree.indexOf('"Working one"'))
  await view.unmount()
})

test('says plainly when nothing needs the person and no agent is working', async () => {
  const view = await mount(panel, { host: mockHost({ requests: { 'dashboard.get': () => calm } }) })
  assert.ok(shows(view, 'Nothing needs you'))
  const needsChip = counters(view).find((chip) => chip.text === '0 Need you')
  assert.equal(needsChip?.props.tone, 'neutral', 'a zero chip is not amber')
  assert.ok(shows(view, 'None working right now.'))
  await view.unmount()
})

test('offers to try again when the worker cannot be reached', async () => {
  let calls = 0
  const host = mockHost({
    requests: {
      'dashboard.get': () => {
        throw new Error('worker down')
      },
      'dashboard.refresh': () => {
        calls += 1
        return populated
      }
    }
  })
  const view = await mount(panel, { host })
  assert.ok(shows(view, 'Could not reach the plugin worker'))
  await view.press({ text: 'Try again' })
  assert.equal(calls, 1)
  assert.ok(!shows(view, 'Could not reach the plugin worker'))
  assert.ok(shows(view, 'Docs bot'))
  await view.unmount()
})

test('the refresh button asks the worker again, and worker posts replace the view', async () => {
  let refreshes = 0
  const host = mockHost({
    requests: {
      'dashboard.get': () => empty,
      'dashboard.refresh': () => {
        refreshes += 1
        return populated
      }
    }
  })
  const view = await mount(panel, { host })
  assert.ok(shows(view, 'No bots yet'), 'No bots yet')
  assert.ok(!shows(view, 'Nothing needs you'), 'no all-clear without bots')
  await view.press({ label: 'Refresh' })
  assert.equal(refreshes, 1)
  assert.ok(shows(view, 'Docs bot'), 'Docs bot')
  await view.post('dashboard.updated', empty)
  assert.ok(!shows(view, 'Docs bot'))
  await view.unmount()
})

test('says how to fix it when the orca CLI cannot be run', async () => {
  const host = mockHost({ requests: { 'dashboard.get': () => cliMissing } })
  const view = await mount(panel, { host })
  assert.ok(shows(view, 'Can’t find the orca CLI'))
  assert.ok(shows(view, 'Bots are read with the orca command line tool, and it was not found at orca.'))
  assert.ok(shows(view, 'Set its full path in Settings → Plugins → Agent Dashboard → orca CLI path.'))
  await view.unmount()
})

test('speaks Spanish when Orca is in Spanish, and the language setting overrides it', async () => {
  const requests = { 'dashboard.get': () => populated, 'dashboard.refresh': () => populated }
  const es = await mount(panel, { host: mockHost({ requests }), locale: 'es-AR' })
  for (const text of ['Te necesitan', '2 te necesitan', '1 en curso', 'Bots · 3', 'Agentes vivos · 3', 'BLOQUEADO', 'Terminados · 1', 'Sin nada abierto · 1', 'En pausa']) {
    assert.ok(shows(es, text), text)
  }
  assert.ok(!shows(es, 'Live agents · 3'))
  await es.unmount()
  const forced = await mount(panel, { host: mockHost({ requests, settings: { language: 'en' } }), locale: 'es' })
  assert.ok(shows(forced, 'Live agents · 3'))
  await forced.unmount()
})

test('asks the worker with the panel locale, so the status bar matches', async () => {
  const host = mockHost({ requests: { 'dashboard.get': () => populated } })
  const view = await mount(panel, { host, locale: 'es' })
  assert.deepEqual(host.callsOf('plugin.request')[0], { name: 'dashboard.get', input: { locale: 'es' }, timeoutMs: 90000 })
  await view.unmount()
})

test('shows only five needs-you titles and how many more', async () => {
  const many = { ...populated, bots: [{ ...populated.bots![0], counts: { needsYou: 8, inProgress: 0, waiting: 0 }, needsYou: Array.from({ length: 8 }, (_, i) => ({ number: i + 1, title: `Item ${i + 1}`, at: null, question: null })) }] }
  const view = await mount(panel, { host: mockHost({ requests: { 'dashboard.get': () => many } }) })
  assert.ok(shows(view, '#5 Item 5'), '#5 Item 5')
  assert.ok(!shows(view, '#6 Item 6'), 'no #6')
  assert.ok(shows(view, 'Docs bot: 3 more'), 'Docs bot: 3 more')
  await view.unmount()
})

test('never shows the update time in the future', async () => {
  const ahead = { ...populated, generatedAt: Date.now() + 60_000 }
  const view = await mount(panel, { host: mockHost({ requests: { 'dashboard.get': () => ahead } }) })
  assert.ok(shows(view, 'Updated 0 sec. ago'), 'Updated 0 sec. ago')
  await view.unmount()
})

test('relative times follow the language setting, not Orca’s', async () => {
  const requests = { 'dashboard.get': () => populated }
  // Orca in Spanish, plugin set to English.
  const en = await mount(panel, { host: mockHost({ requests, settings: { language: 'en' } }), locale: 'es-AR' })
  assert.ok(shows(en, '3 min. ago'), '3 min. ago')
  assert.ok(shows(en, 'Updated 20 sec. ago'), 'Updated 20 sec. ago')
  assert.ok(!JSON.stringify(en.tree()).includes('hace '), 'no Spanish time')
  assert.ok(!JSON.stringify(en.tree()).includes('"RelativeTime"'), 'not Orca’s RelativeTime, which speaks Orca’s language')
  await en.unmount()
  // Orca in English, plugin set to Spanish.
  const es = await mount(panel, { host: mockHost({ requests, settings: { language: 'es' } }), locale: 'en-US' })
  assert.ok(shows(es, 'hace 3 min'), 'hace 3 min')
  assert.ok(shows(es, 'Actualizado hace 20 s'), 'Actualizado hace 20 s')
  await es.unmount()
})

test('shows a bot’s worker that runs without a terminal, named after its workspace', async () => {
  const view = await mount(panel, { host: mockHost({ requests: { 'dashboard.get': () => populated } }) })
  assert.ok(shows(view, 'Weekly report'), 'Weekly report')
  assert.ok(shows(view, 'weekly-report · no terminal'), 'weekly-report · no terminal')
  assert.ok(shows(view, 'last active 40 sec. ago'), 'last active 40 sec. ago')
  assert.ok(shows(view, 'Live agents · 3'), 'Live agents · 3')
  await view.unmount()
})

test('counts what needs the person, what is in progress, the bots and the finished agents at the top', async () => {
  const view = await mount(panel, { host: mockHost({ requests: { 'dashboard.get': () => populated } }) })
  // 2 items need the person, 1 + 3 are in progress, 3 bots, 1 finished agent.
  assert.deepEqual(
    counters(view).map((chip) => [chip.text, chip.props.tone]),
    [
      ['2 Need you', 'warning'],
      ['4 In progress', 'success'],
      ['3 Bots', 'neutral'],
      ['1 Finished', 'neutral']
    ]
  )
  await view.unmount()
})

test('shows when each item that needs the person last moved, and no time when the CLI gave none', async () => {
  const view = await mount(panel, { host: mockHost({ requests: { 'dashboard.get': () => populated } }) })
  assert.ok(shows(view, 'Docs bot · 2 min. ago'), 'Docs bot · 2 min. ago')
  // #5 names no project: its header is the bot, so the line under it is only the time.
  assert.ok(shows(view, '25 min. ago'), '25 min. ago')
  await view.unmount()
  const noTime = { ...populated, bots: [{ ...populated.bots![0], needsYou: populated.bots![0].needsYou.map((item) => ({ ...item, at: null })) }] }
  const bare = await mount(panel, { host: mockHost({ requests: { 'dashboard.get': () => noTime } }) })
  assert.ok(!JSON.stringify(bare.tree()).includes('Docs bot ·'), 'no time without one')
  await bare.unmount()
})

test('the filter only narrows what is listed, and says when nothing matches', async () => {
  const view = await mount(panel, { host: mockHost({ requests: { 'dashboard.get': () => populated } }) })
  assert.equal(view.find({ type: 'Input' }), null, 'closed at first')
  await view.press({ label: 'Filter' })
  await view.type({ label: 'Filter by name, bot, workspace, question or state' }, 'TRIAGE')
  assert.ok(shows(view, 'Triage bot'), 'Triage bot')
  assert.ok(!shows(view, 'Docs bot'), 'not Docs bot')
  assert.ok(!shows(view, '#7 Approve the release notes draft'), 'not its items')
  assert.ok(!shows(view, 'Fix the login redirect'), 'no agent')
  const chips = counters(view).map((chip) => chip.text)
  assert.deepEqual(chips, ['2 Need you', '4 In progress', '3 Bots', '1 Finished'], 'chips keep the totals')
  await view.type({ label: 'Filter by name, bot, workspace, question or state' }, 'weekly', { replace: true })
  assert.ok(shows(view, 'Weekly report'), 'matches the workspace')
  assert.ok(!shows(view, 'Triage bot'))
  await view.type({ label: 'Filter by name, bot, workspace, question or state' }, 'nothing like this', { replace: true })
  assert.ok(shows(view, 'Nothing matches “nothing like this”.'))
  // Closing the filter shows everything again.
  await view.press({ label: 'Filter' })
  assert.ok(shows(view, 'Docs bot') && shows(view, 'Fix the login redirect'))
  assert.deepEqual(view.refusals, [])
  await view.unmount()
})

test('a needs-you card shows the question the bot asks and its options, and stays as it was without one', async () => {
  const view = await mount(panel, { host: mockHost({ requests: { 'dashboard.get': () => populated } }) })
  const cards = view.findAll({ type: 'Box' }).filter((box) => box.props.background === 'warning' && box.props.radius === 'md')
  const asking = cards.find((card) => card.text.includes('#7 Approve the release notes draft'))
  assert.ok(asking, 'card #7')
  assert.equal(asking.text, 'handbook example-org/handbook #7 Approve the release notes draft Publish it with the known issues section, or wait for QA? Publish now Wait for QA Docs bot · 2 min. ago')
  const quiet = cards.find((card) => card.text.includes('#5 Pick a name'))
  assert.ok(quiet, 'card #5')
  assert.equal(quiet.text, 'Docs bot #5 Pick a name for the new guide, the one that explains how to set up a bot from scratch 25 min. ago')
  await view.unmount()
})

test('a long question is cut to a readable length, with at most four options and "+N"', async () => {
  const long = 'Should the guide cover every bot setting, including the advanced ones that most people never change, or only the basics? '.repeat(2)
  const options = ['One', 'Two', 'Three', 'Four', 'Five', 'Six']
  const snap = { ...populated, bots: [{ ...populated.bots![0], needsYou: [{ ...populated.bots![0].needsYou[0], question: [{ prompt: long, options }] }] }] }
  const view = await mount(panel, { host: mockHost({ requests: { 'dashboard.get': () => snap } }) })
  const tree = JSON.stringify(view.tree())
  assert.ok(!tree.includes(JSON.stringify(long.trim())), 'not the whole question')
  assert.ok(tree.includes('…"'), 'cut with an ellipsis')
  for (const text of ['One', 'Four', '+2']) assert.ok(shows(view, text), text)
  assert.ok(!shows(view, 'Five'), 'no fifth option')
  await view.unmount()
})

test('each card title opens what it names: the bot’s chat, the item’s chat, the agent’s terminal', async () => {
  const opened: unknown[] = []
  const host = mockHost({
    requests: {
      'dashboard.get': () => populated,
      'dashboard.open': (target) => {
        opened.push(target)
        return { ok: true, opened: 'chat' }
      }
    }
  })
  const view = await mount(panel, { host })
  // Unmount even when an assertion fails: the panel's clock would keep the run alive.
  try {
    await view.press({ type: 'Link', text: 'Docs bot' })
    await view.press({ type: 'Link', text: '#7 Approve the release notes draft' })
    await view.press({ type: 'Link', text: 'Fix the login redirect' })
    assert.deepEqual(opened, [
      { kind: 'bot', botId: 'bot-1' },
      { kind: 'item', botId: 'bot-1', chatId: 'chat-docs-home' },
      { kind: 'agent', workspaceId: 'ws-1', terminalId: 't1' }
    ])
    // An item the CLI gave no chat for is plain text, not a link.
    assert.equal(view.find({ type: 'Link', text: /^#5 / }), null)
    assert.ok(shows(view, '#5 Pick a name for the new guide, the one that explains how to set up a bot from scratch'))
    assert.deepEqual(view.errors, [])
    assert.deepEqual(view.refusals, [])
  } finally {
    await view.unmount()
  }
})

test('says when a click could not open anything, until dismissed or a later click works', async () => {
  let answer: { ok: true; opened: 'chat' } | { ok: false; error: string } = { ok: false, error: 'Triage bot has no open chat' }
  const host = mockHost({ requests: { 'dashboard.get': () => populated, 'dashboard.open': () => answer } })
  const view = await mount(panel, { host })
  // Unmount even when an assertion fails: the panel's clock would keep the run alive.
  try {
    await view.press({ type: 'Link', text: 'Triage bot' })
    assert.ok(shows(view, 'Could not open it'))
    assert.ok(shows(view, 'Triage bot has no open chat'))
    await view.press({ text: 'Dismiss' })
    assert.ok(!shows(view, 'Could not open it'))
    await view.press({ type: 'Link', text: 'Triage bot' })
    answer = { ok: true, opened: 'chat' }
    await view.press({ type: 'Link', text: 'Docs bot' })
    assert.ok(!shows(view, 'Could not open it'))
  } finally {
    await view.unmount()
  }
})

test('each needs-you card leads with its project, or the bot when no link names one', async () => {
  const view = await mount(panel, { host: mockHost({ requests: { 'dashboard.get': () => populated } }) })
  try {
    const cards = view.findAll({ type: 'Box' }).filter((box) => box.props.background === 'warning' && box.props.radius === 'md')
    const header = (label: string) => {
      const card = cards.find((c) => c.text.includes(label))
      assert.ok(card, label)
      return view.findAll({ type: 'Badge' }).find((b) => b.path.startsWith(card.path))
    }
    const project = header('#7 Approve')
    assert.equal(project?.text, 'handbook')
    assert.equal(project?.props.tone, 'accent')
    const fallback = header('#5 Pick a name')
    assert.equal(fallback?.text, 'Docs bot')
    assert.equal(fallback?.props.tone, 'neutral')
  } finally {
    await view.unmount()
  }
  // The filter finds an item by its project.
  const filtered = await mount(panel, { host: mockHost({ requests: { 'dashboard.get': () => populated } }) })
  try {
    await filtered.press({ label: 'Filter' })
    await filtered.type({ label: 'Filter by name, bot, workspace, question or state' }, 'example-org/hand')
    assert.ok(shows(filtered, '#7 Approve the release notes draft'))
    assert.ok(!shows(filtered, '#5 Pick a name for the new guide, the one that explains how to set up a bot from scratch'))
  } finally {
    await filtered.unmount()
  }
})

test('gives every drawn list entry a key', async () => {
  const tree = populated
  const many = {
    ...tree,
    bots: [{ ...tree.bots![0], counts: { needsYou: 8, inProgress: 3, waiting: 1 }, needsYou: Array.from({ length: 8 }, (_, i) => ({ number: i + 1, title: `Item ${i + 1}`, at: null, question: i === 0 ? tree.bots![0].needsYou[0].question : null })) }]
  }
  // A keyed element shows its key in `path`; each of these keys ends in the entry's text.
  const check = async (snapshot: typeof tree, texts: string[]) => {
    const view = await mount(panel, { host: mockHost({ requests: { 'dashboard.get': () => snapshot } }) })
    try {
      for (const text of texts) {
        const found = view.findAll({ text })
        assert.ok(found.length > 0, `draws ${text}`)
        for (const el of found) assert.ok(el.path.includes(`:${text}`), `${text} is keyed: ${el.path}`)
      }
    } finally {
      await view.unmount()
    }
  }
  // A decision and its options, a "N more" line, and a bot's count badges.
  await check(many, ['Publish it with the known issues section, or wait for QA?', 'Publish now', 'Wait for QA', 'Docs bot: 3 more', '8 need you', '3 in progress'])
  // The lines that say how to fix a missing CLI.
  await check(cliMissing, ['Set its full path in Settings → Plugins → Agent Dashboard → orca CLI path.'])
})

test('a counter goes to its section, a second press shows only that section, and a third shows everything', async () => {
  const view = await mount(panel, { host: mockHost({ requests: { 'dashboard.get': () => populated } }) })
  try {
    const counter = (text: string) => counters(view).find((c) => c.text === text)!
    // The marked section's box: finders return the innermost Box, so read the drawn tree.
    const marked = () => JSON.stringify(view.tree()).split('"border":"accent"').slice(1).map((after) => after.slice(0, 200))
    assert.equal(counter('2 Need you').props.tooltip, 'Go to Need you')
    // First press: the section is marked, nothing is hidden.
    await view.press(counter('2 Need you'))
    assert.equal(marked().length, 1)
    assert.ok(marked()[0].includes('"Needs you"'), 'the needs-you section is marked')
    assert.ok(shows(view, 'Live agents · 3'), 'agents still shown')
    assert.equal(counter('2 Need you').props.tooltip, 'Show only Need you')
    // Second press on the same counter: only that section, said in words and by the solid button.
    await view.press(counter('2 Need you'))
    assert.ok(shows(view, 'Showing only: Need you'))
    assert.equal(counter('2 Need you').props.variant, 'solid')
    assert.equal(counter('2 Need you').props.tooltip, 'Show everything')
    assert.ok(shows(view, '#7 Approve the release notes draft'))
    assert.ok(!shows(view, 'Live agents · 3'), 'no agents')
    assert.ok(!shows(view, 'Bots · 3'), 'no bots')
    // Another counter while narrowed: narrows to its own section.
    await view.press(counter('1 Finished'))
    assert.ok(shows(view, 'Showing only: Finished'))
    assert.ok(shows(view, 'Draft the release notes'), 'the finished fold is open')
    assert.ok(!shows(view, '#7 Approve the release notes draft'))
    // The same counter again shows everything.
    await view.press(counter('1 Finished'))
    assert.ok(!shows(view, 'Showing only: Finished'))
    assert.ok(shows(view, 'Live agents · 3') && shows(view, '#7 Approve the release notes draft'))
    assert.equal(marked().length, 0, 'nothing marked once cleared')
    assert.deepEqual(view.errors, [])
    assert.deepEqual(view.warnings, [])
  } finally {
    await view.unmount()
  }
})

test('In progress shows only the bots with something in progress, and "Show everything" clears it', async () => {
  const view = await mount(panel, { host: mockHost({ requests: { 'dashboard.get': () => populated } }) })
  try {
    const counter = () => counters(view).find((c) => c.text === '4 In progress')!
    await view.press(counter())
    await view.press(counter())
    assert.ok(shows(view, 'Showing only: In progress'))
    assert.ok(shows(view, 'Docs bot') && shows(view, 'Triage bot'))
    assert.ok(!shows(view, 'Weekend bot') && !shows(view, 'Nothing open · 1'), 'no idle bots')
    assert.ok(shows(view, 'Bots · 2'))
    await view.press({ type: 'Button', text: 'Show everything' })
    assert.ok(!shows(view, 'Showing only: In progress'))
    assert.ok(shows(view, 'Nothing open · 1') && shows(view, 'Live agents · 3'))
  } finally {
    await view.unmount()
  }
})

test('the filter also finds a question, one of its options, an agent’s state and its kind', async () => {
  const view = await mount(panel, { host: mockHost({ requests: { 'dashboard.get': () => populated } }) })
  try {
    await view.press({ label: 'Filter' })
    const field = { label: 'Filter by name, bot, workspace, question or state' }
    await view.type(field, 'known issues')
    assert.ok(shows(view, '#7 Approve the release notes draft'), 'by the question')
    assert.ok(!shows(view, '#5 Pick a name for the new guide, the one that explains how to set up a bot from scratch'))
    await view.type(field, 'wait for qa', { replace: true })
    assert.ok(shows(view, '#7 Approve the release notes draft'), 'by an option')
    await view.type(field, 'blocked', { replace: true })
    assert.ok(shows(view, 'Fix the login redirect'), 'by the state')
    assert.ok(!shows(view, 'docs-site'), 'not a working agent')
    // A task names the agent on its card: its kind (claude) is still searched.
    await view.type(field, 'claude', { replace: true })
    assert.ok(shows(view, 'Fix the login redirect'), 'by the agent kind')
    assert.ok(!shows(view, 'codex'), 'not another kind')
  } finally {
    await view.unmount()
  }
})

test('says when a cap left workspaces or items unread', async () => {
  const capped = {
    ...populated,
    workspacesSkipped: 3,
    bots: [{ ...populated.bots![0], counts: { needsYou: 120, inProgress: 0, waiting: 0 } }, ...populated.bots!.slice(1)]
  }
  const view = await mount(panel, { host: mockHost({ requests: { 'dashboard.get': () => capped } }) })
  try {
    assert.ok(shows(view, 'Agents are read from the 25 most recently active workspaces: 3 more were not read.'))
    assert.ok(shows(view, 'Docs bot: only the first 100 items that need you are read; the filter does not see the rest.'))
  } finally {
    await view.unmount()
  }
  const plain = await mount(panel, { host: mockHost({ requests: { 'dashboard.get': () => populated } }) })
  try {
    assert.ok(!JSON.stringify(plain.tree()).includes('not read'), 'no note without a cap')
    assert.ok(!JSON.stringify(plain.tree()).includes('the first 100'), 'no note without a cap')
  } finally {
    await plain.unmount()
  }
})

test('says it is updating while a refresh runs over a snapshot already shown', async () => {
  let finish: () => void = () => {}
  const host = mockHost({
    requests: {
      'dashboard.get': () => populated,
      'dashboard.refresh': () => new Promise((resolve) => (finish = () => resolve(populated)))
    }
  })
  const view = await mount(panel, { host })
  try {
    assert.ok(!shows(view, 'Updating…'))
    // The press settles only once the refresh answers: look while it is pending, then let it go.
    const pressing = view.press({ label: 'Refresh' })
    try {
      await new Promise((resolve) => setTimeout(resolve, 20))
      assert.ok(shows(view, 'Updating…'), 'Updating…')
      assert.ok(!shows(view, 'Updated 20 sec. ago'), 'not the old age')
    } finally {
      finish()
      await pressing
    }
    assert.ok(!shows(view, 'Updating…'))
  } finally {
    await view.unmount()
  }
})

test('a failed click’s message stays across new snapshots until the next click', async () => {
  let answer: { ok: true; opened: 'chat' } | { ok: false; error: string } = { ok: false, error: 'Triage bot has no open chat' }
  const host = mockHost({ requests: { 'dashboard.get': () => populated, 'dashboard.open': () => answer } })
  const view = await mount(panel, { host })
  try {
    await view.press({ type: 'Link', text: 'Triage bot' })
    assert.ok(shows(view, 'Could not open it'))
    await view.post('dashboard.updated', populated)
    assert.ok(shows(view, 'Could not open it'), 'a snapshot does not clear it')
    assert.ok(shows(view, 'Triage bot has no open chat'))
    answer = { ok: true, opened: 'chat' }
    await view.press({ type: 'Link', text: 'Docs bot' })
    assert.ok(!shows(view, 'Could not open it'), 'the next click does')
  } finally {
    await view.unmount()
  }
})
