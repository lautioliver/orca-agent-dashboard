// What the dashboard shows, worked out once for both entries: the sidebar panel
// (src/panel.tsx, Orca's components) and the tab (src/tab/editor.ts, a custom editor page).
// Order, grouping, counts and every text live here; each entry only draws it.
import type { Translate } from './i18n'
import type { AgentRow, BotCard, CliError, Snapshot } from './protocol'

/** Needs-you titles shown per bot before "N more". */
export const MAX_TITLES = 5

export type Tone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger'
export type BadgeView = { tone: Tone; text: string }
export type NeedsItemView = { key: string; label: string; bot: string }
export type BotView = { key: string; name: string; description: string | null; badges: BadgeView[] }
export type AgentView = { key: string; name: string; where: string; state: BadgeView; since: number }
export type SectionList<T> = { heading: string; rows: T[] }

export type DashboardView = {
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
  return { key: bot.id, name: bot.name, description, badges }
}

function agentView(agent: AgentRow, t: Translate): AgentView {
  const where = agent.branch && agent.branch !== agent.workspaceName ? `${agent.workspaceName} · ${agent.branch}` : agent.workspaceName
  return {
    key: agent.key,
    name: agent.task ?? agent.title ?? agent.agent ?? t('agents.unnamed'),
    where,
    state: { tone: STATE_TONE[agent.state], text: t(`state.${agent.state}`) },
    since: agent.stateStartedAt
  }
}

export function dashboardView(snap: Snapshot, t: Translate): DashboardView {
  const bots = snap.bots ?? []
  const hasBots = !snap.botsError && bots.length > 0

  const needy = bots
    .filter((b) => b.counts.needsYou > 0)
    .sort((a, b) => b.counts.needsYou - a.counts.needsYou || a.name.localeCompare(b.name))
  const total = needy.reduce((sum, b) => sum + b.counts.needsYou, 0)
  const needs =
    hasBots && total > 0
      ? {
          heading: t('needs.heading', { count: total }),
          total,
          items: needy.flatMap((b) =>
            b.needsYou.slice(0, MAX_TITLES).map((item, i) => ({ key: `${b.id}:${item.number ?? i}`, label: itemLabel(item), bot: b.name }))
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
      live: live.map((a) => agentView(a, t)),
      noneLive: snap.agents.length > 0 && live.length === 0 ? t('agents.noneLive') : null,
      done: done.length ? { heading: t('agents.done', { count: done.length }), rows: done.map((a) => agentView(a, t)) } : null,
      empty: snap.agents.length === 0 ? { title: t('agents.none'), text: t('agents.noneHint') } : null
    }
  }
}
