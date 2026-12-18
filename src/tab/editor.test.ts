// Runs the tab's page in a fake DOM (happy-dom) with a stand-in for Orca's frame API. The page
// loads once for this file, so the tests below run in order on the same page.
import { assert, test } from 'orca/testing'
import { Window } from 'happy-dom'
import type { Snapshot } from '../protocol'
import { populated } from '../fixtures/snapshot'

const win = new Window({ url: 'http://localhost/' })
const g = globalThis as Record<string, unknown>
for (const name of ['document', 'Image', 'HTMLElement', 'Element', 'Node', 'Event']) g[name] = (win as unknown as Record<string, unknown>)[name]
g.window = win
// happy-dom has no layout: record scrolls instead of running them.
const scrolled: string[] = []
;(win.HTMLElement.prototype as unknown as { scrollIntoView: () => void }).scrollIntoView = function (this: HTMLElement) {
  scrolled.push(this.dataset.section ?? this.tagName)
}

// The 30 s clock: which interval the page starts, and whether it is cleared.
const intervals = new Map<unknown, number>()
const cleared = new Set<unknown>()
const realSetInterval = globalThis.setInterval
const realClearInterval = globalThis.clearInterval
g.setInterval = ((fn: () => void, ms: number) => {
  const handle = realSetInterval(fn, ms)
  intervals.set(handle, ms)
  return handle
}) as typeof setInterval
g.clearInterval = ((handle: ReturnType<typeof setInterval>) => {
  cleared.add(handle)
  realClearInterval(handle)
}) as typeof clearInterval

type Handler = (payload: never) => void
const on: Record<string, Handler> = {}
let disposed = 0
const avatarAsks: string[] = []
let language = 'en'
let languageChanged: Handler = () => {}
let answer: (name: string, input: unknown) => Promise<unknown> = async (name) => (name === 'dashboard.avatar' ? { dataUrl: null } : populated)
g.orca = {
  locale: 'en-US',
  plugin: {
    request: (name: string, input: unknown) => {
      if (name === 'dashboard.avatar') avatarAsks.push((input as { key: string }).key)
      return answer(name, input)
    },
    on: (event: string, handler: Handler) => {
      on[event] = handler
      return { dispose: () => void (disposed += 1) }
    }
  },
  settings: {
    get: async () => language,
    onDidChange: (handler: Handler) => {
      languageChanged = handler
      return { dispose: () => void (disposed += 1) }
    }
  }
}

const settle = async () => {
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setTimeout(resolve, 0))
}
const doc = win.document
const $ = <T extends Element = HTMLElement>(selector: string) => doc.querySelector(selector) as unknown as T | null
const $$ = (selector: string) => Array.from(doc.querySelectorAll(selector)) as unknown as HTMLElement[]
/** The same node? (happy-dom's and the DOM typings' element types do not overlap.) */
const same = (a: unknown, b: unknown) => a === b
const text = () => doc.body.textContent ?? ''
const post = async (snapshot: Snapshot) => {
  ;(on['dashboard.updated'] as (s: Snapshot) => void)(snapshot)
  await settle()
}
const chip = (label: string) => $$('.chips button').find((b) => b.textContent?.includes(label))!
/** A click as a person makes it: the button takes the keyboard first. */
const press = async (button: HTMLElement) => {
  button.focus()
  button.click()
  await settle()
}

await import('./editor')
await settle()

