import { describe, expect, it } from 'vitest';
import type { AgentEvent } from '@agentcity/spec';
import { agentsFromEvents } from '../src/agents.js';
import { bubbleText, BUBBLE_MAX } from '../src/speech.js';
import { ROAD_RADIUS, STATIONS, routeBetween, routeLength, sampleRoute, layoutSpots, type Vec3 } from '../src/stations.js';
import { animationFor, heldPropFor, poseAt, restPose, isAnimated } from '../src/anim.js';
import { roleKind, uniformForTool } from '../src/style.js';
import { nightness } from '../src/daynight.js';
import { messages } from '../src/i18n.js';
import type { CityAgent } from '../src/types.js';

let n = 0;
function ev(kind: string, extra: Partial<AgentEvent> = {}): AgentEvent {
  n++;
  return {
    v: '0.1', id: `x${n}`, ts: new Date(Date.UTC(2026, 0, 1, 0, 0, n)).toISOString(),
    source: { tool: 'codex' }, session: { id: 's' }, agent: { id: 'a' }, kind, ...extra,
  } as AgentEvent;
}

describe('agentsFromEvents new fields', () => {
  it('fills action, startedAt and lastStatus', () => {
    const s = ev('step.start', { step: { action: 'Edit', category: 'write', target: 'src/cart.ts' } });
    const a = agentsFromEvents([s])[0]!;
    expect(a).toMatchObject({ action: 'Edit', startedAt: s.ts, status: 'working' });
    expect(a.lastStatus).toBeUndefined();
    const ok = agentsFromEvents([s, ev('step.end', { step: { action: 'Edit', category: 'write', status: 'ok' } })])[0]!;
    expect(ok).toMatchObject({ status: 'idle', lastStatus: 'ok', action: 'Edit' });
    expect(ok.startedAt).toBeUndefined();
    const err = agentsFromEvents([s, ev('step.end', { step: { action: 'Edit', category: 'write', status: 'error' } })])[0]!;
    expect(err.lastStatus).toBe('error');
    const deny = agentsFromEvents([
      s, ev('approval.request', { approval: { requestId: 'r' } }), ev('approval.result', { approval: { requestId: 'r', decision: 'deny' } }),
    ])[0]!;
    expect(deny).toMatchObject({ status: 'blocked', lastStatus: 'blocked' });
  });
});

type Speaker = Pick<CityAgent, 'status' | 'category' | 'action' | 'target' | 'lastStatus'>;
const w = (action: string | undefined, category: string, target?: string): Speaker => ({
  status: 'working', category: category as CityAgent['category'],
  ...(action ? { action } : {}), ...(target ? { target } : {}),
});

describe('speech bubbles', () => {
  it('speaks es and en in human language', () => {
    expect(bubbleText(w('Edit', 'write', 'C:\\repo\\src\\cart.ts'), 'es')).toBe('Editando src/cart.ts');
    expect(bubbleText(w('Edit', 'write', 'src/cart.ts'), 'en')).toBe('Editing src/cart.ts');
    expect(bubbleText(w('Bash', 'test', 'npm test'), 'es')).toBe('Ejecutando npm test');
    expect(bubbleText(w('Grep', 'search', 'rounding'), 'es')).toBe("Buscando 'rounding'");
    expect(bubbleText(w('Grep', 'search', 'rounding'), 'en')).toBe("Searching 'rounding'");
    expect(bubbleText(w(undefined, 'read', 'docs/a/b/README.md'), 'en')).toBe('Reading b/README.md');
  });
  it('falls back to the category, and to other for unknown ones', () => {
    expect(bubbleText(w(undefined, 'plan'), 'es')).toBe('Planificando…');
    expect(bubbleText(w('Teleport', 'quantum'), 'en')).toBe('Working…');
  });
  it('covers statuses', () => {
    expect(bubbleText({ status: 'waiting', target: 'rm -rf dist' }, 'es')).toBe('Necesito aprobación: rm -rf dist');
    expect(bubbleText({ status: 'blocked' }, 'en')).toBe('Blocked by policy');
    expect(bubbleText({ status: 'error' }, 'es')).toContain('falló');
    expect(bubbleText({ status: 'idle', lastStatus: 'ok' }, 'es')).toBe('¡Hecho!');
    expect(bubbleText({ status: 'idle' }, 'en')).toBe('');
  });
  it('redacts secrets and clips', () => {
    const key = 'sk-ant-abcdefghijklmnopqrstuvwxyz0123456789';
    const t = bubbleText(w('Bash', 'execute', `curl -H "Authorization: Bearer ${key}" https://x`), 'en');
    expect(t).not.toContain('abcdefghij');
    expect(t.length).toBeLessThanOrEqual(BUBBLE_MAX);
    const long = bubbleText(w('Bash', 'execute', 'x'.repeat(200)), 'es');
    expect(long.length).toBeLessThanOrEqual(BUBBLE_MAX);
    expect(long.endsWith('…')).toBe(true);
    expect(bubbleText(w('Bash', 'execute', 'export API_KEY=supersecretvalue123'), 'es')).not.toContain('supersecretvalue123');
  });
});

