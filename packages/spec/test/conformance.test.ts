import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import * as spec from '../src/index.js';
import { checkEventStream, createEvent } from '../src/index.js';
// @ts-expect-error plain ESM script without types
import { SCHEMA_FILE, buildJsonSchema } from '../scripts/gen-schema.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (p: string): string => fs.readFileSync(path.join(here, '..', 'conformance', p), 'utf8');

describe('open standard: JSON Schema', () => {
  it('the published schema matches the zod source of truth (run `pnpm --filter @agent-city/spec schema`)', () => {
    const committed = JSON.parse(fs.readFileSync(SCHEMA_FILE as string, 'utf8'));
    expect(committed).toEqual(JSON.parse(JSON.stringify(buildJsonSchema(spec))));
  });

  it('declares its version and required fields', () => {
    const s = JSON.parse(fs.readFileSync(SCHEMA_FILE as string, 'utf8'));
    expect(s.$id).toBe(`urn:agentcity:schema:agent-event:${spec.SUPPORTED_VERSIONS.at(-1)}`);
    expect(s.required).toEqual(expect.arrayContaining(['v', 'id', 'ts', 'source', 'session', 'agent', 'kind']));
  });
});

describe('conformance kit', () => {
  it('accepts the valid example without issues', () => {
    const r = checkEventStream(read('valid/minimal-session.jsonl'));
    expect(r).toMatchObject({ ok: true, events: 4, errors: 0, warnings: 0 });
  });

  it('reports every broken rule in the invalid example', () => {
    const r = checkEventStream(read('invalid/broken.jsonl'));
    expect(r.ok).toBe(false);
    const rules = r.issues.map((i) => `${i.index}:${i.rule}`);
    expect(rules).toEqual(expect.arrayContaining([
      '1:duplicate-id', '1:secret', '2:schema', '3:reserved-peer', '4:json',
    ]));
    expect(r.issues.find((i) => i.rule === 'secret')!.message).not.toContain('sk-ant');
  });

  it('warns about time going back, end without start and sessions not opened', () => {
    const base = { source: { tool: 't' }, session: { id: 's9' }, agent: { id: 'a' } };
    const lines = [
      createEvent({ ...base, kind: 'step.end', ts: '2026-11-29T10:00:05.000Z' }),
      createEvent({ ...base, kind: 'metric', ts: '2026-11-29T10:00:01.000Z' }),
    ].map((e) => JSON.stringify(e)).join('\n');
    const r = checkEventStream(lines);
    expect(r.ok).toBe(true); // warnings only
    expect(r.issues.map((i) => i.rule).sort()).toEqual(['end-without-start', 'session-start', 'time-order']);
  });

  it('accepts a JSON array as well as JSON Lines', () => {
    const arr = `[${read('valid/minimal-session.jsonl').trim().split('\n').join(',')}]`;
    expect(checkEventStream(arr)).toMatchObject({ ok: true, events: 4 });
  });
});
