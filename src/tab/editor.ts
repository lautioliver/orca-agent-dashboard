// The dashboard in a main-area tab. A custom editor for `.agentdash` files: the file only gives
// Orca something to open (its text is never read or written). What it shows comes from
// src/view.ts, the same view the sidebar panel draws; this page only draws it with HTML, since
// custom editors cannot use Orca's components. Colours and fonts come from Orca's theme variables.
import { pickLang, translator } from '../i18n'
import type { Snapshot } from '../protocol'
import { dashboardView, type BotPhoto, type AgentView, type BadgeView, type BotView, type DashboardView, type NeedsItemView, type OpenAction } from '../view'

const style = document.createElement('style')
style.textContent = `
:root { color-scheme: light dark; }
* { box-sizing: border-box; }
body { margin: 0; background: var(--orca-background); color: var(--orca-foreground); font: 13px/1.45 var(--orca-font-sans); }
main { max-width: 1200px; margin: 0 auto; padding: 20px 24px 32px; }
header { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 20px; }
h1 { font-size: 15px; font-weight: 600; margin: 0; }
.muted { color: var(--orca-muted-foreground); }
.small { font-size: 12px; }
:root { --amber: #d99a00; --green: #2f9e5b; }
section + section { margin-top: 28px; }
h2 { display: flex; align-items: center; gap: 8px; margin: 0 0 10px; font-size: 13px; font-weight: 600; }
.chips { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 24px; }
.chip { display: inline-flex; align-items: baseline; gap: 6px; padding: 6px 12px; border: 1px solid var(--orca-border); border-radius: 999px; background: var(--orca-card); }
.chip b { font-size: 15px; font-weight: 600; }
.chip.warning { border-color: color-mix(in srgb, var(--amber) 55%, transparent); background: color-mix(in srgb, var(--amber) 14%, transparent); }
.chip.warning b { color: var(--amber); }
.chip.success { border-color: color-mix(in srgb, var(--green) 55%, transparent); background: color-mix(in srgb, var(--green) 14%, transparent); }
.chip.success b { color: var(--green); }
.grid { display: grid; gap: 10px; grid-template-columns: minmax(0, 1fr); list-style: none; margin: 0; padding: 0; }
@media (min-width: 720px) { .grid.two, .grid.three { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (min-width: 1040px) { .grid.three { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
.grid > li { display: flex; min-width: 0; }
.grid > li > .card { flex: 1; min-width: 0; }
.card { display: flex; gap: 10px; padding: 12px 14px; border: 1px solid var(--orca-border); border-radius: calc(var(--orca-radius) + 2px); background: var(--orca-card); }
.card.warning { border-color: color-mix(in srgb, var(--amber) 45%, transparent); background: color-mix(in srgb, var(--amber) 9%, var(--orca-card)); }
.card.warning > .icon { color: var(--amber); }
.card[role=button] { cursor: pointer; transition: border-color .12s, background-color .12s; }
.card[role=button]:hover { border-color: var(--orca-ring); background: color-mix(in srgb, var(--orca-accent) 60%, var(--orca-card)); }
.card.warning[role=button]:hover { border-color: var(--amber); background: color-mix(in srgb, var(--amber) 16%, var(--orca-card)); }
.card[role=button]:focus-visible { outline: 2px solid var(--orca-ring); outline-offset: 2px; }
.card-head { margin-bottom: 2px; font-size: 11px; font-weight: 600; letter-spacing: .04em; text-transform: uppercase; color: var(--orca-muted-foreground); overflow-wrap: anywhere; }
.card-head.project { color: var(--amber); }
.ask { margin-top: 6px; overflow-wrap: anywhere; }
.card .top { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; }
.name { font-weight: 600; overflow-wrap: anywhere; }
.pill { display: inline-flex; flex: none; align-items: center; gap: 4px; height: 20px; padding: 0 8px; border-radius: 999px; font-size: 11px; font-weight: 600; letter-spacing: .04em; text-transform: uppercase; background: var(--orca-secondary); color: var(--orca-secondary-foreground); }
.pill .icon { width: 12px; height: 12px; margin: 0; color: inherit; }
.pill.success { background: color-mix(in srgb, var(--green) 20%, transparent); color: var(--green); }
.pill.warning { background: color-mix(in srgb, var(--amber) 20%, transparent); color: var(--amber); }
.pill.danger { background: color-mix(in srgb, var(--orca-destructive) 22%, transparent); color: var(--orca-destructive); }
.icon { flex: none; width: 16px; height: 16px; margin-top: 2px; color: var(--orca-muted-foreground); }
.avatar { flex: none; width: 28px; height: 28px; border-radius: 50%; object-fit: cover; background: var(--orca-muted); }
.card > .icon { width: 18px; height: 18px; }
.actions { display: flex; gap: 8px; }
.filter { margin: -8px 0 20px; }
input[type=search] { width: 100%; max-width: 420px; height: 30px; padding: 0 10px; border: 1px solid var(--orca-input); border-radius: 6px; background: transparent; color: inherit; font: inherit; }
input[type=search]:focus-visible { outline: 2px solid var(--orca-ring); outline-offset: 1px; }
button[aria-pressed=true] { background: var(--orca-accent); color: var(--orca-accent-foreground); }
.folds { margin-top: 28px; border-top: 1px solid var(--orca-border); padding-top: 8px; }
.grow { min-width: 0; flex: 1; }
.title { overflow-wrap: anywhere; }
.row { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 4px; }
.badge { display: inline-flex; align-items: center; height: 20px; padding: 0 8px; border-radius: 999px; font-size: 12px; white-space: nowrap; background: var(--orca-secondary); color: var(--orca-secondary-foreground); }
.badge.accent { background: var(--orca-primary); color: var(--orca-primary-foreground); }
.badge.warning { background: color-mix(in srgb, var(--amber) 22%, transparent); color: var(--orca-foreground); }
.badge.danger { background: var(--orca-destructive); color: var(--orca-destructive-foreground); }
.badge.success { background: color-mix(in srgb, var(--green) 22%, transparent); color: var(--orca-foreground); }
.callout { border: 1px solid var(--orca-border); border-left-width: 3px; border-radius: var(--orca-radius); padding: 10px 12px; background: var(--orca-card); }
.callout.success { border-left-color: var(--green); }
.callout.danger { border-left-color: var(--orca-destructive); }
.callout strong { display: block; margin-bottom: 2px; }
pre { margin: 6px 0 0; padding: 8px; border-radius: 6px; background: var(--orca-muted); font: 12px var(--orca-font-mono); white-space: pre-wrap; overflow-wrap: anywhere; }
details { margin-top: 8px; }
summary { cursor: pointer; padding: 4px 0; border-radius: 4px; }
details > .grid { margin: 6px 0 12px; }
.empty { padding: 16px 12px; text-align: center; border: 1px dashed var(--orca-border); border-radius: var(--orca-radius); }
button { display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 10px; border: 1px solid var(--orca-input); border-radius: 6px; background: transparent; color: inherit; font: inherit; cursor: pointer; }
button:hover:not(:disabled), summary:hover { background: var(--orca-accent); color: var(--orca-accent-foreground); }
button:disabled { opacity: .5; cursor: default; }
button:focus-visible, summary:focus-visible { outline: 2px solid var(--orca-ring); outline-offset: 2px; }
.skeleton { height: 14px; margin: 10px 0; border-radius: 4px; background: var(--orca-muted); }
`
document.head.appendChild(style)
const root = document.createElement('main')
document.body.appendChild(root)

