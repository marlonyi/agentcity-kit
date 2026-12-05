import fs from 'node:fs';
import path from 'node:path';

/**
 * Token budget per session (token focus). Stored in ~/.agentcity/budget.json as { sessionTokens }.
 * When a session reaches it, PreToolUse denies further tool calls with a reason that asks the agent to summarise
 * and stop; `agentcity budget <n>` raises it, `agentcity budget off` removes it.
 */
export const BUDGET_FILE = 'budget.json';
export const BUDGET_WARN = 0.8;

export function readBudget(home: string): number | undefined {
  try {
    const v = (JSON.parse(fs.readFileSync(path.join(home, BUDGET_FILE), 'utf8')) as { sessionTokens?: unknown }).sessionTokens;
    return typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v) : undefined;
  } catch { return undefined; }
}

export function writeBudget(home: string, sessionTokens: number | undefined): void {
  const file = path.join(home, BUDGET_FILE);
  if (sessionTokens === undefined) { fs.rmSync(file, { force: true }); return; }
  fs.mkdirSync(home, { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ sessionTokens: Math.round(sessionTokens) }, null, 2) + '\n');
}

/** "500k" -> 500000, "1.5M" -> 1500000, "20000" -> 20000; undefined when not a positive amount. */
export function parseTokens(s: string): number | undefined {
  const m = /^\s*(\d+(?:[.,]\d+)?)\s*([kKmM]?)\s*$/.exec(s);
  if (!m) return undefined;
  const n = Number(m[1]!.replace(',', '.')) * (m[2]!.toLowerCase() === 'k' ? 1e3 : m[2]!.toLowerCase() === 'm' ? 1e6 : 1);
  return n >= 1000 ? Math.round(n) : undefined;
}

export function budgetDenial(used: number, budget: number): string {
  return `AgentCity budget: this session used ${used.toLocaleString('en')} of ${budget.toLocaleString('en')} tokens. ` +
    'Stop here: tell the user what is done and what remains. To continue they can raise it with "agentcity budget <tokens>".';
}
