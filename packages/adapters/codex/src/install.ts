import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse as parseToml } from 'smol-toml';

/** Name of the AgentCity MCP server table in config.toml: [mcp_servers.agentcity]. */
export const MCP_SERVER_NAME = 'agentcity';
const HOOK_MARKER = 'agentcity-codex-hook';
const BLOCK_START = '# >>> agentcity (managed by `agentcity init`, removed by `agentcity uninstall`)';
const BLOCK_END = '# <<< agentcity';

/** Hooks installed, with Codex timeout in seconds (SessionEnd is capped at 3 s by Codex). */
export const HOOK_EVENTS: Record<string, number> = {
  SessionStart: 5,
  SessionEnd: 2,
  UserPromptSubmit: 5,
  PreToolUse: 330,
  PostToolUse: 5,
  SubagentStart: 5,
  SubagentStop: 5,
  Stop: 5,
};

export type InstallCodexOptions = {
  /** Defaults to $CODEX_HOME or ~/.codex */
  codexDir?: string;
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
  codexDir: string;
  backupPath: string;
  files: { path: string; changed: boolean }[];
  hooks: string[];
  mcpServer: string;
  messages: string[];
};
export type UninstallResult = { ok: boolean; restored: string[]; removed: string[]; messages: string[] };

type Manifest = { version: 1; createdAt: string; codexDirExisted: boolean; files: Record<string, ManifestFile> };
/** `sha256` is the hash of the content AgentCity wrote; a mismatch at uninstall means the user edited the file. */
type ManifestFile = { existed: boolean; sha256?: string };
type Handler = { type?: string; command?: string; timeout?: number; [k: string]: unknown };
type Group = { matcher?: string; hooks?: Handler[]; [k: string]: unknown };
type HooksFile = { hooks?: Record<string, Group[]>; [k: string]: unknown };

const FILES = ['hooks.json', 'config.toml'] as const;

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

