import { describe, expect, it } from 'vitest';
import {
  BUILDINGS, TOWER, agentName, dialogueText, emoteFor, findPath, isNight, isWalkable, layoutSpots, stationForAgent, worldAgents, wrap,
  type WorldAgent,
} from '../src/index.js';

const agent = (over: Partial<WorldAgent> = {}): WorldAgent => ({ id: 'a', tool: 'claude-code', sessionId: 's', status: 'working', ...over });

describe('town map', () => {
  it('every house door and the control centre can be reached from the plaza', () => {
    for (const b of BUILDINGS) {
      const front: [number, number] = [b.door[0], b.door[1] + 1];
      expect(isWalkable(...front)).toBe(true);
      const p = findPath([19, 16], front);
      expect(p.length).toBeGreaterThan(2);
      for (const [c, r] of p) expect(isWalkable(c, r)).toBe(true);
    }
    expect(isWalkable(TOWER.door[0], TOWER.door[1] + 1)).toBe(true);
  });

  it('paths move one tile at a time', () => {
    const p = findPath([3, 10], [36, 25]);
    for (let i = 1; i < p.length; i++) expect(Math.abs(p[i]![0] - p[i - 1]![0]) + Math.abs(p[i]![1] - p[i - 1]![1])).toBe(1);
  });

  it('is total for blocked targets', () => {
    expect(findPath([3, 10], [0, 0])).toEqual([[3, 10], [0, 0]]);
  });
});

describe('layout', () => {
  it('sends agents to the right place', () => {
    expect(stationForAgent({ status: 'idle' })).toBe('plaza');
    expect(stationForAgent({ status: 'waiting', category: 'read' })).toBe('tower');
    expect(stationForAgent({ status: 'working', category: 'test' })).toBe('test');
    expect(stationForAgent({ status: 'working', category: 'nope' as never })).toBe('other');
  });

  it('puts agents at the same house on different walkable tiles', () => {
    const list = Array.from({ length: 6 }, (_, i) => agent({ id: `a${i}`, category: 'write' }));
    const spots = layoutSpots(list);
    const cells = [...spots.values()].map((s) => s.cell.join(','));
    expect(new Set(cells).size).toBe(6);
    for (const s of spots.values()) expect(isWalkable(...s.cell)).toBe(true);
  });
});

describe('agents and text', () => {
  it('keys agents by session and drops duplicates', () => {
    const { list, orig } = worldAgents([agent(), agent(), agent({ sessionId: 't' })]);
    expect(list.map((a) => a.id)).toEqual(['s/a', 't/a']);
    expect(orig.get('t/a')).toBe('a');
  });

  it('describes what the agent does without leaking secrets', () => {
    const text = dialogueText(agent({ category: 'read', target: 'src/app/config.ts' }), 'es');
    expect(text).toContain('Leyendo config.ts');
    const leak = dialogueText(agent({ category: 'execute', target: 'curl -H "Authorization: Bearer sk-ant-abcdefghijklmnopqrstuvwxyz0123"' }), 'en');
    expect(leak).not.toContain('sk-ant-abcdefghijklmnopqrstuvwxyz0123');
    expect(agentName({ tool: 'cursor', peer: 'ana' })).toBe('ana: Cursor');
    expect(agentName({ tool: 'claude-code', model: 'claude-opus-4-1' })).toBe('Claude Code · Opus');
    expect(agentName({ tool: 'claude-code', role: 'agentcity-trabajador', parentId: 'main' })).toBe('trabajador · Sonnet');
    expect(agentName({ tool: 'claude-code', role: 'Explore', parentId: 'main' })).toBe('Explore');
  });

  it('emotes, night and wrapping', () => {
    expect(emoteFor({ status: 'waiting' })).toBe('alert');
    expect(emoteFor({ status: 'idle', lastStatus: 'ok' })).toBe('happy');
    expect(emoteFor({ status: 'working' })).toBeUndefined();
    expect(isNight('auto', 22)).toBe(true);
    expect(isNight('day', 22)).toBe(false);
    expect(wrap('uno dos tres cuatro cinco seis', 9)).toEqual(['uno dos', 'tres…']);
  });
});

describe('activity hold', () => {
  it('keeps a short step on screen so the character reaches the house', async () => {
    const { holdActivity } = await import('../src/index.js');
    const held = new Map();
    const read = agent({ category: 'read', target: 'README.md' });
    expect(holdActivity(held, [read], 0)[0]!.status).toBe('working');
    // the Read ended 0.3 s later: still shown working at the Archive
    const idle = agent({ status: 'idle', lastStatus: 'ok' });
    expect(holdActivity(held, [idle], 300)[0]).toMatchObject({ status: 'working', category: 'read', lastStatus: 'ok' });
    // after the hold it goes back to the plaza
    expect(holdActivity(held, [idle], 7000)[0]!.status).toBe('idle');
    // approvals never wait for the hold
    expect(holdActivity(held, [agent({ status: 'waiting' })], 7100)[0]!.status).toBe('waiting');
  });
});

describe('terminal in the town', () => {
  it('bubbles say what the agent does now and the console mirrors its tool calls', async () => {
    const { bubbleText, consoleLine } = await import('../src/index.js');
    expect(bubbleText(agent({ category: 'read', target: 'C:/repo/README.md' }), 'es')).toBe('Leyendo README.md');
    expect(bubbleText(agent({ status: 'waiting', target: 'git push --force' }), 'es')).toBe('¿Apruebas? git push --force');
    expect(bubbleText(agent({ status: 'idle' }), 'es')).toBeUndefined();
    expect(consoleLine({ action: 'Bash', target: 'pnpm test', status: 'error' })).toBe('> Bash pnpm test  ✗');
    expect(consoleLine({ action: 'Read', target: 'C:/repo/README.md', status: 'ok' })).toBe('> Read README.md  ✓');
  });
});
