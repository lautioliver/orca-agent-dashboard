// The plugin's own strings. Orca's plugin API has no translation mechanism for a plugin's
// strings (language packs translate Orca itself), so every text the panel, the status bar and
// the command show comes from this table. English is the default; Spanish when Orca's UI (or,
// in the worker, the system) is in Spanish, unless the `language` setting picks one.

export type Lang = 'en' | 'es'
export const LANGS: readonly Lang[] = ['en', 'es']

type Vars = Record<string, string | number>

/** `{name}` is replaced by `vars.name`. Keys ending `.one` / `.other` are plural forms. */
const en = {
  title: 'Agent Dashboard',
  refresh: 'Refresh',
  refreshing: 'Refreshing…',
  updated: 'Updated {when}',
  loading: 'Loading bots and agents',
  workerFailed: 'Could not reach the plugin worker',
  retry: 'Try again',
  filter: 'Filter',
  'filter.label': 'Filter by name, bot, workspace, question or state',
  'filter.placeholder': 'Name, bot, workspace, question or state',
  'filter.none': 'Nothing matches “{query}”.',
  'summary.needsYou': 'Need you',
  'summary.inProgress': 'In progress',
  'summary.bots': 'Bots',
  'summary.done': 'Finished',
  'summary.label': 'Counts',
  'chip.focus': 'Go to {label}',
  'chip.only': 'Show only {label}',
  'chip.all': 'Show everything',
  'only.showing': 'Showing only: {label}',
  'only.none': 'Nothing here right now.',
  'limits.workspaces.one': 'Agents are read from the {max} most recently active workspaces: {count} more was not read.',
  'limits.workspaces.other': 'Agents are read from the {max} most recently active workspaces: {count} more were not read.',
  'limits.needs': '{bot}: only the first {max} items that need you are read; the filter does not see the rest.',
  updating: 'Updating…',
  'needs.heading': 'Needs you',
  'needs.noneTitle': 'Nothing needs you',
  'needs.none': 'No bot is waiting on you.',
  'needs.more': '{bot}: {count} more',
  'bots.heading': 'Bots · {count}',
  'bots.none': 'No bots yet',
  'bots.noneHint': 'Bots you create in Orca show up here.',
  'bots.idle': 'Nothing open · {count}',
  'bots.paused': 'Paused',
  'bots.needsYou.one': '{count} needs you',
  'bots.needsYou.other': '{count} need you',
  'bots.inProgress': '{count} in progress',
  'bots.waiting': '{count} waiting',
  'bots.itemsError': 'Could not read this bot’s items: {detail}',
  'cli.notFoundTitle': 'Can’t find the orca CLI',
  'cli.notFound': 'Bots are read with the orca command line tool, and it was not found at {path}.',
  'cli.notFoundFix': 'Set its full path in Settings → Plugins → Agent Dashboard → orca CLI path.',
  'cli.failedTitle': 'The orca CLI failed',
  'cli.failed': '{detail}',
  'agents.heading': 'Live agents · {count}',
  'agents.none': 'No agents running',
  'agents.noneHint': 'Agents in your workspaces’ terminals show up here.',
  'agents.noneLive': 'None working right now.',
  'agents.unnamed': 'Agent',
  'agents.noTerminal': 'no terminal',
  'agents.lastActivity': 'last active {when}',
  'agents.done': 'Finished · {count}',
  'agents.partial': 'Some workspaces could not be read ({count}).',
  'state.working': 'working',
  'state.blocked': 'blocked',
  'state.waiting': 'waiting',
  'state.done': 'done',
  'status.allClear': 'Bots: all clear',
  'status.unknown': 'Bots: ?',
  'status.needs.one': '{count} bot needs you',
  'status.needs.other': '{count} bots need you',
  'status.tooltipClear': 'No bot is waiting on you',
  'status.tooltipError': 'Agent Dashboard: {detail}',
  'status.tooltipLine': '{bot}: {count}',
  'command.refreshed.one': 'Agent Dashboard refreshed: {count} bot needs you',
  'command.refreshed.other': 'Agent Dashboard refreshed: {count} bots need you',
  'command.failed': 'Agent Dashboard: {detail}',
  'open.bot': 'Open {bot}’s chat',
  'open.item': 'Open the chat in {bot} where this was asked',
  'open.terminal': 'Go to this agent’s terminal',
  'open.workspace': 'Open the {workspace} workspace',
  'open.failed': 'Could not open it',
  'open.dismiss': 'Dismiss'
} as const

export type MessageKey = keyof typeof en
type Base<K> = K extends `${infer B}.one` ? B : K extends `${infer B}.other` ? B : K
export type BaseKey = Base<MessageKey>

