import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { installHooks, uninstallHooks, verifyHooks } from '@agent-city/adapter-claude-code';
import { registerClaudeMcp, unregisterClaudeMcp } from './claude-mcp.js';
import type { Context } from './context.js';

/** Hook point for adapters: each integration declares the foreign config files it touches. */
export type Integration = {
  id: string;
  name: string;
  detect(ctx: Context): boolean;
  configFiles(ctx: Context): string[];
  install(ctx: Context): Promise<boolean>;
  verify(ctx: Context): Promise<boolean>;
  uninstall?(ctx: Context): Promise<void>;
};

const registry = new Map<string, Integration>();

export function registerIntegration(i: Integration): void {
  registry.set(i.id, i);
}
export function integrations(): Integration[] {
  return [...registry.values()];
}

registerIntegration({
  id: 'claude-code',
  name: 'Claude Code',
  detect: (ctx) => fs.existsSync(ctx.claudeDir),
  configFiles: (ctx) => [ctx.claudeSettingsPath],
  install: async (ctx) => {
    installHooks(ctx.claudeSettingsPath);
    // memory tools (consultar_memoria, recordar...): registered with Claude Code's own CLI, user scope. Only for the
    // real ~/.claude (tests and custom dirs never touch the user's Claude Code).
    if (path.resolve(ctx.claudeDir) !== path.join(os.homedir(), '.claude')) return true;
    ctx.log(ctx.t(registerClaudeMcp() ? 'claudeMcpOn' : 'claudeMcpManual', 'claude mcp add --scope user agentcity -- node <ruta>/mcp-server/dist/bin.js'));
    return true;
  },
  verify: async (ctx) => verifyHooks(ctx.claudeSettingsPath),
  uninstall: async (ctx) => {
    uninstallHooks(ctx.claudeSettingsPath);
    if (path.resolve(ctx.claudeDir) === path.join(os.homedir(), '.claude')) unregisterClaudeMcp();
  },
});

type CursorAdapter = {
  installCursor?: (opts: { cursorDir: string; home: string; backupDir?: string }) => unknown;
  uninstallCursor?: (opts: { cursorDir: string; home: string; backupDir?: string }) => unknown;
  verifyCursor?: (opts: { cursorDir: string; home: string }) => unknown;
};

async function loadCursor(): Promise<CursorAdapter | undefined> {
  const spec = '@agent-city/adapter-cursor';
  try {
    return (await import(spec)) as CursorAdapter;
  } catch {
    return undefined;
  }
}

registerIntegration({
  id: 'cursor',
  name: 'Cursor',
  detect: (ctx) => fs.existsSync(ctx.cursorDir),
  configFiles: (ctx) => [path.join(ctx.cursorDir, 'hooks.json'), path.join(ctx.cursorDir, 'mcp.json')],
  install: async (ctx) => {
    const m = await loadCursor();
    if (!m?.installCursor) return false;
    await m.installCursor({ cursorDir: ctx.cursorDir, home: ctx.home, backupDir: adapterBackups(ctx) });
    return true;
  },
  verify: async (ctx) => {
    const m = await loadCursor();
    if (!m?.verifyCursor) return true;
    return Boolean(await m.verifyCursor({ cursorDir: ctx.cursorDir, home: ctx.home }));
  },
  uninstall: async (ctx) => {
    const m = await loadCursor();
    await m?.uninstallCursor?.({ cursorDir: ctx.cursorDir, home: ctx.home, backupDir: adapterBackups(ctx) });
  },
});

type CodexAdapter = {
  installCodex?: (opts: { codexDir: string; backupDir: string }) => unknown;
  uninstallCodex?: (opts: { codexDir: string; backupDir: string }) => unknown;
  verifyCodex?: (opts: { codexDir: string }) => unknown;
};

async function loadCodex(): Promise<CodexAdapter | undefined> {
  const spec = '@agent-city/adapter-codex';
  try {
    return (await import(spec)) as CodexAdapter;
  } catch {
    return undefined;
  }
}

/**
 * Adapters keep their own backup (used by their standalone uninstall) under backups/adapters/<tool>.
 * It has no top-level manifest.json, so the CLI never mistakes it for one of its own backups.
 */
export const adapterBackups = (ctx: Context): string => path.join(ctx.home, 'backups', 'adapters');

registerIntegration({
  id: 'codex',
  name: 'Codex CLI',
  detect: (ctx) => fs.existsSync(ctx.codexDir),
  configFiles: (ctx) => [path.join(ctx.codexDir, 'hooks.json'), path.join(ctx.codexDir, 'config.toml')],
  install: async (ctx) => {
    const m = await loadCodex();
    if (!m?.installCodex) return false;
    await m.installCodex({ codexDir: ctx.codexDir, backupDir: adapterBackups(ctx) });
    return true;
  },
  verify: async (ctx) => {
    const m = await loadCodex();
    if (!m?.verifyCodex) return true;
    return Boolean(await m.verifyCodex({ codexDir: ctx.codexDir }));
  },
  uninstall: async (ctx) => {
    const m = await loadCodex();
    await m?.uninstallCodex?.({ codexDir: ctx.codexDir, backupDir: adapterBackups(ctx) });
  },
});

type GeminiAdapter = {
  installGemini?: (opts: { geminiDir: string; backupDir: string }) => unknown;
  uninstallGemini?: (opts: { geminiDir: string; backupDir: string }) => unknown;
  verifyGemini?: (opts: { geminiDir: string }) => unknown;
};

async function loadGemini(): Promise<GeminiAdapter | undefined> {
  const spec = '@agent-city/adapter-gemini';
  try {
    return (await import(spec)) as GeminiAdapter;
  } catch {
    return undefined;
  }
}

