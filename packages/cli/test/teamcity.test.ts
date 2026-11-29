import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createContext, run, start, type Context } from '../src/index.js';

const TOKEN = 'ana-token-0123456789abcdefghijklmnopqrstu';
const INVITE = `http://192.168.1.5:47000/#t=${TOKEN}&h=ana`;

function tmpCtx(): { ctx: Context; out: string[]; home: string } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agentcity-teamcity-'));
  const home = path.join(root, '.agentcity');
  const out: string[] = [];
  // port 1: no engine there, so `team list` reports it as not running
  const ctx = createContext({ userHome: root, port: 1, log: (s) => out.push(s), error: (s) => out.push('ERR ' + s) },
    { AGENTCITY_HOME: home, LANG: 'en_US.UTF-8' });
  return { ctx, out, home };
}

describe('agentcity team', () => {
  it('adds, lists and removes a teammate, keeping other config', async () => {
    const { ctx, out, home } = tmpCtx();
    fs.mkdirSync(home, { recursive: true });
    fs.writeFileSync(path.join(home, 'config.json'), JSON.stringify({ version: 1, port: 4317 }));

    expect(await run(['team', 'add', INVITE], ctx)).toBe(0);
    const cfg = JSON.parse(fs.readFileSync(path.join(home, 'config.json'), 'utf8'));
    expect(cfg).toMatchObject({ version: 1, port: 4317, team: { peers: [{ handle: 'ana', url: 'http://192.168.1.5:47000', token: TOKEN }] } });
    if (process.platform !== 'win32') expect(fs.statSync(path.join(home, 'config.json')).mode & 0o077).toBe(0);

    // adding the same handle again replaces it
    expect(await run(['team', 'add', INVITE.replace('47000', '47001')], ctx)).toBe(0);
    out.length = 0;
    expect(await run(['team', 'list'], ctx)).toBe(0);
    expect(out.join('\n')).toMatch(/ana\s+http:\/\/192\.168\.1\.5:47001\s+\(engine not running\)/);

    expect(await run(['team', 'rm', 'ana'], ctx)).toBe(0);
    expect(JSON.parse(fs.readFileSync(path.join(home, 'config.json'), 'utf8')).team.peers).toEqual([]);
    expect(await run(['team', 'rm', 'ana'], ctx)).toBe(1);
  });

  it('rejects a malformed invite', async () => {
    const { ctx, out, home } = tmpCtx();
    expect(await run(['team', 'add', 'http://192.168.1.5:47000/#t=short&h=ana'], ctx)).toBe(1);
    expect(out.join('\n')).toMatch(/Invalid invite link/);
    expect(fs.existsSync(path.join(home, 'config.json'))).toBe(false);
  });
});

describe('start --team', () => {
  it('shares under the chosen name and follows saved teammates', async () => {
    const { ctx, out } = tmpCtx();
    expect(await run(['team', 'add', INVITE], ctx)).toBe(0);
    let got: { team?: unknown } = {};
    const code = await start(ctx, { team: true, 'team-name': 'beto' }, {
      startEngine: async (o) => {
        got = o;
        return { port: 4317, team: { handle: 'beto', urls: [`http://192.168.1.9:47100/#t=${TOKEN}&h=beto`] }, close: () => undefined };
      },
      staticDir: null, wait: false,
    });
    expect(code).toBe(0);
    expect(got.team).toEqual({
      share: { handle: 'beto' },
      peers: [{ handle: 'ana', url: 'http://192.168.1.5:47000', token: TOKEN }],
    });
    const text = out.join('\n');
    expect(text).toContain(`agentcity team add "http://192.168.1.9:47100/#t=${TOKEN}&h=beto"`);
    expect(text).toMatch(/never commands, paths, content or lessons/);
    expect(text).toMatch(/Following teammates: ana/);
  });

  it('without --team and no saved teammates, nothing team-related is requested', async () => {
    const { ctx } = tmpCtx();
    let got: { team?: unknown } = {};
    await start(ctx, {}, { startEngine: async (o) => { got = o; return { port: 4317, close: () => undefined }; }, staticDir: null, wait: false });
    expect(got.team).toBeUndefined();
  });
});
