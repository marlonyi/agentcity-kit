import type { Context } from './context.js';

/** `agentcity budget [<tokens>|off|status]`: token budget per session (e.g. 500k, 1.5M). */
export async function budgetCmd(ctx: Context, args: string[]): Promise<number> {
  const { readBudget, writeBudget, parseTokens } = await import('@agentcity/engine');
  const [sub = 'status'] = args;
  if (sub === 'off') { writeBudget(ctx.home, undefined); ctx.log(ctx.t('budgetOff')); return 0; }
  if (sub === 'status') {
    const b = readBudget(ctx.home);
    ctx.log(b ? ctx.t('budgetStatus', b.toLocaleString()) : ctx.t('budgetNone'));
    return 0;
  }
  const n = parseTokens(sub);
  if (!n) { ctx.log(ctx.t('budgetBad', sub)); return 1; }
  writeBudget(ctx.home, n);
  ctx.log(ctx.t('budgetSet', n.toLocaleString()));
  return 0;
}
