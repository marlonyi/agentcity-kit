import { describe, expect, it } from 'vitest';
import type { AgentEvent } from '@agentcity/spec';
import { agentsFromEvents } from '../src/agents.js';
import { colorForTool, layoutAgents, shortTarget, stationForAgent, stationForCategory, STATIONS } from '../src/stations.js';
import { messages } from '../src/i18n.js';

let n = 0;
function ev(kind: string, extra: Partial<AgentEvent> & { agentId?: string; sessionId?: string; parentId?: string } = {}): AgentEvent {
  const { agentId = 'a1', sessionId = 's1', parentId, ...rest } = extra;
  n++;
  return {
    v: '0.1', id: `e${n}`, ts: new Date(Date.UTC(2026, 0, 1, 0, 0, n)).toISOString(),
    source: { tool: 'claude-code' }, session: { id: sessionId },
    agent: { id: agentId, role: 'main', ...(parentId ? { parentId } : {}) }, kind, ...rest,
  } as AgentEvent;
}

describe('agentsFromEvents', () => {
  it('returns empty for no events', () => {
    expect(agentsFromEvents([])).toEqual([]);
  });

  it('tracks step lifecycle and approvals', () => {
    const start = ev('session.start');
    const step = ev('step.start', { step: { action: 'Edit', category: 'write', target: 'src/a.ts' } });
    expect(agentsFromEvents([start, step])[0]).toMatchObject({ status: 'working', category: 'write', target: 'src/a.ts', tool: 'claude-code' });
    const req = ev('approval.request', { approval: { requestId: 'r1' } });
    expect(agentsFromEvents([start, step, req])[0]!.status).toBe('waiting');
    const deny = ev('approval.result', { approval: { requestId: 'r1', decision: 'deny' } });
    expect(agentsFromEvents([start, step, req, deny])[0]!.status).toBe('blocked');
    const end = ev('step.end', { step: { action: 'Edit', category: 'write', status: 'ok' } });
    expect(agentsFromEvents([start, step, end])[0]!.status).toBe('idle');
    const err = ev('step.end', { step: { action: 'Edit', category: 'write', status: 'error' } });
    expect(agentsFromEvents([start, step, err])[0]!.status).toBe('error');
  });

  it('sorts by timestamp and does not mutate input', () => {
    const a = ev('session.start');
    const b = ev('step.start', { step: { action: 'Bash', category: 'execute' } });
    const input = [b, a];
    const out = agentsFromEvents(input);
    expect(out[0]!.status).toBe('working');
    expect(input[0]).toBe(b);
  });

  it('maps unknown categories to other and ignores unknown kinds', () => {
    const s = ev('step.start', { step: { action: 'Weird', category: 'teleport' as never } });
    const x = ev('alien.kind');
    const out = agentsFromEvents([s, x]);
    expect(out[0]!.category).toBe('other');
    expect(out[0]!.status).toBe('working');
  });

  it('removes agents of ended sessions and keeps subagent parent', () => {
    const p = ev('session.start');
    const c = ev('step.start', { agentId: 'sub', parentId: 'a1', step: { action: 'Grep', category: 'search' } });
    expect(agentsFromEvents([p, c]).find((a) => a.id === 'sub')!.parentId).toBe('a1');
    const end = ev('session.end');
    const late = ev('step.start', { step: { action: 'Read', category: 'read' } });
    expect(agentsFromEvents([p, c, end, late])).toEqual([]);
  });

  it('redacts secrets in targets', () => {
    const s = ev('step.start', { step: { action: 'Bash', category: 'execute', target: 'curl -H "Authorization: Bearer sk-ant-abcdefghijklmnopqrstuvwxyz0123456789"' } });
    expect(agentsFromEvents([s])[0]!.target).not.toContain('sk-ant-abcdefghijklmnopqrstuvwxyz0123456789');
  });
});

describe('category to station', () => {
  it('maps known categories to themselves', () => {
    for (const c of ['search', 'read', 'write', 'execute', 'test', 'plan', 'communicate', 'other'] as const) {
      expect(stationForCategory(c)).toBe(c);
      expect(STATIONS[c]).toHaveLength(3);
    }
  });
  it('maps unknown, empty and nullish to other', () => {
    expect(stationForCategory('quantum')).toBe('other');
    expect(stationForCategory('')).toBe('other');
    expect(stationForCategory(undefined)).toBe('other');
    expect(stationForCategory(null)).toBe('other');
    expect(stationForCategory('__proto__')).toBe('other');
  });
  it('idle agents go to the plaza, waiting ones queue at the tower', () => {
    expect(stationForAgent({ status: 'idle', category: 'write' })).toBe('plaza');
    expect(stationForAgent({ status: 'waiting', category: 'write' })).toBe('tower');
    expect(stationForAgent({ status: 'working' })).toBe('other');
  });
  it('places agents of one station side by side and subagents at their own station', () => {
    const pos = layoutAgents([
      { id: 'p', tool: 'cursor', sessionId: 's', status: 'working', category: 'test' },
      { id: 'q', tool: 'cursor', sessionId: 's', status: 'working', category: 'test' },
      { id: 'c', tool: 'cursor', sessionId: 's', status: 'working', category: 'read', parentId: 'p' },
    ]);
    const p = pos.get('p')!; const q = pos.get('q')!; const c = pos.get('c')!;
    expect(Math.hypot(p[0] - q[0], p[2] - q[2])).toBeGreaterThan(0.5);
    expect(Math.hypot(p[0] - STATIONS.test[0], p[2] - STATIONS.test[2])).toBeLessThan(2.5);
    expect(Math.hypot(c[0] - STATIONS.read[0], c[2] - STATIONS.read[2])).toBeLessThan(2.5);
  });
});

describe('helpers', () => {
  it('colours tools deterministically', () => {
    expect(colorForTool('claude-code')).toBe(colorForTool('Claude-Code'));
    expect(colorForTool('my-agent')).toBe(colorForTool('my-agent'));
  });
  it('shortens targets', () => {
    expect(shortTarget('C:\\repo\\src\\file.ts')).toBe('file.ts');
    expect(shortTarget('x'.repeat(40)).length).toBe(24);
    expect(shortTarget(undefined)).toBe('');
  });
  it('has es and en texts', () => {
    expect(messages('es').stations.other).toBe('Estación genérica');
    expect(messages('en').stations.other).toBe('Generic station');
    expect(messages('en').pending(2)).toContain('2');
  });
});
