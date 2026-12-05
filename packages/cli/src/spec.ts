import fs from 'node:fs';
import process from 'node:process';
import { createRequire } from 'node:module';
import { checkEventStream } from '@agent-city/spec';
import type { Context } from './context.js';

const MAX_INPUT = 50 * 1024 * 1024;

/** Reads a file, or stdin when the path is "-". */
async function readInput(file: string): Promise<string> {
  if (file !== '-') return fs.readFileSync(file, 'utf8');
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of process.stdin as AsyncIterable<Buffer>) {
    size += c.length;
    if (size > MAX_INPUT) throw new Error('input too large');
    chunks.push(c);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/** `agentcity spec check <file.jsonl|->` and `agentcity spec schema`: the open-standard tooling. */
export async function specCmd(ctx: Context, args: string[]): Promise<number> {
  const [sub, file] = args;
  if (sub === 'schema') {
    const p = createRequire(import.meta.url).resolve('@agent-city/spec/schema.json');
    ctx.log(fs.readFileSync(p, 'utf8').trimEnd());
    return 0;
  }
  if (sub !== 'check' || !file) { ctx.error(ctx.t('missingArg', 'spec check <file.jsonl|-> | spec schema')); return 1; }
  let text: string;
  try { text = await readInput(file); } catch (e) { ctx.error(ctx.t('specRead', (e as Error).message)); return 1; }
  const r = checkEventStream(text);
  for (const i of r.issues) ctx.log(`  ${i.level === 'error' ? '✗' : '!'} #${i.index + 1} [${i.rule}] ${i.message}`);
  ctx.log(ctx.t(r.ok ? 'specOk' : 'specFail', r.events, r.errors, r.warnings));
  return r.ok ? 0 : 1;
}
