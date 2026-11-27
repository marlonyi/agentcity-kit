import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { installHooks, runHook, uninstallHooks, verifyHooks } from '../src/index.js';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');
const fx = (f: string): string => fs.readFileSync(path.join(dir, f), 'utf8');

async function freePort(): Promise<number> {
  return new Promise((resolve) => {
    const s = net.createServer().listen(0, '127.0.0.1', () => {
      const p = (s.address() as net.AddressInfo).port;
      s.close(() => resolve(p));
    });
  });
}

let server: http.Server | undefined;
afterEach(() => new Promise<void>((r) => (server ? server.close(() => r()) : r())).then(() => { server = undefined; }));

function serve(handler: (path: string, body: unknown) => unknown): Promise<number> {
  return new Promise((resolve) => {
    server = http.createServer((req, res) => {
      let b = '';
      req.on('data', (c) => (b += c));
      req.on('end', () => {
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify(handler(req.url ?? '', JSON.parse(b))));
      });
    }).listen(0, '127.0.0.1', () => resolve((server!.address() as net.AddressInfo).port));
  });
}

describe('runHook', () => {
  it('engine down: exits 0 silently in < 50 ms', async () => {
    const port = await freePort();
    await runHook('', fx('pre-bash.json'), { port }); // warm-up (JIT, module init)
    for (const f of ['pre-bash.json', 'post-edit.json', 'stop.json']) {
      // Best of 3: under parallel test load a single sample measures the scheduler, not the hook.
      let best = Infinity;
      for (let i = 0; i < 3; i++) {
        const t0 = performance.now();
        const r = await runHook('', fx(f), { port });
        best = Math.min(best, performance.now() - t0);
        expect(r).toEqual({ exitCode: 0, stdout: '' });
      }
      expect(best).toBeLessThan(50);
    }
  });

  it('unresponsive host (no connect) still returns within connect timeout', async () => {
    const t0 = performance.now();
    // 10.255.255.1 is non-routable: connect hangs until our timeout fires.
    const r = await runHook('PreToolUse', fx('pre-bash.json'), { host: '10.255.255.1', port: 4317 });
    expect(r.stdout).toBe('');
    // The connect timeout (40 ms) must fire instead of hanging; the margin absorbs timer jitter under parallel test load.
    expect(performance.now() - t0).toBeLessThan(40 + 200);
  });

  it('plain policy allow stays silent so Claude Code permission prompts still apply', async () => {
    const port = await serve(() => ({ decision: 'allow', policyId: 'default-allow' }));
    expect(await runHook('PreToolUse', fx('pre-bash.json'), { port })).toEqual({ exitCode: 0, stdout: '' });
  });

  it('human-approved allow returns an explicit allow decision', async () => {
    const port = await serve(() => ({ decision: 'allow', requestId: 'r1' }));
    const r = await runHook('PreToolUse', fx('pre-bash.json'), { port });
    expect(JSON.parse(r.stdout).hookSpecificOutput.permissionDecision).toBe('allow');
  });

  it('garbage stdin: exit 0', async () => {
    expect(await runHook('PreToolUse', 'not json')).toEqual({ exitCode: 0, stdout: '' });
  });

  it('PreToolUse deny produces Claude Code decision JSON with reason', async () => {
    let got: unknown;
    const port = await serve((p, body) => { got = { p, body }; return { decision: 'deny', reason: 'rm blocked' }; });
    const r = await runHook('PreToolUse', fx('pre-bash.json'), { port });
    expect(got).toMatchObject({ p: '/hooks/pre-tool', body: { event: { kind: 'step.start' } } });
    expect(JSON.parse(r.stdout)).toEqual({
      hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: 'rm blocked' },
    });
  });

  it('PostToolUse posts events array', async () => {
    let got: unknown;
    const port = await serve((p, body) => { got = { p, body }; return { accepted: 2, rejected: 0 }; });
    const r = await runHook('PostToolUse', fx('post-todowrite.json'), { port });
    expect(r.stdout).toBe('');
    expect((got as { p: string; body: unknown[] }).p).toBe('/events');
    expect((got as { body: unknown[] }).body).toHaveLength(2);
  });
});

describe('installHooks', () => {
  it('merges, is idempotent and uninstall keeps user hooks', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'acc-'));
    const p = path.join(tmp, 'settings.json');
    const user = { model: 'opus', hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'echo user' }] }] } };
    fs.writeFileSync(p, JSON.stringify(user));
    installHooks(p, '/x/agentcity-hook.js');
    installHooks(p, '/x/agentcity-hook.js');
    const s = JSON.parse(fs.readFileSync(p, 'utf8'));
    expect(s.hooks.PreToolUse).toHaveLength(2);
    expect(s.hooks.PreToolUse[1].hooks[0].command).toBe('node "/x/agentcity-hook.js" PreToolUse');
    expect(verifyHooks(p)).toBe(true);
    uninstallHooks(p);
    expect(JSON.parse(fs.readFileSync(p, 'utf8'))).toEqual(user);
    expect(verifyHooks(p)).toBe(false);
  });
});

describe('bin (spawned process)', () => {
  it('exits 0 with no output when the engine is down', async () => {
    const { spawnSync } = await import('node:child_process');
    const bin = path.join(dir, '..', '..', 'dist', 'agentcity-hook.js');
    if (!fs.existsSync(bin)) return; // requires build
    const port = await freePort();
    const r = spawnSync(process.execPath, [bin, 'PreToolUse'], { input: fx('pre-bash.json'), env: { ...process.env, AGENTCITY_PORT: String(port) } });
    expect(r.status).toBe(0);
    expect(r.stdout.toString()).toBe('');
    expect(r.stderr.toString()).toBe('');
  });
});
