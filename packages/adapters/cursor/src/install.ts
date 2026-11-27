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

type Manifest = { version: 1; createdAt: string; cursorDirExisted: boolean; files: Record<string, { existed: boolean }> };
type HookDef = { command: string; timeout?: number; [k: string]: unknown };
type HooksFile = { version?: number; hooks?: Record<string, HookDef[]>; [k: string]: unknown };
type McpFile = { mcpServers?: Record<string, unknown>; [k: string]: unknown };

const FILES = ['hooks.json', 'mcp.json'] as const;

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
  const server = { type: 'stdio', command: opts.mcpCommand ?? 'agentcity-mcp', args: opts.mcpArgs ?? [] };
  const mcpChanged = writeIfChanged(mcpFile, { ...(mcp ?? {}), mcpServers: { ...(mcp?.mcpServers ?? {}), [MCP_SERVER_NAME]: server } });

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

/** Restores the backup byte for byte. Without backup, surgically removes only AgentCity entries. */
export function uninstallCursor(opts: Pick<InstallCursorOptions, 'cursorDir' | 'backupDir'> = {}): UninstallResult {
  const { cursorDir, backupPath } = resolveDirs(opts);
  const manifestFile = path.join(backupPath, 'manifest.json');
  const restored: string[] = [];
  const removed: string[] = [];
  const messages: string[] = [];
  if (fs.existsSync(manifestFile)) {
    const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8')) as Manifest;
    for (const f of FILES) {
      const dst = path.join(cursorDir, f);
      if (manifest.files[f]?.existed) {
        fs.mkdirSync(cursorDir, { recursive: true });
        fs.copyFileSync(path.join(backupPath, f), dst);
        restored.push(dst);
      } else if (fs.existsSync(dst)) {
        fs.rmSync(dst);
        removed.push(dst);
      }
    }
    if (!manifest.cursorDirExisted && fs.existsSync(cursorDir) && fs.readdirSync(cursorDir).length === 0) fs.rmdirSync(cursorDir);
    fs.rmSync(backupPath, { recursive: true, force: true });
    messages.push('Cursor configuration restored from backup');
    return { ok: true, restored, removed, messages };
  }
  const hooksFile = path.join(cursorDir, 'hooks.json');
  const mcpFile = path.join(cursorDir, 'mcp.json');
  const hooks = readJson<HooksFile>(hooksFile);
  if (hooks) writeIfChanged(hooksFile, removeHooks(hooks));
  const mcp = readJson<McpFile>(mcpFile);
  if (mcp?.mcpServers?.[MCP_SERVER_NAME]) {
    const { [MCP_SERVER_NAME]: _drop, ...rest } = mcp.mcpServers;
    writeIfChanged(mcpFile, { ...mcp, mcpServers: rest });
  }
  messages.push('No backup found; removed AgentCity entries only');
  return { ok: true, restored, removed, messages };
}
