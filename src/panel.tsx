// No build step: Orca strips the types and compiles the JSX when the panel loads.
import {
  atom,
  Badge,
  Box,
  Button,
  Callout,
  Code,
  Collapsible,
  EmptyState,
  env,
  Grid,
  Heading,
  IconButton,
  Input,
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
import { pickLang, translator, type Lang } from './i18n'
import type { Snapshot } from './protocol'
import { dashboardView, type AgentView, type BotView, type Chip, type DashboardView, type NeedsItemView } from './view'

const snapshot = atom<Snapshot | null>(null)
const loading = atom(false)
const failure = atom<string | null>(null)
/** The `language` setting: 'auto' follows Orca's UI language. */
const languageSetting = atom<unknown>('auto')
/** The time relative times are counted from. Orca's RelativeTime ticks by itself but speaks
 * Orca's language; ours follow the `language` setting, so this clock ticks every 30 s. */
const clock = atom(Date.now())
const TICK_MS = 30_000
/** The filter: it only narrows what is already listed. */
const filterOpen = atom(false)
const query = atom('')

function toggleFilter(): void {
  const open = !read(filterOpen)
  set(filterOpen, open)
  if (!open) set(query, '')
}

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

/** The counts at the top: amber for what needs the person, green for what is in progress. */
function Chips({ chips }: { chips: Chip[] }) {
  return (
    <Box direction="row" wrap gap="xs">
      {chips.map((chip) => (
        <Box
          key={chip.key}
          direction="row"
          gap="xs"
          align="center"
          paddingX="sm"
          paddingY="xs"
          radius="full"
          border={chip.tone === 'neutral' ? true : chip.tone}
          background={chip.tone === 'neutral' ? 'card' : chip.tone}
        >
          <Text size="sm" weight="semibold">
            {String(chip.count)}
          </Text>
          <Text size="xs">{chip.label}</Text>
        </Box>
      ))}
    </Box>
  )
}

/** A card: amber-tinted for what needs the person, the theme's card surface otherwise. */
function CardBox({ tone, children }: { tone?: 'warning'; children: OrcaNode }) {
  return (
    <Box gap="xs" padding="sm" radius="md" border={tone ?? true} background={tone ?? 'card'}>
      {children}
    </Box>
  )
}

function NeedsCard({ item }: { item: NeedsItemView }) {
  return (
    <CardBox tone="warning">
      <Text size="sm" weight="medium">
        {item.label}
      </Text>
      {item.ask?.map((decision) => (
        <Stack gap="xs">
          <Text size="sm">{decision.prompt}</Text>
          {decision.options.length ? (
            <Row gap="xs" wrap>
              {decision.options.map((option) => (
                <Badge tone="neutral">{option}</Badge>
              ))}
            </Row>
          ) : null}
        </Stack>
      ))}
      <Text size="xs" muted>
        {item.when ? `${item.bot} · ${item.when}` : item.bot}
      </Text>
    </CardBox>
  )
}

function BotCardView({ bot }: { bot: BotView }) {
  return (
    <CardBox>
      <Text size="sm" weight="semibold">
        {bot.name}
      </Text>
      {bot.description ? (
        <Text size="xs" muted>
          {bot.description}
        </Text>
      ) : null}
      {bot.badges.length ? (
        <Row gap="xs" wrap>
          {bot.badges.map((b) => (
            <Badge tone={b.tone}>{b.text}</Badge>
          ))}
        </Row>
      ) : null}
    </CardBox>
  )
}

function AgentCard({ agent, lang }: { agent: AgentView; lang: Lang }) {
  return (
    <CardBox>
      <Row justify="between" align="start" gap="xs">
        <Text size="sm" weight="semibold">
          {agent.name}
        </Text>
        <Badge tone={agent.state.tone}>{agent.state.text.toLocaleUpperCase(lang)}</Badge>
      </Row>
      <Text size="xs" muted>
        {agent.where}
      </Text>
      <Text size="xs" muted>
        {agent.since}
      </Text>
    </CardBox>
  )
}

function Cards({ children }: { children: OrcaNode }) {
  return (
    <Grid columns={1} gap="xs">
      {children}
    </Grid>
  )
}

/** The same order as the tab: needs-you, live agents, bots, then the folds. */
function Sections({ view, lang }: { view: DashboardView; lang: Lang }) {
  const { needs, allClear, cliError, bots, agents } = view
  return (
    <Stack gap="lg">
      {view.summary.length ? <Chips chips={view.summary} /> : null}
      {view.noMatches ? (
        <Text size="sm" muted>
          {view.noMatches}
        </Text>
      ) : null}
      {/* What needs the person goes first: it is the reason to open this panel. */}
      {needs ? (
        <Stack gap="xs">
          <Row gap="xs" align="center">
            <SectionHeading>{needs.heading}</SectionHeading>
            <Badge tone="warning">{String(needs.total)}</Badge>
          </Row>
          <Cards>
            {needs.items.map((item) => (
              <NeedsCard key={item.key} item={item} />
            ))}
          </Cards>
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
      <Stack gap="xs">
        <SectionHeading>{agents.heading}</SectionHeading>
        {agents.partial ? (
          <Text tone="warning" size="xs">
            {agents.partial}
          </Text>
        ) : null}
        {agents.empty ? <EmptyState icon="agent" title={agents.empty.title} description={agents.empty.text} /> : null}
        {agents.live.length ? (
          <Cards>
            {agents.live.map((agent) => (
              <AgentCard key={agent.key} agent={agent} lang={lang} />
            ))}
          </Cards>
        ) : null}
        {agents.noneLive ? (
          <Text size="sm" muted>
            {agents.noneLive}
          </Text>
        ) : null}
      </Stack>
      {bots ? (
        <Stack gap="xs">
          <SectionHeading>{bots.heading}</SectionHeading>
          {bots.empty ? <EmptyState icon="bot" title={bots.empty.title} description={bots.empty.text} /> : null}
          {bots.active.length ? (
            <Cards>
              {bots.active.map((bot) => (
                <BotCardView key={bot.key} bot={bot} />
              ))}
            </Cards>
          ) : null}
        </Stack>
      ) : null}
      {bots?.idle || agents.done ? (
        <Stack gap="xs">
          {bots?.idle ? (
            <Collapsible title={bots.idle.heading} defaultOpen={bots.active.length === 0}>
              <Cards>
                {bots.idle.rows.map((bot) => (
                  <BotCardView key={bot.key} bot={bot} />
                ))}
              </Cards>
            </Collapsible>
          ) : null}
          {agents.done ? (
            <Collapsible title={agents.done.heading}>
              <Cards>
                {agents.done.rows.map((agent) => (
                  <AgentCard key={agent.key} agent={agent} lang={lang} />
                ))}
              </Cards>
            </Collapsible>
          ) : null}
        </Stack>
      ) : null}
    </Stack>
  )
}

export default function Panel() {
  const lang = pickLang(read(languageSetting), env.locale)
  const t = translator(lang)
  const snap = read(snapshot)
  const filtering = read(filterOpen)
  const view = snap ? dashboardView(snap, t, { now: read(clock), lang, query: read(query) }) : null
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
        <Row gap="xs" align="center">
          <IconButton
            icon="filter"
            variant={filtering ? 'outline' : 'ghost'}
            size="sm"
            label={t('filter')}
            onPress={toggleFilter}
          />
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
      </Row>
      {filtering ? (
        <Input
          type="search"
          label={t('filter.label')}
          labelHidden
          placeholder={t('filter.placeholder')}
          value={read(query)}
          onChange={(value) => set(query, value)}
        />
      ) : null}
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
      {!view ? (error ? null : <Skeleton lines={6} label={t('loading')} />) : <Sections view={view} lang={lang} />}
    </Stack>
  )
}
