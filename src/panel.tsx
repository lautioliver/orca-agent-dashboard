// No build step: Orca strips the types and compiles the JSX when the panel loads.
import {
  atom,
  Badge,
  Box,
  Callout,
  Card,
  Code,
  Collapsible,
  EmptyState,
  env,
  Heading,
  IconButton,
  plugin,
  read,
  RelativeTime,
  Row,
  set,
  settings,
  Skeleton,
  Stack,
  Text,
  type PanelContext
} from 'orca'
import { pickLang, translator, type Translate } from './i18n'
import type { AgentRow, BotCard, CliError, Snapshot } from './protocol'

/** Needs-you titles shown per bot before "and N more". */
const MAX_TITLES = 5

const snapshot = atom<Snapshot | null>(null)
const loading = atom(false)
const failure = atom<string | null>(null)
/** The `language` setting: 'auto' follows Orca's UI language. */
const languageSetting = atom<unknown>('auto')

async function load(name: 'dashboard.get' | 'dashboard.refresh'): Promise<void> {
  set(loading, true)
  try {
    receive(await plugin.request(name, { locale: env.locale }, { timeoutMs: 90_000 }))
    set(failure, null)
  } catch (error) {
    set(failure, (error as Error).message)
  } finally {
    set(loading, false)
  }
}

const refresh = () => load('dashboard.refresh')

/** Stores a snapshot. The worker's clock can be a few ms ahead of the panel's, which would read
 * "in 0 s", so the time is capped to now. */
function receive(next: Snapshot): void {
  set(snapshot, { ...next, generatedAt: Math.min(next.generatedAt, Date.now()) })
}

/** Runs once before the first render; what it pushes to `subscriptions` ends with the panel. */
export function setup(ctx: PanelContext): void {
  // The worker rebuilds on agent.status.changed (and on its poll) and posts every snapshot here.
  ctx.subscriptions.push(plugin.on('dashboard.updated', receive))
  const readLanguage = () =>
    void settings
      .get('language')
      .then((value) => set(languageSetting, value ?? 'auto'))
      .catch(() => undefined)
  ctx.subscriptions.push(settings.onDidChange(({ key }) => key === 'language' && readLanguage()))
  readLanguage()
  void load('dashboard.get')
}

const STATE_TONE = { blocked: 'danger', waiting: 'warning', working: 'accent', done: 'success' } as const

function itemLabel(item: { number: number | null; title: string }): string {
  if (item.number === null) return item.title
  return item.title ? `#${item.number} ${item.title}` : `#${item.number}`
}

function BotCardView({ bot, t }: { bot: BotCard; t: Translate }) {
  const shown = bot.needsYou.slice(0, MAX_TITLES)
  const hidden = bot.counts.needsYou - shown.length
  return (
    <Card title={bot.name} description={bot.paused ? t('bots.paused') : undefined}>
      <Stack gap="sm">
        <Row gap="xs" wrap>
          <Badge tone={bot.counts.needsYou ? 'warning' : 'neutral'}>{t('bots.needsYou', { count: bot.counts.needsYou })}</Badge>
          <Badge tone={bot.counts.inProgress ? 'accent' : 'neutral'}>{t('bots.inProgress', { count: bot.counts.inProgress })}</Badge>
          <Badge tone="neutral">{t('bots.waiting', { count: bot.counts.waiting })}</Badge>
        </Row>
        {bot.error ? (
          <Text tone="danger" size="xs">
            {t('bots.itemsError', { detail: bot.error })}
          </Text>
        ) : null}
        {shown.length ? (
          <Stack gap="xs">
            {shown.map((item) => (
              <Box paddingX="sm" paddingY="xs" radius="sm" background="muted">
                <Text size="sm">{itemLabel(item)}</Text>
              </Box>
            ))}
            {hidden > 0 ? (
              <Text size="xs" muted>
                {t('bots.more', { count: hidden })}
              </Text>
            ) : null}
          </Stack>
        ) : null}
      </Stack>
    </Card>
  )
}

function CliErrorView({ error, t }: { error: CliError; t: Translate }) {
  if (error.kind === 'not_found') {
    return (
      <Callout tone="danger" title={t('cli.notFoundTitle')} icon="error">
        <Stack gap="xs">
          <Text size="sm">{t('cli.notFound', { path: error.path })}</Text>
          <Text size="sm">{t('cli.notFoundFix')}</Text>
        </Stack>
      </Callout>
    )
  }
  return (
    <Callout tone="danger" title={t('cli.failedTitle')} icon="error">
      <Code block>{error.detail}</Code>
    </Callout>
  )
}

