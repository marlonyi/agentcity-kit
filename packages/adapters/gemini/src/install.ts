import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** Name of the AgentCity MCP server in ~/.gemini/settings.json `mcpServers`. */
export const MCP_SERVER_NAME = 'agentcity';
const HOOK_MARKER = 'agentcity-gemini-hook';

/** Hooks installed, with Gemini timeout in milliseconds (BeforeTool may wait for a human decision). */
export const HOOK_EVENTS: Record<string, number> = {
  SessionStart: 5000,
  SessionEnd: 5000,
  BeforeAgent: 5000,
  AfterAgent: 5000,
  BeforeTool: 330_000,
  AfterTool: 5000,
  Notification: 5000,
};

export type InstallGeminiOptions = {
  /** Defaults to ~/.gemini */
  geminiDir?: string;
  /** Defaults to $AGENTCITY_HOME/backups or ~/.agentcity/backups */
  backupDir?: string;
  /** Command prefix for hooks; the event name is appended. */
  hookCommand?: string;
  /** MCP server command. Defaults to `agentcity-mcp`. */
  mcpCommand?: string;
  mcpArgs?: string[];
};

export type InstallResult = {
  ok: boolean;
  geminiDir: string;
  backupPath: string;
  files: { path: string; changed: boolean }[];
  hooks: string[];
  mcpServer: string;
  messages: string[];
};
export type UninstallResult = { ok: boolean; restored: string[]; removed: string[]; messages: string[] };

type Manifest = {
  version: 1;
  createdAt: string;
  geminiDirExisted: boolean;
  /** false when the user already had a foreign `mcpServers.agentcity`; uninstall must leave it alone. */
  ownsMcpServer?: boolean;
  files: Record<string, ManifestFile>;
};
/** `sha256` is the hash of the content AgentCity wrote; a mismatch at uninstall means the user edited the file. */
type ManifestFile = { existed: boolean; sha256?: string };
type Handler = { type?: string; command?: string; timeout?: number; [k: string]: unknown };
type Group = { matcher?: string; hooks?: Handler[]; [k: string]: unknown };
type Settings = { hooks?: Record<string, unknown>; mcpServers?: Record<string, unknown>; [k: string]: unknown };

const FILES = ['settings.json'] as const;

const sha256 = (file: string): string | undefined =>
  fs.existsSync(file) ? createHash('sha256').update(fs.readFileSync(file)).digest('hex') : undefined;

/** Records in the manifest the hash of what AgentCity just wrote to each file. */
function recordWritten(manifestFile: string, dir: string): void {
  const m = JSON.parse(fs.readFileSync(manifestFile, 'utf8')) as Manifest;
  for (const f of FILES) {
    const h = sha256(path.join(dir, f));
    m.files[f] = { existed: m.files[f]?.existed ?? false, ...(h ? { sha256: h } : {}) };
  }
  fs.writeFileSync(manifestFile, JSON.stringify(m, null, 2));
}

/**
 * Per file: untouched since install => restore the backup byte for byte (or delete if it did not exist);
 * edited by the user => surgically remove only AgentCity entries. Returns the edited files.
 */
function restoreOrStrip(
  manifest: Manifest, dir: string, backupPath: string, strip: (file: string, name: string) => void,
  restored: string[], removed: string[],
): string[] {
  const edited: string[] = [];
  for (const f of FILES) {
    const dst = path.join(dir, f);
    const entry = manifest.files[f];
    const cur = sha256(dst);
    const bak = path.join(backupPath, f);
    const pristine = entry?.sha256 !== undefined && cur === entry.sha256;
    const sameAsBackup = entry?.existed ? cur !== undefined && cur === sha256(bak) : cur === undefined;
    if (sameAsBackup) continue;
    if (pristine) {
      if (entry?.existed) {
        fs.mkdirSync(dir, { recursive: true });
        fs.copyFileSync(bak, dst);
        restored.push(dst);
      } else {
        fs.rmSync(dst);
        removed.push(dst);
      }
    } else if (cur !== undefined) {
      strip(dst, f);
      edited.push(dst);
    }
  }
  return edited;
}

function agentcityHome(): string {
  return process.env.AGENTCITY_HOME || path.join(os.homedir(), '.agentcity');
}

