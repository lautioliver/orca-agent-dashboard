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
- **Las sesiones de bots y workers estructurados no aparecen en `agents.list`.** Los 6 agentes
  listados eran terminales; esta misma sesión (un worker estructurado, trabajando) no apareció.
  En la cuarta vuelta se muestran igual a partir de `workspace.list` con estado (ver abajo).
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
  Las fechas relativas las dibujaba Orca en su propio idioma (corregido en la cuarta vuelta).
- Pulido: títulos de Needs you completos (antes se cortaban), máximo 5 por bot con "y N más";
  error de CLI no encontrado con la ruta probada y cómo arreglarlo; agentes terminados en un
  plegable "Terminados · N"; fecha relativa en una sola línea; estados vacíos con texto.
- Borrador del pedido de API nativa: `docs/orca-api-request.md`.

## Tercera vuelta: ¿pestaña? y pulido de la interfaz

### ¿Se puede abrir como pestaña?

Probado con un custom editor de prueba (`src/tab/editor.ts`, archivos `.agentdash`, más una
entrada `newFiles` para el menú "+"):

- **Abre en una pestaña del área principal**, al lado de las otras pestañas del workspace, a lo
  ancho del área de editores (no de toda la ventana: las barras laterales siguen). El frame del
  editor recibe el snapshot con `orca.plugin.request('dashboard.get')`: `bots: 6 · agents: 6`.
  Capturas: `.orca/shots/tab-probe-window.png` (ventana) y `.orca/shots/tab-probe-editor.png`.
- **Lo raro que ve la persona:**
  - Es un archivo: la pestaña lleva el nombre del archivo (`dashboard.agentdash`) y la barra del
    editor muestra el toggle entre el editor y **Source** (el texto del archivo) y el de diff.
  - Es del workspace activo: la pestaña vive en ese workspace y desaparece al cambiar de workspace.
  - El "+" (`newFiles`) **escribe un archivo real** `untitled.agentdash` (o `untitled-2…`) en la
    raíz del workspace, es decir en el repo de la persona (sale en `git status` mientras existe).
    Leído en el código de Orca 1.4.309 (`ior`/`LNn` en `client-*.js`): sin `template`, Orca lo
    borra al cerrar la pestaña si sigue vacío y sin tocar; con `template` no lo borra nunca.
  - No pide guardar mientras el editor no edite el documento (el de prueba no edita).
- **Un clic desde la barra de estado o un comando, sin archivos sueltos: no se puede.** El
  comando del worker tendría que usar `editor.open({ workspaceId, path })`, que pide una ruta
  **dentro de un workspace** y la capacidad nueva `workspace:write`; no hay "abrir un panel en una
  pestaña" ni archivos virtuales. No lo probé con `editor.open` porque pide aprobar
  `workspace:write`, que es una decisión de alcance.
- **No puede usar los componentes del panel:** un custom editor es una página HTML/DOM; los componentes
  (`ui: "components"`) solo existen en paneles. Tener las dos entradas con el mismo código exige
  pasar el panel a HTML propio (y perder el aspecto nativo de los componentes) o mantener dos UIs.
- No pude clickear el "+" de verdad: `orca computer` no tiene permiso de accesibilidad en esta
  máquina; lo del archivo sale del código de Orca, no de un clic.

Recomendación: seguir con el panel lateral. **Decisión de la persona: quedan las dos entradas**, panel y pestaña con archivo `.agentdash`, con la misma vista (`src/view.ts`); la pestaña la dibuja en HTML.

### Pulido del panel

- Arriba y destacado lo que te necesita: lista única de items de todos los bots (título completo,
  bot debajo), con la cuenta en una pastilla; si no hay nada, un aviso verde "Nada te espera".
- Bots como filas de lista (ícono, nombre, "En pausa" o el error) con pastillas solo para las
  cuentas que no son cero; los bots sin nada abierto se pliegan en "Sin nada abierto · N".
- Agentes: bloqueados y esperando primero; estado y "desde" en la misma línea; "Ninguno
  trabajando ahora" cuando solo hay terminados.
- Encabezados de sección como los de Orca (`Heading level 3`), título chico con la hora debajo,
  botón de refrescar fantasma; error del worker con botón Reintentar.
- Escenarios de `plugin check` nuevos: `calm`, `calmEs`, `workerDown`.
- Tocar un item o un bot no hace nada: la API de plugins no puede abrir el chat de un bot ni
  enfocar una terminal desde un panel (ideas abajo).

### Ideas que no entran sin decidir alcance

- Tocar un item o un bot abre su chat: el worker podría correr `orca bot chats open <id>`, pero
  cambia la UI de Orca desde el CLI, fuera del contrato de plugins.