describe('routes between stations', () => {
  const cutsTheLawn = (route: Vec3[]): boolean => {
    const L = routeLength(route);
    for (let s = 0; s <= L; s += 0.1) {
      const { pos } = sampleRoute(route, s);
      const r = Math.hypot(pos[0], pos[2]);
      if (r > 1.5 && r < ROAD_RADIUS - 0.6 && Math.abs(pos[0]) > 1) return true; // off the avenue inside the ring
    }
    return false;
  };
  const spotOf = (category: CityAgent['category']) =>
    layoutSpots([{ id: 'a', tool: 't', sessionId: 's', status: 'working', category }]).get('a')!.pos;

  it('follows the ring road instead of a straight line', () => {
    const from = spotOf('search');
    const to = spotOf('execute');
    const r = routeBetween(from, to);
    expect(r[0]).toEqual(from);
    expect(r[r.length - 1]).toEqual(to);
    expect(r.length).toBeGreaterThan(4);
    expect(routeLength(r)).toBeGreaterThan(Math.hypot(to[0] - from[0], to[2] - from[2]));
    expect(cutsTheLawn(r)).toBe(false);
    for (const p of r.slice(1, -1)) expect(Math.abs(Math.hypot(p[0], p[2]) - ROAD_RADIUS)).toBeLessThan(0.05);
  });
  it('reaches the plaza and the tower by the avenue', () => {
    const r = routeBetween(STATIONS.plaza, spotOf('test'));
    expect(r.some((p) => p[2] > 4.5 && Math.abs(p[0]) < 1)).toBe(true);
    expect(cutsTheLawn(r)).toBe(false);
    expect(routeBetween(STATIONS.plaza, [0, 0, 1.5])).toHaveLength(2);
  });
  it('samples positions along the way and finishes', () => {
    const r = routeBetween(STATIONS.plaza, STATIONS.test);
    expect(sampleRoute(r, 0).pos).toEqual([r[0]![0], 0, r[0]![2]]);
    expect(sampleRoute(r, 1e6).done).toBe(true);
    expect(sampleRoute(r, routeLength(r) / 2).done).toBe(false);
    expect(sampleRoute([], 3).done).toBe(true);
  });
});

describe('animation mapping', () => {
  it('maps category and status to an animation, unknown to other', () => {
    expect(animationFor({ status: 'working', category: 'search' })).toBe('work-search');
    expect(animationFor({ status: 'working', category: 'test' })).toBe('work-test');
    expect(animationFor({ status: 'working', category: 'quantum' as never })).toBe('work-other');
    expect(animationFor({ status: 'working' })).toBe('work-other');
    expect(animationFor({ status: 'waiting', category: 'write' })).toBe('waiting');
    expect(animationFor({ status: 'blocked' })).toBe('blocked');
    expect(animationFor({ status: 'error' })).toBe('error');
    expect(animationFor({ status: 'idle' })).toBe('idle');
    expect(animationFor({ status: 'weird' as never })).toBe('idle');
    expect(heldPropFor('work-write')).toBe('hammer');
    expect(heldPropFor('idle')).toBe('none');
  });
  it('poses are finite, move over time and freeze with reduced motion', () => {
    const kinds = ['walk', 'idle', 'celebrate', 'waiting', 'blocked', 'error', 'work-search', 'work-read', 'work-write',
      'work-execute', 'work-test', 'work-plan', 'work-communicate', 'work-other'] as const;
    for (const k of kinds) {
      const a = poseAt(k, 0.3);
      const b = poseAt(k, 1.1);
      for (const v of Object.values(a)) expect(Number.isFinite(v)).toBe(true);
      if (isAnimated(k)) expect(a).not.toEqual(b);
      expect(poseAt(k, 0.3, 0, true)).toEqual(poseAt(k, 9.7, 0, true));
    }
    expect(poseAt('waiting', 0).armRX).toBeLessThan(-2); // hand raised
    expect(restPose().breathe).toBe(1);
  });
});

describe('roles, uniforms, day/night, i18n', () => {
  it('maps roles to archetypes', () => {
    expect(roleKind('main', false)).toBe('director');
    expect(roleKind(undefined, false)).toBe('director');
    expect(roleKind(undefined, true)).toBe('coder');
    expect(roleKind('QA tester', true)).toBe('tester');
    expect(roleKind('code-reviewer', true)).toBe('reviewer');
    expect(roleKind('Explore', true)).toBe('researcher');
  });
  it('gives every tool a uniform', () => {
    expect(uniformForTool('claude-code').shirt).toBe('#d97757');
    expect(uniformForTool('gemini-cli')).toEqual(uniformForTool('gemini'));
    expect(uniformForTool('my-bot')).toEqual(uniformForTool('my-bot'));
  });
  it('computes the night factor', () => {
    expect(nightness('day', 23)).toBe(0);
    expect(nightness('night', 12)).toBe(1);
    expect(nightness('auto', 12)).toBe(0);
    expect(nightness('auto', 2)).toBe(1);
    expect(nightness('auto', 19)).toBeCloseTo(0.5);
  });
  it('has the new texts in es and en', () => {
    expect(messages('es').follow).toBe('Seguir agente');
    expect(messages('en').roles.tester).toBe('tester');
  });
});

describe('scene keys and labels', () => {
  it('keeps agents with the same id in different sessions apart', async () => {
    const { sceneAgents, labelLifts } = await import('../src/City.js');
    const { list, orig } = sceneAgents([
      { id: 'director', tool: 't', sessionId: 's1', status: 'idle' },
      { id: 'coder', tool: 't', sessionId: 's1', status: 'idle', parentId: 'director' },
      { id: 'director', tool: 't', sessionId: 's2', status: 'idle' },
      { id: 'director', tool: 't', sessionId: 's2', status: 'idle' },
    ]);
    expect(list.map((a) => a.id)).toEqual(['s1/director', 's1/coder', 's2/director']);
    expect(list[1]!.parentId).toBe('s1/director');
    expect(orig.get('s2/director')).toBe('director');
    const lifts = labelLifts(list, layoutSpots(list));
    expect(new Set(list.map((a) => lifts.get(a.id))).size).toBeGreaterThan(1);
  });
});
