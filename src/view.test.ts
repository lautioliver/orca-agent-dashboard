import { assert, test } from 'orca/testing'
import { translator } from './i18n'
import { populated } from './fixtures/snapshot'
import { dashboardView, MAX_TITLES } from './view'

test('a search finds a needs-you item past the first five of its bot', () => {
  const count = MAX_TITLES + 3
  const items = Array.from({ length: count }, (_, i) => ({ number: i + 1, title: `Item ${i + 1}`, at: null, question: null }))
  items[count - 1] = { ...items[count - 1], title: 'Rotate the signing key' }
  const snap = { ...populated, bots: [{ ...populated.bots![0], counts: { needsYou: count, inProgress: 0, waiting: 0 }, needsYou: items }] }
  const view = dashboardView(snap, translator('en'), { now: snap.generatedAt, lang: 'en', query: 'signing key' })
  assert.deepEqual(view.needs?.items.map((item) => item.label), [`#${count} Rotate the signing key`])
  // With no search, still only the first five.
  const all = dashboardView(snap, translator('en'), { now: snap.generatedAt, lang: 'en' })
  assert.equal(all.needs?.items.length, MAX_TITLES)
})
