export type Lang = 'es' | 'en';

const en = {
  usage: `agentcity <command>

Commands:
  init                      detect agents, back up their config and install AgentCity hooks
  start [--port N] [--open] [--mobile [--mobile-port N]]
                            start the local engine (and the web UI if available);
                            --mobile adds a phone approval page on your local network
                            --team [--team-name N] [--team-port P] shares your agents with teammates (LAN)
  team add <link> | list | rm <name>   follow teammates' agents in your city (team city)
  slack setup --channel C… --approver U… | status | off   approve or deny from Slack (Socket Mode)
  models on [--team] | off | status   Opus plans and Sonnet executes (opusplan); --team: Opus orchestrates subagents
  budget <tokens> | off | status   token budget per session (e.g. 500k); the agent stops when it is reached
  tui [--demo]              live view in this terminal: agents, models, tokens and savings
  spec check <events.jsonl|-> | spec schema   check that a tool emits valid AgentCity events (open standard)
  pack search [q] | install <id|file|https-url> [--yes] | list | remove <id>   policy and theme packs (marketplace)
  sync join <url> --token <t> | status | leave   connect to your team's self-hosted server (SSO)
  server start                run the self-hosted team server (@agent-city/server)
  status                    engine health, sessions and pending approvals
  memory list | search <q> | add <text> --evidence <e> [--project p] [--tag t]
  memory share <id> [--dir repo] | pull [--dir repo] [--yes]   team memory through git (.agentcity/team-lessons.jsonl)
  memory edit <id> [--text t] [--tags a,b] [--project p] | rm <id> [--yes]   (evidence is never editable)
  audit export [--from d] [--to d] [--session id] [--format json|jsonl|csv] [--out file] | verify
  policy list | add --decision allow|deny|ask [--action re] [--category c] [--target re] [--description d] | rm <id>
  approve <id> | deny <id> [--reason r]
  uninstall                 restore the most recent backups exactly
  integrations list | enable <github|slack|otel> --target <x> | disable <id>   (opt-in, off by default)
  share github <sessionId> --pr <n>     post the session card as a PR comment
  export otel <sessionId> [--endpoint url]  send the session as OTLP traces`,
  unknownCommand: 'Unknown command: {0}',
  detected: 'Detected {0}: {1}',
  notDetected: 'Not detected: {0}',
  backupDone: 'Backup saved in {0}',
  hooksInstalled: 'Claude Code hooks installed in {0}',
  claudeMcpOn: 'AgentCity memory tools (MCP) registered in Claude Code.',
  claudeMcpManual: 'Could not register the MCP server in Claude Code (is the "claude" command available?). Run: {0}',
  cursorPending: 'Cursor detected; its adapter is not installed yet (skipped).',
  integrationInstalled: '{0} integration installed.',
  verifyOk: 'Verification OK.',
  verifyFail: 'Verification FAILED for: {0}',
  configWritten: 'Config written to {0}',
  initDone: 'Done. Run "agentcity start" to open the control room.',
  nothingDetected: 'No supported agent detected (looked for ~/.claude and ~/.cursor).',
  engineDown: 'Engine is not running at {0}. Run "agentcity start".',
  engineUp: 'Engine OK at {0} (version {1}, spec {2})',
  sessions: 'Sessions: {0}',
  pending: 'Pending approvals: {0}',
  started: 'AgentCity engine running at {0}',
  uiAt: 'Control room: {0}',
  noUi: 'Web UI not found; engine only.',
  stopHint: 'Press Ctrl+C to stop.',
  lessonNotFound: 'Lesson {0} not found.',
  teamShared: 'Lesson {0} shared in {1}',
  teamCommitHint: 'Commit {0} so your team gets it with git (review the diff first).',
  teamInvalid: 'Skipped {0} malformed line(s) in the team file.',
  teamUpToDate: 'Team memory up to date ({0} lesson(s) in the repository).',
  teamWillImport: '{0} team lesson(s) to import from {1}:',
  teamConfirm: 'Import these {0} lesson(s)? Agents will be able to read them.',
  teamImported: 'Imported {0} team lesson(s) (tag "team").',
  evidence: 'evidence',
  syncBadUrl: 'Invalid server URL: {0}',
  syncBadToken: 'The server rejected that token: create a new one on the server page (Devices).',
  syncUnreachable: 'Could not reach {0}: {1}',
  syncJoined: 'Joined {0}. Your teammates will see you as "{1}".',
  syncShares: 'Only the kind of step, tool, project and agent are shared (never commands, paths, content or lessons).',
  syncLeft: 'Left the team server: nothing is sent any more.',
  syncNone: 'Not connected to a team server ("agentcity sync join <url> --token <t>").',
  syncConfigured: 'Team server: {0}',
  syncState: 'Connection: {0} · sent {1} · dropped {2} {3}',
  syncOn: 'Team server sync ON: {0}',
  serverMissing: 'The team server is a separate package: npm install -g @agent-city/server',
  serverConfig: 'Configuration problems: {0} (see the "Team server" docs).',
  serverStarted: 'AgentCity team server on port {0}, public URL {1}',
  serverFailed: 'Could not start the team server: {0}',
  packNone: 'No packs found.',
  packNoneInstalled: 'No packs installed ("agentcity pack search").',
  packHttpsOnly: 'only https:// URLs are allowed',
  packTooBig: 'a pack cannot exceed {0} bytes',
  packChecksum: 'catalog pack {0} does not match its checksum: reinstall the CLI',
  packFromCatalog: 'official catalog',
  packNotFound: '"{0}" is not a catalog id, a file or an https URL',
  packLoadFailed: 'Could not load the pack: {0}',
  packInvalid: 'Invalid pack: {0}',
  packAbout: 'Pack from {0}:',
  packConfirm: 'Install {0}?',
  packInstalled: 'Installed {0}@{1} ({2} item(s)).',
  packNotInstalled: 'Pack "{0}" is not installed.',
  packRemoved: 'Removed {0}.',
  packReloaded: 'The running engine reloaded its packs.',
  packNextStart: 'It applies the next time you run "agentcity start".',
  specRead: 'Could not read the events: {0}',
  specOk: 'Conforms to the AgentCity event spec: {0} event(s), {1} error(s), {2} warning(s).',
  specFail: 'Does NOT conform: {0} event(s), {1} error(s), {2} warning(s).',
  slackOn: 'Slack approvals ON: posting to {0}; {1} approver(s) can decide (outbound connection, no public URL).',
  slackNoTokens: 'Slack approvals are configured but {0} / {1} are not set: starting without Slack.',
  slackBadChannel: 'Use the channel id (C…), not its name: in Slack, channel details → bottom of the About tab.',
  slackBadApprover: 'Give at least one --approver with a Slack member id (U…): profile → ⋮ → Copy member ID.',
  slackSaved: 'Slack approvals: channel {0}, approvers {1}.',
  slackTokensHint: 'Set {0} (xapp-…, connections:write) and {1} (xoxb-…, chat:write) in your environment, then run "agentcity start". Tokens are never written to disk.',
  slackOff: 'Slack approvals turned off.',
  modelsOn: 'Model team ON: Opus orchestrates, Sonnet works (agentcity-trabajador), Haiku reads (agentcity-lector). Start Claude Code with "claude --model opus". Wrote: {0}',
  modelsSkipped: 'Left your own file untouched (same name, not AgentCity): {0}',
  modelsOff: 'Model team OFF. Removed: {0}',
  modelsStatus: 'Models: {0}',
  modelsPlanOn: 'Models ON: Claude Code now uses "{0}" (Opus plans, Sonnet executes). Open a new session. For Opus orchestrating subagents use: agentcity models on --team',
  modePlan: 'opusplan (Opus plans, Sonnet executes)',
  modeTeam: 'team (Opus orchestrates Sonnet/Haiku subagents)',
  budgetSet: 'Budget per session: {0} tokens. At that point AgentCity stops the agent and asks it to summarise. Sessions already open count from now.',
  budgetOff: 'Budget removed: sessions have no token limit.',
  budgetLow: 'Warning: a Claude Code session uses ~30k tokens just to start. Below {0} there is little room for work.',
  budgetStatus: 'Budget per session: {0} tokens',
  budgetNone: 'No budget set. Example: agentcity budget 500k',
  budgetBad: 'Not a token amount: {0} (examples: 500k, 1.5M, 200000)',
  stateOn: 'on',
  stateOff: 'off',
  slackInvalid: 'Slack approvals settings are not valid ({0}): starting without Slack.',
  slackNotConfigured: 'Slack approvals are not configured ("agentcity slack setup --channel C… --approver U…").',
  slackState: 'Engine connection to Slack: {0} {1}',
  slackEngineOff: 'Engine not running, or started without Slack.',
  teamShareOn: 'Team city: sharing your agents as "{0}" on the local network. Teammates run:',
  teamShareWarn: 'Only the kind of step, tool, project and agent are shared (never commands, paths, content or lessons). Plain HTTP: trusted networks only.',
  teamFollowing: 'Following teammates: {0}',
  teamBadInvite: 'Invalid invite link. Use the exact "agentcity team add ..." line your teammate sees after "agentcity start --team".',
  teamAdded: 'Following {0} ({1}).',
  teamRemoved: 'Stopped following {0}.',
  teamUnknown: 'Not following "{0}".',
  teamRestartHint: 'Restart "agentcity start" to apply.',
  teamNone: 'You are not following any teammate.',
  teamSharingOn: 'Sharing as "{0}" on port {1}.',
  teamSharingOff: 'Not sharing (start with --team to share).',
  peer_connecting: 'connecting…',
  peer_live: 'live',
  peer_offline: 'offline',
  peer_unauthorized: 'invite rejected (ask for a new link)',
  peer_stopped: '(engine not running)',
  badMobilePort: 'Invalid --mobile-port "{0}": use a number from 1 to 65535.',
  mobileOn: 'Phone approvals ON (same Wi-Fi). Scan to open:',
  mobileUrl: '  {0}',
  mobileNoLan: 'Phone approvals ON on port {0}, but no local network address was found.',
  mobileWarn: 'Anyone with this link can approve or deny. The token changes on every start. Plain HTTP: use only on networks you trust.',
  engineMissing: 'Could not load @agent-city/engine: {0}',
  noBackup: 'No backups found; nothing to restore.',
  restored: 'Restored {0}',
  editedKept: '{0} was edited after init; removed only AgentCity entries and kept your changes',
  removed: 'Removed {0} (did not exist before init)',
  uninstallDone: 'AgentCity integrations removed.',
  missingArg: 'Missing argument: {0}',
  ok: 'OK',
  noLessons: 'No lessons.',
  noPolicies: 'No policies.',
  requestFailed: 'Request failed: {0}',
  dataLeaves: 'Enabling {0} lets this data leave your PC:',
  dataGithub: 'only when you run "agentcity share github": a session summary (duration, steps per category, errors, cost, approvals, lessons, file paths relative to the project) posted to the PR. Secrets are redacted; the token comes from GITHUB_TOKEN or gh and is never stored.',
  dataSlack: 'on each pending approval: tool, action, redacted target, policy id and a local link (http://127.0.0.1). Never file contents. Approving from Slack is not supported (it would need a public endpoint).',
  dataOtel: 'only when you run "agentcity export otel": the session events (already redacted) as OTLP spans to the endpoint.',
  integrationOn: '{0} enabled.',
  integrationOff: '{0} disabled.',
  on: 'on',
  off: 'off',
  shared: 'Comment posted: {0}',
  exported: 'Exported {0} spans.',
  confirmLessonRm: 'Delete lesson {0} permanently? [y/N]',
  cancelled: 'Cancelled. Nothing was deleted.',
  lessonRemoved: 'Lesson {0} deleted.',
  auditOk: 'Audit chain OK: {0} rows, head {1}',
  auditBroken: 'Audit chain BROKEN at row {0}: {1}',
  auditWritten: 'Audit written to {0}',
  'auditReason.invalid JSON': 'corrupt row (invalid JSON)',
  'auditReason.sequence gap or reorder': 'missing or reordered rows',
  'auditReason.prevHash mismatch': 'link to the previous row does not match',
  'auditReason.content hash mismatch': 'row content was modified',
  'auditReason.log truncated': 'log truncated (rows missing compared to the anchor)',
  'auditReason.anchor mismatch': 'log head does not match the saved anchor',
  engineLocked: 'Another AgentCity engine is already using {0} (pid {1}, port {2}). Stop it or use it: agentcity status',
};
type Messages = typeof en;

