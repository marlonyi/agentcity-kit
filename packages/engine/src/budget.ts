import fs from 'node:fs';
import path from 'node:path';

/**
 * Token budget per session (token focus). Stored in ~/.agentcity/budget.json as { sessionTokens }.
 * When a session reaches it, PreToolUse denies further tool calls with a reason that asks the agent to summarise
 * and stop; `agentcity budget <n>` raises it, `agentcity budget off` removes it.
 */
export const BUDGET_FILE = 'budget.json';
export const BUDGET_WARN = 0.8;

export type Budget = { sessionTokens: number; /** ISO time it was set; sessions open before it count from then. */ setAt: string };

export function readBudgetConfig(home: string): Budget | undefined {
  try {
    const o = JSON.parse(fs.readFileSync(path.join(home, BUDGET_FILE), 'utf8')) as { sessionTokens?: unknown; setAt?: unknown };
    const v = o.sessionTokens;
    if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0) return undefined;
    return { sessionTokens: Math.round(v), setAt: typeof o.setAt === 'string' ? o.setAt : '1970-01-01T00:00:00.000Z' };
  } catch { return undefined; }
}

export function readBudget(home: string): number | undefined {
  return readBudgetConfig(home)?.sessionTokens;
}

/**
 * Tokens a session has spent against the budget. Sessions that started before the budget was set count only what
 * they spend after it (baseline = their total the first time the engine sees them under this budget).
 */
export function createBudgetMeter() {
  const baselines = new Map<string, { setAt: string; total: number }>();
  return {
    used(sessionId: string, startedAt: string, total: number, b: Budget): number {
      if (startedAt >= b.setAt) return total;
      let base = baselines.get(sessionId);
      if (!base || base.setAt !== b.setAt) {
        base = { setAt: b.setAt, total };
        baselines.set(sessionId, base);
      }
      return Math.max(0, total - base.total);
    },
  };
}

export function writeBudget(home: string, sessionTokens: number | undefined): void {
  const file = path.join(home, BUDGET_FILE);
  if (sessionTokens === undefined) { fs.rmSync(file, { force: true }); return; }
  fs.mkdirSync(home, { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ sessionTokens: Math.round(sessionTokens), setAt: new Date().toISOString() }, null, 2) + '\n');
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
