import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** Name under which the AgentCity MCP server is registered in ~/.cursor/mcp.json. */
export const MCP_SERVER_NAME = 'agentcity';
const HOOK_MARKER = 'agentcity-cursor-hook';

/** Hooks installed, with Cursor timeout in seconds (permission hooks may wait for a human decision). */
export const HOOK_EVENTS: Record<string, number> = {
  sessionStart: 5,
  sessionEnd: 5,
  beforeSubmitPrompt: 5,
  beforeShellExecution: 330,
  afterShellExecution: 5,
  beforeMCPExecution: 330,
  afterMCPExecution: 5,
  beforeReadFile: 330,
  afterFileEdit: 5,
  subagentStart: 330,
  subagentStop: 5,
  stop: 5,
};

export type InstallCursorOptions = {
  /** Defaults to ~/.cursor */
  cursorDir?: string;
  /** Defaults to $AGENTCITY_HOME/backups or ~/.agentcity/backups */
  backupDir?: string;
  /** Command prefix for hooks; the event name is appended. Defaults to `node "<this package>/dist/agentcity-cursor-hook.js"`. */
  hookCommand?: string;
  /** MCP server command. Defaults to `agentcity-mcp`. */
  mcpCommand?: string;
  mcpArgs?: string[];
};

export type InstallResult = {
  ok: boolean;
  cursorDir: string;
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
  cursorDirExisted: boolean;
  /** false when the user already had a foreign `mcpServers.agentcity`; uninstall must leave it alone. */
  ownsMcpServer?: boolean;
  files: Record<string, ManifestFile>;
};
/** `sha256` is the hash of the content AgentCity wrote; a mismatch at uninstall means the user edited the file. */
type ManifestFile = { existed: boolean; sha256?: string };
type HookDef = { command: string; timeout?: number; [k: string]: unknown };
type HooksFile = { version?: number; hooks?: Record<string, HookDef[]>; [k: string]: unknown };
type McpFile = { mcpServers?: Record<string, unknown>; [k: string]: unknown };

const FILES = ['hooks.json', 'mcp.json'] as const;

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

