import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { DEFAULT_PORT } from '@agent-city/spec';
import { detectLang, makeT } from './i18n.js';

export type Context = {
  /** User home (for ~/.claude, ~/.cursor). */
  userHome: string;
  /** AgentCity data dir (~/.agentcity or AGENTCITY_HOME). */
  home: string;
  claudeDir: string;
  claudeSettingsPath: string;
  cursorDir: string;
  codexDir: string;
  geminiDir: string;
  port: number;
  log: (s: string) => void;
  error: (s: string) => void;
  t: ReturnType<typeof makeT>;
  fetch: typeof fetch;
  /** Asks a yes/no question. Resolves false when stdin is not a terminal (use --yes in scripts). */
  confirm: (question: string) => Promise<boolean>;
};

async function ttyConfirm(question: string): Promise<boolean> {
  if (!process.stdin.isTTY) return false;
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = await new Promise<string>((resolve) => rl.question(`${question} `, resolve));
    return /^(y|yes|s|si|sí)$/i.test(answer.trim());
  } finally {
    rl.close();
  }
}

export function createContext(over: Partial<Context> = {}, env: NodeJS.ProcessEnv = process.env): Context {
  const userHome = over.userHome ?? os.homedir();
  const claudeDir = over.claudeDir ?? env.AGENTCITY_CLAUDE_DIR ?? path.join(userHome, '.claude');
  return {
    userHome,
    home: env.AGENTCITY_HOME ?? path.join(userHome, '.agentcity'),
    claudeDir,
    claudeSettingsPath: env.AGENTCITY_CLAUDE_SETTINGS ?? path.join(claudeDir, 'settings.json'),
    cursorDir: env.AGENTCITY_CURSOR_DIR ?? path.join(userHome, '.cursor'),
    codexDir: env.AGENTCITY_CODEX_DIR ?? env.CODEX_HOME ?? path.join(userHome, '.codex'),
    geminiDir: env.AGENTCITY_GEMINI_DIR ?? path.join(userHome, '.gemini'),
    port: Number(env.AGENTCITY_PORT) || DEFAULT_PORT,
    log: (s) => console.log(s),
    error: (s) => console.error(s),
    t: makeT(detectLang(env)),
    fetch: globalThis.fetch,
    confirm: ttyConfirm,
    ...over,
  };
}
