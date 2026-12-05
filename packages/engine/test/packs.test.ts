import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createEvent, type AgentEvent } from '@agent-city/spec';
import { loadPacks, startEngine, validatePack, type EngineHandle, type Pack } from '../src/index.js';

const policyPack = (over: Partial<Pack> = {}): Pack => ({
  agentcityPack: 1, kind: 'policies', id: 'git-cuidadoso', name: 'Git', version: '1.0.0', description: 'ask before force push',
  policies: [{ id: 'force-push', category: 'execute', target: 'git\\s+push.*--force', decision: 'ask' }], ...over,
});
const themePack = (over: Partial<Pack> = {}): Pack => ({
  agentcityPack: 1, kind: 'theme', id: 'desierto', name: 'Desierto', version: '1.0.0', description: 'sand',
  theme: { id: 'desierto', name: { es: 'Desierto', en: 'Desert' } }, ...over,
});

let home: string;
let engine: EngineHandle | undefined;
const newHome = (): string => (home = fs.mkdtempSync(path.join(os.tmpdir(), 'agentcity-packs-')));
const install = (p: unknown, file = `${(p as Pack).id}.json`): void => {
  fs.mkdirSync(path.join(home, 'packs'), { recursive: true });
  fs.writeFileSync(path.join(home, 'packs', file), JSON.stringify(p));
};
afterEach(async () => {
  await engine?.close();
  engine = undefined;
  if (home) fs.rmSync(home, { recursive: true, force: true });
});

const ev = (target: string): AgentEvent => createEvent({
  source: { tool: 'claude-code' }, session: { id: 's1' }, agent: { id: 'main' }, kind: 'step.start', step: { action: 'Bash', category: 'execute', target },
});

describe('validatePack', () => {
  it('accepts well-formed policy and theme packs', () => {
    expect(validatePack(policyPack())).toBeNull();
    expect(validatePack(themePack())).toBeNull();
  });
  it('rejects packs that would loosen control', () => {
    const p = policyPack({ policies: [{ id: 'yolo', decision: 'allow' }] });
    expect(validatePack(p)).toMatch(/only deny or ask/);
  });
  it('rejects malformed packs', () => {
    expect(validatePack(null)).toMatch(/object/);
    expect(validatePack(policyPack({ id: 'Bad Id' }))).toMatch(/id/);
    expect(validatePack(policyPack({ version: 'latest' }))).toMatch(/version/);
    expect(validatePack(policyPack({ policies: [] }))).toMatch(/policies/);
    expect(validatePack({ ...policyPack(), agentcityPack: 2 })).toMatch(/agentcityPack/);
    expect(validatePack(themePack({ theme: { id: 'x y' } as Pack['theme'] }))).toMatch(/theme/);
    expect(validatePack({ ...themePack(), kind: 'plugin' })).toMatch(/kind/);
    expect(validatePack(themePack({ theme: { id: 'pueblo' } as Pack['theme'] }))).toMatch(/built-in/);
    expect(validatePack(themePack({ theme: { id: 'x'.repeat(42) } as Pack['theme'] }))).toMatch(/theme/);
  });
});

describe('loadPacks', () => {
  it('prefixes policy ids, collects themes and reports invalid files', () => {
    newHome();
    install(policyPack());
    install(themePack());
    install(policyPack({ id: 'other' }), 'wrong-name.json');
    install({ nope: true }, 'junk.json');
    const r = loadPacks(home);
    expect(r.packs.map((p) => p.id).sort()).toEqual(['desierto', 'git-cuidadoso']);
    expect(r.policies.map((p) => p.id)).toEqual(['pack:git-cuidadoso:force-push']);
    expect(r.themes.map((t) => t!.id)).toEqual(['desierto']);
    expect(r.invalid.map((i) => i.file).sort()).toEqual(['junk.json', 'wrong-name.json']);
  });
});

