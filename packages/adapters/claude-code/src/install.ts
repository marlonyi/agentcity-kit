import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const HOOK_EVENTS = [
  'PreToolUse', 'PostToolUse', 'PostToolUseFailure', 'SessionStart', 'SessionEnd', 'Stop', 'SubagentStop', 'UserPromptSubmit', 'Notification',
] as const;
/** AgentCity entries are recognized by this marker in their command string. */
export const HOOK_MARKER = 'agentcity-hook';

type HookCmd = { type: string; command?: string; timeout?: number; [k: string]: unknown };
type Matcher = { matcher?: string; hooks?: HookCmd[]; [k: string]: unknown };
type Settings = { hooks?: Record<string, Matcher[]>; [k: string]: unknown };

/** Absolute path to the compiled hook bin. */
export function hookBinPath(): string {
  return path.join(path.dirname(fileURLToPath(import.meta.url)), 'agentcity-hook.js');
}

export function hookCommand(event: string, bin = hookBinPath()): string {
  // Forward slashes work for node on Windows and survive both cmd and bash quoting.
  return `node "${bin.replace(/\\/g, '/')}" ${event}`;
}

function readSettings(p: string): Settings {
  if (!fs.existsSync(p)) return {};
  const t = fs.readFileSync(p, 'utf8');
  return t.trim() ? (JSON.parse(t) as Settings) : {};
}

const isOurs = (h: HookCmd): boolean => typeof h.command === 'string' && h.command.includes(HOOK_MARKER);

function strip(s: Settings): Settings {
  if (!s.hooks) return s;
  for (const ev of Object.keys(s.hooks)) {
    const list = (s.hooks[ev] ?? [])
      .map((m) => ({ ...m, hooks: (m.hooks ?? []).filter((h) => !isOurs(h)) }))
      .filter((m) => m.hooks.length > 0);
    if (list.length) s.hooks[ev] = list;
    else delete s.hooks[ev];
  }
  if (Object.keys(s.hooks).length === 0) delete s.hooks;
  return s;
}

/** Merges AgentCity hooks into Claude Code settings.json. Idempotent; user hooks are kept untouched. */
export function installHooks(settingsPath: string, bin = hookBinPath()): void {
  const s = strip(readSettings(settingsPath));
  s.hooks ??= {};
  for (const ev of HOOK_EVENTS) {
    const entry: Matcher = {
      hooks: [{ type: 'command', command: hookCommand(ev, bin), timeout: ev === 'PreToolUse' ? 330 : 10 }],
    };
    if (ev === 'PreToolUse' || ev === 'PostToolUse' || ev === 'PostToolUseFailure') entry.matcher = '*';
    (s.hooks[ev] ??= []).push(entry);
  }
  fs.mkdirSync(path.dirname(settingsPath), { recursive: true });
  fs.writeFileSync(settingsPath, JSON.stringify(s, null, 2) + '\n');
}

/**
 * Removes only AgentCity entries, preserving everything else (including later user edits).
 * The file is left byte-for-byte untouched when it holds no AgentCity entry. Returns true if it was rewritten.
 */
export function uninstallHooks(settingsPath: string): boolean {
  if (!fs.existsSync(settingsPath)) return false;
  const s = readSettings(settingsPath);
  const ours = Object.values(s.hooks ?? {}).some((list) => (list ?? []).some((m) => (m.hooks ?? []).some(isOurs)));
  if (!ours) return false;
  fs.writeFileSync(settingsPath, JSON.stringify(strip(s), null, 2) + '\n');
  return true;
}

/** True if every AgentCity hook is present. */
export function verifyHooks(settingsPath: string): boolean {
  try {
    const s = readSettings(settingsPath);
    return HOOK_EVENTS.every((ev) => (s.hooks?.[ev] ?? []).some((m) => (m.hooks ?? []).some(isOurs)));
  } catch {
    return false;
  }
}

export const defaultSettingsPath = (home: string): string => path.join(home, '.claude', 'settings.json');
