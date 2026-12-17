// `orca plugin test .` runs this in Node with the same runtime and checks Orca uses.
import { assert, mockHost, mount, test } from 'orca/testing'
import * as panel from './panel'
import { cliMissing, empty, populated } from './fixtures/snapshot'

/** Text drawn anywhere: children, or a Card/ListItem title prop. */
const shows = (view: { tree(): unknown }, text: string) => JSON.stringify(view.tree()).includes(JSON.stringify(text))

test('shows a card per bot with counts and the needs-you titles, and the live agents', async () => {
  const host = mockHost({ requests: { 'dashboard.get': () => populated, 'dashboard.refresh': () => populated } })
  const view = await mount(panel, { host })
  assert.ok(shows(view, 'Docs bot'), 'Docs bot')
  assert.ok(shows(view, 'Needs you 2'), 'Needs you 2')
  assert.ok(shows(view, '#7 Approve the release notes draft'), '#7 Approve the release notes draft')
  assert.ok(shows(view, 'In progress 3'), 'In progress 3')
  assert.ok(shows(view, 'Waiting 1'), 'Waiting 1')
  assert.ok(shows(view, 'Fix the login redirect'), 'Fix the login redirect')
  assert.ok(shows(view, 'blocked'), 'blocked')
  assert.ok(shows(view, 'Live agents · 2'), 'Live agents · 2')
  assert.ok(shows(view, 'Finished · 1'), 'Finished · 1')
  assert.ok(shows(view, 'Bots · 1 needs you'), 'heading')
  assert.ok(shows(view, 'Nothing open: Weekend bot (paused)'))
  assert.deepEqual(view.errors, [])
  assert.deepEqual(view.refusals, [])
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
  for (const text of ['Bots · 1 te necesita', 'Te necesita 2', 'En curso 1', 'Agentes vivos · 2', 'bloqueado', 'Terminados · 1', 'Sin nada abierto: Weekend bot (en pausa)']) {
    assert.ok(shows(es, text), text)
  }
  assert.ok(!shows(es, 'Live agents · 2'))
  await es.unmount()
  const forced = await mount(panel, { host: mockHost({ requests, settings: { language: 'en' } }), locale: 'es' })
  assert.ok(shows(forced, 'Live agents · 2'))
  await forced.unmount()
})

test('asks the worker with the panel locale, so the status bar matches', async () => {
  const host = mockHost({ requests: { 'dashboard.get': () => populated } })
  const view = await mount(panel, { host, locale: 'es' })
  assert.deepEqual(host.callsOf('plugin.request')[0], { name: 'dashboard.get', input: { locale: 'es' }, timeoutMs: 90000 })
  await view.unmount()
})

test('shows only five needs-you titles and how many more', async () => {
  const many = { ...populated, bots: [{ ...populated.bots![0], counts: { needsYou: 8, inProgress: 0, waiting: 0 }, needsYou: Array.from({ length: 8 }, (_, i) => ({ number: i + 1, title: `Item ${i + 1}` })) }] }
  const view = await mount(panel, { host: mockHost({ requests: { 'dashboard.get': () => many } }) })
  assert.ok(shows(view, '#5 Item 5'))
  assert.ok(!shows(view, '#6 Item 6'))
  assert.ok(shows(view, 'and 3 more'))
  await view.unmount()
})

test('never shows the update time in the future', async () => {
  const ahead = { ...populated, generatedAt: Date.now() + 60_000 }
  const view = await mount(panel, { host: mockHost({ requests: { 'dashboard.get': () => ahead } }) })
  const at = JSON.parse(JSON.stringify(view.tree()).match(/"type":"RelativeTime","props":\{"at":(\d+)/)![1])
  assert.ok(at <= Date.now(), 'generatedAt capped to now')
  await view.unmount()
})
