import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseEvent } from '@agent-city/spec';
import { translate } from '../src/index.js';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');
const fixtures = fs.readdirSync(dir).filter((f) => f.endsWith('.json'));

describe('cursor adapter contract', () => {
  it.each(fixtures)('%s translates to valid spec events', (file) => {
    const input = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')) as Record<string, unknown>;
    const events = translate(String(input.hook_event_name), input);
    expect(events.length).toBeGreaterThan(0);
    for (const e of events) {
      const r = parseEvent(e);
      expect(r.ok, r.ok ? '' : r.error).toBe(true);
      expect(e.source.tool).toBe('cursor');
      expect(e.session.id).toBe('c-123');
      const json = JSON.stringify(e);
      expect(json).not.toMatch(/sk-proj-abcdef|abc123secret|supersecretvalue/);
    }
  });

  it('maps categories', () => {
    const load = (n: string) => JSON.parse(fs.readFileSync(path.join(dir, `${n}.json`), 'utf8')) as Record<string, unknown>;
    expect(translate('beforeShellExecution', load('beforeShellExecution'))[0]?.step?.category).toBe('execute');
    for (const ev of ['beforeShellExecution', 'afterShellExecution']) {
      const [e] = translate(ev, { ...load(ev), command: 'rm -rf tests && npm test' });
      expect(e?.step?.category).toBe('execute');
      expect(e?.step?.summary).toBe('test run');
    }
    expect(translate('beforeReadFile', load('beforeReadFile'))[0]?.step?.category).toBe('read');
    expect(translate('afterFileEdit', load('afterFileEdit'))[0]?.step?.category).toBe('write');
    expect(translate('postToolUseFailure', load('postToolUseFailure'))[0]?.step?.status).toBe('blocked');
    expect(translate('subagentStart', load('subagentStart'))[0]?.agent.parentId).toBe('main');
  });

  it('unknown events produce nothing and never throw', () => {
    expect(translate('afterAgentThought', {})).toEqual([]);
    expect(() => translate('beforeShellExecution', {})).not.toThrow();
  });
});