// Lucide-style 24×24 outline paths for the few icons the page uses.
const ICONS = {
  bell: 'M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9 M10.3 21a1.94 1.94 0 0 0 3.4 0',
  bot: 'M12 8V4H8 M4 8h16v12H4z M2 14h2 M20 14h2 M15 13v2 M9 13v2',
  agent: 'M4 17l6-6-6-6 M12 19h8',
  refresh: 'M3 12a9 9 0 0 1 15-6.7L21 8 M21 3v5h-5 M21 12a9 9 0 0 1-15 6.7L3 16 M8 16H3v5',
  filter: 'M22 3H2l8 9.46V19l4 2v-8.54z',
  working: 'M22 12h-4l-3 9L9 3l-3 9H2',
  blocked: 'M12 2a10 10 0 1 0 0 20a10 10 0 1 0 0-20 M12 8v4 M12 16h.01',
  waiting: 'M12 2a10 10 0 1 0 0 20a10 10 0 1 0 0-20 M12 6v6l4 2',
  done: 'M20 6 9 17l-5-5'
} as const

let snapshot: Snapshot | null = null
let failure: string | null = null
/** Why the last click could not open what it named; cleared by the next click that works. */
let openFailure: string | null = null
let busy = false
let language: unknown = 'auto'
// The filter only narrows what is already listed. Its field is made once and kept across
// redraws, so typing never loses focus.
let filterOpen = false
let query = ''
const filterInput = document.createElement('input')
filterInput.type = 'search'
filterInput.addEventListener('input', () => {
  query = filterInput.value
  render()
})

