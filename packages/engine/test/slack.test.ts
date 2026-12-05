import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { WebSocketServer, type WebSocket } from 'ws';
import { createEvent, type AgentEvent, type PendingApproval } from '@agent-city/spec';
import { SLACK_ALLOW, SLACK_DENY, approvalBlocks, startEngine, startSlackApprovals, validateSlackOptions, type EngineHandle } from '../src/index.js';

const APP = 'xapp-1-A0000000-1234567890-abcdef';
const BOT = 'xoxb-1234567890-abcdefghijk';
const CHANNEL = 'C0123456789';
const BOSS = 'U0BOSS0001';

type FakeSlack = {
  api: string; calls: { method: string; auth: string; body: Record<string, unknown> }[]; acks: string[];
  socket(): WebSocket | undefined; close(): Promise<void>;
  /** Delay for chat.postMessage answers, or an error code for apps.connections.open. */
  set: { postDelayMs: number; openError?: string; openDelayMs: number };
  connections(): number;
};

async function fakeSlack(): Promise<FakeSlack> {
  const calls: FakeSlack['calls'] = [];
  const acks: string[] = [];
  const set: FakeSlack['set'] = { postDelayMs: 0, openDelayMs: 0 };
  let sock: WebSocket | undefined;
  let connections = 0;
  const wss = new WebSocketServer({ port: 0, host: '127.0.0.1' });
  await new Promise((r) => wss.once('listening', r));
  const wsPort = (wss.address() as { port: number }).port;
  wss.on('connection', (s) => {
    sock = s;
    connections++;
    s.send(JSON.stringify({ type: 'hello' }));
    s.on('message', (d) => { const m = JSON.parse(String(d)) as { envelope_id?: string }; if (m.envelope_id) acks.push(m.envelope_id); });
  });
  let ts = 0;
  const srv = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const method = (req.url ?? '').replace(/^\/api\//, '');
      calls.push({ method, auth: String(req.headers.authorization), body: body ? JSON.parse(body) : {} });
      const reply = (o: unknown, ms = 0): void => { setTimeout(() => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); }, ms); };
      if (method === 'apps.connections.open') {
        return reply(set.openError ? { ok: false, error: set.openError } : { ok: true, url: `ws://127.0.0.1:${wsPort}/` }, set.openDelayMs);
      }
      if (method === 'chat.postMessage') return reply({ ok: true, ts: `1700000000.00000${++ts}`, channel: CHANNEL }, set.postDelayMs);
      reply({ ok: true });
    });
  });
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', () => r()));
  return {
    api: `http://127.0.0.1:${(srv.address() as { port: number }).port}/api`,
    calls, acks, set, socket: () => sock, connections: () => connections,
    async close() {
      for (const c of wss.clients) c.terminate();
      await new Promise((r) => wss.close(r));
      srv.closeAllConnections();
      await new Promise((r) => srv.close(r));
    },
  };
}

const ev = (over: Partial<AgentEvent> = {}): AgentEvent => createEvent({
  source: { tool: 'claude-code' }, session: { id: 's1', project: 'shop-api' }, agent: { id: 'main' }, kind: 'step.start',
  step: { action: 'Bash', category: 'execute', target: 'deploy --token sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789 <@U999>' }, ...over,
});
async function until<T>(fn: () => T | undefined, ms = 5000): Promise<T> {
  const end = Date.now() + ms;
  for (;;) {
    const v = fn();
    if (v !== undefined) return v;
    if (Date.now() > end) throw new Error('timeout');
    await new Promise((r) => setTimeout(r, 20));
  }
}

let engine: EngineHandle | undefined;
let slack: FakeSlack | undefined;
let home: string | undefined;
afterEach(async () => {
  await engine?.close();
  await slack?.close();
  if (home) fs.rmSync(home, { recursive: true, force: true });
  engine = undefined; slack = undefined; home = undefined;
});

async function boot(): Promise<string> {
  slack = await fakeSlack();
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'agentcity-slack-'));
  engine = await startEngine({
    port: 0, home, forceMemoryStore: true,
    slack: { appToken: APP, botToken: BOT, channel: CHANNEL, approvers: [BOSS] },
    slackDeps: { apiBase: slack.api },
  });
  const base = `http://127.0.0.1:${engine.port}`;
  await until(() => (slack!.socket() ? true : undefined));
  await new Promise((r) => setTimeout(r, 50)); // let the engine read Slack's hello
  return base;
}
const hook = (base: string): Promise<{ decision: string }> =>
  fetch(`${base}/hooks/pre-tool`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ requireHuman: true, event: ev() }),
  }).then((r) => r.json() as Promise<{ decision: string }>);
