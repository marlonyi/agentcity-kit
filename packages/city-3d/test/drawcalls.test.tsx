// @vitest-environment jsdom
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { describe, expect, it } from 'vitest';
import ReactThreeTestRenderer from '@react-three/test-renderer';
import * as THREE from 'three';
import { CityWorld } from '../src/City.js';
import { BusContext, LabelLayer, createBus } from '../src/bus.js';
import { messages } from '../src/i18n.js';
import { AVATAR_SEGMENTS, avatarGeometries, avatarParts } from '../src/avatarModel.js';
import { uniformForTool } from '../src/style.js';
import { RING_CATEGORIES } from '../src/stations.js';
import type { CityAgent } from '../src/types.js';

/** Draw calls the renderer would issue ignoring frustum culling: one per visible, non-empty mesh. */
function countDrawCalls(root: THREE.Object3D): number {
  let n = 0;
  const visit = (o: THREE.Object3D): void => {
    if (!o.visible) return;
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh) {
      const inst = o as THREE.InstancedMesh;
      if (!inst.isInstancedMesh || inst.count > 0) n++;
    }
    for (const c of o.children) visit(c);
  };
  visit(root);
  return n;
}

const TOOLS = ['claude-code', 'cursor', 'codex', 'gemini-cli', 'proxy', 'sdk', 'my-bot'];
const STATUSES: CityAgent['status'][] = ['working', 'working', 'working', 'waiting', 'error', 'blocked', 'idle'];

function tenAgents(): CityAgent[] {
  return Array.from({ length: 10 }, (_, i) => ({
    id: `a${i}`, tool: TOOLS[i % TOOLS.length]!, sessionId: 's', role: i === 0 ? 'main' : ['coder', 'tester', 'reviewer', 'explorer'][i % 4]!,
    ...(i > 0 ? { parentId: 'a0' } : {}),
    status: STATUSES[i % STATUSES.length]!, category: RING_CATEGORIES[i % RING_CATEGORIES.length]!, action: 'Edit', target: `src/f${i}.ts`,
  }));
}

async function renderCity(agents: CityAgent[], opts: { theme?: string; saver?: boolean } = {}) {
  const div = document.createElement('div');
  document.body.appendChild(div);
  const m = messages('es');
  const r = await ReactThreeTestRenderer.create(
    <LabelLayer.Provider value={{ current: div }}>
      <BusContext.Provider value={createBus()}>
        <CityWorld agents={agents} pendingApprovals={2} lang="es" m={m} reduced={false} night={0} selectedAgentId="a1"
          {...(opts.theme ? { theme: opts.theme } : {})} saver={opts.saver ?? false} />
      </BusContext.Provider>
    </LabelLayer.Provider>,
  );
  await r.advanceFrames(5, 0.016);
  return r;
}

describe('draw-call budget', () => {
  it('each avatar is 7 merged meshes (one draw call per rigid segment)', () => {
    const spec = { role: 'tester' as const, uniform: uniformForTool('codex'), skin: '#f1c9a5', held: 'hammer' as const, sad: false };
    const g = avatarGeometries(spec);
    expect(Object.keys(g)).toEqual([...AVATAR_SEGMENTS]);
    expect(AVATAR_SEGMENTS).toHaveLength(7);
    const parts = avatarParts(spec);
    const pieces = Object.values(parts).reduce((n, p) => n + p.length, 0);
    expect(pieces).toBeGreaterThan(25); // detail kept: many pieces...
    for (const s of AVATAR_SEGMENTS) expect(g[s].getAttribute('color').count).toBe(g[s].getAttribute('position').count);
    expect(avatarGeometries({ ...spec })).toBe(g); // ...shared between avatars with the same look
  });

  it('a full city with 10 agents stays under 150 draw calls', async () => {
    const empty = await renderCity([]);
    const base = countDrawCalls(empty.scene.instance);
    await empty.unmount();
    const r = await renderCity(tenAgents());
    const total = countDrawCalls(r.scene.instance);
    const avatarRoots = r.scene.instance.children.length; // sanity: the scene was built
    console.info(`[draw calls] empty city: ${base}, with 10 agents: ${total}`);
    expect(avatarRoots).toBeGreaterThan(10);
    expect(total).toBeLessThan(150);
    expect((total - base) / 10).toBeLessThanOrEqual(9); // per avatar incl. status effects and selection ring
    await r.unmount();
  });

  it('saver mode is stricter: under 120 draw calls with 10 agents, for every built-in theme', async () => {
    for (const theme of ['pueblo', 'neon', 'isla', 'invierno']) {
      const high = await renderCity(tenAgents(), { theme });
      const hi = countDrawCalls(high.scene.instance);
      await high.unmount();
      const r = await renderCity(tenAgents(), { theme, saver: true });
      const total = countDrawCalls(r.scene.instance);
      console.info(`[draw calls] ${theme}: high ${hi}, saver ${total}`);
      expect(hi).toBeLessThan(150);
      expect(total).toBeLessThan(120);
      expect(total).toBeLessThan(hi);
      await r.unmount();
    }
  }, 30_000); // renders 4 themes twice: slow on Windows CI
});
