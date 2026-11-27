import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { readStdin, runHook } from '../src/index.js';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');
const fx = (f: string): string => fs.readFileSync(path.join(dir, f), 'utf8');

let server: http.Server | undefined;
afterEach(() => new Promise<void>((r) => {
  if (!server) return r();
  server.closeAllConnections();
  server.close(() => r());
  server = undefined;
}));

describe('PreToolUse without decision', () => {
  it('connected but no answer in time => ask with reason', async () => {
    const port = await new Promise<number>((resolve) => {
      server = http.createServer(() => { /* never answers */ })
        .listen(0, '127.0.0.1', () => resolve((server!.address() as net.AddressInfo).port));
    });
    const r = await runHook('PreToolUse', fx('pre-bash.json'), { port, responseTimeoutMs: 100 });
    expect(r.exitCode).toBe(0);
    expect(JSON.parse(r.stdout)).toEqual({
      hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'ask', permissionDecisionReason: 'AgentCity no recibió decisión a tiempo' },
    });
  });
});

describe('readStdin', () => {
  it('resolves as soon as the text is valid JSON, without waiting for end', async () => {
    const s = new PassThrough();
    const t0 = performance.now();
    const p = readStdin(s);
    s.write('{"a":');
    setTimeout(() => s.write('1}'), 20);
    expect(await p).toBe('{"a":1}');
    expect(performance.now() - t0).toBeLessThan(500);
  });

  it('resolves on end', async () => {
    const s = new PassThrough();
    const p = readStdin(s);
    s.end('not json');
    expect(await p).toBe('not json');
  });

  it('resolves empty after 200 ms with no data', async () => {
    const t0 = performance.now();
    expect(await readStdin(new PassThrough())).toBe('');
    const dt = performance.now() - t0;
    expect(dt).toBeGreaterThanOrEqual(150);
    expect(dt).toBeLessThan(600);
  });

  it('caps at 1000 ms when data never becomes valid JSON nor ends', async () => {
    const s = new PassThrough();
    const t0 = performance.now();
    const p = readStdin(s);
    s.write('{"partial":');
    expect(await p).toBe('{"partial":');
    const dt = performance.now() - t0;
    expect(dt).toBeGreaterThanOrEqual(900);
    expect(dt).toBeLessThan(1500);
  });
});