function resolveDirs(opts: { geminiDir?: string; backupDir?: string }): { geminiDir: string; backupPath: string } {
  const geminiDir = opts.geminiDir ?? path.join(os.homedir(), '.gemini');
  const backupDir = opts.backupDir ?? path.join(agentcityHome(), 'backups');
  return { geminiDir, backupPath: path.join(backupDir, 'gemini') };
}

function defaultHookCommand(): string {
  const bin = path.join(path.dirname(fileURLToPath(import.meta.url)), `${HOOK_MARKER}.js`);
  return `node "${bin}"`;
}

function readJson<T>(file: string): T | undefined {
  if (!fs.existsSync(file)) return undefined;
  const text = fs.readFileSync(file, 'utf8');
  if (!text.trim()) return undefined;
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(`Invalid JSON in ${file}; not modifying it`);
  }
}

function writeIfChanged(file: string, value: unknown): boolean {
  const next = JSON.stringify(value, null, 2) + '\n';
  if (fs.existsSync(file) && fs.readFileSync(file, 'utf8') === next) return false;
  fs.writeFileSync(file, next);
  return true;
}

const isOurs = (h: unknown): boolean =>
  !!h && typeof h === 'object' && typeof (h as Handler).command === 'string' && (h as Handler).command!.includes(HOOK_MARKER);

function stripOurs(groups: unknown): unknown {
  if (!Array.isArray(groups)) return groups;
  return (groups as Group[])
    .map((g) => (g && Array.isArray(g.hooks) ? { ...g, hooks: g.hooks.filter((h) => !isOurs(h)) } : g))
    .filter((g) => !(g && Array.isArray(g.hooks) && g.hooks.length === 0));
}

const DEFAULT_MCP_COMMAND = 'agentcity-mcp';
const isOurServer = (s: unknown, command = DEFAULT_MCP_COMMAND): boolean =>
  !!s && typeof s === 'object' && (s as { command?: unknown }).command === command;

const hasOurs = (s: Settings | undefined, e: string): boolean =>
  Array.isArray(s?.hooks?.[e]) && (s!.hooks![e] as Group[]).some((g) => g?.hooks?.some(isOurs));

export function mergeHooks(current: Record<string, unknown> | undefined, hookCommand: string): Record<string, unknown> {
  const hooks: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(current ?? {})) hooks[k] = stripOurs(v);
  for (const [event, timeout] of Object.entries(HOOK_EVENTS)) {
    const prev = Array.isArray(hooks[event]) ? (hooks[event] as Group[]) : [];
    hooks[event] = [...prev, { matcher: '*', hooks: [{ name: 'agentcity', type: 'command', command: `${hookCommand} ${event}`, timeout }] }];
  }
  return hooks;
}

export function removeHooks(current: Record<string, unknown>): Record<string, unknown> {
  const hooks: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(current)) {
    const kept = stripOurs(v);
    if (!Array.isArray(kept) || kept.length) hooks[k] = kept;
  }
  return hooks;
}

