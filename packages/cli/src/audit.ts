import fs from 'node:fs';
import path from 'node:path';
import { engineUrl, type AuditVerifyResult } from '@agent-city/spec';
import { withEngine, type Flags } from './commands.js';
import type { Context } from './context.js';
import { isKey } from './i18n.js';

const flag = (f: Flags, k: string): string | undefined => {
  const v = f[k];
  return typeof v === 'string' ? v : Array.isArray(v) ? v.at(-1) : undefined;
};

async function fetchText(ctx: Context, p: string): Promise<string> {
  const res = await ctx.fetch(engineUrl(ctx.port) + p, { signal: AbortSignal.timeout(30_000) });
  const text = await res.text();
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try { msg = (JSON.parse(text) as { error?: string }).error ?? msg; } catch { /* not JSON */ }
    throw new Error(msg);
  }
  return text;
}

/**
 * agentcity audit export [--from d] [--to d] [--session id] [--format json|jsonl|csv] [--out file]
 * agentcity audit verify
 * Local only: reads from the engine on 127.0.0.1 and writes to stdout or a local file.
 */
export const auditCmd = (ctx: Context, args: string[], f: Flags): Promise<number> => {
  const [sub] = args;
  if (sub === 'verify') {
    let failed = false;
    return withEngine(ctx, async () => {
      const r = JSON.parse(await fetchText(ctx, '/audit/verify')) as AuditVerifyResult;
      if (r.ok) ctx.log(ctx.t('auditOk', r.rows, r.head ?? '-'));
      else {
        failed = true;
        const key = `auditReason.${r.reason ?? ''}`;
        const reason = r.reason && isKey(key) ? `${ctx.t(key)} [${r.reason}]` : r.reason ?? '';
        ctx.error(ctx.t('auditBroken', r.brokenAt ?? '?', reason));
      }
    }).then((code) => (code === 0 && failed ? 2 : code));
  }
  return withEngine(ctx, async () => {
    if (sub !== 'export') throw new Error(ctx.t('missingArg', 'export | verify'));
    const format = flag(f, 'format') ?? 'json';
    if (!['json', 'jsonl', 'csv'].includes(format)) throw new Error(ctx.t('missingArg', '--format json|jsonl|csv'));
    const qs = new URLSearchParams({ format });
    for (const k of ['from', 'to', 'session'] as const) {
      const v = flag(f, k);
      if (v) qs.set(k, v);
    }
    const body = await fetchText(ctx, `/audit?${qs.toString()}`);
    const out = flag(f, 'out');
    if (!out) { ctx.log(body.replace(/\r?\n$/, '')); return; }
    const file = path.resolve(out);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, body);
    ctx.log(ctx.t('auditWritten', file));
  });
};