const lang = () => pickLang(language, orca.locale)
const t = () => translator(lang())

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, string> = {}, ...children: (Node | string | null)[]) {
  const node = document.createElement(tag)
  for (const [key, value] of Object.entries(props)) node.setAttribute(key, value)
  for (const child of children) if (child !== null) node.append(child)
  return node
}

function icon(name: keyof typeof ICONS): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('class', 'icon')
  svg.setAttribute('aria-hidden', 'true')
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  path.setAttribute('d', ICONS[name])
  for (const [k, v] of Object.entries({ fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })) path.setAttribute(k, v)
  svg.append(path)
  return svg
}

const badge = (b: BadgeView) => el('span', { class: `badge ${b.tone}` }, b.text)

function grid(label: string, columns: 'two' | 'three', cards: HTMLElement[]): HTMLElement {
  return el('ul', { class: `grid ${columns}`, 'aria-label': label }, ...cards)
}

// Bot photos: the snapshot carries only a key per photo; each photo is asked for once per key,
// shrunk to AVATAR_PX and kept here, so a refresh never sends the image again.
const AVATAR_PX = 64
const photos = new Map<string, string | null | 'loading'>()

function shrink(dataUrl: string): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = AVATAR_PX
      const ctx = canvas.getContext('2d')
      if (!ctx) return resolve(dataUrl)
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(img, 0, 0, AVATAR_PX, AVATAR_PX)
      resolve(canvas.toDataURL('image/png'))
    }
    img.onerror = () => resolve(dataUrl)
    img.src = dataUrl
  })
}

function requestPhoto(photo: BotPhoto & { avatar: string }): void {
  photos.set(photo.avatar, 'loading')
  orca.plugin
    .request('dashboard.avatar', { botId: photo.botId, key: photo.avatar }, { timeoutMs: 30_000 })
    .then(async ({ dataUrl }) => photos.set(photo.avatar, dataUrl ? await shrink(dataUrl) : null))
    .catch(() => photos.set(photo.avatar, null))
    .finally(render)
}

/** The bot's photo, round, or `fallback` while it loads or when there is none. */
function botImage(photo: BotPhoto, fallback: keyof typeof ICONS): Element {
  if (!photo.avatar) return icon(fallback)
  const cached = photos.get(photo.avatar)
  if (cached === undefined) requestPhoto({ ...photo, avatar: photo.avatar })
  if (typeof cached !== 'string' || cached === 'loading') return icon(fallback)
  return el('img', { class: 'avatar', src: cached, alt: '' })
}

/** A list entry holding one card. With an action the card is a button: focusable, opened by a
 * click, Enter or Space, with the action as its tooltip. */
function cardItem(key: string, className: string, action: OpenAction | null, ...children: (Node | string | null)[]): HTMLElement {
  const card = el('div', { class: className }, ...children)
  if (action) {
    card.dataset.key = key
    card.setAttribute('role', 'button')
    card.setAttribute('tabindex', '0')
    card.setAttribute('title', action.hint)
    card.setAttribute('aria-description', action.hint)
    card.addEventListener('click', () => void open(action))
    card.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return
      event.preventDefault()
      void open(action)
    })
  }
  return el('li', {}, card)
}

async function open(action: OpenAction): Promise<void> {
  try {
    const result = await orca.plugin.request('dashboard.open', action.target, { timeoutMs: 30_000 })
    openFailure = result.ok ? null : result.error
  } catch (error) {
    openFailure = (error as Error).message
  }
  render()
}

function botCard(bot: BotView): HTMLElement {
  return cardItem(
    `bot:${bot.key}`,
    'card',
    bot.open,
    botImage(bot.photo, 'bot'),
    el(
      'div',
      { class: 'grow' },
      el('div', { class: 'name' }, bot.name),
      bot.description ? el('div', { class: 'muted small' }, bot.description) : null,
      bot.badges.length ? el('div', { class: 'row' }, ...bot.badges.map(badge)) : null
    )
  )
}

const STATE_ICON = { success: 'working', danger: 'blocked', warning: 'waiting', neutral: 'done', accent: 'working' } as const

