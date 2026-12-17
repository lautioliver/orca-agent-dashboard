// The dashboard in a main-area tab. A custom editor for `.agentdash` files: the file only gives
// Orca something to open (its text is never read or written). What it shows comes from
// src/view.ts, the same view the sidebar panel draws; this page only draws it with HTML, since
// custom editors cannot use Orca's components. Colours and fonts come from Orca's theme variables.
import { pickLang, translator } from '../i18n'
import type { Snapshot } from '../protocol'
import { dashboardView, type BotPhoto, type AgentView, type BadgeView, type BotView, type DashboardView } from '../view'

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
.cols { display: grid; gap: 28px; grid-template-columns: 1fr; }
@media (min-width: 820px) { .cols { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); } }
section + section { margin-top: 24px; }
h2 { display: flex; align-items: center; gap: 6px; margin: 0 0 6px; font-size: 11px; font-weight: 600; letter-spacing: .06em; text-transform: uppercase; color: var(--orca-muted-foreground); }
ul { list-style: none; margin: 0; padding: 0; border: 1px solid var(--orca-border); border-radius: var(--orca-radius); background: var(--orca-card); }
li { display: flex; gap: 10px; padding: 8px 12px; }
li + li { border-top: 1px solid var(--orca-border); }
.icon { flex: none; width: 16px; height: 16px; margin-top: 2px; color: var(--orca-muted-foreground); }
.avatar { flex: none; width: 20px; height: 20px; margin: 0 -2px; border-radius: 50%; object-fit: cover; background: var(--orca-muted); }
.grow { min-width: 0; flex: 1; }
.title { overflow-wrap: anywhere; }
.row { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 4px; }
.badge { display: inline-flex; align-items: center; height: 20px; padding: 0 8px; border-radius: 999px; font-size: 12px; white-space: nowrap; background: var(--orca-secondary); color: var(--orca-secondary-foreground); }
.badge.accent { background: var(--orca-primary); color: var(--orca-primary-foreground); }
.badge.warning { background: color-mix(in srgb, #d99a00 22%, transparent); color: var(--orca-foreground); }
.badge.danger { background: var(--orca-destructive); color: var(--orca-destructive-foreground); }
.badge.success { background: color-mix(in srgb, #2f9e5b 22%, transparent); color: var(--orca-foreground); }
.callout { border: 1px solid var(--orca-border); border-left-width: 3px; border-radius: var(--orca-radius); padding: 10px 12px; background: var(--orca-card); }
.callout.success { border-left-color: #2f9e5b; }
.callout.danger { border-left-color: var(--orca-destructive); }
.callout strong { display: block; margin-bottom: 2px; }
pre { margin: 6px 0 0; padding: 8px; border-radius: 6px; background: var(--orca-muted); font: 12px var(--orca-font-mono); white-space: pre-wrap; overflow-wrap: anywhere; }
details { margin-top: 8px; }
summary { cursor: pointer; padding: 4px 0; border-radius: 4px; }
details > ul { margin-top: 6px; }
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
  refresh: 'M3 12a9 9 0 0 1 15-6.7L21 8 M21 3v5h-5 M21 12a9 9 0 0 1-15 6.7L3 16 M8 16H3v5'
} as const

let snapshot: Snapshot | null = null
let failure: string | null = null
let busy = false
let language: unknown = 'auto'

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

function list(label: string, rows: HTMLElement[]): HTMLElement {
  return el('ul', { 'aria-label': label }, ...rows)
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

function botRow(bot: BotView): HTMLElement {
  return el(
    'li',
    {},
    botImage(bot.photo, 'bot'),
    el(
      'div',
      { class: 'grow' },
      el('div', { class: 'title' }, bot.name),
      bot.description ? el('div', { class: 'muted small' }, bot.description) : null,
      bot.badges.length ? el('div', { class: 'row' }, ...bot.badges.map(badge)) : null
    )
  )
}

function agentRow(agent: AgentView): HTMLElement {
  return el(
    'li',
    {},
    icon('agent'),
    el(
      'div',
      { class: 'grow' },
      el('div', { class: 'title' }, agent.name),
      el('div', { class: 'muted small' }, agent.where),
      el('div', { class: 'row' }, badge(agent.state), el('span', { class: 'muted small' }, agent.since))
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

function sections(view: DashboardView): HTMLElement {
  const left = el('div')
  const right = el('div')
  const { needs, allClear, cliError, bots, agents } = view
  if (needs) {
    left.append(
      el(
        'section',
        {},
        el('h2', {}, needs.heading, badge({ tone: 'warning', text: String(needs.total) })),
        list(
          needs.heading,
          needs.items.map((item) =>
            el('li', {}, botImage(item.photo, 'bell'), el('div', { class: 'grow' }, el('div', { class: 'title' }, item.label), el('div', { class: 'muted small' }, item.bot)))
          )
        ),
        ...needs.more.map((line) => el('div', { class: 'muted small', style: 'margin-top:6px' }, line))
      )
    )
  }
  if (allClear) left.append(el('section', {}, el('div', { class: 'callout success', role: 'status' }, el('strong', {}, allClear.title), el('span', { class: 'muted' }, allClear.text))))
  if (cliError) {
    left.append(
      el(
        'section',
        {},
        el('div', { class: 'callout danger', role: 'alert' }, el('strong', {}, cliError.title), ...cliError.lines.map((line) => el('div', {}, line)), cliError.code ? el('pre', {}, cliError.code) : null)
      )
    )
  }
  if (bots) {
    left.append(
      el(
        'section',
        {},
        el('h2', {}, bots.heading),
        bots.empty ? empty(bots.empty.title, bots.empty.text) : null,
        bots.active.length ? list(bots.heading, bots.active.map(botRow)) : null,
        bots.idle ? fold(bots.idle.heading, bots.active.length === 0, list(bots.idle.heading, bots.idle.rows.map(botRow))) : null
      )
    )
  }
  right.append(
    el(
      'section',
      {},
      el('h2', {}, agents.heading),
      agents.partial ? el('div', { class: 'small', style: 'color:var(--orca-destructive)' }, agents.partial) : null,
      agents.empty ? empty(agents.empty.title, agents.empty.text) : null,
      agents.live.length ? list(agents.heading, agents.live.map(agentRow)) : null,
      agents.noneLive ? el('div', { class: 'muted' }, agents.noneLive) : null,
      agents.done ? fold(agents.done.heading, false, list(agents.done.heading, agents.done.rows.map(agentRow))) : null
    )
  )
  return el('div', { class: 'cols' }, left, right)
}

function render(): void {
  const tr = t()
  document.documentElement.lang = lang()
  const view = snapshot ? dashboardView(snapshot, tr, { now: Date.now(), lang: lang() }) : null
  // Keep which folds are open across redraws.
  const open = new Set(Array.from(root.querySelectorAll('details[open] > summary')).map((s) => s.textContent?.replace(/\d+/g, '') ?? ''))
  const refreshButton = el('button', { type: 'button', 'aria-label': busy ? tr('refreshing') : tr('refresh'), title: tr('refresh') }, icon('refresh'), tr('refresh'))
  if (busy) refreshButton.setAttribute('disabled', '')
  refreshButton.addEventListener('click', () => void load('dashboard.refresh'))
  const header = el(
    'header',
    {},
    el('div', {}, el('h1', {}, tr('title')), view ? el('div', { class: 'muted small' }, tr('updated', { when: view.updated })) : null),
    refreshButton
  )
  const body: (HTMLElement | null)[] = []
  if (failure) {
    const retry = el('button', { type: 'button' }, icon('refresh'), tr('retry'))
    retry.addEventListener('click', () => void load('dashboard.refresh'))
    body.push(el('div', { class: 'callout danger', role: 'alert', style: 'margin-bottom:20px' }, el('strong', {}, tr('workerFailed')), el('pre', {}, failure), el('div', { class: 'row', style: 'margin-top:8px' }, retry)))
  }
  if (view) body.push(sections(view))
  else if (!failure) body.push(el('div', { role: 'status', 'aria-label': tr('loading') }, ...Array.from({ length: 6 }, () => el('div', { class: 'skeleton' }))))
  root.replaceChildren(header, ...body.filter((n): n is HTMLElement => n !== null))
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
