export type Lang = 'es' | 'en';

const en = {
  usage: `agentcity <command>

Commands:
  init                      detect agents, back up their config and install AgentCity hooks
  start [--port N] [--open] start the local engine (and the web UI if available)
  status                    engine health, sessions and pending approvals
  memory list | search <q> | add <text> --evidence <e> [--project p] [--tag t]
  policy list | add --decision allow|deny|ask [--action re] [--category c] [--target re] [--description d] | rm <id>
  approve <id> | deny <id> [--reason r]
  uninstall                 restore the most recent backups exactly`,
  unknownCommand: 'Unknown command: {0}',
  detected: 'Detected {0}: {1}',
  notDetected: 'Not detected: {0}',
  backupDone: 'Backup saved in {0}',
  hooksInstalled: 'Claude Code hooks installed in {0}',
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
  engineMissing: 'Could not load @agentcity/engine: {0}',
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
};
type Messages = typeof en;

const es: Messages = {
  usage: `agentcity <comando>

Comandos:
  init                      detecta agentes, respalda su config e instala los hooks de AgentCity
  start [--port N] [--open] arranca el motor local (y la UI web si está disponible)
  status                    salud del motor, sesiones y aprobaciones pendientes
  memory list | search <q> | add <texto> --evidence <e> [--project p] [--tag t]
  policy list | add --decision allow|deny|ask [--action re] [--category c] [--target re] [--description d] | rm <id>
  approve <id> | deny <id> [--reason r]
  uninstall                 restaura exactamente los backups más recientes`,
  unknownCommand: 'Comando desconocido: {0}',
  detected: 'Detectado {0}: {1}',
  notDetected: 'No detectado: {0}',
  backupDone: 'Backup guardado en {0}',
  hooksInstalled: 'Hooks de Claude Code instalados en {0}',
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
  engineMissing: 'No se pudo cargar @agentcity/engine: {0}',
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
};

export function detectLang(env: NodeJS.ProcessEnv = process.env): Lang {
  const raw = env.AGENTCITY_LANG ?? env.LC_ALL ?? env.LC_MESSAGES ?? env.LANG ?? Intl.DateTimeFormat().resolvedOptions().locale;
  return raw?.toLowerCase().startsWith('es') ? 'es' : 'en';
}

export type Key = keyof Messages;
export function makeT(lang: Lang): (k: Key, ...args: (string | number)[]) => string {
  const m = lang === 'es' ? es : en;
  return (k, ...args) => m[k].replace(/\{(\d+)\}/g, (_, i: string) => String(args[Number(i)] ?? ''));
}