/** Detects Gemini CLI, backs up settings.json, merges AgentCity hooks and MCP server, then verifies. Idempotent. */
export function installGemini(opts: InstallGeminiOptions = {}): InstallResult {
  const { geminiDir, backupPath } = resolveDirs(opts);
  const messages: string[] = [];
  const geminiDirExisted = fs.existsSync(geminiDir);
  if (!geminiDirExisted) messages.push(`Gemini directory not found, creating ${geminiDir}`);
  const file = path.join(geminiDir, 'settings.json');
  const settings = readJson<Settings>(file); // invalid user config aborts before touching anything

  const manifestFile = path.join(backupPath, 'manifest.json');
  if (!fs.existsSync(manifestFile)) {
    fs.mkdirSync(backupPath, { recursive: true });
    const manifest: Manifest = { version: 1, createdAt: new Date().toISOString(), geminiDirExisted, files: {} };
    for (const f of FILES) {
      const src = path.join(geminiDir, f);
      const existed = fs.existsSync(src);
      manifest.files[f] = { existed };
      if (existed) fs.copyFileSync(src, path.join(backupPath, f));
    }
    fs.writeFileSync(manifestFile, JSON.stringify(manifest, null, 2));
    messages.push(`Backup written to ${backupPath}`);
  } else {
    messages.push(`Existing backup kept at ${backupPath}`);
  }

  fs.mkdirSync(geminiDir, { recursive: true });
  const server = { command: opts.mcpCommand ?? DEFAULT_MCP_COMMAND, args: opts.mcpArgs ?? [] };
  const existing = settings?.mcpServers?.[MCP_SERVER_NAME];
  const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8')) as Manifest;
  // A server named "agentcity" that we did not install belongs to the user: never overwrite it.
  const foreign = manifest.ownsMcpServer === false || (existing !== undefined && !isOurServer(existing, server.command));
  if (foreign) messages.push(`settings.json already defines mcpServers.${MCP_SERVER_NAME}; left untouched`);
  const changed = writeIfChanged(file, {
    ...(settings ?? {}),
    hooks: mergeHooks(settings?.hooks, opts.hookCommand ?? defaultHookCommand()),
    ...(foreign ? {} : { mcpServers: { ...(settings?.mcpServers ?? {}), [MCP_SERVER_NAME]: server } }),
  });
  fs.writeFileSync(manifestFile, JSON.stringify({ ...manifest, ownsMcpServer: !foreign }, null, 2));
  recordWritten(manifestFile, geminiDir);

  const v = readJson<Settings>(file);
  const installed = Object.keys(HOOK_EVENTS).filter((e) => hasOurs(v, e));
  const ok = installed.length === Object.keys(HOOK_EVENTS).length && !!v?.mcpServers?.[MCP_SERVER_NAME];
  messages.push(ok ? `Gemini CLI configured: ${installed.length} hooks + MCP server "${MCP_SERVER_NAME}"` : 'Verification failed');
  return { ok, geminiDir, backupPath, files: [{ path: file, changed }], hooks: installed, mcpServer: MCP_SERVER_NAME, messages };
}

/** True if AgentCity hooks and MCP server are present in settings.json. */
export function verifyGemini(opts: Pick<InstallGeminiOptions, 'geminiDir'> = {}): boolean {
  const { geminiDir } = resolveDirs(opts);
  try {
    const v = readJson<Settings>(path.join(geminiDir, 'settings.json'));
    return Object.keys(HOOK_EVENTS).every((e) => hasOurs(v, e)) && !!v?.mcpServers?.[MCP_SERVER_NAME];
  } catch {
    return false;
  }
}

/** Removes only AgentCity entries (hooks, and the MCP server if we own it) from settings.json. */
function stripSettings(file: string, ownsMcpServer: boolean | undefined): void {
  const s = readJson<Settings>(file);
  if (!s) return;
  const next: Settings = { ...s };
  if (s.hooks) next.hooks = removeHooks(s.hooks);
  const srv = s.mcpServers?.[MCP_SERVER_NAME];
  // Without ownership info (no manifest), only drop a server that runs our default command.
  if (s.mcpServers && srv !== undefined && (ownsMcpServer ?? isOurServer(srv))) {
    const { [MCP_SERVER_NAME]: _drop, ...rest } = s.mcpServers;
    next.mcpServers = rest;
  }
  writeIfChanged(file, next);
}

/**
 * Per file: if unchanged since install, restores the backup byte for byte; if the user edited it afterwards,
 * surgically removes only AgentCity entries. Without backup, removes AgentCity entries only.
 */
export function uninstallGemini(opts: Pick<InstallGeminiOptions, 'geminiDir' | 'backupDir'> = {}): UninstallResult {
  const { geminiDir, backupPath } = resolveDirs(opts);
  const manifestFile = path.join(backupPath, 'manifest.json');
  const restored: string[] = [];
  const removed: string[] = [];
  const messages: string[] = [];
  if (fs.existsSync(manifestFile)) {
    const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8')) as Manifest;
    const edited = restoreOrStrip(manifest, geminiDir, backupPath, (f) => stripSettings(f, manifest.ownsMcpServer), restored, removed);
    for (const f of edited) messages.push(`${f} was edited after install; removed AgentCity entries only`);
    if (!manifest.geminiDirExisted && fs.existsSync(geminiDir) && fs.readdirSync(geminiDir).length === 0) fs.rmdirSync(geminiDir);
    fs.rmSync(backupPath, { recursive: true, force: true });
    messages.push('Gemini CLI configuration restored from backup');
    return { ok: true, restored, removed, messages };
  }
  stripSettings(path.join(geminiDir, 'settings.json'), undefined);
  messages.push('No backup found; removed AgentCity entries only');
  return { ok: true, restored, removed, messages };
}