test('typing in the filter keeps the field, its text and cursor; only the body is drawn again', async () => {
  const header = $('header')
  ;($$('header button').find((b) => b.textContent === 'Filter') as HTMLButtonElement).click()
  await settle()
  const input = $<HTMLInputElement>('input[type=search]')!
  assert.ok(same(doc.activeElement, input), 'the field has the keyboard')
  input.value = 'Docs'
  input.setSelectionRange(1, 3)
  input.dispatchEvent(new win.Event('input') as unknown as Event)
  await settle()
  assert.ok(!text().includes('Fix the login redirect'), 'the filter narrowed the body')
  assert.ok(same($('header'), header), 'the top is the same element')
  assert.ok(same($('input[type=search]'), input), 'the field is the same element')
  assert.ok(same(doc.activeElement, input), 'still focused')
  assert.deepEqual([input.value, input.selectionStart, input.selectionEnd], ['Docs', 1, 3], 'text and selection kept')
  // A snapshot from the worker redraws the body, not the top.
  await post(populated)
  assert.ok(same($('header'), header), 'same top after a snapshot')
  assert.ok(same($('input[type=search]'), input), 'same field after a snapshot')
  assert.ok(same(doc.activeElement, input), 'still focused after a snapshot')
  // Close the filter for the next tests.
  ;($$('header button').find((b) => b.textContent === 'Filter') as HTMLButtonElement).click()
  await settle()
  assert.ok(text().includes('Fix the login redirect'))
})

test('an open fold stays open across redraws, even when its heading changes language', async () => {
  const done = $<HTMLDetailsElement>('details[data-fold=done]')!
  assert.equal(done.open, false)
  done.open = true
  language = 'es'
  ;(languageChanged as (e: { key: string }) => void)({ key: 'language' })
  await settle()
  const after = $<HTMLDetailsElement>('details[data-fold=done]')!
  assert.ok(!same(after, done), 'drawn again')
  assert.ok(after.textContent?.includes('Terminados · 1'), 'in Spanish now')
  assert.equal(after.open, true, 'still open')
  language = 'en'
  ;(languageChanged as (e: { key: string }) => void)({ key: 'language' })
  await settle()
  assert.equal($<HTMLDetailsElement>('details[data-fold=done]')!.open, true)
  $<HTMLDetailsElement>('details[data-fold=done]')!.open = false
})

test('a counter goes to its section, a second press shows only it, a third shows everything', async () => {
  assert.equal(chip('Need you').getAttribute('aria-pressed'), 'false')
  assert.equal(chip('Need you').title, 'Go to Need you')
  await press(chip('Need you'))
  const needs = $('section[data-section=needs]')!
  assert.ok(needs.classList.contains('focused'), 'marked')
  assert.ok(same(doc.activeElement, needs), 'the keyboard went to the section')
  assert.ok(text().includes('Live agents · 3'), 'nothing hidden yet')
  await press(chip('Need you'))
  assert.equal(chip('Need you').getAttribute('aria-pressed'), 'true')
  assert.ok(text().includes('Showing only: Need you'))
  assert.ok(!text().includes('Live agents · 3'), 'only needs-you')
  assert.ok(same(doc.activeElement, chip('Need you')), 'the keyboard stays on the counter')
  // Another counter switches; its fold opens.
  await press(chip('Finished'))
  assert.ok(text().includes('Showing only: Finished'))
  assert.equal($<HTMLDetailsElement>('details[data-fold=done]')!.open, true)
  assert.ok(!text().includes('#7 Approve the release notes draft'))
  // "Show everything" clears it.
  await press($$('.only button')[0])
  assert.ok(!text().includes('Showing only'))
  assert.ok(text().includes('Live agents · 3') && text().includes('#7 Approve the release notes draft'))
})

