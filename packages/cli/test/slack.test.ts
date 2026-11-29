import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { SLACK_APP_ENV, SLACK_BOT_ENV, createContext, run, start, type Context } from '../src/index.js';

const APP = 'xapp-1-A0000000-1234567890-abcdef';
const BOT = 'xoxb-1234567890-abcdefghijk';

function tmpCtx(): { ctx: Context; out: string[]; home: string } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agentcity-cli-slack-'));
  const home = path.join(root, '.agentcity');
  const out: string[] = [];
  const ctx = createContext({ userHome: root, port: 1, log: (s) => out.push(s), error: (s) => out.push('ERR ' + s) },
    { AGENTCITY_HOME: home, LANG: 'en_US.UTF-8' });
  return { ctx, out, home };
}
const saved = { app: process.env[SLACK_APP_ENV], bot: process.env[SLACK_BOT_ENV] };
afterEach(() => {
  if (saved.app === undefined) delete process.env[SLACK_APP_ENV]; else process.env[SLACK_APP_ENV] = saved.app;
  if (saved.bot === undefined) delete process.env[SLACK_BOT_ENV]; else process.env[SLACK_BOT_ENV] = saved.bot;
});

describe('agentcity slack', () => {
  it('setup validates ids, keeps other config and never stores tokens', async () => {
    const { ctx, out, home } = tmpCtx();
    fs.mkdirSync(home, { recursive: true });
    fs.writeFileSync(path.join(home, 'config.json'), JSON.stringify({ version: 1 }));
    process.env[SLACK_APP_ENV] = APP;
    process.env[SLACK_BOT_ENV] = BOT;

    expect(await run(['slack', 'setup', '--channel', '#general', '--approver', 'U0BOSS0001'], ctx)).toBe(1);
    expect(await run(['slack', 'setup', '--channel', 'C0123456789'], ctx)).toBe(1);
    expect(out.join('\n')).toMatch(/channel id/);
    expect(await run(['slack', 'setup', '--channel', 'C0123456789', '--approver', 'U0BOSS0001,U0BOSS0002'], ctx)).toBe(0);

    const text = fs.readFileSync(path.join(home, 'config.json'), 'utf8');
    expect(JSON.parse(text)).toEqual({ version: 1, slackApprovals: { channel: 'C0123456789', approvers: ['U0BOSS0001', 'U0BOSS0002'] } });
    expect(text).not.toContain('xapp-');
    expect(text).not.toContain('xoxb-');

    expect(await run(['slack', 'off'], ctx)).toBe(0);
    expect(JSON.parse(fs.readFileSync(path.join(home, 'config.json'), 'utf8'))).toEqual({ version: 1 });
  });

  it('start passes Slack options when configured and tokens are set', async () => {
    const { ctx, out } = tmpCtx();
    expect(await run(['slack', 'setup', '--channel', 'C0123456789', '--approver', 'U0BOSS0001'], ctx)).toBe(0);
    process.env[SLACK_APP_ENV] = APP;
    process.env[SLACK_BOT_ENV] = BOT;
    let got: { slack?: unknown } = {};
    await start(ctx, {}, { startEngine: async (o) => { got = o; return { port: 4317, close: () => undefined }; }, staticDir: null, wait: false });
    expect(got.slack).toEqual({ channel: 'C0123456789', approvers: ['U0BOSS0001'], appToken: APP, botToken: BOT });
    expect(out.join('\n')).toMatch(/Slack approvals ON/);
    expect(out.join('\n')).not.toContain(BOT);
  });

  it('start with invalid saved settings warns and runs without Slack', async () => {
    const { ctx, out, home } = tmpCtx();
    fs.mkdirSync(home, { recursive: true });
    fs.writeFileSync(path.join(home, 'config.json'), JSON.stringify({ slackApprovals: { channel: 'general', approvers: ['bob'] } }));
    process.env[SLACK_APP_ENV] = APP;
    process.env[SLACK_BOT_ENV] = BOT;
    let got: { slack?: unknown } = {};
    const code = await start(ctx, {}, { startEngine: async (o) => { got = o; return { port: 4317, close: () => undefined }; }, staticDir: null, wait: false });
    expect(code).toBe(0);
    expect(got.slack).toBeUndefined();
    expect(out.join('\n')).toMatch(/not valid/);
  });

  it('start without tokens warns and runs without Slack', async () => {
    const { ctx, out } = tmpCtx();
    expect(await run(['slack', 'setup', '--channel', 'C0123456789', '--approver', 'U0BOSS0001'], ctx)).toBe(0);
    delete process.env[SLACK_APP_ENV];
    delete process.env[SLACK_BOT_ENV];
    let got: { slack?: unknown } = {};
    const code = await start(ctx, {}, { startEngine: async (o) => { got = o; return { port: 4317, close: () => undefined }; }, staticDir: null, wait: false });
    expect(code).toBe(0);
    expect(got.slack).toBeUndefined();
    expect(out.join('\n')).toMatch(/starting without Slack/);
  });
});
