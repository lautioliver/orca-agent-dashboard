// No build step: Orca strips the types and compiles the JSX when the panel loads.
import {
  atom,
  Badge,
  Box,
  Callout,
  Card,
  EmptyState,
  Heading,
  IconButton,
  List,
  ListItem,
  plugin,
  read,
  RelativeTime,
  Row,
  set,
  Skeleton,
  Stack,
  Text,
  type PanelContext
} from 'orca'
import type { AgentRow, BotCard, Snapshot } from './protocol'

const snapshot = atom<Snapshot | null>(null)
const loading = atom(false)
const failure = atom<string | null>(null)

async function refresh(): Promise<void> {
  set(loading, true)
  try {
    set(snapshot, await plugin.request('dashboard.refresh', undefined, { timeoutMs: 90_000 }))
    set(failure, null)
  } catch (error) {
    set(failure, (error as Error).message)
  } finally {
    set(loading, false)
  }
}

/** Runs once before the first render; what it pushes to `subscriptions` ends with the panel. */
export function setup(ctx: PanelContext): void {
  // The worker rebuilds on agent.status.changed (and on its poll) and posts every snapshot here.
  ctx.subscriptions.push(plugin.on('dashboard.updated', (payload) => set(snapshot, payload)))
  set(loading, true)
  void plugin
    .request('dashboard.get', undefined, { timeoutMs: 90_000 })
    .then((answer) => set(snapshot, answer))
    .catch((error: Error) => set(failure, error.message))
    .finally(() => set(loading, false))
}

const STATE_TONE = { blocked: 'danger', waiting: 'warning', working: 'accent', done: 'success' } as const

function BotCardView({ bot }: { bot: BotCard }) {
  return (
    <Card title={bot.name} description={bot.paused ? 'Paused' : undefined}>
      <Stack gap="sm">
        <Row gap="xs" wrap>
          <Badge tone={bot.counts.needsYou ? 'warning' : 'neutral'}>{`Needs you ${bot.counts.needsYou}`}</Badge>
          <Badge tone={bot.counts.inProgress ? 'accent' : 'neutral'}>{`In progress ${bot.counts.inProgress}`}</Badge>
          <Badge tone="neutral">{`Waiting ${bot.counts.waiting}`}</Badge>
        </Row>
        {bot.error ? (
          <Text tone="danger" size="xs">
            {bot.error}
          </Text>
        ) : null}
        {bot.needsYou.length ? (
          <List label={`${bot.name}: needs you`}>
            {bot.needsYou.map((item) => (
              <ListItem icon="bell" title={item.number === null ? item.title : `#${item.number} ${item.title}`} />
            ))}
          </List>
        ) : null}
      </Stack>
    </Card>
  )
}

function AgentRowView({ agent }: { agent: AgentRow }) {
  const name = agent.task ?? agent.title ?? agent.agent ?? 'agent'
  return (
    <Box direction="column" gap="xs" padding="sm" border radius="md">
      <Row justify="between" gap="xs">
        <Text weight="medium" truncate>
          {name}
        </Text>
        <Badge tone={STATE_TONE[agent.state]}>{agent.state}</Badge>
      </Row>
      <Row justify="between" gap="xs">
        <Text size="xs" muted truncate>
          {agent.branch && agent.branch !== agent.workspaceName ? `${agent.workspaceName} · ${agent.branch}` : agent.workspaceName}
        </Text>
        <RelativeTime at={agent.stateStartedAt} format="short" muted />
      </Row>
    </Box>
  )
}

export default function Panel() {
  const snap = read(snapshot)
  const busy = read(loading)
  const error = read(failure)
  const bots = snap?.bots ?? []
  const needy = bots.filter((b) => b.counts.needsYou > 0).length
  const open = (b: BotCard) => b.counts.needsYou + b.counts.inProgress + b.counts.waiting
  // Bots that need the person first, then the busiest; bots with nothing open share one line.
  const active = bots
    .filter((b) => open(b) > 0 || b.error)
    .sort((a, b) => b.counts.needsYou - a.counts.needsYou || open(b) - open(a))
  const idle = bots.filter((b) => open(b) === 0 && !b.error)
  return (
    <Stack gap="md">
      <Row justify="between">
        <Heading>Agent Dashboard</Heading>
        <Row gap="xs">
          {snap ? <RelativeTime at={snap.generatedAt} muted /> : null}
          <IconButton icon="refresh" label="Refresh" disabled={busy} onPress={refresh} />
        </Row>
      </Row>
      {error ? (
        <Callout tone="danger" title="Could not reach the worker">
          <Text>{error}</Text>
        </Callout>
      ) : null}
      {!snap ? (
        <Skeleton lines={4} label="Loading bots and agents" />
      ) : (
        <Stack gap="md">
          <Heading level={2}>{`Bots${bots.length ? ` (${needy} need you)` : ''}`}</Heading>
          {snap.botsError ? (
            <Callout tone="warning" title="Bots unavailable" icon="warning">
              <Text size="xs">{snap.botsError}</Text>
              <Text size="xs" muted>
                Bots are read with the orca CLI. Set its path in Settings → Plugins → Agent Dashboard.
              </Text>
            </Callout>
          ) : bots.length === 0 ? (
            <EmptyState icon="bot" title="No bots" description="orca bot list returned no bots." />
          ) : (
            <Stack gap="sm">
              {active.map((bot) => (
                <BotCardView bot={bot} />
              ))}
              {idle.length ? (
                <Text size="xs" muted>
                  {`No open items: ${idle.map((b) => (b.paused ? `${b.name} (paused)` : b.name)).join(', ')}`}
                </Text>
              ) : null}
            </Stack>
          )}
          <Heading level={2}>{`Live agents (${snap.agents.length})`}</Heading>
          {snap.agentsError ? (
            <Text tone="warning" size="xs">
              {snap.agentsError}
            </Text>
          ) : null}
          {snap.agents.length === 0 ? (
            <Text muted size="xs">
              No agents running.
            </Text>
          ) : (
            <Stack gap="xs">
              {snap.agents.map((agent) => (
                <AgentRowView agent={agent} />
              ))}
            </Stack>
          )}
        </Stack>
      )}
    </Stack>
  )
}
