// No build step: Orca strips the types and compiles the JSX when the panel loads.
import {
  atom,
  Badge,
  Button,
  Callout,
  Code,
  Collapsible,
  EmptyState,
  env,
  Heading,
  IconButton,
  List,
  ListItem,
  plugin,
  read,
  Row,
  set,
  settings,
  Skeleton,
  Stack,
  Text,
  type OrcaNode,
  type PanelContext
} from 'orca'
import { pickLang, translator } from './i18n'
import type { Snapshot } from './protocol'
import { dashboardView, type AgentView, type BotView, type DashboardView } from './view'

const snapshot = atom<Snapshot | null>(null)
const loading = atom(false)
const failure = atom<string | null>(null)
/** The `language` setting: 'auto' follows Orca's UI language. */
const languageSetting = atom<unknown>('auto')
/** The time relative times are counted from. Orca's RelativeTime ticks by itself but speaks
 * Orca's language; ours follow the `language` setting, so this clock ticks every 30 s. */
const clock = atom(Date.now())
const TICK_MS = 30_000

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
  set(clock, Date.now())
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
  const tick = setInterval(() => set(clock, Date.now()), TICK_MS)
  ctx.signal.addEventListener('abort', () => clearInterval(tick))
  void load('dashboard.get')
}

function SectionHeading({ children }: { children: OrcaNode }) {
  return <Heading level={3}>{children}</Heading>
}

function BotRow({ bot }: { bot: BotView }) {
  return (
    <ListItem icon="bot" title={bot.name} description={bot.description ?? undefined}>
      {bot.badges.length ? (
        <Row gap="xs" wrap>
          {bot.badges.map((b) => (
            <Badge tone={b.tone}>{b.text}</Badge>
          ))}
        </Row>
      ) : null}
    </ListItem>
  )
}

function AgentRowView({ agent }: { agent: AgentView }) {
  return (
    <ListItem icon="agent" title={agent.name} description={agent.where}>
      <Row gap="xs" align="center">
        <Badge tone={agent.state.tone}>{agent.state.text}</Badge>
        <Text size="xs" muted>
          {agent.since}
        </Text>
      </Row>
    </ListItem>
  )
}

function Sections({ view }: { view: DashboardView }) {
  const { needs, allClear, cliError, bots, agents } = view
  return (
    <Stack gap="lg">
      {/* What needs the person goes first: it is the reason to open this panel. */}
      {needs ? (
        <Stack gap="xs">
          <Row gap="xs" align="center">
            <SectionHeading>{needs.heading}</SectionHeading>
            <Badge tone="warning">{String(needs.total)}</Badge>
          </Row>
          <List label={needs.heading}>
            {needs.items.map((item) => (
              // The title goes in as text, not the `title` prop, so a long one wraps instead of being cut.
              <ListItem icon="bell">
                <Stack gap="none">
                  <Text size="sm">{item.label}</Text>
                  <Text size="xs" muted>
                    {item.bot}
                  </Text>
                </Stack>
              </ListItem>
            ))}
          </List>
          {needs.more.map((line) => (
            <Text size="xs" muted>
              {line}
            </Text>
          ))}
        </Stack>
      ) : null}
      {allClear ? (
        <Callout tone="success" icon="check" title={allClear.title}>
          <Text size="sm" muted>
            {allClear.text}
          </Text>
        </Callout>
      ) : null}
      {cliError ? (
        <Callout tone="danger" title={cliError.title} icon="error">
          <Stack gap="xs">
            {cliError.lines.map((line) => (
              <Text size="sm">{line}</Text>
            ))}
            {cliError.code ? <Code block>{cliError.code}</Code> : null}
          </Stack>
        </Callout>
      ) : null}
      {bots ? (
        <Stack gap="xs">
          <SectionHeading>{bots.heading}</SectionHeading>
          {bots.empty ? <EmptyState icon="bot" title={bots.empty.title} description={bots.empty.text} /> : null}
          {bots.active.length ? (
            <List label={bots.heading}>
              {bots.active.map((bot) => (
                <BotRow bot={bot} />
              ))}
            </List>
          ) : null}
          {bots.idle ? (
            <Collapsible title={bots.idle.heading} defaultOpen={bots.active.length === 0}>
              <List label={bots.idle.heading}>
                {bots.idle.rows.map((bot) => (
                  <BotRow bot={bot} />
                ))}
              </List>
            </Collapsible>
          ) : null}
        </Stack>
      ) : null}
      <Stack gap="xs">
        <SectionHeading>{agents.heading}</SectionHeading>
        {agents.partial ? (
          <Text tone="warning" size="xs">
            {agents.partial}
          </Text>
        ) : null}
        {agents.empty ? <EmptyState icon="agent" title={agents.empty.title} description={agents.empty.text} /> : null}
        {agents.live.length ? (
          <List label={agents.heading}>
            {agents.live.map((agent) => (
              <AgentRowView agent={agent} />
            ))}
          </List>
        ) : null}
        {agents.noneLive ? (
          <Text size="sm" muted>
            {agents.noneLive}
          </Text>
        ) : null}
        {agents.done ? (
          <Collapsible title={agents.done.heading}>
            <List label={agents.done.heading}>
              {agents.done.rows.map((agent) => (
                <AgentRowView agent={agent} />
              ))}
            </List>
          </Collapsible>
        ) : null}
      </Stack>
    </Stack>
  )
}

export default function Panel() {
  const lang = pickLang(read(languageSetting), env.locale)
  const t = translator(lang)
  const snap = read(snapshot)
  const view = snap ? dashboardView(snap, t, { now: read(clock), lang }) : null
  const busy = read(loading)
  const error = read(failure)
  return (
    <Stack gap="md">
      <Row justify="between" align="center" gap="xs">
        <Stack gap="none">
          <Text weight="semibold">{t('title')}</Text>
          {view ? (
            <Text size="xs" muted>
              {t('updated', { when: view.updated })}
            </Text>
          ) : null}
        </Stack>
        <IconButton
          icon="refresh"
          variant="ghost"
          size="sm"
          label={busy ? t('refreshing') : t('refresh')}
          tooltip={t('refresh')}
          disabled={busy}
          onPress={refresh}
        />
      </Row>
      {error ? (
        <Callout tone="danger" title={t('workerFailed')} icon="error">
          <Stack gap="sm">
            <Code block>{error}</Code>
            <Row>
              <Button size="sm" variant="outline" icon="refresh" disabled={busy} onPress={refresh}>
                {t('retry')}
              </Button>
            </Row>
          </Stack>
        </Callout>
      ) : null}
      {!view ? (error ? null : <Skeleton lines={6} label={t('loading')} />) : <Sections view={view} />}
    </Stack>
  )
}
