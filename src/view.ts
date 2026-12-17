// What the dashboard shows, worked out once for both entries: the sidebar panel
// (src/panel.tsx, Orca's components) and the tab (src/tab/editor.ts, a custom editor page).
// Order, grouping, counts and every text live here; each entry only draws it.
import type { Lang, Translate } from './i18n'
import type { AgentRow, BotCard, CliError, Snapshot } from './protocol'

/** Needs-you titles shown per bot before "N more". */
export const MAX_TITLES = 5

export type Tone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger'
export type BadgeView = { tone: Tone; text: string }
/** `avatar` is the bot's photo key (see BotCard.avatar); only the tab draws it. */
export type BotPhoto = { botId: string; avatar: string | null }
export type NeedsItemView = { key: string; label: string; bot: string; photo: BotPhoto }
export type BotView = { key: string; name: string; description: string | null; badges: BadgeView[]; photo: BotPhoto }
export type AgentView = { key: string; name: string; where: string; state: BadgeView; since: string }
export type SectionList<T> = { heading: string; rows: T[] }

export type DashboardView = {
  /** When the snapshot was built, as "20 s ago" in the plugin's language. */
  updated: string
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
const STATE_TONE = { blocked: 'danger', waiting: 'warning', working: 'accent', done: 'neutral' } as const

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
  if (inProgress) badges.push({ tone: 'accent', text: t('bots.inProgress', { count: inProgress }) })
  if (waiting) badges.push({ tone: 'neutral', text: t('bots.waiting', { count: waiting }) })
  const description = bot.error ? t('bots.itemsError', { detail: bot.error }) : bot.paused ? t('bots.paused') : null
  return { key: bot.id, name: bot.name, description, badges, photo: { botId: bot.id, avatar: bot.avatar ?? null } }
}

type Clock = { now: number; lang: Lang }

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
        : relativeTime(agent.stateStartedAt, clock.now, clock.lang)
  }
}

export function dashboardView(snap: Snapshot, t: Translate, clock: Clock): DashboardView {
  const bots = snap.bots ?? []
  const hasBots = !snap.botsError && bots.length > 0

  const needy = bots
    .filter((b) => b.counts.needsYou > 0)
    .sort((a, b) => b.counts.needsYou - a.counts.needsYou || a.name.localeCompare(b.name))
  const total = needy.reduce((sum, b) => sum + b.counts.needsYou, 0)
  const needs =
    hasBots && total > 0
      ? {
          heading: t('needs.heading'),
          total,
          items: needy.flatMap((b) =>
            b.needsYou.slice(0, MAX_TITLES).map((item, i) => ({
              key: `${b.id}:${item.number ?? i}`,
              label: itemLabel(item),
              bot: b.name,
              photo: { botId: b.id, avatar: b.avatar ?? null }
            }))
          ),
          more: needy
            .map((b) => ({ bot: b.name, count: b.counts.needsYou - Math.min(b.needsYou.length, MAX_TITLES) }))
            .filter((m) => m.count > 0)
            .map((m) => t('needs.more', m))
        }
      : null

  // The busiest first; bots with nothing open fold away.
  const active = bots
    .filter((b) => openCount(b) > 0 || b.error)
    .sort((a, b) => b.counts.needsYou - a.counts.needsYou || openCount(b) - openCount(a) || a.name.localeCompare(b.name))
  const idle = bots.filter((b) => openCount(b) === 0 && !b.error)

  const byState = (a: AgentRow, b: AgentRow) => STATE_ORDER[a.state] - STATE_ORDER[b.state] || b.stateStartedAt - a.stateStartedAt
  const live = snap.agents.filter((a) => a.state !== 'done').sort(byState)
  const done = snap.agents.filter((a) => a.state === 'done').sort(byState)

  return {
    updated: relativeTime(snap.generatedAt, clock.now, clock.lang),
    needs,
    allClear: hasBots && total === 0 ? { title: t('needs.noneTitle'), text: t('needs.none') } : null,
    cliError: snap.botsError ? cliErrorView(snap.botsError, t) : null,
    bots: snap.botsError
      ? null
      : {
          heading: t('bots.heading', { count: bots.length }),
          active: active.map((b) => botView(b, t)),
          idle: idle.length ? { heading: t('bots.idle', { count: idle.length }), rows: idle.map((b) => botView(b, t)) } : null,
          empty: bots.length === 0 ? { title: t('bots.none'), text: t('bots.noneHint') } : null
        },
    agents: {
      heading: t('agents.heading', { count: live.length }),
      partial: snap.agentsFailed ? t('agents.partial', { count: snap.agentsFailed.count }) : null,
      live: live.map((a) => agentView(a, t, clock)),
      noneLive: snap.agents.length > 0 && live.length === 0 ? t('agents.noneLive') : null,
      done: done.length ? { heading: t('agents.done', { count: done.length }), rows: done.map((a) => agentView(a, t, clock)) } : null,
      empty: snap.agents.length === 0 ? { title: t('agents.none'), text: t('agents.noneHint') } : null
    }
  }
}