- Tocar un agente enfoca su terminal: `terminal.focus` existe en el worker, pero pide `workspace:write`, una
  capacidad nueva (aprobación de la persona).

## Cuarta vuelta: detalles

- **Datos de ejemplo:** `src/fixtures/snapshot.ts` usa horas relativas a cuando se carga
  (hace 20 s, 3 min, 2 h, 5 h), así que las capturas ya no dicen "hace 350 d".
- **Un solo rótulo:** la sección es "Te necesitan" / "Needs you" en el panel y en la pestaña
  (antes cambiaba entre singular y plural según la cuenta). Todos los textos de las dos vistas
  salen de `src/view.ts`; lo único propio de la pestaña es que el botón de refrescar muestra
  "Actualizar" junto al ícono (en el panel es solo el ícono, con el mismo texto como etiqueta).
- **Fechas relativas en el idioma del plugin:** las escribe `relativeTime` (`src/view.ts`, con
  `Intl.RelativeTimeFormat`) en vez del `RelativeTime` de Orca, que sigue el idioma de Orca. El
  panel guarda un reloj que avanza cada 30 s (mientras está abierto) y la pestaña se redibuja cada
  30 s. El encabezado ahora dice "Actualizado hace 20 s". Test: "relative times follow the language
  setting, not Orca's" (falla si el reloj usa el idioma de Orca).
- **Workers sin terminal:** `workspace.list({ includeStatus: true })`, que ya se usaba, marca
  `working` (o `permission`) con `terminalCount: 0` los workspaces donde corre un worker de bot
  (probado: esta misma sesión y otra aparecieron así). El código los descartaba al filtrar por
  terminales; ahora cada uno es una fila con el nombre del workspace, "sin terminal" y "última
  actividad hace N" (Orca no da cuándo empezó ese estado). Sin permisos nuevos. No se sabe cuántos
  agentes hay en ese workspace ni de qué bot son.
- **Tema claro:** `orca plugin shot --theme light` pinta Orca con el tema claro que la persona
  tiene configurado, que es oscuro; no hay forma de elegir otro tema solo para la captura, así
  que no hay capturas claras.
- **Pestaña de prueba:** la API no tiene forma de cerrar una pestaña de editor (`terminal.close`
  cierra terminales, nada más), así que queda abierta en el workspace waspfish hasta que la
  persona la cierre. Su archivo está en `.orca/` (ignorado por git).

## Quinta vuelta: ¿la foto de cada bot? (no implementado)

- **De dónde sale:** `orca bot list --json` no la da (campos: `id`, `name`, `agent`, `paused`,
  `linked`, `specialty`, `chats`) ni hay otro comando que la dé. Está en la carpeta del bot,
  dentro de la carpeta de datos de Orca (`~/.orca/bots/<carpeta>/`, la resuelve Orca según su
  `userData`): `bot.json` trae `avatar`, que es `upload:<id>` (la foto está en `avatar.png`,
  PNG 512×512 de ~400 KB) o `mascot:<código>` (una mascota dibujada por Orca, sin archivo en esa
  carpeta; sus imágenes viven dentro de la app). De 6 bots, 3 tienen foto propia y 3 mascota.
- **Panel: no se puede.** El `Image` de los components panels solo acepta un archivo dentro del
  plugin: Orca valida `src` con `isPluginDeclarativeImagePath` (rechaza cualquier `esquema:`,
  `data:` incluido, y más de 512 caracteres). Copiar las fotos dentro de la carpeta del plugin en
  tiempo de ejecución cambiaría los archivos del plugin instalado (su hash), así que no es camino.
  Haría falta que Orca acepte en `Image` una imagen que manda el worker (por ejemplo `data:` o un
  id de un archivo de `storage`), o que el CLI/API de bots dé la foto del bot.
- **Pestaña: sí se puede, sin permisos nuevos.** El worker (trusted-worker) lee `avatar.png` con
  `fs` y la manda en base64; el frame del editor la muestra como `data:image/png`. Probado:
  `.orca/shots/final/avatar-tab-probe.png`. Las mascotas no: no hay archivo que leer.
- La persona decidió mostrarlas solo en la pestaña. Implementado (`src/avatars.ts`): el worker
  busca las carpetas de bots en `ORCA_USER_DATA_PATH/bots` y `~/.orca/bots` (como Orca), une cada
  `bot.json` con el bot por `id` y manda en el snapshot solo una clave por foto (`upload:<id>`,
  revisión, tamaño y fecha del archivo). La pestaña pide la foto con `dashboard.avatar` una vez
  por clave, la achica a 64 px con canvas y la guarda en memoria: un refresco no vuelve a mandar
  los ~400 KB. Archivos de más de 2 MB o que no empiezan como PNG se saltean. El panel no cambia.
