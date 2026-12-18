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
  Link,
  plugin,
  read,
  Row,
  set,
  settings,
  Skeleton,
  Spinner,
  Stack,
  Text,
  Toolbar,
  type OrcaNode,
  type PanelContext
} from 'orca'
import { pickLang, translator, type Lang, type Translate } from './i18n'
import type { Snapshot } from './protocol'
import {
  dashboardView,
  NO_CHIP,
  pressChip,
  type AgentView,
  type BotView,
  type Chip,
  type ChipKey,
  type ChipState,
  type DashboardView,
  type NeedsItemView,
  type OpenAction,
  type SectionKey
} from './view'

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
/** What the counters at the top are doing: see pressChip. */
const chips = atom<ChipState>(NO_CHIP)
const press = (key: ChipKey) => set(chips, pressChip(read(chips), key))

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

/** Why the last click could not open what it named; cleared by the next click that works. */
const openError = atom<string | null>(null)

/** A click on a card's title: the worker opens the chat, terminal or workspace. */
async function open(action: OpenAction): Promise<void> {
  try {
    const result = await plugin.request('dashboard.open', action.target, { timeoutMs: 30_000 })
    set(openError, result.ok ? null : result.error)
  } catch (error) {
    set(openError, (error as Error).message)
  }
}

/** A card's title. With an action it is a link (focusable, Enter opens it); without one, text. */
function CardTitle({ action, weight, children }: { action: OpenAction | null; weight: 'medium' | 'semibold'; children: string }) {
  return (
    <Text size="sm" weight={weight}>
      {action ? <Link onPress={() => open(action)}>{children}</Link> : children}
    </Text>
  )
}

/** Stores a snapshot. The worker's clock can be a few ms ahead of the panel's, which would read
 * "in 0 s", so the time is capped to now. */