test('workspaces that could not be read are a warning (amber), not an error', async () => {
  await post({ ...populated, agentsFailed: { count: 2, detail: 'x' } })
  const note = $$('section div').find((d) => d.textContent === 'Some workspaces could not be read (2).')!
  assert.ok(note, 'drawn')
  assert.ok(note.classList.contains('warn'), 'amber')
  assert.ok(!(note.getAttribute('style') ?? '').includes('destructive'), 'not red')
  // Amber and green have light and dark values that follow Orca's theme.
  const css = Array.from(doc.querySelectorAll('style')).map((s) => s.textContent).join('\n')
  assert.match(css, /:root\.light \{ --amber: #8a5c00; --green: #1e7a46; \}/)
  assert.match(css, /:root\.dark \{ --amber: #f0b429; --green: #4cc38a; \}/)
})

test('says when a cap left workspaces or items unread', async () => {
  await post({ ...populated, workspacesSkipped: 1, bots: [{ ...populated.bots![0], counts: { needsYou: 101, inProgress: 0, waiting: 0 } }] })
  assert.ok(text().includes('Agents are read from the 25 most recently active workspaces: 1 more was not read.'))
  assert.ok(text().includes('Docs bot: only the first 100 items that need you are read; the filter does not see the rest.'))
  await post(populated)
  assert.ok(same($('.limits'), null), 'no note without a cap')
})

test('says it is updating while a refresh runs; a failed click’s message stays until the next click', async () => {
  answer = async (name) => (name === 'dashboard.open' ? { ok: false, error: 'Triage bot has no open chat' } : name === 'dashboard.avatar' ? { dataUrl: null } : populated)
  ;($$('[data-key="bot:bot-2"]')[0] as HTMLElement).click()
  await settle()
  assert.ok(text().includes('Could not open it'))
  let finish: () => void = () => {}
  answer = (name) => (name === 'dashboard.refresh' ? new Promise((resolve) => (finish = () => resolve(populated))) : Promise.resolve({ dataUrl: null }))
  ;($$('header button').find((b) => b.textContent === 'Refresh') as HTMLButtonElement).click()
  await settle()
  assert.ok($('header')!.textContent?.includes('Updating…'), 'Updating…')
  assert.ok($('header .spinner'), 'a spinner')
  finish()
  await settle()
  assert.ok(!$('header')!.textContent?.includes('Updating…'))
  assert.ok($('header')!.textContent?.includes('Updated'))
  assert.ok(text().includes('Could not open it'), 'the new snapshot did not clear it')
  await post(populated)
  assert.ok(text().includes('Triage bot has no open chat'), 'nor did a posted one')
  // The next click does.
  answer = async (name) => (name === 'dashboard.open' ? { ok: true, opened: 'chat' } : name === 'dashboard.avatar' ? { dataUrl: null } : populated)
  ;($$('[data-key="bot:bot-1"]')[0] as HTMLElement).click()
  await settle()
  assert.ok(!text().includes('Could not open it'), 'the next click cleared it')
})

test('a photo fills its card without drawing the page again, and photos no longer listed are dropped', async () => {
  let give: (value: { dataUrl: string | null }) => void = () => {}
  answer = (name) => (name === 'dashboard.avatar' ? new Promise((resolve) => (give = resolve)) : Promise.resolve(populated))
  const withPhoto = { ...populated, bots: populated.bots!.map((b) => (b.id === 'bot-2' ? { ...b, avatar: 'upload:k1' } : b)) }
  await post(withPhoto)
  assert.deepEqual(avatarAsks, ['upload:k1'])
  const card = $$('[data-key="bot:bot-2"]')[0]
  assert.ok(card.querySelector('[data-avatar="upload:k1"]'), 'waiting for the photo')
  // Not a real image: the page keeps it as given.
  give({ dataUrl: 'data:image/png;base64,AAAA' })
  await new Promise((resolve) => setTimeout(resolve, 50))
  await settle()
  assert.ok(same($$('[data-key="bot:bot-2"]')[0], card), 'the same card')
  assert.ok(card.querySelector('img.avatar'), 'the photo is in')
  // Asked once per key while it is listed.
  await post(withPhoto)
  assert.deepEqual(avatarAsks, ['upload:k1'])
  // A snapshot without it drops it, so listing it again asks again.
  await post(populated)
  await post(withPhoto)
  assert.deepEqual(avatarAsks, ['upload:k1', 'upload:k1'])
  give({ dataUrl: null })
  await settle()
})

test('the 30 s clock and the subscriptions end when the tab closes', async () => {
  const clocks = [...intervals].filter(([, ms]) => ms === 30_000).map(([handle]) => handle)
  assert.equal(clocks.length, 1, 'one 30 s clock')
  assert.ok(!cleared.has(clocks[0]))
  win.dispatchEvent(new win.Event('pagehide'))
  assert.ok(cleared.has(clocks[0]), 'cleared')
  assert.equal(disposed, 2, 'dashboard.updated and the settings listener')
  await win.happyDOM.close()
})
