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
  assert.ok(shows(view, 'Live agents (2)'), 'Live agents (2)')
  assert.ok(shows(view, 'No open items: Weekend bot (paused)'))
  assert.ok(!shows(view, 'Needs you 0') || shows(view, 'Triage bot'))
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
  assert.ok(shows(view, 'No bots'), 'No bots')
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
  assert.ok(shows(view, 'Bots unavailable'), 'Bots unavailable')
  assert.ok(shows(view, 'orca CLI not found (orca)'), 'orca CLI not found (orca)')
  await view.unmount()
})