function receive(next: Snapshot): void {
  set(clock, Date.now())
  // A new snapshot names what is there now: an old failed click no longer applies.
  set(openError, null)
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

/** The counts at the top: amber for what needs the person, green for what is in progress. Each
 * is a button: the first press marks its section, a second shows only that section (solid while
 * it does), and one more shows everything. The tooltip says what the next press does. */
function Chips({ chips, label }: { chips: Chip[]; label: string }) {
  return (
    <Toolbar label={label} gap="xs">
      {chips.map((chip) => (
        <Button key={chip.key} size="sm" tone={chip.tone} variant={chip.pressed ? 'solid' : chip.focused ? 'outline' : 'ghost'} tooltip={chip.hint} onPress={() => press(chip.key)}>
          {`${chip.count} ${chip.label}`}
        </Button>
      ))}
    </Toolbar>
  )
}

/** A part of the page a counter can go to: outlined while it is the one the last press marked
 * (the panel cannot scroll to it). */
function Section({ id, focus, children }: { id: SectionKey; focus: SectionKey | null; children: OrcaNode }) {
  if (focus !== id) return <Stack gap="xs">{children}</Stack>
  return (
    <Box gap="xs" padding="sm" radius="md" border="accent">
      {children}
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
      {/* Which project this is about comes first; a bot name when no link names one. */}
      <Row gap="xs" align="center" wrap>
        <Badge tone={item.header.isProject ? 'accent' : 'neutral'}>{item.header.text}</Badge>
        {/* Badges take no tooltip in a panel: the owner of owner/repo is written next to it. */}
        {item.header.full && item.header.full !== item.header.text ? (
          <Text size="xs" muted>
            {item.header.full}
          </Text>
        ) : null}
      </Row>
      <CardTitle action={item.open} weight="medium">
        {item.label}
      </CardTitle>
      {item.ask?.map((decision, i) => (
        <Stack key={`${i}:${decision.prompt}`} gap="xs">
          <Text size="sm">{decision.prompt}</Text>
          {decision.options.length ? (
            <Row gap="xs" wrap>
              {decision.options.map((option, j) => (
                <Badge key={`${j}:${option}`} tone="neutral">
                  {option}
                </Badge>
              ))}
            </Row>
          ) : null}
        </Stack>
      ))}
      {item.byline ? (
        <Text size="xs" muted>
          {item.byline}
        </Text>
      ) : null}
    </CardBox>
  )
}

function BotCardView({ bot }: { bot: BotView }) {
  return (
    <CardBox>
      <CardTitle action={bot.open} weight="semibold">
        {bot.name}
      </CardTitle>
      {bot.description ? (
        <Text size="xs" muted>
          {bot.description}
        </Text>
      ) : null}
      {bot.badges.length ? (
        <Row gap="xs" wrap>
          {bot.badges.map((b, i) => (
            <Badge key={`${i}:${b.text}`} tone={b.tone}>
              {b.text}
            </Badge>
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
        <CardTitle action={agent.open} weight="semibold">
          {agent.name}
        </CardTitle>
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
function Sections({ view, lang, t }: { view: DashboardView; lang: Lang; t: Translate }) {
  const { needs, allClear, cliError, bots, agents, show, focus, forceOpen } = view
  return (
    <Stack gap="lg">
      {view.summary.length ? <Chips chips={view.summary} label={t('summary.label')} /> : null}
      {view.only ? (
        <Row gap="xs" align="center" wrap>
          <Text size="sm" weight="medium">
            {view.only.text}
          </Text>
          <Button size="sm" variant="ghost" icon="close" onPress={() => press(view.only!.key)}>
            {view.only.clear}
          </Button>
        </Row>
      ) : null}
      {view.limits.map((line, i) => (
        <Text key={`${i}:${line}`} size="xs" muted>
          {line}
        </Text>
      ))}
      {view.noMatches ? (
        <Text size="sm" muted>
          {view.noMatches}
        </Text>
      ) : null}
      {/* What needs the person goes first: it is the reason to open this panel. */}
      {show.needs && (needs || allClear) ? (
        <Section id="needs" focus={focus}>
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
              {needs.more.map((line, i) => (
                <Text key={`${i}:${line}`} size="xs" muted>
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
        </Section>
      ) : null}
      {cliError ? (
        <Callout tone="danger" title={cliError.title} icon="error">
          <Stack gap="xs">
            {cliError.lines.map((line, i) => (
              <Text key={`${i}:${line}`} size="sm">
                {line}
              </Text>
            ))}
            {cliError.code ? <Code block>{cliError.code}</Code> : null}
          </Stack>
        </Callout>
      ) : null}
      {show.agents ? (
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
      ) : null}
      {bots && show.bots && (bots.empty || bots.active.length || (show.idle && bots.idle)) ? (
        <Section id="bots" focus={focus}>
          <SectionHeading>{bots.heading}</SectionHeading>
          {bots.empty ? <EmptyState icon="bot" title={bots.empty.title} description={bots.empty.text} /> : null}
          {bots.active.length ? (
            <Cards>
              {bots.active.map((bot) => (
                <BotCardView key={bot.key} bot={bot} />
              ))}
            </Cards>
          ) : null}
        </Section>
      ) : null}
      {(show.idle && bots?.idle) || (show.done && agents.done) ? (
        <Stack gap="xs">
          {show.idle && bots?.idle ? (
            // A counter that shows only the bots opens this fold; the key makes it start open.
            <Collapsible key={forceOpen.idle ? 'idle:open' : 'idle'} title={bots.idle.heading} defaultOpen={forceOpen.idle || bots.active.length === 0}>
              <Cards>
                {bots.idle.rows.map((bot) => (
                  <BotCardView key={bot.key} bot={bot} />
                ))}
              </Cards>
            </Collapsible>
          ) : null}
          {show.done && agents.done ? (
            <Section id="done" focus={focus}>
              <Collapsible key={forceOpen.done ? 'done:open' : 'done'} title={agents.done.heading} defaultOpen={forceOpen.done}>
                <Cards>
                  {agents.done.rows.map((agent) => (
                    <AgentCard key={agent.key} agent={agent} lang={lang} />
                  ))}
                </Cards>
              </Collapsible>
            </Section>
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
  const view = snap ? dashboardView(snap, t, { now: read(clock), lang, query: read(query), chips: read(chips) }) : null
  const busy = read(loading)
  const error = read(failure)
  return (
    <Stack gap="md">
      <Row justify="between" align="center" gap="xs">
        <Stack gap="none">
          <Text weight="semibold">{t('title')}</Text>
          {view ? (
            // While a refresh runs over a snapshot already shown, say so instead of its age.
            busy ? (
              <Row gap="xs" align="center">
                <Spinner label={t('updating')} labelHidden />
                <Text size="xs" muted>
                  {t('updating')}
                </Text>
              </Row>
            ) : (
              <Text size="xs" muted>
                {t('updated', { when: view.updated })}
              </Text>
            )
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
      {read(openError) ? (
        <Callout tone="danger" title={t('open.failed')} icon="error">
          <Stack gap="sm">
            <Code block>{read(openError) ?? ''}</Code>
            <Row>
              <Button size="sm" variant="outline" onPress={() => set(openError, null)}>
                {t('open.dismiss')}
              </Button>
            </Row>
          </Stack>
        </Callout>
      ) : null}
      {!view ? (error ? null : <Skeleton lines={6} label={t('loading')} />) : <Sections view={view} lang={lang} t={t} />}
    </Stack>
  )
}