function agentCard(agent: AgentView): HTMLElement {
  return cardItem(
    `agent:${agent.key}`,
    'card',
    agent.open,
    el(
      'div',
      { class: 'grow' },
      el('div', { class: 'top' }, el('div', { class: 'name' }, agent.name), el('span', { class: `pill ${agent.state.tone}` }, icon(STATE_ICON[agent.state.tone]), agent.state.text)),
      el('div', { class: 'muted small' }, agent.where),
      el('div', { class: 'muted small', style: 'margin-top:6px' }, agent.since)
    )
  )
}

function needsCard(item: NeedsItemView): HTMLElement {
  return cardItem(
    `item:${item.key}`,
    'card warning',
    item.open,
    botImage(item.photo, 'bell'),
    el(
      'div',
      { class: 'grow' },
      el('div', { class: item.header.isProject ? 'card-head project' : 'card-head', ...(item.header.full ? { title: item.header.full } : {}) }, item.header.text),
      el('div', { class: 'title' }, item.label),
      ...(item.ask ?? []).map((decision) =>
        el(
          'div',
          { class: 'ask' },
          el('div', {}, decision.prompt),
          decision.options.length ? el('div', { class: 'row' }, ...decision.options.map((text) => badge({ tone: 'neutral', text }))) : null
        )
      ),
      item.byline ? el('div', { class: 'muted small', style: 'margin-top:4px' }, item.byline) : null
    )
  )
}

function fold(heading: string, open: boolean, content: HTMLElement): HTMLElement {
  const details = el('details', {}, el('summary', {}, heading), content)
  if (open) details.setAttribute('open', '')
  return details
}

function empty(title: string, text: string): HTMLElement {
  return el('div', { class: 'empty' }, el('div', {}, title), el('div', { class: 'muted small' }, text))
}

/** The same order as the panel: counts, needs-you, live agents, bots, then the folds. */
function sections(view: DashboardView): HTMLElement[] {
  const out: (HTMLElement | null)[] = []
  const { needs, allClear, cliError, bots, agents } = view
  if (view.summary.length) {
    out.push(el('div', { class: 'chips' }, ...view.summary.map((chip) => el('span', { class: `chip ${chip.tone}` }, el('b', {}, String(chip.count)), chip.label))))
  }
  if (view.noMatches) out.push(el('section', {}, el('div', { class: 'muted' }, view.noMatches)))
  if (needs) {
    out.push(
      el(
        'section',
        {},
        el('h2', {}, needs.heading, badge({ tone: 'warning', text: String(needs.total) })),
        grid(needs.heading, 'two', needs.items.map(needsCard)),
        ...needs.more.map((line) => el('div', { class: 'muted small', style: 'margin-top:8px' }, line))
      )
    )
  }
  if (allClear) out.push(el('section', {}, el('div', { class: 'callout success', role: 'status' }, el('strong', {}, allClear.title), el('span', { class: 'muted' }, allClear.text))))
  if (cliError) {
    out.push(
      el(
        'section',
        {},
        el('div', { class: 'callout danger', role: 'alert' }, el('strong', {}, cliError.title), ...cliError.lines.map((line) => el('div', {}, line)), cliError.code ? el('pre', {}, cliError.code) : null)
      )
    )
  }
  out.push(
    el(
      'section',
      {},
      el('h2', {}, agents.heading),
      agents.partial ? el('div', { class: 'small', style: 'color:var(--orca-destructive)' }, agents.partial) : null,
      agents.empty ? empty(agents.empty.title, agents.empty.text) : null,
      agents.live.length ? grid(agents.heading, 'two', agents.live.map(agentCard)) : null,
      agents.noneLive ? el('div', { class: 'muted' }, agents.noneLive) : null
    )
  )
  if (bots && (bots.empty || bots.active.length)) {
    out.push(
      el(
        'section',
        {},
        el('h2', {}, bots.heading),
        bots.empty ? empty(bots.empty.title, bots.empty.text) : null,
        bots.active.length ? grid(bots.heading, 'three', bots.active.map(botCard)) : null
      )
    )
  }
  if (bots?.idle || agents.done) {
    out.push(
      el(
        'div',
        { class: 'folds' },
        bots?.idle ? fold(bots.idle.heading, bots.active.length === 0, grid(bots.idle.heading, 'three', bots.idle.rows.map(botCard))) : null,
        agents.done ? fold(agents.done.heading, false, grid(agents.done.heading, 'two', agents.done.rows.map(agentCard))) : null
      )
    )
  }
  return out.filter((n): n is HTMLElement => n !== null)
}