function resolveDirs(opts: { codexDir?: string; backupDir?: string }): { codexDir: string; backupPath: string } {
  const codexDir = opts.codexDir ?? process.env.CODEX_HOME ?? path.join(os.homedir(), '.codex');
  const backupDir = opts.backupDir ?? path.join(agentcityHome(), 'backups');
  return { codexDir, backupPath: path.join(backupDir, 'codex') };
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

function readToml(file: string): { text: string; data: Record<string, unknown> } {
  const text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  try {
    return { text, data: parseToml(text) as Record<string, unknown> };
  } catch {
    throw new Error(`Invalid TOML in ${file}; not modifying it`);
  }
}

function writeIfChanged(file: string, next: string): boolean {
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

export function mergeHooks(current: HooksFile | undefined, hookCommand: string): HooksFile {
  const hooks: Record<string, Group[]> = {};
  for (const [k, v] of Object.entries(current?.hooks ?? {})) hooks[k] = stripOurs(v) as Group[];
  for (const [event, timeout] of Object.entries(HOOK_EVENTS)) {
    hooks[event] = [...(hooks[event] ?? []), { hooks: [{ type: 'command', command: `${hookCommand} ${event}`, timeout }] }];
  }
  return { ...(current ?? {}), hooks };
}

export function removeHooks(current: HooksFile): HooksFile {
  const hooks: Record<string, Group[]> = {};
  for (const [k, v] of Object.entries(current.hooks ?? {})) {
    const kept = stripOurs(v);
    if (!Array.isArray(kept) || kept.length) hooks[k] = kept as Group[];
  }
  return { ...current, hooks };
}

/** TOML block for the MCP server. JSON string escapes are valid TOML basic-string escapes. */
export function mcpBlock(command: string, args: string[]): string {
  return [
    BLOCK_START,
    `[mcp_servers.${MCP_SERVER_NAME}]`,
    `command = ${JSON.stringify(command)}`,
    `args = [${args.map((a) => JSON.stringify(a)).join(', ')}]`,
    BLOCK_END,
    '',
  ].join('\n');
}

/** Removes the managed block (and only it) from config.toml text. */
export function removeMcpBlock(text: string): string {
  const re = new RegExp(`(?:\\r?\\n)?${escapeRe(BLOCK_START)}[\\s\\S]*?${escapeRe(BLOCK_END)}(?:\\r?\\n)?`, 'g');
  return text.replace(re, '');
}
const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const hasServer = (data: Record<string, unknown>): boolean => {
  const s = data.mcp_servers;
  return !!s && typeof s === 'object' && MCP_SERVER_NAME in (s as Record<string, unknown>);
};

/** Detects Codex, backs up its config, adds AgentCity hooks (hooks.json) and MCP server (config.toml), then verifies. Idempotent. */
export function installCodex(opts: InstallCodexOptions = {}): InstallResult {
  const { codexDir, backupPath } = resolveDirs(opts);
  const messages: string[] = [];
  const codexDirExisted = fs.existsSync(codexDir);
  if (!codexDirExisted) messages.push(`Codex directory not found, creating ${codexDir}`);

  const hooksFile = path.join(codexDir, 'hooks.json');
  const tomlFile = path.join(codexDir, 'config.toml');
  // Parse before touching anything: invalid user config aborts the install.
  const hooks = readJson<HooksFile>(hooksFile);
  const toml = readToml(tomlFile);

  const manifestFile = path.join(backupPath, 'manifest.json');
  if (!fs.existsSync(manifestFile)) {
    fs.mkdirSync(backupPath, { recursive: true });
    const manifest: Manifest = { version: 1, createdAt: new Date().toISOString(), codexDirExisted, files: {} };
    for (const f of FILES) {
      const src = path.join(codexDir, f);
      const existed = fs.existsSync(src);
      manifest.files[f] = { existed };
      if (existed) fs.copyFileSync(src, path.join(backupPath, f));
    }
    fs.writeFileSync(manifestFile, JSON.stringify(manifest, null, 2));
    messages.push(`Backup written to ${backupPath}`);
  } else {
    messages.push(`Existing backup kept at ${backupPath}`);
  }

  fs.mkdirSync(codexDir, { recursive: true });
  const hooksChanged = writeIfChanged(hooksFile, JSON.stringify(mergeHooks(hooks, opts.hookCommand ?? defaultHookCommand()), null, 2) + '\n');

  // config.toml: never re-serialize the user's file; only append/replace our own delimited block.
  const base = removeMcpBlock(toml.text);
  let nextToml = toml.text;
  if (!hasServer(parseToml(base) as Record<string, unknown>)) {
    const sep = base.length === 0 || base.endsWith('\n') ? (base.length ? '\n' : '') : '\n\n';
    nextToml = base + sep + mcpBlock(opts.mcpCommand ?? 'agentcity-mcp', opts.mcpArgs ?? []);
  } else if (!toml.text.includes(BLOCK_START)) {
    messages.push(`config.toml already defines [mcp_servers.${MCP_SERVER_NAME}]; left untouched`);
  }
  try {
    parseToml(nextToml);
  } catch {
    throw new Error(`Could not add [mcp_servers.${MCP_SERVER_NAME}] to ${tomlFile} without breaking it (e.g. inline mcp_servers table)`);
  }
  const tomlChanged = writeIfChanged(tomlFile, nextToml);
  recordWritten(manifestFile, codexDir);

  // Verify
  const vh = readJson<HooksFile>(hooksFile);
  const installed = Object.keys(HOOK_EVENTS).filter((e) => vh?.hooks?.[e]?.some((g) => g.hooks?.some(isOurs)));
  const ok = installed.length === Object.keys(HOOK_EVENTS).length && hasServer(readToml(tomlFile).data);
  messages.push(ok
    ? `Codex configured: ${installed.length} hooks + MCP server "${MCP_SERVER_NAME}". Review and trust the hooks once with /hooks in Codex.`
    : 'Verification failed');
  return {
    ok,
    codexDir,
    backupPath,
    files: [{ path: hooksFile, changed: hooksChanged }, { path: tomlFile, changed: tomlChanged }],
    hooks: installed,
    mcpServer: MCP_SERVER_NAME,
    messages,
  };
}

/** True if AgentCity hooks and MCP server are present. */
export function verifyCodex(opts: Pick<InstallCodexOptions, 'codexDir'> = {}): boolean {
  const { codexDir } = resolveDirs(opts);
  try {
    const vh = readJson<HooksFile>(path.join(codexDir, 'hooks.json'));
    const all = Object.keys(HOOK_EVENTS).every((e) => vh?.hooks?.[e]?.some((g) => g.hooks?.some(isOurs)));
    return all && hasServer(readToml(path.join(codexDir, 'config.toml')).data);
  } catch {
    return false;
  }
}

/** Removes only AgentCity entries from one Codex config file. */
function stripFile(file: string, name: string): void {
  if (name === 'hooks.json') {
    const hooks = readJson<HooksFile>(file);
    if (hooks) writeIfChanged(file, JSON.stringify(removeHooks(hooks), null, 2) + '\n');
  } else if (fs.existsSync(file)) {
    writeIfChanged(file, removeMcpBlock(fs.readFileSync(file, 'utf8')));
  }
}

/**
 * Per file: if unchanged since install, restores the backup byte for byte; if the user edited it afterwards,
 * surgically removes only AgentCity entries. Without backup, removes AgentCity entries only.
 */
export function uninstallCodex(opts: Pick<InstallCodexOptions, 'codexDir' | 'backupDir'> = {}): UninstallResult {
  const { codexDir, backupPath } = resolveDirs(opts);
  const manifestFile = path.join(backupPath, 'manifest.json');
  const restored: string[] = [];
  const removed: string[] = [];
  const messages: string[] = [];
  if (fs.existsSync(manifestFile)) {
    const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8')) as Manifest;
    const edited = restoreOrStrip(manifest, codexDir, backupPath, stripFile, restored, removed);
    for (const f of edited) messages.push(`${f} was edited after install; removed AgentCity entries only`);
    if (!manifest.codexDirExisted && fs.existsSync(codexDir) && fs.readdirSync(codexDir).length === 0) fs.rmdirSync(codexDir);
    fs.rmSync(backupPath, { recursive: true, force: true });
    messages.push('Codex configuration restored from backup');
    return { ok: true, restored, removed, messages };
  }
  for (const f of FILES) stripFile(path.join(codexDir, f), f);
  messages.push('No backup found; removed AgentCity entries only');
  return { ok: true, restored, removed, messages };
}
