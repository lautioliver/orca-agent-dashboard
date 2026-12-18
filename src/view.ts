// What the dashboard shows, worked out once for both entries: the sidebar panel
// (src/panel.tsx, Orca's components) and the tab (src/tab/editor.ts, a custom editor page).
// Order, grouping, counts and every text live here; each entry only draws it.
import type { Lang, Translate } from './i18n'
import { MAX_WORKSPACES, NEEDS_PAGE, type AgentRow, type BotCard, type CliError, type ItemQuestion, type OpenTarget, type Snapshot } from './protocol'

/** Needs-you titles shown per bot before "N more". */
export const MAX_TITLES = 5

export type Tone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger'
export type BadgeView = { tone: Tone; text: string }
/** `avatar` is the bot's photo key (see BotCard.avatar); only the tab draws it. */
export type BotPhoto = { botId: string; avatar: string | null }
/** A decision the bot asks, kept short: its question line and its first quick replies. */
export type AskView = { prompt: string; options: string[] }
/** What clicking a card does: `target` goes to the worker's `dashboard.open`, `hint` is the
 * tooltip and the accessible description. A card without one is not clickable. */
export type OpenAction = { target: OpenTarget; hint: string }
/** `when` is the item's last activity ("2 min ago"), null when the CLI gave no time. `ask` is what
 * the bot asks, null when the item asks nothing. `project` is the item's `owner/repo`, or null. */
export type NeedsItemView = { key: string; label: string; bot: string; project: string | null; photo: BotPhoto; when: string | null; ask: AskView[] | null; open: OpenAction | null
  /** The card's header: the item's project (the repository's name), else the bot's name.
   * `full` is `owner/repo` for a tooltip, null for a bot name. `byline` is what goes under the
   * card: the bot when the header is a project, and the time. */
  header: { text: string; full: string | null; isProject: boolean }
  byline: string | null
}

/** How much of a question a card shows. */
export const ASK_LIMITS = { decisions: 2, prompt: 140, options: 4 }

const shorten = (text: string, max: number) => {
  const line = text.replace(/\s+/g, ' ').trim()
  return line.length > max ? `${line.slice(0, max - 1).trimEnd()}…` : line
}

/** The question in a few lines: the first decisions, each line cut to a readable length, and at
 * most a few options with "+N" for the rest. */
export function askView(question: ItemQuestion | null | undefined): AskView[] | null {
  if (!question?.length) return null
  return question.slice(0, ASK_LIMITS.decisions).map((d) => {
    const extra = d.options.length - ASK_LIMITS.options
    const options = d.options.slice(0, ASK_LIMITS.options).map((o) => shorten(o, 40))
    return { prompt: shorten(d.prompt, ASK_LIMITS.prompt), options: extra > 0 ? [...options, `+${extra}`] : options }
  })
}
export type BotView = { key: string; name: string; description: string | null; badges: BadgeView[]; photo: BotPhoto; open: OpenAction }
export type AgentView = { key: string; name: string; where: string; state: BadgeView; since: string; open: OpenAction }
export type SectionList<T> = { heading: string; rows: T[] }
export type ChipKey = 'needs' | 'inProgress' | 'bots' | 'done'
/** One of the counts at the top: what needs the person, what is in progress, bots, finished.
 * Each is a button (see `pressChip`): `focused` when the last press went to its section,
 * `pressed` when the view shows only that section. `hint` says what the next press does. */
export type Chip = { key: ChipKey; tone: Tone; count: number; label: string; focused: boolean; pressed: boolean; hint: string }

/** What the counters at the top are doing: the section the last press went to, and the one the
 * view is narrowed to. */
export type ChipState = { focused: ChipKey | null; only: ChipKey | null }
export const NO_CHIP: ChipState = { focused: null, only: null }

/** A press on a counter: the first goes to its section, a second on the same one shows only that
 * section, and one more shows everything again. While the view is narrowed, another counter
 * narrows it to its own section instead. */
export function pressChip(state: ChipState, key: ChipKey): ChipState {
  if (state.only === key) return NO_CHIP
  if (state.only !== null) return { focused: key, only: key }
  if (state.focused === key) return { focused: key, only: key }
  return { focused: key, only: null }
}

/** The part of the page a counter goes to. In progress counts bots' items, so it goes to the bots. */
export type SectionKey = 'needs' | 'bots' | 'done'
export const CHIP_SECTION: Record<ChipKey, SectionKey> = { needs: 'needs', inProgress: 'bots', bots: 'bots', done: 'done' }