describe('engine with packs', () => {
  it("pack policies only apply when none of the user's policies matched", async () => {
    newHome();
    install(policyPack());
    // the user explicitly allows force pushes to their sandbox repo: that wins over the pack
    fs.writeFileSync(path.join(home, 'config.json'), JSON.stringify({
      policies: [{ id: 'mine', category: 'execute', target: 'git push --force sandbox', decision: 'allow' }],
    }));
    engine = await startEngine({ port: 0, home, forceMemoryStore: true, approvalTimeoutMs: 300 });
    const base = `http://127.0.0.1:${engine.port}`;
    const pre = async (target: string) => (await (await fetch(`${base}/hooks/pre-tool`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(ev(target)),
    })).json()) as { decision: string; policyId?: string };

    expect(await pre('git push --force sandbox main')).toMatchObject({ decision: 'allow', policyId: 'mine' });
    // pack asks; nobody answers within 300 ms -> deny, attributed to the pack policy
    expect(await pre('git push --force origin main')).toMatchObject({ decision: 'deny', policyId: 'pack:git-cuidadoso:force-push' });
    expect(await pre('git status')).toMatchObject({ decision: 'allow' });
  });

  it('applies with the DEFAULT policies (their catch-all allow does not hide packs)', async () => {
    newHome();
    // `git rebase` is not covered by the default policies, only by the pack
    install(policyPack({ policies: [{ id: 'rebase', category: 'execute', target: 'git\\s+rebase\\b', decision: 'ask' }] }));
    engine = await startEngine({ port: 0, home, forceMemoryStore: true, approvalTimeoutMs: 300 });
    const base = `http://127.0.0.1:${engine.port}`;
    const r = (await (await fetch(`${base}/hooks/pre-tool`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(ev('git rebase main')),
    })).json()) as { decision: string; policyId?: string };
    expect(r).toMatchObject({ decision: 'deny', policyId: 'pack:git-cuidadoso:rebase' });
    const ok = (await (await fetch(`${base}/hooks/pre-tool`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(ev('git status')),
    })).json()) as { decision: string; policyId?: string };
    expect(ok).toMatchObject({ decision: 'allow', policyId: 'default-allow' });
  });

  it('a disabled or broken user policy does not hide packs', async () => {
    newHome();
    install(policyPack());
    fs.writeFileSync(path.join(home, 'config.json'), JSON.stringify({ policies: [
      { id: 'off', category: 'execute', target: 'git push', decision: 'allow', enabled: false },
      { id: 'broken', category: 'execute', target: '(', decision: 'allow' },
    ] }));
    engine = await startEngine({ port: 0, home, forceMemoryStore: true, approvalTimeoutMs: 300 });
    const r = (await (await fetch(`http://127.0.0.1:${engine.port}/hooks/pre-tool`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(ev('git push --force origin main')),
    })).json()) as { policyId?: string };
    expect(r.policyId).toBe('pack:git-cuidadoso:force-push');
  });

  it('pack routes refuse foreign origins', async () => {
    newHome();
    engine = await startEngine({ port: 0, home, forceMemoryStore: true });
    const r = await fetch(`http://127.0.0.1:${engine.port}/packs/reload`, { method: 'POST', headers: { origin: 'https://evil.example' } });
    expect(r.status).toBe(403);
  });

  it('reloads packs and serves themes', async () => {
    newHome();
    engine = await startEngine({ port: 0, home, forceMemoryStore: true });
    const base = `http://127.0.0.1:${engine.port}`;
    expect(await (await fetch(`${base}/themes`)).json()).toEqual([]);
    install(themePack());
    install(policyPack());
    const r = (await (await fetch(`${base}/packs/reload`, { method: 'POST' })).json()) as { packs: { id: string }[] };
    expect(r.packs.map((p) => p.id).sort()).toEqual(['desierto', 'git-cuidadoso']);
    expect(((await (await fetch(`${base}/themes`)).json()) as { id: string }[]).map((t) => t.id)).toEqual(['desierto']);
    const packs = (await (await fetch(`${base}/packs`)).json()) as { policies: { id: string }[] };
    expect(packs.policies.map((p) => p.id)).toEqual(['pack:git-cuidadoso:force-push']);
  });
});
