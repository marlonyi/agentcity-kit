import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { budgetDenial, parseTokens, readBudget, writeBudget } from '../src/budget.js';

describe('token budget', () => {
  it('parses amounts people type', () => {
    expect([parseTokens('500k'), parseTokens('1.5M'), parseTokens('1,5m'), parseTokens('200000')]).toEqual([500_000, 1_500_000, 1_500_000, 200_000]);
    expect([parseTokens('abc'), parseTokens('-5k'), parseTokens('10'), parseTokens('')]).toEqual([undefined, undefined, undefined, undefined]);
  });
  it('stores, reads and removes the budget; a bad file means no budget', () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'ac-budget-'));
    expect(readBudget(home)).toBeUndefined();
    writeBudget(home, 500_000);
    expect(readBudget(home)).toBe(500_000);
    writeBudget(home, undefined);
    expect(readBudget(home)).toBeUndefined();
    fs.writeFileSync(path.join(home, 'budget.json'), '{"sessionTokens":"lots"}');
    expect(readBudget(home)).toBeUndefined();
  });
  it('tells the agent to stop and how the user continues', () => {
    expect(budgetDenial(510_000, 500_000)).toMatch(/510,000 of 500,000.*agentcity budget/);
  });
});

describe('budget meter', () => {
  it('new sessions count everything; sessions open before the budget count from when it was set', async () => {
    const { createBudgetMeter } = await import('../src/budget.js');
    const m = createBudgetMeter();
    const b = { sessionTokens: 50_000, setAt: '2026-12-05T10:00:00Z' };
    expect(m.used('new', '2026-12-05T10:05:00Z', 40_000, b)).toBe(40_000);
    expect(m.used('old', '2026-12-05T09:00:00Z', 1_000_000, b)).toBe(0);
    expect(m.used('old', '2026-12-05T09:00:00Z', 1_030_000, b)).toBe(30_000);
    // a new budget restarts the count
    expect(m.used('old', '2026-12-05T09:00:00Z', 1_030_000, { ...b, setAt: '2026-12-05T11:00:00Z' })).toBe(0);
  });
});