const es: Record<MessageKey, string> = {
  title: 'Agent Dashboard',
  refresh: 'Actualizar',
  refreshing: 'Actualizando…',
  updated: 'Actualizado {when}',
  loading: 'Cargando bots y agentes',
  workerFailed: 'No se pudo hablar con el worker del plugin',
  retry: 'Reintentar',
  filter: 'Filtrar',
  'filter.label': 'Filtrar por nombre, bot, workspace, pregunta o estado',
  'filter.placeholder': 'Nombre, bot, workspace, pregunta o estado',
  'filter.none': 'Nada coincide con «{query}».',
  'summary.needsYou': 'Te necesitan',
  'summary.inProgress': 'En curso',
  'summary.bots': 'Bots',
  'summary.done': 'Terminados',
  'summary.label': 'Totales',
  'chip.focus': 'Ir a {label}',
  'chip.only': 'Mostrar solo {label}',
  'chip.all': 'Mostrar todo',
  'only.showing': 'Mostrando solo: {label}',
  'only.none': 'Nada por acá ahora.',
  'limits.workspaces.one': 'Los agentes se leen de los {max} workspaces con actividad más reciente: {count} más no se leyó.',
  'limits.workspaces.other': 'Los agentes se leen de los {max} workspaces con actividad más reciente: {count} más no se leyeron.',
  'limits.needs': '{bot}: solo se leen los primeros {max} items que te necesitan; el filtro no ve el resto.',
  updating: 'Actualizando…',
  'needs.heading': 'Te necesitan',
  'needs.noneTitle': 'Nada te espera',
  'needs.none': 'Ningún bot te está esperando.',
  'needs.more': '{bot}: {count} más',
  'bots.heading': 'Bots · {count}',
  'bots.none': 'Todavía no hay bots',
  'bots.noneHint': 'Los bots que crees en Orca aparecen acá.',
  'bots.idle': 'Sin nada abierto · {count}',
  'bots.paused': 'En pausa',
  'bots.needsYou.one': '{count} te necesita',
  'bots.needsYou.other': '{count} te necesitan',
  'bots.inProgress': '{count} en curso',
  'bots.waiting': '{count} esperando',
  'bots.itemsError': 'No se pudieron leer los items de este bot: {detail}',
  'cli.notFoundTitle': 'No se encuentra el CLI de orca',
  'cli.notFound': 'Los bots se leen con la herramienta de línea de comandos orca, y no está en {path}.',
  'cli.notFoundFix': 'Poné su ruta completa en Ajustes → Plugins → Agent Dashboard → orca CLI path.',
  'cli.failedTitle': 'Falló el CLI de orca',
  'cli.failed': '{detail}',
  'agents.heading': 'Agentes vivos · {count}',
  'agents.none': 'No hay agentes corriendo',
  'agents.noneHint': 'Los agentes en las terminales de tus workspaces aparecen acá.',
  'agents.noneLive': 'Ninguno trabajando ahora.',
  'agents.unnamed': 'Agente',
  'agents.noTerminal': 'sin terminal',
  'agents.lastActivity': 'última actividad {when}',
  'agents.done': 'Terminados · {count}',
  'agents.partial': 'No se pudieron leer algunos workspaces ({count}).',
  'state.working': 'trabajando',
  'state.blocked': 'bloqueado',
  'state.waiting': 'esperando',
  'state.done': 'terminado',
  'status.allClear': 'Bots: todo en orden',
  'status.unknown': 'Bots: ?',
  'status.needs.one': '{count} bot te necesita',
  'status.needs.other': '{count} bots te necesitan',
  'status.tooltipClear': 'Ningún bot te está esperando',
  'status.tooltipError': 'Agent Dashboard: {detail}',
  'status.tooltipLine': '{bot}: {count}',
  'command.refreshed.one': 'Agent Dashboard actualizado: {count} bot te necesita',
  'command.refreshed.other': 'Agent Dashboard actualizado: {count} bots te necesitan',
  'command.failed': 'Agent Dashboard: {detail}',
  'open.bot': 'Abrir el chat de {bot}',
  'open.item': 'Abrir el chat de {bot} donde se pidió esto',
  'open.terminal': 'Ir a la terminal de este agente',
  'open.workspace': 'Abrir el workspace {workspace}',
  'open.failed': 'No se pudo abrir',
  'open.dismiss': 'Cerrar'
}

export const MESSAGES: Record<Lang, Record<string, string>> = { en, es }

/** Picks the language: an explicit setting wins; otherwise the first locale given decides, Spanish
 * if it is Spanish and English if not. Callers pass locales in priority order (the worker: the
 * panel's, then the system's, then LANG), so an empty one falls through to the next, but a
 * non-Spanish one is not overridden by a later Spanish one. */
export function pickLang(setting: unknown, ...locales: (string | null | undefined)[]): Lang {
  if (setting === 'en' || setting === 'es') return setting
  for (const tag of locales) {
    if (!tag) continue
    return tag.toLowerCase().replace('_', '-').split('-')[0] === 'es' ? 'es' : 'en'
  }
  return 'en'
}

export type Translate = (key: BaseKey, vars?: Vars) => string

export function translator(lang: Lang): Translate {
  const table = MESSAGES[lang]
  const plural = new Intl.PluralRules(lang)
  return (key, vars = {}) => {
    let template = table[key]
    if (template === undefined && typeof vars.count === 'number') {
      template = table[`${key}.${plural.select(vars.count) === 'one' ? 'one' : 'other'}`]
    }
    template ??= MESSAGES.en[key] ?? key
    return template.replace(/\{(\w+)\}/g, (match, name: string) => (name in vars ? String(vars[name]) : match))
  }
}