export type DashboardView = {
  /** When the snapshot was built, as "20 s ago" in the plugin's language. */
  updated: string
  /** The counts at the top, for everything (the filter does not change them). Empty when there
   * is nothing to count. */
  summary: Chip[]
  /** Set when the filter hides everything. */
  noMatches: string | null
  /** Set while a counter narrows the view: what is shown, and the button that shows everything. */
  only: { key: ChipKey; text: string; clear: string } | null
  /** The section the last counter press went to, for the entries to scroll to and mark. */
  focus: SectionKey | null
  /** Which parts are drawn: a counter can narrow the view to one. */
  show: { needs: boolean; agents: boolean; bots: boolean; idle: boolean; done: boolean }
  /** Folds a counter opened; null leaves a fold as the person left it. */
  forceOpen: { idle: boolean; done: boolean }
  /** What was not read because of a cap, as short notes. Empty when nothing was left out. */
  limits: string[]
  /** null when bots could not be read (see `cliError`) or there are none. */
  needs: { heading: string; total: number; items: NeedsItemView[]; more: string[] } | null
  allClear: { title: string; text: string } | null
  cliError: { title: string; lines: string[]; code: string | null } | null
  bots: { heading: string; active: BotView[]; idle: SectionList<BotView> | null; empty: { title: string; text: string } | null } | null
  agents: {
    heading: string
    partial: string | null
    live: AgentView[]
    noneLive: string | null
    done: SectionList<AgentView> | null
    empty: { title: string; text: string } | null
  }
}

/** Blocked and waiting agents need a look first; working ones are fine. */
const STATE_ORDER = { blocked: 0, waiting: 1, working: 2, done: 3 } as const
const STATE_TONE = { blocked: 'danger', waiting: 'warning', working: 'success', done: 'neutral' } as const

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['second', 60],
  ['minute', 60],
  ['hour', 24],
  ['day', 365],
  ['year', Infinity]
]

/** One formatter per language: building one costs more than formatting with it. */
const formats = new Map<Lang, Intl.RelativeTimeFormat>()
export function relativeFormat(lang: Lang): Intl.RelativeTimeFormat {
  let fmt = formats.get(lang)
  if (!fmt) formats.set(lang, (fmt = new Intl.RelativeTimeFormat(lang, { numeric: 'always', style: 'short' })))
  return fmt
}

/** "3 min ago" / "hace 3 min" in the plugin's language (Orca's own RelativeTime would follow
 * Orca's language instead of the `language` setting). Never in the future. */
export function relativeTime(at: number, now: number, lang: Lang): string {
  const fmt = relativeFormat(lang)
  // -0, not 0: Intl reads +0 as "in 0 sec."
  let value = Math.min(-0, Math.round((at - now) / 1000))
  for (const [unit, size] of UNITS) {
    if (Math.abs(value) < size) return fmt.format(value, unit)
    value = Math.round(value / size)
  }
  return fmt.format(value, 'year')
}

export const openCount = (b: BotCard) => b.counts.needsYou + b.counts.inProgress + b.counts.waiting

export function itemLabel(item: { number: number | null; title: string }): string {
  if (item.number === null) return item.title
  return item.title ? `#${item.number} ${item.title}` : `#${item.number}`
}

function cliErrorView(error: CliError, t: Translate): NonNullable<DashboardView['cliError']> {
  if (error.kind === 'not_found') {
    return { title: t('cli.notFoundTitle'), lines: [t('cli.notFound', { path: error.path }), t('cli.notFoundFix')], code: null }
  }
  return { title: t('cli.failedTitle'), lines: [], code: error.detail }
}

function botView(bot: BotCard, t: Translate): BotView {
  const { needsYou, inProgress, waiting } = bot.counts
  const badges: BadgeView[] = []
  if (needsYou) badges.push({ tone: 'warning', text: t('bots.needsYou', { count: needsYou }) })
  if (inProgress) badges.push({ tone: 'success', text: t('bots.inProgress', { count: inProgress }) })
  if (waiting) badges.push({ tone: 'neutral', text: t('bots.waiting', { count: waiting }) })
  const description = bot.error ? t('bots.itemsError', { detail: bot.error }) : bot.paused ? t('bots.paused') : null
  return {
    key: bot.id,
    name: bot.name,
    description,
    badges,
    photo: { botId: bot.id, avatar: bot.avatar ?? null },
    open: { target: { kind: 'bot', botId: bot.id }, hint: t('open.bot', { bot: bot.name }) }
  }
}

/** `query` is the filter's text: only what contains it (any case) is listed. `chips` is what the
 * counters at the top are doing (see `pressChip`). */
type Clock = { now: number; lang: Lang; query?: string; chips?: ChipState }