function AgentRowView({ agent, t }: { agent: AgentRow; t: Translate }) {
  const name = agent.task ?? agent.title ?? agent.agent ?? 'agent'
  const where = agent.branch && agent.branch !== agent.workspaceName ? `${agent.workspaceName} · ${agent.branch}` : agent.workspaceName
  return (
    <Box direction="column" gap="xs" padding="sm" border radius="md">
      <Row justify="between" gap="xs">
        <Text weight="medium" truncate>
          {name}
        </Text>
        <Badge tone={STATE_TONE[agent.state]}>{t(`state.${agent.state}`)}</Badge>
      </Row>
      <Text size="xs" muted truncate>
        <RelativeTime at={agent.stateStartedAt} format="short" muted />
        {` · ${where}`}
      </Text>
    </Box>
  )
}

function BotsSection({ snap, t }: { snap: Snapshot; t: Translate }) {
  const bots = snap.bots ?? []
  const needy = bots.filter((b) => b.counts.needsYou > 0).length
  const open = (b: BotCard) => b.counts.needsYou + b.counts.inProgress + b.counts.waiting
  // Bots that need the person first, then the busiest; bots with nothing open share one line.
  const active = bots
    .filter((b) => open(b) > 0 || b.error)
    .sort((a, b) => b.counts.needsYou - a.counts.needsYou || open(b) - open(a) || a.name.localeCompare(b.name))
  const idle = bots.filter((b) => open(b) === 0 && !b.error)
  return (
    <Stack gap="sm">
      <Heading level={2}>{needy ? t('bots.headingNeeds', { count: needy }) : t('bots.heading')}</Heading>
      {snap.botsError ? (
        <CliErrorView error={snap.botsError} t={t} />
      ) : bots.length === 0 ? (
        <EmptyState icon="bot" title={t('bots.none')} description={t('bots.noneHint')} />
      ) : (
        <Stack gap="sm">
          {active.map((bot) => (
            <BotCardView bot={bot} t={t} />
          ))}
          {idle.length ? (
            <Text size="xs" muted>
              {t('bots.idle', { names: idle.map((b) => (b.paused ? `${b.name} (${t('bots.paused')})` : b.name)).join(', ') })}
            </Text>
          ) : null}
        </Stack>
      )}
    </Stack>
  )
}

function AgentsSection({ snap, t }: { snap: Snapshot; t: Translate }) {
  const live = snap.agents.filter((a) => a.state !== 'done')
  const done = snap.agents.filter((a) => a.state === 'done')
  return (
    <Stack gap="sm">
      <Heading level={2}>{t('agents.heading', { count: live.length })}</Heading>
      {snap.agentsFailed ? (
        <Text tone="warning" size="xs">
          {t('agents.partial', { count: snap.agentsFailed.count })}
        </Text>
      ) : null}
      {snap.agents.length === 0 ? (
        <EmptyState icon="agent" title={t('agents.none')} description={t('agents.noneHint')} />
      ) : (
        <Stack gap="xs">
          {live.map((agent) => (
            <AgentRowView agent={agent} t={t} />
          ))}
          {done.length ? (
            <Collapsible title={t('agents.done', { count: done.length })} defaultOpen={live.length === 0}>
              <Stack gap="xs">
                {done.map((agent) => (
                  <AgentRowView agent={agent} t={t} />
                ))}
              </Stack>
            </Collapsible>
          ) : null}
        </Stack>
      )}
    </Stack>
  )
}

export default function Panel() {
  const t = translator(pickLang(read(languageSetting), env.locale))
  const snap = read(snapshot)
  const busy = read(loading)
  const error = read(failure)
  return (
    <Stack gap="md">
      <Row justify="between" gap="xs">
        <Heading>{t('title')}</Heading>
        <Row gap="xs">
          {snap ? (
            // Orca draws relative times in its own UI language, so no label of ours goes beside it.
            <RelativeTime at={snap.generatedAt} format="short" muted />
          ) : null}
          <IconButton
            icon="refresh"
            label={busy ? t('refreshing') : t('refresh')}
            tooltip={t('refresh')}
            disabled={busy}
            onPress={refresh}
          />
        </Row>
      </Row>
      {error ? (
        <Callout tone="danger" title={t('workerFailed')} icon="error">
          <Code block>{error}</Code>
        </Callout>
      ) : null}
      {!snap ? (
        error ? null : <Skeleton lines={4} label={t('loading')} />
      ) : (
        <Stack gap="lg">
          <BotsSection snap={snap} t={t} />
          <AgentsSection snap={snap} t={t} />
        </Stack>
      )}
    </Stack>
  )
}
