import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseEvent } from '@agent-city/spec';
import { translate } from '../src/index.js';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');
const fixtures = fs.readdirSync(dir).filter((f) => f.endsWith('.json'));
const load = (n: string) => JSON.parse(fs.readFileSync(path.join(dir, `${n}.json`), 'utf8')) as Record<string, unknown>;

describe('gemini adapter contract', () => {
  it.each(fixtures)('%s translates to valid spec events', (file) => {
    const input = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')) as Record<string, unknown>;
    const events = translate(String(input.hook_event_name), input);
    expect(events.length).toBeGreaterThan(0);
    for (const e of events) {
      const r = parseEvent(e);
      expect(r.ok, r.ok ? '' : r.error).toBe(true);
      expect(e.source.tool).toBe('gemini');
      expect(e.session.id).toBe('g-123');
      expect(JSON.stringify(e)).not.toMatch(/sk-proj-abcdef|abc123secret|supersecretvalue/);
    }
  });

  it('maps categories and targets', () => {
    expect(translate('BeforeTool', load('BeforeTool-shell'))[0]?.step).toMatchObject({ action: 'Shell', category: 'execute', summary: 'test run' });
    expect(translate('BeforeTool', load('BeforeTool-write'))[0]?.step).toMatchObject({ action: 'Write', category: 'write' });
    expect(translate('BeforeTool', load('BeforeTool-mcp'))[0]?.step?.target).toBe('mcp:agentcity/consultar_memoria');
    expect(translate('AfterTool', load('AfterTool-read'))[0]?.step).toMatchObject({ category: 'read', status: 'ok' });
    expect(translate('AfterTool', load('AfterTool-error'))[0]?.step).toMatchObject({ action: 'Edit', status: 'error' });
  });

  it('unknown events produce nothing and never throw', () => {
    expect(translate('BeforeModel', {})).toEqual([]);
    expect(() => translate('BeforeTool', {})).not.toThrow();
  });
});
