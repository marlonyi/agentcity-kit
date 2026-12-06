import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { NO_DECISION_MSG, runHook } from '../src/index.js';

// The engine is up in these tests; give slow CI runners room to connect (the 40 ms default is for real hooks).
const SLOW_CI_MS = 2000;

const servers: http.Server[] = [];
afterEach(() => {
  for (const s of servers.splice(0)) {
    s.closeAllConnections();
    s.close();
  }
});

function fakeEngine(handler: ((url: string, body: unknown) => unknown) | null): Promise<string> {
  return new Promise((resolve) => {
    const s = http.createServer((req, res) => {
      if (!handler) return; // never answers
      let data = '';
      req.on('data', (c) => (data += c));
      req.on('end', () => {
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify(handler(req.url ?? '', JSON.parse(data))));
      });
    });
    servers.push(s);
    s.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${(s.address() as AddressInfo).port}`));
  });
}

async function deadPort(): Promise<string> {
  const s = http.createServer();
  await new Promise<void>((r) => s.listen(0, '127.0.0.1', r));
  const port = (s.address() as AddressInfo).port;
  await new Promise((r) => s.close(r));
  return `http://127.0.0.1:${port}`;
}

const input = JSON.stringify({ session_id: 's1', cwd: '/tmp', tool_name: 'Bash', tool_input: { command: 'rm -rf /' } });

describe('runHook (codex)', () => {
  it('stays silent within 50 ms when the engine is down', async () => {
    const engine = await deadPort();
    for (const ev of ['PreToolUse', 'PostToolUse', 'UserPromptSubmit', 'Stop']) {
      // Best of 3 after a warm-up: under parallel test load one sample measures the scheduler, not the hook.
      await runHook(ev, input, { engine });
      let best = Infinity;
      for (let i = 0; i < 3; i++) {
        const t = performance.now();
        expect(await runHook(ev, input, { engine })).toBeNull();
        best = Math.min(best, performance.now() - t);
      }
      expect(best).toBeLessThan(50);
    }
  });

  it('is silent on garbage input', async () => {
    expect(await runHook('PreToolUse', '{not json', { engine: await deadPort() })).toBeNull();
  });

  it('denies when the engine denies', async () => {
    const engine = await fakeEngine(() => ({ decision: 'deny', reason: 'dangerous command' }));
    expect(await runHook('PreToolUse', input, { engine, connectTimeoutMs: SLOW_CI_MS })).toEqual({
      hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: 'AgentCity: dangerous command' },
    });
  });

  it('a policy allow does not override Codex approvals (no output)', async () => {
    const engine = await fakeEngine(() => ({ decision: 'allow' }));
    expect(await runHook('PreToolUse', input, { engine, connectTimeoutMs: SLOW_CI_MS })).toBeNull();
    const engine2 = await fakeEngine(() => ({ decision: 'allow', requestId: 'r1' }));
    expect(await runHook('PreToolUse', input, { engine: engine2 })).toBeNull();
  });

  it('connected but no decision => deny (Codex does not support ask in PreToolUse)', async () => {
    const engine = await fakeEngine(null);
    const out = await runHook('PreToolUse', input, { engine, totalTimeoutMs: 1500, connectTimeoutMs: SLOW_CI_MS });
    expect(out).toMatchObject({ hookSpecificOutput: { permissionDecision: 'deny', permissionDecisionReason: NO_DECISION_MSG } });
  });

  it('posts non-blocking events to /events', async () => {
    const bodies: unknown[] = [];
    const engine = await fakeEngine((url, body) => {
      bodies.push([url, body]);
      return { accepted: 1, rejected: 0 };
    });
    expect(await runHook('PostToolUse', input, { engine, connectTimeoutMs: SLOW_CI_MS })).toBeNull();
    expect(bodies[0]).toMatchObject(['/events', [{ kind: 'step.end', source: { tool: 'codex' } }]]);
  });
});
