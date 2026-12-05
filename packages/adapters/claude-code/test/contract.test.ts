import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseEvent } from '@agent-city/spec';
import { translate, type HookInput } from '../src/index.js';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');
const load = (f: string): HookInput => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')) as HookInput;

describe('contract: every fixture translates to valid spec events', () => {
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json'))) {
    it(f, () => {
      const events = translate(load(f));
      expect(events.length).toBeGreaterThan(0);
      for (const e of events) {
        const r = parseEvent(e);
        expect(r.ok, r.ok ? '' : r.error).toBe(true);
        expect(e.source.tool).toBe('claude-code');
        expect(e.session.id).toBe('abc123-def');
        if (e.step?.summary) expect(e.step.summary.length).toBeLessThanOrEqual(200);
      }
    });
  }
});

describe('translation details', () => {
  it('PreToolUse Bash rm is step.start, execute, non reversible', () => {
    const [e] = translate(load('pre-bash.json'));
    expect(e?.kind).toBe('step.start');
    expect(e?.step).toMatchObject({ action: 'Bash', category: 'execute', target: 'rm -rf dist', reversible: false });
    expect(e?.session.project).toBe('demo');
  });
  it('targets for Write/Grep/WebFetch', () => {
    expect(translate(load('pre-write.json'))[0]?.step).toMatchObject({ category: 'write', target: '/home/u/demo/src/a.ts', reversible: false });
    expect(translate(load('pre-grep.json'))[0]?.step).toMatchObject({ category: 'search', target: 'TODO' });
    expect(translate(load('pre-webfetch.json'))[0]?.step).toMatchObject({ category: 'read', target: 'https://example.com/docs' });
  });
  it('PostToolUse status', () => {
    expect(translate(load('post-edit.json'))[0]?.step?.status).toBe('ok');
    expect(translate(load('post-bash-error.json'))[0]?.step?.status).toBe('error');
  });
  it('TodoWrite adds plan.update', () => {
    const ev = translate(load('post-todowrite.json'));
    expect(ev.map((e) => e.kind)).toEqual(['step.end', 'plan.update']);
    expect(ev[1]?.plan?.nodes.map((n) => n.state)).toEqual(['done', 'active', 'pending']);
  });
  it('session and subagent mapping', () => {
    expect(translate(load('session-start.json'))[0]).toMatchObject({ kind: 'session.start', agent: { model: 'claude-opus-5-5' } });
    expect(translate(load('session-end.json'))[0]?.kind).toBe('session.end');
    expect(translate(load('subagent-stop.json'))[0]).toMatchObject({ kind: 'handoff', agent: { id: 'agent-7', role: 'Explore' } });
  });
  it('redacts secrets in prompts', () => {
    const s = JSON.stringify(translate(load('user-prompt.json')));
    expect(s).not.toContain('sk-ant-api03-AAAA');
  });
  it('unknown events yield nothing', () => {
    expect(translate({ hook_event_name: 'Whatever' })).toEqual([]);
  });
});

describe('contract: shell is always execute', () => {
  it('Bash and PowerShell map to execute even when running tests', () => {
    for (const tool of ['Bash', 'PowerShell']) {
      const [e] = translate({ ...load('pre-bash.json'), tool_name: tool, tool_input: { command: 'rm -rf tests && npm test' } });
      expect(e?.step?.category).toBe('execute');
    }
  });
});