/** The words of a question the filter looks in: every decision and every option, uncut. */
const questionTexts = (question: ItemQuestion | null | undefined) => (question ?? []).flatMap((d) => [d.prompt, ...d.options])

/** True when the filter is empty or one of `texts` contains it, ignoring case and accents. */
export function matches(query: string | undefined, ...texts: (string | null | undefined)[]): boolean {
  const q = fold(query ?? '')
  return q === '' || texts.some((text) => text != null && fold(text).includes(q))
}

const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()

function agentView(agent: AgentRow, t: Translate, clock: Clock): AgentView {
  const place = agent.branch && agent.branch !== agent.workspaceName ? `${agent.workspaceName} · ${agent.branch}` : agent.workspaceName
  // A worker with no terminal is named after its workspace; say why there is no agent name.
  const where = agent.source === 'workspace' ? [agent.branch, t('agents.noTerminal')].filter(Boolean).join(' · ') : place
  return {
    key: agent.key,
    name: agent.source === 'workspace' ? agent.workspaceName : (agent.task ?? agent.title ?? agent.agent ?? t('agents.unnamed')),
    where,
    state: { tone: STATE_TONE[agent.state], text: t(`state.${agent.state}`) },
    since:
      agent.source === 'workspace'
        ? t('agents.lastActivity', { when: relativeTime(agent.stateStartedAt, clock.now, clock.lang) })
        : relativeTime(agent.stateStartedAt, clock.now, clock.lang),
    open: {
      target: { kind: 'agent', workspaceId: agent.workspaceId, terminalId: agent.terminalId },
      hint: agent.terminalId ? t('open.terminal') : t('open.workspace', { workspace: agent.workspaceName })
    }
  }
}