const click = (user: string, action: string, requestId: string, envelope: string, where = { channel: CHANNEL, ts: '1700000000.000001' }): void =>
  slack!.socket()!.send(JSON.stringify({
    envelope_id: envelope, type: 'interactive',
    payload: {
      type: 'block_actions', user: { id: user }, channel: { id: where.channel }, container: { message_ts: where.ts },
      actions: [{ action_id: action, value: requestId }],
    },
  }));

describe('slack approvals (socket mode)', () => {
  it('posts the approval with buttons, ignores non-approvers and lets an approver decide', async () => {
    const base = await boot();
    const decision = hook(base);
    const post = await until(() => slack!.calls.find((c) => c.method === 'chat.postMessage'));
    expect(post.auth).toBe(`Bearer ${BOT}`);
    expect(post.body.channel).toBe(CHANNEL);
    const text = JSON.stringify(post.body);
    expect(text).not.toContain('sk-ant-api03');
    expect(text).not.toContain('<@U999>'); // escaped: event text can never mention people
    const actions = (post.body.blocks as { type: string; elements?: { action_id: string; value: string }[] }[]).find((b) => b.type === 'actions')!;
    const requestId = actions.elements![0]!.value;

    click('U0INTRUDER', SLACK_ALLOW, requestId, 'e1'); // in the channel, not an approver
    click(BOSS, SLACK_ALLOW, requestId, 'e1b', { channel: 'C0OTHER0001', ts: '1700000000.000001' }); // another channel
    click(BOSS, SLACK_ALLOW, requestId, 'e1c', { channel: CHANNEL, ts: '1700000000.999999' }); // a forged message
    await until(() => (['e1', 'e1b', 'e1c'].every((e) => slack!.acks.includes(e)) ? true : undefined));
    expect((await (await fetch(`${base}/approvals`)).json()) as PendingApproval[]).toHaveLength(1);

    click(BOSS, SLACK_DENY, requestId, 'e2');
    expect((await decision).decision).toBe('deny');
    const upd = await until(() => slack!.calls.find((c) => c.method === 'chat.update'));
    expect(upd.body).toMatchObject({ channel: CHANNEL, ts: '1700000000.000001' });
    expect(JSON.stringify(upd.body)).toContain(`slack:${BOSS}`);
    expect(JSON.stringify(upd.body)).not.toContain(SLACK_ALLOW); // buttons removed
  });

  it('updates the Slack message when someone decides from the PC', async () => {
    const base = await boot();
    const decision = hook(base);
    await until(() => slack!.calls.find((c) => c.method === 'chat.postMessage'));
    const [a] = (await (await fetch(`${base}/approvals`)).json()) as PendingApproval[];
    await fetch(`${base}/approvals/${a!.requestId}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ decision: 'allow', by: 'ui' }) });
    expect((await decision).decision).toBe('allow');
    const upd = await until(() => slack!.calls.find((c) => c.method === 'chat.update'));
    expect(JSON.stringify(upd.body)).toMatch(/allowed/);
  });

  it('only uses the app token to open the socket and reports its state', async () => {
    const base = await boot();
    const open = slack!.calls.find((c) => c.method === 'apps.connections.open')!;
    expect(open.auth).toBe(`Bearer ${APP}`);
    let s: { enabled: boolean; state: string } = { enabled: false, state: '' };
    for (let i = 0; i < 100 && s.state !== 'live'; i++) {
      s = (await (await fetch(`${base}/slack`)).json()) as typeof s;
      await new Promise((r) => setTimeout(r, 20));
    }
    expect(s).toMatchObject({ enabled: true, state: 'live' });
    expect(JSON.stringify(s)).not.toContain('xoxb');
  });

  it('updates the message even when the approval is decided before Slack confirms the post', async () => {
    const base = await boot();
    slack!.set.postDelayMs = 400;
    const decision = hook(base);
    await until(() => slack!.calls.find((c) => c.method === 'chat.postMessage'));
    const [a] = (await (await fetch(`${base}/approvals`)).json()) as PendingApproval[];
    await fetch(`${base}/approvals/${a!.requestId}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ decision: 'deny', by: 'ui' }) });
    expect((await decision).decision).toBe('deny');
    const upd = await until(() => slack!.calls.find((c) => c.method === 'chat.update'));
    expect(JSON.stringify(upd.body)).toMatch(/denied/);
  });

  it('marks the oldest tracked message as expired when the limit is reached', async () => {
    slack = await fakeSlack();
    const decided: string[] = [];
    const s = startSlackApprovals({ appToken: APP, botToken: BOT, channel: CHANNEL, approvers: [BOSS] },
      (id) => { decided.push(id); return true; }, { apiBase: slack.api, maxTracked: 2 });
    try {
      const ap = (id: string): PendingApproval => ({ requestId: id, createdAt: '', event: ev() });
      s.notifyPending(ap('r1'));
      s.notifyPending(ap('r2'));
      await until(() => (slack!.calls.filter((c) => c.method === 'chat.postMessage').length === 2 ? true : undefined));
      s.notifyPending(ap('r3'));
      const upd = await until(() => slack!.calls.find((c) => c.method === 'chat.update'));
      expect(upd.body.ts).toBe('1700000000.000001');
      expect(JSON.stringify(upd.body)).toMatch(/decide on the PC/);
    } finally {
      s.close();
    }
  });

  it('never opens the socket if closed while asking Slack for it', async () => {
    slack = await fakeSlack();
    slack.set.openDelayMs = 300;
    const s = startSlackApprovals({ appToken: APP, botToken: BOT, channel: CHANNEL, approvers: [BOSS] }, () => true, { apiBase: slack.api });
    await until(() => slack!.calls.find((c) => c.method === 'apps.connections.open'));
    s.close();
    await new Promise((r) => setTimeout(r, 600));
    expect(slack.connections()).toBe(0);
  });

  it('stops retrying on a revoked token and reports it', async () => {
    slack = await fakeSlack();
    slack.set.openError = 'invalid_auth';
    const s = startSlackApprovals({ appToken: APP, botToken: BOT, channel: CHANNEL, approvers: [BOSS] }, () => true, { apiBase: slack.api });
    try {
      await until(() => (s.status().state === 'error' ? true : undefined));
      await new Promise((r) => setTimeout(r, 1800));
      expect(slack.calls.filter((c) => c.method === 'apps.connections.open')).toHaveLength(1);
      expect(s.status()).toEqual({ state: 'error', error: 'slack apps.connections.open: invalid_auth' });
    } finally {
      s.close();
    }
  });

  it('refuses to start without approvers or with wrong tokens', async () => {
    const ok = { appToken: APP, botToken: BOT, channel: CHANNEL, approvers: [BOSS] };
    expect(validateSlackOptions(ok)).toBeNull();
    expect(validateSlackOptions({ ...ok, approvers: [] })).toMatch(/approver/);
    expect(validateSlackOptions({ ...ok, appToken: BOT })).toMatch(/xapp/);
    expect(validateSlackOptions({ ...ok, botToken: APP })).toMatch(/xoxb/);
    expect(validateSlackOptions({ ...ok, channel: '#general' })).toMatch(/channel/);
    home = fs.mkdtempSync(path.join(os.tmpdir(), 'agentcity-slack-'));
    await expect(startEngine({ port: 0, home, forceMemoryStore: true, slack: { ...ok, approvers: [] } })).rejects.toThrow(/approver/);
  });

  it('is off unless configured', async () => {
    home = fs.mkdtempSync(path.join(os.tmpdir(), 'agentcity-slack-'));
    engine = await startEngine({ port: 0, home, forceMemoryStore: true });
    expect(await (await fetch(`http://127.0.0.1:${engine.port}/slack`)).json()).toEqual({ enabled: false });
  });
});

describe('approvalBlocks', () => {
  it('escapes mrkdwn and code fences from event text', () => {
    const a: PendingApproval = { requestId: 'r1', createdAt: '', event: ev({ step: { action: 'Bash', category: 'execute', target: '```x``` <!channel> & <http://evil|click>' } }) };
    const out = JSON.stringify(approvalBlocks(a));
    expect(out).not.toContain('<!channel>');
    expect(out).not.toContain('<http://evil');
    expect(out).toContain('&lt;!channel&gt;');
  });
});
