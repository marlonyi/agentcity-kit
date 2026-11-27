import fs from 'node:fs';
import path from 'node:path';
import { installHooks, uninstallHooks, verifyHooks } from '@agentcity/adapter-claude-code';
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
  install: async (ctx) => { installHooks(ctx.claudeSettingsPath); return true; },
  verify: async (ctx) => verifyHooks(ctx.claudeSettingsPath),
  uninstall: async (ctx) => uninstallHooks(ctx.claudeSettingsPath),
});

type CursorAdapter = {
  installCursor?: (opts: { cursorDir: string; home: string }) => unknown;
  uninstallCursor?: (opts: { cursorDir: string; home: string }) => unknown;
  verifyCursor?: (opts: { cursorDir: string; home: string }) => unknown;
};

async function loadCursor(): Promise<CursorAdapter | undefined> {
  const spec = '@agentcity/adapter-cursor';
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
    await m.installCursor({ cursorDir: ctx.cursorDir, home: ctx.home });
    return true;
  },
  verify: async (ctx) => {
    const m = await loadCursor();
    if (!m?.verifyCursor) return true;
    return Boolean(await m.verifyCursor({ cursorDir: ctx.cursorDir, home: ctx.home }));
  },
  uninstall: async (ctx) => {
    const m = await loadCursor();
    await m?.uninstallCursor?.({ cursorDir: ctx.cursorDir, home: ctx.home });
  },
});