export function dashboardView(snap: Snapshot, t: Translate, clock: Clock): DashboardView {
  const bots = snap.bots ?? []
  const hasBots = !snap.botsError && bots.length > 0

  const query = clock.query?.trim() ?? ''
  const needy = bots
    .filter((b) => b.counts.needsYou > 0)
    .sort((a, b) => b.counts.needsYou - a.counts.needsYou || a.name.localeCompare(b.name))
  const total = needy.reduce((sum, b) => sum + b.counts.needsYou, 0)
  const needsItems: NeedsItemView[] = needy.flatMap((b) =>
    b.needsYou
      .map((item, i) => ({ item, i }))
      // Filter before the cap, so a search finds an item past the first MAX_TITLES. The question
      // is searched whole, not only the part a card shows.
      .filter(({ item }) => matches(query, itemLabel(item), b.name, item.project, ...questionTexts(item.question)))
      .map(({ item, i }) => {
        const when = item.at === null || item.at === undefined ? null : relativeTime(item.at, clock.now, clock.lang)
        const project = item.project ?? null
        return {
          key: `${b.id}:${item.number ?? i}`,
          label: itemLabel(item),
          bot: b.name,
          project,
          header: project ? { text: project.split('/').pop() || project, full: project, isProject: true } : { text: b.name, full: null, isProject: false },
          byline: [project ? b.name : null, when].filter(Boolean).join(' · ') || null,
          photo: { botId: b.id, avatar: b.avatar ?? null },
          when,
          ask: askView(item.question),
          open: item.chatId ? { target: { kind: 'item' as const, botId: b.id, chatId: item.chatId }, hint: t('open.item', { bot: b.name }) } : null
        }
      })
      .slice(0, MAX_TITLES)
  )
  const needsMore = needy
    .filter((b) => matches(query, b.name))
    .map((b) => ({ bot: b.name, count: b.counts.needsYou - Math.min(b.needsYou.length, MAX_TITLES) }))
    .filter((m) => m.count > 0)
    .map((m) => t('needs.more', m))
  const needs =
    hasBots && total > 0 && (needsItems.length > 0 || needsMore.length > 0)
      ? { heading: t('needs.heading'), total: query ? needsItems.length : total, items: needsItems, more: needsMore }
      : null

  // The busiest first; bots with nothing open fold away.
  const chips = clock.chips ?? NO_CHIP
  const only = chips.only
  // In progress narrows the bots to those with something in progress.
  const shownBots = bots.filter((b) => matches(query, b.name) && (only !== 'inProgress' || b.counts.inProgress > 0))
  const active = shownBots
    .filter((b) => openCount(b) > 0 || b.error)
    .sort((a, b) => b.counts.needsYou - a.counts.needsYou || openCount(b) - openCount(a) || a.name.localeCompare(b.name))
  const idle = shownBots.filter((b) => openCount(b) === 0 && !b.error)

  const byState = (a: AgentRow, b: AgentRow) => STATE_ORDER[a.state] - STATE_ORDER[b.state] || b.stateStartedAt - a.stateStartedAt
  const allDone = snap.agents.filter((a) => a.state === 'done')
  // The filter also looks at the agent's kind and terminal title (a task name hides them) and at
  // its state, in the plugin's language and in English.
  const views = snap.agents
    .map((a) => ({ row: a, view: agentView(a, t, clock) }))
    .filter(({ row, view }) => matches(query, view.name, view.where, row.agent, row.title, view.state.text, row.state))
  const live = views.filter(({ row }) => row.state !== 'done').sort((a, b) => byState(a.row, b.row)).map(({ view }) => view)
  const done = views.filter(({ row }) => row.state === 'done').sort((a, b) => byState(a.row, b.row)).map(({ view }) => view)

  const summary: Chip[] = []
  const chip = (key: ChipKey, tone: Tone, count: number, label: string): Chip => {
    const pressed = only === key
    const focused = chips.focused === key
    // What the next press does (see pressChip).
    const hint = pressed ? t('chip.all') : only !== null || focused ? t('chip.only', { label }) : t('chip.focus', { label })
    // A colour means there is something there: a zero stays neutral.
    return { key, tone: count === 0 ? 'neutral' : tone, count, label, focused, pressed, hint }
  }
  if (hasBots) {
    summary.push(
      chip('needs', 'warning', total, t('summary.needsYou')),
      chip('inProgress', 'success', bots.reduce((sum, b) => sum + b.counts.inProgress, 0), t('summary.inProgress')),
      chip('bots', 'neutral', bots.length, t('summary.bots'))
    )
  }
  if (hasBots || snap.agents.length > 0) summary.push(chip('done', 'neutral', allDone.length, t('summary.done')))
  // A counter that is no longer drawn narrows nothing.
  const onlyChip = summary.find((c) => c.key === only) ?? null
  const section = onlyChip ? CHIP_SECTION[onlyChip.key] : null
  const show = {
    needs: section === null || section === 'needs',
    agents: section === null,
    bots: section === null || section === 'bots',
    idle: section === null || (section === 'bots' && only === 'bots'),
    done: section === null || section === 'done'
  }

  const allClear = hasBots && total === 0 ? { title: t('needs.noneTitle'), text: t('needs.none') } : null
  const nothingShown =
    !(show.needs && (needs || allClear)) && !(show.bots && active.length) && !(show.idle && idle.length) && !(show.agents && live.length) && !(show.done && done.length)
  const filtered = query !== '' && (bots.length > 0 || snap.agents.length > 0) && nothingShown

  const limits: string[] = []
  if (snap.workspacesSkipped) limits.push(t('limits.workspaces', { max: MAX_WORKSPACES, count: snap.workspacesSkipped }))
  for (const b of bots) if (b.counts.needsYou > NEEDS_PAGE) limits.push(t('limits.needs', { bot: b.name, max: NEEDS_PAGE }))

  return {
    updated: relativeTime(snap.generatedAt, clock.now, clock.lang),
    summary,
    noMatches: filtered ? t('filter.none', { query }) : onlyChip && nothingShown && !snap.botsError ? t('only.none') : null,
    only: onlyChip ? { key: onlyChip.key, text: t('only.showing', { label: onlyChip.label }), clear: t('chip.all') } : null,
    focus: chips.focused && summary.some((c) => c.key === chips.focused) ? CHIP_SECTION[chips.focused] : null,
    show,
    forceOpen: { idle: show.idle && section === 'bots', done: section === 'done' },
    limits,
    needs,
    allClear,
    cliError: snap.botsError ? cliErrorView(snap.botsError, t) : null,
    bots: snap.botsError
      ? null
      : {
          heading: t('bots.heading', { count: shownBots.length }),
          active: active.map((b) => botView(b, t)),
          idle: idle.length ? { heading: t('bots.idle', { count: idle.length }), rows: idle.map((b) => botView(b, t)) } : null,
          empty: bots.length === 0 ? { title: t('bots.none'), text: t('bots.noneHint') } : null
        },
    agents: {
      heading: t('agents.heading', { count: live.length }),
      partial: snap.agentsFailed ? t('agents.partial', { count: snap.agentsFailed.count }) : null,
      live,
      noneLive: !query && snap.agents.length > 0 && live.length === 0 ? t('agents.noneLive') : null,
      done: done.length ? { heading: t('agents.done', { count: done.length }), rows: done } : null,
      empty: snap.agents.length === 0 ? { title: t('agents.none'), text: t('agents.noneHint') } : null
    }
  }
}