function resolveDirs(opts: { cursorDir?: string; backupDir?: string }): { cursorDir: string; backupPath: string } {
  const cursorDir = opts.cursorDir ?? path.join(os.homedir(), '.cursor');
  const backupDir = opts.backupDir ?? path.join(agentcityHome(), 'backups');
  return { cursorDir, backupPath: path.join(backupDir, 'cursor') };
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

const DEFAULT_MCP_COMMAND = 'agentcity-mcp';
const isOurServer = (s: unknown, command = DEFAULT_MCP_COMMAND): boolean =>
  !!s && typeof s === 'object' && (s as { command?: unknown }).command === command;

const isOurs = (h: unknown): boolean =>
  !!h && typeof h === 'object' && typeof (h as HookDef).command === 'string' && (h as HookDef).command.includes(HOOK_MARKER);

export function mergeHooks(current: HooksFile | undefined, hookCommand: string): HooksFile {
  const out: HooksFile = { ...(current ?? {}), version: current?.version ?? 1 };
  const hooks: Record<string, HookDef[]> = {};
  for (const [k, v] of Object.entries(current?.hooks ?? {})) hooks[k] = Array.isArray(v) ? v.filter((h) => !isOurs(h)) : v;
  for (const [event, timeout] of Object.entries(HOOK_EVENTS)) {
    hooks[event] = [...(hooks[event] ?? []), { command: `${hookCommand} ${event}`, timeout }];
  }
  out.hooks = hooks;
  return out;
}

export function removeHooks(current: HooksFile): HooksFile {
  const hooks: Record<string, HookDef[]> = {};
  for (const [k, v] of Object.entries(current.hooks ?? {})) {
    const kept = Array.isArray(v) ? v.filter((h) => !isOurs(h)) : v;
    if (!Array.isArray(kept) || kept.length) hooks[k] = kept;
  }
  return { ...current, hooks };
}

/** Detects Cursor, backs up its config, merges AgentCity hooks and MCP server, then verifies. Idempotent. */
export function installCursor(opts: InstallCursorOptions = {}): InstallResult {
  const { cursorDir, backupPath } = resolveDirs(opts);
  const messages: string[] = [];
  const cursorDirExisted = fs.existsSync(cursorDir);
  if (!cursorDirExisted) messages.push(`Cursor directory not found, creating ${cursorDir}`);

  const hooksFile = path.join(cursorDir, 'hooks.json');
  const mcpFile = path.join(cursorDir, 'mcp.json');
  // Parse before touching anything: invalid user config aborts the install.
  const hooks = readJson<HooksFile>(hooksFile);
  const mcp = readJson<McpFile>(mcpFile);

  const manifestFile = path.join(backupPath, 'manifest.json');
  if (!fs.existsSync(manifestFile)) {
    fs.mkdirSync(backupPath, { recursive: true });
    const manifest: Manifest = { version: 1, createdAt: new Date().toISOString(), cursorDirExisted, files: {} };
    for (const f of FILES) {
      const src = path.join(cursorDir, f);
      const existed = fs.existsSync(src);
      manifest.files[f] = { existed };
      if (existed) fs.copyFileSync(src, path.join(backupPath, f));
    }
    fs.writeFileSync(manifestFile, JSON.stringify(manifest, null, 2));
    messages.push(`Backup written to ${backupPath}`);
  } else {
    messages.push(`Existing backup kept at ${backupPath}`);
  }

  fs.mkdirSync(cursorDir, { recursive: true });
  const hookCommand = opts.hookCommand ?? defaultHookCommand();
  const hooksChanged = writeIfChanged(hooksFile, mergeHooks(hooks, hookCommand));
  const server = { type: 'stdio', command: opts.mcpCommand ?? DEFAULT_MCP_COMMAND, args: opts.mcpArgs ?? [] };
  const existing = mcp?.mcpServers?.[MCP_SERVER_NAME];
  const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8')) as Manifest;
  // A server named "agentcity" that we did not install belongs to the user: never overwrite it.
  const foreign = manifest.ownsMcpServer === false || (existing !== undefined && !isOurServer(existing, server.command));
  if (foreign) messages.push(`mcp.json already defines mcpServers.${MCP_SERVER_NAME}; left untouched`);
  const mcpChanged = foreign
    ? false
    : writeIfChanged(mcpFile, { ...(mcp ?? {}), mcpServers: { ...(mcp?.mcpServers ?? {}), [MCP_SERVER_NAME]: server } });
  fs.writeFileSync(manifestFile, JSON.stringify({ ...manifest, ownsMcpServer: !foreign }, null, 2));
  recordWritten(manifestFile, cursorDir);

  // Verify
  const vh = readJson<HooksFile>(hooksFile);
  const vm = readJson<McpFile>(mcpFile);
  const installed = Object.keys(HOOK_EVENTS).filter((e) => vh?.hooks?.[e]?.some(isOurs));
  const ok = installed.length === Object.keys(HOOK_EVENTS).length && !!vm?.mcpServers?.[MCP_SERVER_NAME];
  messages.push(ok ? `Cursor configured: ${installed.length} hooks + MCP server "${MCP_SERVER_NAME}"` : 'Verification failed');
  return {
    ok,
    cursorDir,
    backupPath,
    files: [{ path: hooksFile, changed: hooksChanged }, { path: mcpFile, changed: mcpChanged }],
    hooks: installed,
    mcpServer: MCP_SERVER_NAME,
    messages,
  };
}

/** Removes only AgentCity entries from one Cursor config file. */
function stripFile(file: string, name: string, ownsMcpServer?: boolean): void {
  if (name === 'hooks.json') {
    const hooks = readJson<HooksFile>(file);
    if (hooks) writeIfChanged(file, removeHooks(hooks));
    return;
  }
  const mcp = readJson<McpFile>(file);
  const srv = mcp?.mcpServers?.[MCP_SERVER_NAME];
  // Without ownership info (no manifest), only drop a server that runs our default command.
  if (mcp?.mcpServers && srv !== undefined && (ownsMcpServer ?? isOurServer(srv))) {
    const { [MCP_SERVER_NAME]: _drop, ...rest } = mcp.mcpServers;
    writeIfChanged(file, { ...mcp, mcpServers: rest });
  }
}

/**
 * Per file: if unchanged since install, restores the backup byte for byte; if the user edited it afterwards,
 * surgically removes only AgentCity entries. Without backup, removes AgentCity entries only.
 */
export function uninstallCursor(opts: Pick<InstallCursorOptions, 'cursorDir' | 'backupDir'> = {}): UninstallResult {
  const { cursorDir, backupPath } = resolveDirs(opts);
  const manifestFile = path.join(backupPath, 'manifest.json');
  const restored: string[] = [];
  const removed: string[] = [];
  const messages: string[] = [];
  if (fs.existsSync(manifestFile)) {
    const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8')) as Manifest;
    const edited = restoreOrStrip(manifest, cursorDir, backupPath, (f, n) => stripFile(f, n, manifest.ownsMcpServer), restored, removed);
    for (const f of edited) messages.push(`${f} was edited after install; removed AgentCity entries only`);
    if (!manifest.cursorDirExisted && fs.existsSync(cursorDir) && fs.readdirSync(cursorDir).length === 0) fs.rmdirSync(cursorDir);
    fs.rmSync(backupPath, { recursive: true, force: true });
    messages.push('Cursor configuration restored from backup');
    return { ok: true, restored, removed, messages };
  }
  for (const f of FILES) stripFile(path.join(cursorDir, f), f);
  messages.push('No backup found; removed AgentCity entries only');
  return { ok: true, restored, removed, messages };
}
