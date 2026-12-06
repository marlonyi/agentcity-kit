import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { PassThrough } from 'node:stream';
import { afterEach, describe, expect, it } from 'vitest';
import { HOOK_EVENTS, NO_DECISION_MSG, PERMISSION_EVENTS, readStdin, runHook } from '../src/index.js';

let server: http.Server | undefined;
afterEach(() => new Promise<void>((r) => {
  if (!server) return r();
  server.closeAllConnections();
  server.close(() => r());
  server = undefined;
}));

const input = JSON.stringify({ conversation_id: 'c1', command: 'ls', cwd: '/tmp', file_path: '/tmp/a', tool_name: 'Shell' });

function silentEngine(): Promise<string> {
  return new Promise((resolve) => {
    server = http.createServer(() => { /* never answers */ });
    server.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${(server!.address() as AddressInfo).port}`));
  });
}

describe('permission events without decision', () => {
  it('connected but timed out => ask where Cursor supports it, deny otherwise', async () => {
    const engine = await silentEngine();
    const expected: Record<string, string> = {
      beforeShellExecution: 'ask', beforeMCPExecution: 'ask', beforeReadFile: 'deny', preToolUse: 'deny', subagentStart: 'deny',
    };
    // connectTimeoutMs: the engine is up and accepts the connection; it just never replies.
    // The total wait leaves room for slow CI runners to connect (100 ms was flaky on Windows); events run in parallel.
    const outs = await Promise.all(PERMISSION_EVENTS.map((ev) => runHook(ev, input, { engine, totalTimeoutMs: 1500, connectTimeoutMs: 2000 })));
    PERMISSION_EVENTS.forEach((ev, i) => expect(outs[i]).toMatchObject({ permission: expected[ev], user_message: NO_DECISION_MSG }));
  });

  it('hook timeouts in Cursor exceed the client wait (330 s > 310 s)', () => {
    for (const ev of ['beforeShellExecution', 'beforeMCPExecution', 'beforeReadFile', 'subagentStart']) expect(HOOK_EVENTS[ev]).toBe(330);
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