registerIntegration({
  id: 'gemini',
  name: 'Gemini CLI',
  detect: (ctx) => fs.existsSync(ctx.geminiDir),
  configFiles: (ctx) => [path.join(ctx.geminiDir, 'settings.json')],
  install: async (ctx) => {
    const m = await loadGemini();
    if (!m?.installGemini) return false;
    await m.installGemini({ geminiDir: ctx.geminiDir, backupDir: adapterBackups(ctx) });
    return true;
  },
  verify: async (ctx) => {
    const m = await loadGemini();
    if (!m?.verifyGemini) return true;
    return Boolean(await m.verifyGemini({ geminiDir: ctx.geminiDir }));
  },
  uninstall: async (ctx) => {
    const m = await loadGemini();
    await m?.uninstallGemini?.({ geminiDir: ctx.geminiDir, backupDir: adapterBackups(ctx) });
  },
});

function resolveMcpBin(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(here, '..', '..', 'mcp-server', 'dist', 'bin.js');
}

function resolveAntigravityHookBin(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(here, 'antigravity-hook.js');
}

const antigravityMcpPath = (ctx: Context): string => path.join(ctx.geminiDir, 'config', 'mcp_config.json');
const antigravityHooksPath = (ctx: Context): string => path.join(ctx.geminiDir, 'config', 'hooks.json');

registerIntegration({
  id: 'antigravity',
  name: 'Antigravity',
  detect: (ctx) =>
    fs.existsSync(path.join(ctx.geminiDir, 'antigravity')) || fs.existsSync(path.join(ctx.geminiDir, 'config')),
  configFiles: (ctx) => [antigravityMcpPath(ctx), antigravityHooksPath(ctx)],
  install: async (ctx) => {
    // 1. Register MCP server (shared memory, plans, approvals)
    const mcpFile = antigravityMcpPath(ctx);
    fs.mkdirSync(path.dirname(mcpFile), { recursive: true });
    let cfg: Record<string, unknown> = {};
    try {
      if (fs.existsSync(mcpFile)) cfg = JSON.parse(fs.readFileSync(mcpFile, 'utf8')) as Record<string, unknown>;
    } catch {
      cfg = {};
    }
    const prev =
      cfg.mcpServers && typeof cfg.mcpServers === 'object' && !Array.isArray(cfg.mcpServers)
        ? (cfg.mcpServers as Record<string, unknown>)
        : {};
    const next = {
      ...cfg,
      mcpServers: {
        ...prev,
        agentcity: {
          command: 'node',
          args: [resolveMcpBin()],
          env: {
            AGENTCITY_SOURCE: 'antigravity',
            AGENTCITY_MODEL: 'gemini-4-neon',
          },
        },
      },
    };
    fs.writeFileSync(mcpFile, JSON.stringify(next, null, 2) + '\n');

    // 2. Register automatic lifecycle hooks (SessionStart, PreToolUse, PostToolUse, Stop)
    const hooksFile = antigravityHooksPath(ctx);
    let hooksCfg: Record<string, unknown> = {};
    try {
      if (fs.existsSync(hooksFile)) hooksCfg = JSON.parse(fs.readFileSync(hooksFile, 'utf8')) as Record<string, unknown>;
    } catch {
      hooksCfg = {};
    }
    const hookCmd = `node "${resolveAntigravityHookBin()}"`;
    const nextHooks = {
      ...hooksCfg,
      agentcity: {
        SessionStart: [{ type: 'command', command: hookCmd, timeout: 5 }],
        PreToolUse: [{ matcher: '*', hooks: [{ type: 'command', command: hookCmd, timeout: 330 }] }],
        PostToolUse: [{ matcher: '*', hooks: [{ type: 'command', command: hookCmd, timeout: 5 }] }],
        Stop: [{ type: 'command', command: hookCmd, timeout: 5 }],
      },
    };
    fs.writeFileSync(hooksFile, JSON.stringify(nextHooks, null, 2) + '\n');
    return true;
  },
  verify: async (ctx) => {
    const mcpFile = antigravityMcpPath(ctx);
    const hooksFile = antigravityHooksPath(ctx);
    if (!fs.existsSync(mcpFile) || !fs.existsSync(hooksFile)) return false;
    try {
      const cfg = JSON.parse(fs.readFileSync(mcpFile, 'utf8')) as { mcpServers?: Record<string, unknown> };
      const hooks = JSON.parse(fs.readFileSync(hooksFile, 'utf8')) as Record<string, unknown>;
      return Boolean(cfg.mcpServers?.agentcity && hooks.agentcity);
    } catch {
      return false;
    }
  },
  uninstall: async (ctx) => {
    const mcpFile = antigravityMcpPath(ctx);
    if (fs.existsSync(mcpFile)) {
      try {
        const cfg = JSON.parse(fs.readFileSync(mcpFile, 'utf8')) as { mcpServers?: Record<string, unknown> };
        if (cfg.mcpServers && 'agentcity' in cfg.mcpServers) {
          delete cfg.mcpServers.agentcity;
          fs.writeFileSync(mcpFile, JSON.stringify(cfg, null, 2) + '\n');
        }
      } catch {
        /* ignore malformed file */
      }
    }
    const hooksFile = antigravityHooksPath(ctx);
    if (fs.existsSync(hooksFile)) {
      try {
        const hooks = JSON.parse(fs.readFileSync(hooksFile, 'utf8')) as Record<string, unknown>;
        if ('agentcity' in hooks) {
          delete hooks.agentcity;
          fs.writeFileSync(hooksFile, JSON.stringify(hooks, null, 2) + '\n');
        }
      } catch {
        /* ignore malformed file */
      }
    }
  },
});
