import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { createContext, run, type Context } from '../src/index.js';

const specDir = path.dirname(createRequire(import.meta.url).resolve('@agent-city/spec/schema.json'));
const example = (p: string): string => path.join(specDir, '..', 'conformance', p);

function tmpCtx(): { ctx: Context; out: string[] } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agentcity-cli-spec-'));
  const out: string[] = [];
  const ctx = createContext({ userHome: root, port: 1, log: (s) => out.push(s), error: (s) => out.push('ERR ' + s) },
    { AGENTCITY_HOME: path.join(root, '.agentcity'), LANG: 'en_US.UTF-8' });
  return { ctx, out };
}

describe('agentcity spec', () => {
  it('check passes the valid example (exit 0)', async () => {
    const { ctx, out } = tmpCtx();
    expect(await run(['spec', 'check', example('valid/minimal-session.jsonl')], ctx)).toBe(0);
    expect(out.join('\n')).toMatch(/Conforms .*4 event\(s\), 0 error/);
  });

  it('check fails the broken example (exit 1) and lists the rules', async () => {
    const { ctx, out } = tmpCtx();
    expect(await run(['spec', 'check', example('invalid/broken.jsonl')], ctx)).toBe(1);
    const text = out.join('\n');
    expect(text).toMatch(/\[duplicate-id\]/);
    expect(text).toMatch(/\[secret\]/);
    expect(text).not.toContain('sk-ant-api03');
    expect(text).toMatch(/Does NOT conform/);
  });

  it('schema prints the published JSON Schema', async () => {
    const { ctx, out } = tmpCtx();
    expect(await run(['spec', 'schema'], ctx)).toBe(0);
    expect(JSON.parse(out.join('\n')).$id).toMatch(/^urn:agentcity:schema:agent-event:/);
  });

  it('reports a missing file without crashing', async () => {
    const { ctx, out } = tmpCtx();
    expect(await run(['spec', 'check', path.join(os.tmpdir(), 'no-such-file.jsonl')], ctx)).toBe(1);
    expect(out.join('\n')).toMatch(/Could not read/);
  });
});