const es: Messages = {
  usage: `agentcity <comando>

Comandos:
  init                      detecta agentes, respalda su config e instala los hooks de AgentCity
  start [--port N] [--open] [--mobile [--mobile-port N]]
                            arranca el motor local (y la UI web si está disponible);
                            --mobile añade una página de aprobación para el móvil en tu red local
                            --team [--team-name N] [--team-port P] comparte tus agentes con tu equipo (red local)
  team add <enlace> | list | rm <nombre>   ve los agentes de tus compañeros en tu ciudad
  slack setup --channel C… --approver U… | status | off   aprueba o deniega desde Slack (Socket Mode)
  models on [--team] | off | status   Opus planifica y Sonnet ejecuta (opusplan); --team: Opus orquesta subagentes
  budget <tokens> | off | status   presupuesto de tokens por sesión (ej. 500k); el agente se detiene al alcanzarlo
  tui [--demo]              vista en vivo en esta terminal: agentes, modelos, tokens y ahorro
  spec check <eventos.jsonl|-> | spec schema   comprueba que una herramienta emite eventos AgentCity válidos (estándar abierto)
  pack search [q] | install <id|archivo|url-https> [--yes] | list | remove <id>   paquetes de políticas y temas (marketplace)
  sync join <url> --token <t> | status | leave   conéctate al servidor autohospedado de tu equipo (SSO)
  server start                arranca el servidor de equipo autohospedado (@agent-city/server)
  status                    salud del motor, sesiones y aprobaciones pendientes
  memory list | search <q> | add <texto> --evidence <e> [--project p] [--tag t]
  memory share <id> [--dir repo] | pull [--dir repo] [--yes]   memoria de equipo vía git (.agentcity/team-lessons.jsonl)
  memory edit <id> [--text t] [--tags a,b] [--project p] | rm <id> [--yes]   (la evidencia nunca se edita)
  audit export [--from d] [--to d] [--session id] [--format json|jsonl|csv] [--out archivo] | verify
  policy list | add --decision allow|deny|ask [--action re] [--category c] [--target re] [--description d] | rm <id>
  approve <id> | deny <id> [--reason r]
  uninstall                 restaura exactamente los backups más recientes
  integrations list | enable <github|slack|otel> --target <x> | disable <id>   (opcionales, desactivadas por defecto)
  share github <sessionId> --pr <n>     publica la tarjeta de sesión como comentario en un PR
  export otel <sessionId> [--endpoint url]  envía la sesión como trazas OTLP`,
  unknownCommand: 'Comando desconocido: {0}',
  detected: 'Detectado {0}: {1}',
  notDetected: 'No detectado: {0}',
  backupDone: 'Backup guardado en {0}',
  hooksInstalled: 'Hooks de Claude Code instalados en {0}',
  claudeMcpOn: 'Herramientas de memoria de AgentCity (MCP) registradas en Claude Code.',
  claudeMcpManual: 'No pude registrar el servidor MCP en Claude Code (¿está disponible el comando "claude"?). Ejecuta: {0}',
  cursorPending: 'Cursor detectado; su adaptador aún no está instalado (omitido).',
  integrationInstalled: 'Integración de {0} instalada.',
  verifyOk: 'Verificación correcta.',
  verifyFail: 'Verificación FALLIDA para: {0}',
  configWritten: 'Configuración escrita en {0}',
  initDone: 'Listo. Ejecuta "agentcity start" para abrir la sala de control.',
  nothingDetected: 'No se detectó ningún agente compatible (se buscó ~/.claude y ~/.cursor).',
  engineDown: 'El motor no está corriendo en {0}. Ejecuta "agentcity start".',
  engineUp: 'Motor OK en {0} (versión {1}, spec {2})',
  sessions: 'Sesiones: {0}',
  pending: 'Aprobaciones pendientes: {0}',
  started: 'Motor de AgentCity corriendo en {0}',
  uiAt: 'Sala de control: {0}',
  noUi: 'UI web no encontrada; solo motor.',
  stopHint: 'Pulsa Ctrl+C para detener.',
  lessonNotFound: 'No existe la lección {0}.',
  teamShared: 'Lección {0} compartida en {1}',
  teamCommitHint: 'Haz commit de {0} para que tu equipo la reciba con git (revisa el diff antes).',
  teamInvalid: 'Se ignoraron {0} línea(s) mal formadas del archivo de equipo.',
  teamUpToDate: 'Memoria de equipo al día ({0} lección(es) en el repositorio).',
  teamWillImport: '{0} lección(es) de equipo para importar desde {1}:',
  teamConfirm: '¿Importar estas {0} lección(es)? Los agentes podrán leerlas.',
  teamImported: 'Importadas {0} lección(es) de equipo (etiqueta "team").',
  evidence: 'evidencia',
  syncBadUrl: 'URL del servidor no válida: {0}',
  syncBadToken: 'El servidor rechazó ese token: crea uno nuevo en la página del servidor (Dispositivos).',
  syncUnreachable: 'No se pudo conectar con {0}: {1}',
  syncJoined: 'Conectado a {0}. Tu equipo te verá como "{1}".',
  syncShares: 'Solo se comparte el tipo de paso, la herramienta, el proyecto y el agente (nunca comandos, rutas, contenido ni lecciones).',
  syncLeft: 'Desconectado del servidor de equipo: ya no se envía nada.',
  syncNone: 'No estás conectado a un servidor de equipo ("agentcity sync join <url> --token <t>").',
  syncConfigured: 'Servidor de equipo: {0}',
  syncState: 'Conexión: {0} · enviados {1} · descartados {2} {3}',
  syncOn: 'Sincronización con el servidor de equipo ACTIVA: {0}',
  serverMissing: 'El servidor de equipo es un paquete aparte: npm install -g @agent-city/server',
  serverConfig: 'Problemas de configuración: {0} (mira la documentación "Servidor de equipo").',
  serverStarted: 'Servidor de equipo de AgentCity en el puerto {0}, URL pública {1}',
  serverFailed: 'No se pudo arrancar el servidor de equipo: {0}',
  packNone: 'No se encontraron paquetes.',
  packNoneInstalled: 'No hay paquetes instalados ("agentcity pack search").',
  packHttpsOnly: 'solo se permiten URLs https://',
  packTooBig: 'un paquete no puede superar {0} bytes',
  packChecksum: 'el paquete {0} del catálogo no coincide con su suma de verificación: reinstala el CLI',
  packFromCatalog: 'catálogo oficial',
  packNotFound: '"{0}" no es un id del catálogo, un archivo ni una URL https',
  packLoadFailed: 'No se pudo cargar el paquete: {0}',
  packInvalid: 'Paquete no válido: {0}',
  packAbout: 'Paquete de {0}:',
  packConfirm: '¿Instalar {0}?',
  packInstalled: 'Instalado {0}@{1} ({2} elemento(s)).',
  packNotInstalled: 'El paquete "{0}" no está instalado.',
  packRemoved: 'Eliminado {0}.',
  packReloaded: 'El motor en marcha recargó sus paquetes.',
  packNextStart: 'Se aplica la próxima vez que ejecutes "agentcity start".',
  specRead: 'No se pudieron leer los eventos: {0}',
  specOk: 'Cumple la especificación de eventos de AgentCity: {0} evento(s), {1} error(es), {2} aviso(s).',
  specFail: 'NO cumple: {0} evento(s), {1} error(es), {2} aviso(s).',
  slackOn: 'Aprobación por Slack ACTIVA: publica en {0}; {1} persona(s) pueden decidir (conexión saliente, sin URL pública).',
  slackNoTokens: 'La aprobación por Slack está configurada pero faltan {0} / {1}: se arranca sin Slack.',
  slackBadChannel: 'Usa el id del canal (C…), no su nombre: en Slack, detalles del canal → final de la pestaña Acerca de.',
  slackBadApprover: 'Indica al menos un --approver con el id de miembro de Slack (U…): perfil → ⋮ → Copiar ID de miembro.',
  slackSaved: 'Aprobación por Slack: canal {0}, aprobadores {1}.',
  slackTokensHint: 'Define {0} (xapp-…, connections:write) y {1} (xoxb-…, chat:write) en tu entorno y ejecuta "agentcity start". Los tokens nunca se guardan en disco.',
  slackOff: 'Aprobación por Slack desactivada.',
  modelsOn: 'Equipo de modelos ACTIVADO: Opus orquesta, Sonnet trabaja (agentcity-trabajador), Haiku lee (agentcity-lector). Abre Claude Code con "claude --model opus". Escrito: {0}',
  modelsSkipped: 'Dejé intacto tu archivo (mismo nombre, no es de AgentCity): {0}',
  modelsOff: 'Equipo de modelos DESACTIVADO. Eliminado: {0}',
  modelsStatus: 'Modelos: {0}',
  modelsPlanOn: 'Modelos ACTIVADOS: Claude Code usa ahora "{0}" (Opus planifica, Sonnet ejecuta). Abre una sesión nueva. Para que Opus orqueste subagentes: agentcity models on --team',
  modePlan: 'opusplan (Opus planifica, Sonnet ejecuta)',
  modeTeam: 'equipo (Opus orquesta subagentes Sonnet/Haiku)',
  budgetSet: 'Presupuesto por sesión: {0} tokens. Al llegar, AgentCity frena al agente y le pide que resuma. Las sesiones ya abiertas cuentan desde ahora.',
  budgetOff: 'Presupuesto eliminado: las sesiones no tienen límite de tokens.',
  budgetLow: 'Aviso: una sesión de Claude Code gasta ~30k tokens solo al arrancar. Por debajo de {0} queda poco margen para trabajar.',
  budgetStatus: 'Presupuesto por sesión: {0} tokens',
  budgetNone: 'Sin presupuesto. Ejemplo: agentcity budget 500k',
  budgetBad: 'No es una cantidad de tokens: {0} (ejemplos: 500k, 1.5M, 200000)',
  stateOn: 'activado',
  stateOff: 'desactivado',
  slackInvalid: 'La configuración de aprobación por Slack no es válida ({0}): se arranca sin Slack.',
  slackNotConfigured: 'La aprobación por Slack no está configurada ("agentcity slack setup --channel C… --approver U…").',
  slackState: 'Conexión del motor con Slack: {0} {1}',
  slackEngineOff: 'El motor no está corriendo o arrancó sin Slack.',
  teamShareOn: 'Ciudad de equipo: compartes tus agentes como "{0}" en la red local. Tus compañeros ejecutan:',
  teamShareWarn: 'Solo se comparte el tipo de paso, la herramienta, el proyecto y el agente (nunca comandos, rutas, contenido ni lecciones). HTTP sin cifrar: solo redes de confianza.',
  teamFollowing: 'Siguiendo a: {0}',
  teamBadInvite: 'Enlace de invitación no válido. Usa la línea "agentcity team add ..." exacta que ve tu compañero tras "agentcity start --team".',
  teamAdded: 'Siguiendo a {0} ({1}).',
  teamRemoved: 'Dejaste de seguir a {0}.',
  teamUnknown: 'No sigues a "{0}".',
  teamRestartHint: 'Reinicia "agentcity start" para aplicarlo.',
  teamNone: 'No sigues a ningún compañero.',
  teamSharingOn: 'Compartiendo como "{0}" en el puerto {1}.',
  teamSharingOff: 'No compartes (arranca con --team para compartir).',
  peer_connecting: 'conectando…',
  peer_live: 'en vivo',
  peer_offline: 'sin conexión',
  peer_unauthorized: 'invitación rechazada (pide un enlace nuevo)',
  peer_stopped: '(el motor no está corriendo)',
  badMobilePort: '--mobile-port "{0}" no es válido: usa un número entre 1 y 65535.',
  mobileOn: 'Aprobación desde el móvil ACTIVA (misma red Wi-Fi). Escanea para abrir:',
  mobileUrl: '  {0}',
  mobileNoLan: 'Aprobación desde el móvil activa en el puerto {0}, pero no se encontró ninguna dirección de red local.',
  mobileWarn: 'Quien tenga este enlace puede aprobar o denegar. El token cambia en cada arranque. HTTP sin cifrar: úsalo solo en redes de confianza.',
  engineMissing: 'No se pudo cargar @agent-city/engine: {0}',
  noBackup: 'No hay backups; nada que restaurar.',
  restored: 'Restaurado {0}',
  editedKept: '{0} se editó después de init; se quitaron solo las entradas de AgentCity y se conservaron tus cambios',
  removed: 'Eliminado {0} (no existía antes de init)',
  uninstallDone: 'Integraciones de AgentCity eliminadas.',
  missingArg: 'Falta el argumento: {0}',
  ok: 'OK',
  noLessons: 'No hay lecciones.',
  noPolicies: 'No hay políticas.',
  requestFailed: 'Falló la petición: {0}',
  dataLeaves: 'Al activar {0}, estos datos saldrán de tu PC:',
  dataGithub: 'solo cuando ejecutes "agentcity share github": un resumen de la sesión (duración, pasos por categoría, errores, costo, aprobaciones, lecciones, rutas relativas al proyecto) publicado en el PR. Los secretos se redactan; el token sale de GITHUB_TOKEN o gh y nunca se guarda.',
  dataSlack: 'en cada aprobación pendiente: herramienta, acción, objetivo redactado, id de política y un enlace local (http://127.0.0.1). Nunca contenido de archivos. No se puede aprobar desde Slack (requeriría un endpoint público).',
  dataOtel: 'solo cuando ejecutes "agentcity export otel": los eventos de la sesión (ya redactados) como spans OTLP al endpoint.',
  integrationOn: '{0} activada.',
  integrationOff: '{0} desactivada.',
  on: 'sí',
  off: 'no',
  shared: 'Comentario publicado: {0}',
  exported: 'Exportados {0} spans.',
  confirmLessonRm: '¿Borrar la lección {0} para siempre? [s/N]',
  cancelled: 'Cancelado. No se borró nada.',
  lessonRemoved: 'Lección {0} borrada.',
  auditOk: 'Cadena de auditoría correcta: {0} filas, cabeza {1}',
  auditBroken: 'Cadena de auditoría ROTA en la fila {0}: {1}',
  auditWritten: 'Auditoría escrita en {0}',
  'auditReason.invalid JSON': 'fila corrupta (JSON no válido)',
  'auditReason.sequence gap or reorder': 'filas que faltan o reordenadas',
  'auditReason.prevHash mismatch': 'el enlace con la fila anterior no coincide',
  'auditReason.content hash mismatch': 'el contenido de la fila fue modificado',
  'auditReason.log truncated': 'log truncado (faltan filas respecto al ancla)',
  'auditReason.anchor mismatch': 'la cabeza del log no coincide con el ancla guardada',
  engineLocked: 'Otro engine de AgentCity ya usa {0} (pid {1}, puerto {2}). Detenlo o úsalo: agentcity status',
};

export function detectLang(env: NodeJS.ProcessEnv = process.env): Lang {
  const raw = env.AGENTCITY_LANG ?? env.LC_ALL ?? env.LC_MESSAGES ?? env.LANG ?? Intl.DateTimeFormat().resolvedOptions().locale;
  return raw?.toLowerCase().startsWith('es') ? 'es' : 'en';
}

export type Key = keyof Messages;
export const isKey = (k: string): k is Key => Object.prototype.hasOwnProperty.call(en, k);
export function makeT(lang: Lang): (k: Key, ...args: (string | number)[]) => string {
  const m = lang === 'es' ? es : en;
  return (k, ...args) => m[k].replace(/\{(\d+)\}/g, (_, i: string) => String(args[Number(i)] ?? ''));
}
