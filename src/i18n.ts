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
  loading: 'Loading bots and agents',
  workerFailed: 'Could not reach the plugin worker',
  'bots.heading': 'Bots',
  'bots.headingNeeds.one': 'Bots · {count} needs you',
  'bots.headingNeeds.other': 'Bots · {count} need you',
  'bots.none': 'No bots yet',
  'bots.noneHint': 'Bots you create in Orca show up here.',
  'bots.idle': 'Nothing open: {names}',
  'bots.paused': 'paused',
  'bots.needsYou': 'Needs you {count}',
  'bots.inProgress': 'In progress {count}',
  'bots.waiting': 'Waiting {count}',
  'bots.needsYouList': '{bot}: items that need you',
  'bots.itemsError': 'Could not read this bot’s items: {detail}',
  'bots.more': 'and {count} more',
  'cli.notFoundTitle': 'Can’t find the orca CLI',
  'cli.notFound': 'Bots are read with the orca command line tool, and it was not found at {path}.',
  'cli.notFoundFix': 'Set its full path in Settings → Plugins → Agent Dashboard → orca CLI path.',
  'cli.failedTitle': 'The orca CLI failed',
  'cli.failed': '{detail}',
  'agents.heading': 'Live agents · {count}',
  'agents.none': 'No agents running',
  'agents.noneHint': 'Agents in your workspaces’ terminals show up here.',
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
  'command.failed': 'Agent Dashboard: {detail}'
} as const

export type MessageKey = keyof typeof en
type Base<K> = K extends `${infer B}.one` ? B : K extends `${infer B}.other` ? B : K
export type BaseKey = Base<MessageKey>

const es: Record<MessageKey, string> = {
  title: 'Agent Dashboard',
  refresh: 'Actualizar',
  refreshing: 'Actualizando…',
  loading: 'Cargando bots y agentes',
  workerFailed: 'No se pudo hablar con el worker del plugin',
  'bots.heading': 'Bots',
  'bots.headingNeeds.one': 'Bots · {count} te necesita',
  'bots.headingNeeds.other': 'Bots · {count} te necesitan',
  'bots.none': 'Todavía no hay bots',
  'bots.noneHint': 'Los bots que crees en Orca aparecen acá.',
  'bots.idle': 'Sin nada abierto: {names}',
  'bots.paused': 'en pausa',
  'bots.needsYou': 'Te necesita {count}',
  'bots.inProgress': 'En curso {count}',
  'bots.waiting': 'Esperando {count}',
  'bots.needsYouList': '{bot}: items que te necesitan',
  'bots.itemsError': 'No se pudieron leer los items de este bot: {detail}',
  'bots.more': 'y {count} más',
  'cli.notFoundTitle': 'No se encuentra el CLI de orca',
  'cli.notFound': 'Los bots se leen con la herramienta de línea de comandos orca, y no está en {path}.',
  'cli.notFoundFix': 'Poné su ruta completa en Ajustes → Plugins → Agent Dashboard → orca CLI path.',
  'cli.failedTitle': 'Falló el CLI de orca',
  'cli.failed': '{detail}',
  'agents.heading': 'Agentes vivos · {count}',
  'agents.none': 'No hay agentes corriendo',
  'agents.noneHint': 'Los agentes en las terminales de tus workspaces aparecen acá.',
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
  'command.failed': 'Agent Dashboard: {detail}'
}

export const MESSAGES: Record<Lang, Record<string, string>> = { en, es }

/** Picks the language: an explicit setting wins, then the first locale tag that is Spanish. */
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