function render(): void {
  const tr = t()
  document.documentElement.lang = lang()
  const view = snapshot ? dashboardView(snapshot, tr, { now: Date.now(), lang: lang(), query }) : null
  const typing = document.activeElement === filterInput
  // A redraw replaces every card: keep the keyboard on the one that had it.
  const focusedCard = (document.activeElement as HTMLElement | null)?.dataset?.key ?? null
  // Keep which folds are open across redraws.
  const open = new Set(Array.from(root.querySelectorAll('details[open] > summary')).map((s) => s.textContent?.replace(/\d+/g, '') ?? ''))
  const refreshButton = el('button', { type: 'button', 'aria-label': busy ? tr('refreshing') : tr('refresh'), title: tr('refresh') }, icon('refresh'), tr('refresh'))
  if (busy) refreshButton.setAttribute('disabled', '')
  refreshButton.addEventListener('click', () => void load('dashboard.refresh'))
  const filterButton = el('button', { type: 'button', 'aria-pressed': String(filterOpen) }, icon('filter'), tr('filter'))
  filterButton.addEventListener('click', () => {
    filterOpen = !filterOpen
    if (!filterOpen) query = filterInput.value = ''
    render()
    if (filterOpen) filterInput.focus()
  })
  filterInput.placeholder = tr('filter.placeholder')
  filterInput.setAttribute('aria-label', tr('filter.label'))
  const header = el(
    'header',
    {},
    el('div', {}, el('h1', {}, tr('title')), view ? el('div', { class: 'muted small' }, tr('updated', { when: view.updated })) : null),
    el('div', { class: 'actions' }, filterButton, refreshButton)
  )
  const body: (HTMLElement | null)[] = []
  if (filterOpen) body.push(el('div', { class: 'filter' }, filterInput))
  if (failure) {
    const retry = el('button', { type: 'button' }, icon('refresh'), tr('retry'))
    retry.addEventListener('click', () => void load('dashboard.refresh'))
    body.push(el('div', { class: 'callout danger', role: 'alert', style: 'margin-bottom:20px' }, el('strong', {}, tr('workerFailed')), el('pre', {}, failure), el('div', { class: 'row', style: 'margin-top:8px' }, retry)))
  }
  if (openFailure) {
    const dismiss = el('button', { type: 'button' }, tr('open.dismiss'))
    dismiss.addEventListener('click', () => {
      openFailure = null
      render()
    })
    body.push(el('div', { class: 'callout danger', role: 'alert', style: 'margin-bottom:20px' }, el('strong', {}, tr('open.failed')), el('pre', {}, openFailure), el('div', { class: 'row', style: 'margin-top:8px' }, dismiss)))
  }
  if (view) body.push(...sections(view))
  else if (!failure) body.push(el('div', { role: 'status', 'aria-label': tr('loading') }, ...Array.from({ length: 6 }, () => el('div', { class: 'skeleton' }))))
  root.replaceChildren(header, ...body.filter((n): n is HTMLElement => n !== null))
  if (typing) filterInput.focus()
  if (focusedCard) (Array.from(root.querySelectorAll<HTMLElement>('[data-key]')).find((card) => card.dataset.key === focusedCard))?.focus()
  for (const summary of Array.from(root.querySelectorAll('details > summary'))) {
    if (open.has(summary.textContent?.replace(/\d+/g, '') ?? '')) summary.parentElement?.setAttribute('open', '')
  }
}

function receive(next: Snapshot): void {
  // The worker's clock can be a few ms ahead of this page's.
  snapshot = { ...next, generatedAt: Math.min(next.generatedAt, Date.now()) }
  render()
}

async function load(name: 'dashboard.get' | 'dashboard.refresh'): Promise<void> {
  busy = true
  render()
  try {
    receive(await orca.plugin.request(name, { locale: orca.locale }, { timeoutMs: 90_000 }))
    failure = null
  } catch (error) {
    failure = (error as Error).message
  } finally {
    busy = false
    render()
  }
}

// The file's text is not used, but Orca waits for the editor to ask for its document.
orca.document?.onDidChange(() => undefined)
orca.plugin.on('dashboard.updated', receive)
const readLanguage = () =>
  orca.settings
    .get('language')
    .then((value) => {
      language = value ?? 'auto'
      render()
    })
    .catch(() => undefined)
orca.settings.onDidChange(({ key }) => void (key === 'language' && readLanguage()))
void readLanguage()
// Relative times are words in the plugin's language: redraw them every 30 s, as the panel does.
setInterval(render, 30_000)
render()
void load('dashboard.get')
