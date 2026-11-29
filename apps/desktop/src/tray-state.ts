export type Lang = 'es' | 'en';
export type TrayIconKind = 'normal' | 'amber' | 'offline';
export type TrayState = {
  icon: TrayIconKind;
  tooltip: string;
  items: { open: string; pauseAll: string; approvals: string; quit: string };
  approvalsEnabled: boolean;
  pauseEnabled: boolean;
};

const TEXT = {
  es: { open: 'Abrir', pauseAll: 'Pausar todas las sesiones', approvals: 'Aprobaciones pendientes', quit: 'Salir', offline: 'engine detenido', idle: 'sin aprobaciones pendientes' },
  en: { open: 'Open', pauseAll: 'Pause all sessions', approvals: 'Pending approvals', quit: 'Quit', offline: 'engine stopped', idle: 'no pending approvals' },
} as const;

export function detectLang(locale: string | undefined): Lang {
  return locale?.toLowerCase().startsWith('es') ? 'es' : 'en';
}

/** Pure function mirrored by src-tauri/src/tray_state.rs: the icon turns amber while approvals are pending. */
export function computeTrayState(input: { online: boolean; pending: number; activeSessions: number; lang: Lang }): TrayState {
  const t = TEXT[input.lang];
  const pending = Math.max(0, Math.floor(input.pending));
  const icon: TrayIconKind = !input.online ? 'offline' : pending > 0 ? 'amber' : 'normal';
  const status = !input.online ? t.offline : pending > 0 ? `${t.approvals}: ${pending}` : t.idle;
  return {
    icon,
    tooltip: `AgentCity: ${status}`,
    items: { open: t.open, pauseAll: t.pauseAll, approvals: `${t.approvals} (${pending})`, quit: t.quit },
    approvalsEnabled: input.online && pending > 0,
    pauseEnabled: input.online && input.activeSessions > 0,
  };
}
