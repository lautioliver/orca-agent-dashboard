// What the dashboard shows, worked out once for both entries: the sidebar panel
// (src/panel.tsx, Orca's components) and the tab (src/tab/editor.ts, a custom editor page).
// Order, grouping, counts and every text live here; each entry only draws it.
import type { Lang, Translate } from './i18n'
import type { AgentRow, BotCard, CliError, ItemQuestion, OpenTarget, Snapshot } from './protocol'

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
/** One of the counts at the top: what needs the person, what is in progress, bots, finished. */
export type Chip = { key: 'needs' | 'inProgress' | 'bots' | 'done'; tone: Tone; count: number; label: string }

export type DashboardView = {
  /** When the snapshot was built, as "20 s ago" in the plugin's language. */
  updated: string
  /** The counts at the top, for everything (the filter does not change them). Empty when there
   * is nothing to count. */
  summary: Chip[]
  /** Set when the filter hides everything. */
  noMatches: string | null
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

/** "3 min ago" / "hace 3 min" in the plugin's language (Orca's own RelativeTime would follow
 * Orca's language instead of the `language` setting). Never in the future. */
export function relativeTime(at: number, now: number, lang: Lang): string {
  const fmt = new Intl.RelativeTimeFormat(lang, { numeric: 'always', style: 'short' })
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

/** `query` is the filter's text: only what contains it (any case) is listed. */
type Clock = { now: number; lang: Lang; query?: string }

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
      .map((item, i) => {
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
      // Filter before the cap, so a search finds an item past the first MAX_TITLES.
      .filter((item) => matches(query, item.label, item.bot, item.project))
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
  const shownBots = bots.filter((b) => matches(query, b.name))
  const active = shownBots
    .filter((b) => openCount(b) > 0 || b.error)
    .sort((a, b) => b.counts.needsYou - a.counts.needsYou || openCount(b) - openCount(a) || a.name.localeCompare(b.name))
  const idle = shownBots.filter((b) => openCount(b) === 0 && !b.error)

  const byState = (a: AgentRow, b: AgentRow) => STATE_ORDER[a.state] - STATE_ORDER[b.state] || b.stateStartedAt - a.stateStartedAt
  const allDone = snap.agents.filter((a) => a.state === 'done')
  const views = snap.agents.map((a) => ({ row: a, view: agentView(a, t, clock) })).filter(({ view }) => matches(query, view.name, view.where))
  const live = views.filter(({ row }) => row.state !== 'done').sort((a, b) => byState(a.row, b.row)).map(({ view }) => view)
  const done = views.filter(({ row }) => row.state === 'done').sort((a, b) => byState(a.row, b.row)).map(({ view }) => view)

  const summary: Chip[] = []
  if (hasBots) {
    summary.push(
      { key: 'needs', tone: 'warning', count: total, label: t('summary.needsYou') },
      { key: 'inProgress', tone: 'success', count: bots.reduce((sum, b) => sum + b.counts.inProgress, 0), label: t('summary.inProgress') },
      { key: 'bots', tone: 'neutral', count: bots.length, label: t('summary.bots') }
    )
  }
  if (hasBots || snap.agents.length > 0) summary.push({ key: 'done', tone: 'neutral', count: allDone.length, label: t('summary.done') })
  // A colour means there is something there: a zero stays neutral.
  for (const chip of summary) if (chip.count === 0) chip.tone = 'neutral'

  const nothingShown = !needs && active.length === 0 && idle.length === 0 && live.length === 0 && done.length === 0
  const filtered = query !== '' && (bots.length > 0 || snap.agents.length > 0) && nothingShown

  return {
    updated: relativeTime(snap.generatedAt, clock.now, clock.lang),
    summary,
    noMatches: filtered ? t('filter.none', { query }) : null,
    needs,
    allClear: hasBots && total === 0 ? { title: t('needs.noneTitle'), text: t('needs.none') } : null,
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
