import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseEvent } from '@agent-city/spec';
import { translate } from '../src/index.js';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');
const fixtures = fs.readdirSync(dir).filter((f) => f.endsWith('.json'));
const load = (n: string) => JSON.parse(fs.readFileSync(path.join(dir, `${n}.json`), 'utf8')) as Record<string, unknown>;

describe('codex adapter contract', () => {
  it.each(fixtures)('%s translates to valid spec events', (file) => {
    const input = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')) as Record<string, unknown>;
    const events = translate(String(input.hook_event_name), input);
    expect(events.length).toBeGreaterThan(0);
    for (const e of events) {
      const r = parseEvent(e);
      expect(r.ok, r.ok ? '' : r.error).toBe(true);
      expect(e.source.tool).toBe('codex');
      expect(e.session.id).toBe('x-123');
      expect(JSON.stringify(e)).not.toMatch(/sk-proj-abcdef|abc123secret|supersecretvalue/);
    }
  });

  it('maps categories and targets', () => {
    const [bash] = translate('PreToolUse', load('PreToolUse-bash'));
    expect(bash?.step).toMatchObject({ action: 'Shell', category: 'execute', summary: 'test run' });
    const [patch] = translate('PreToolUse', load('PreToolUse-patch'));
    expect(patch?.step).toMatchObject({ action: 'apply_patch', category: 'write', target: 'src/app.ts' });
    expect(translate('PreToolUse', load('PreToolUse-mcp'))[0]?.step?.target).toBe('mcp:agentcity/consultar_memoria');
    expect(translate('PostToolUse', load('PostToolUse-error'))[0]?.step?.status).toBe('error');
    expect(translate('SubagentStart', load('SubagentStart'))[0]?.agent).toMatchObject({ id: 'a-7', parentId: 'main' });
  });

  it('unknown events produce nothing and never throw', () => {
    expect(translate('PreModelRequest', {})).toEqual([]);
    expect(() => translate('PreToolUse', {})).not.toThrow();
  });
});
