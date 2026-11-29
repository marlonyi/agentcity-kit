import os from 'node:os';
import path from 'node:path';

export const DEFAULT_SHORTCUT = 'CommandOrControl+Shift+A';

export type DesktopConfig = { shortcut: string; lang?: 'es' | 'en' };

export function agentcityHome(env: Record<string, string | undefined>): string {
  return env.AGENTCITY_HOME || path.join(os.homedir(), '.agentcity');
}

const MODS = new Set(['commandorcontrol', 'cmdorctrl', 'command', 'cmd', 'control', 'ctrl', 'alt', 'option', 'shift', 'super', 'meta']);

/** Accepts Tauri accelerator strings like "CommandOrControl+Shift+A": one or more modifiers and one key. */
export function isValidShortcut(s: string): boolean {
  const parts = s.split('+').map((p) => p.trim());
  if (parts.length < 2 || parts.some((p) => !p)) return false;
  const key = parts[parts.length - 1]!;
  return parts.slice(0, -1).every((m) => MODS.has(m.toLowerCase())) && !MODS.has(key.toLowerCase());
}

/** Reads the "desktop" section of ~/.agentcity/config.json (same rules as src-tauri/src/config.rs). */
export function parseDesktopConfig(json: unknown): DesktopConfig {
  const root = json && typeof json === 'object' ? (json as Record<string, unknown>) : {};
  const d = root.desktop && typeof root.desktop === 'object' ? (root.desktop as Record<string, unknown>) : {};
  const shortcut = typeof d.shortcut === 'string' && isValidShortcut(d.shortcut) ? d.shortcut : DEFAULT_SHORTCUT;
  return d.lang === 'es' || d.lang === 'en' ? { shortcut, lang: d.lang } : { shortcut };
}
