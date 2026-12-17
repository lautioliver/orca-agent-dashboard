# Spike: Agent Dashboard (Orca 1.4.309, macOS)

## Pregunta clave: ¿el worker puede correr el CLI de `orca`?

**Sí, con una condición: `orca` no está en el PATH del worker; hay que llamarlo por ruta.**

Probado dentro de Orca con un plugin de prueba (`orca plugin dev load` + `orca plugin dev request`),
un worker `trusted-worker` que corre `execFile` y devuelve lo que pasó:

1. `child_process` funciona: `execFile('/bin/sh', ['-c', 'command -v orca || echo NOT_FOUND'])`
   devolvió `NOT_FOUND`.
2. `execFile('orca', ['bot', 'list', '--json'])` falla:
   `{"message": "spawn orca ENOENT", "code": "ENOENT"}`.
   El worker hereda el PATH del login de la persona, pero no la carpeta del CLI de Orca, y su
   entorno solo trae `ORCA_USER_DATA_PATH` (ninguna de las variables `ORCA_*` de una terminal de Orca).
3. El worker corre dentro de la app (`process.execPath` = `…/Orca.app/Contents/Frameworks/Orca Helper.app/…`)
   y tiene `process.resourcesPath` = `/Applications/Orca.app/Contents/Resources`.
   `execFile(process.resourcesPath + '/bin/orca', ['bot', 'list', '--json'])` responde
   `{"ok": true, "result": {"bots": [ …6 bots… ]}}`, y `bot item list --bot <nombre> --json`
   también (con un nombre que no existe: `{"ok": false, "error": {"code": "invalid_argument", "message": "No bot named x"}}`).

Con el plugin real cargado:

```
$ orca plugin dev request . dashboard.refresh --timeout-ms 90000 --json
cli {'path': '/Applications/Orca.app/Contents/Resources/bin/orca', 'source': 'app-bundle'} botsError None agentsError None scanned 12
 6 bots con counts reales; 6 agentes vivos de 12 workspaces con terminales
```

La refresh completa (1 `bot list` + 6 `bot item list` + host API) tardó ~0,5 s.

`agent.status.changed` dispara la reconstrucción: después de
`orca plugin dev emit . agent.status.changed --data '{"workspaceId":null,"paneKey":"test-pane","state":"working","receivedAt":1}'`
el `generatedAt` del snapshot avanzó ~3,5 s (1,5 s de debounce + la corrida).

## Qué quedó

- Panel (`src/panel.tsx`, components): tarjeta por bot (Needs you / In progress / Waiting y
  títulos de Needs you), bots sin nada abierto en una línea, agentes vivos con estado,
  workspace/rama y "desde". Botón de refrescar.
- Worker (`src/worker.ts`): arma el snapshot, refresca con `agent.status.changed` (debounce
  1,5 s), cada `refreshSeconds` (60 por defecto) y con el comando *Agent Dashboard: Refresh*;
  nunca corre dos construcciones a la vez.
- Barra de estado: "N bot(s) need(s) you" en tono warning, o "Bots: all clear".
- Settings: `orcaCliPath` (vacío = el de la app, después PATH) y `refreshSeconds`.
- Tests (`orca plugin test .`, 6 casos) con CLI falso y host simulado; `plugin check` con 3
  escenarios de datos inventados. Comprobé que romper el conteo de Needs you o el botón de
  refrescar hace fallar un test.

## Lo que falta o no se pudo

- **La API de plugins no tiene bots.** Todo lo de bots depende del CLI y de su JSON, que no es un
  contrato de plugins: un cambio de formato en `orca bot item list` rompe el panel sin aviso.
- **Ruta del CLI.** `process.resourcesPath/bin/orca` es un detalle de cómo está armada la app en
  macOS. En Linux y Windows no lo probé (busco `orca`, `orca.cmd` y `orca.exe` en esa carpeta).
  Si no lo encuentra, cae a `orca` en el PATH, que casi siempre falla, y el panel pide el setting.
- **Orca remota (SSH/servidor emparejado):** el CLI se corre sin `--environment`, así que lee los
  bots de la Orca local. No probado.
- **Las sesiones de bots y workers estructurados no aparecen como agentes.** Los 6 agentes
  listados eran terminales; esta misma sesión (un worker estructurado, trabajando) no apareció
  en `agents.list`. No lo investigué más.
- No usa `orca bot chats` (último pedido/respuesta por chat) ni muestra PRs vinculados; el
  README original mencionaba PRs.
- Los títulos de Needs you no son clickeables: abrir el chat del bot necesitaría
  `orca bot chats open`, que cambia la UI desde el CLI.
- Las páginas de más de 100 items Needs you por bot se cortan (no sigue el cursor).
- `agents.list` se pide por workspace (hasta 25): con muchos workspaces son muchas llamadas por
  refresco.
- No probé `orca plugin shot --scenario` (necesita la ventana de Orca oculta).

## Segunda vuelta: i18n y pulido

- Textos en inglés y español desde `src/i18n.ts` (tabla propia: la API de plugins no traduce
  textos de plugins; los language packs traducen Orca). Panel: `env.locale`; worker: el idioma
  del último panel abierto o el del sistema; el setting `language` (auto/en/es) manda.
  `src/i18n.test.ts` falla si falta una clave o un placeholder en un idioma (probado borrando
  una clave y cambiando un placeholder).
- Quedan en inglés, porque el manifest no se traduce: título del panel, título del comando,
  texto inicial del ítem de la barra (hasta que el worker lo actualiza) y nombres de settings.
  Las fechas relativas las dibuja Orca en su propio idioma.
- Pulido: títulos de Needs you completos (antes se cortaban), máximo 5 por bot con "y N más";
  error de CLI no encontrado con la ruta probada y cómo arreglarlo; agentes terminados en un
  plegable "Terminados · N"; fecha relativa en una sola línea; estados vacíos con texto.
- Borrador del pedido de API nativa: `docs/orca-api-request.md`.
