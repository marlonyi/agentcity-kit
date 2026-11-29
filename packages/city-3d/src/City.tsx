import { useEffect, useMemo, useRef, useState, type CSSProperties, type ElementRef, type ReactNode, type RefObject } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { CityAgent, CityLang, CityProps, CityTimeOfDay } from './types.js';
import { messages, type CityMessages } from './i18n.js';
import { RING_CATEGORIES, STATIONS, layoutSpots, shortTarget, stationForCategory, type Spot, type Vec3 } from './stations.js';
import { BusContext, LabelLayer, createBus, useBus } from './bus.js';
import { Avatar } from './Avatar.js';
import { ControlTower, Station, type StationState } from './Buildings.js';
import { Clouds, Envelopes, Footprints, Ground, Lamps, Lighting, Shadows, Snow, Trees } from './World.js';
import { LookContext, resolveCityTheme, type CityTheme, type CityThemeInput } from './theme.js';
import { FrameCap, useQuality } from './quality.js';
import { DebugStats } from './DebugStats.js';
import { nightness } from './daynight.js';
import { bubbleText } from './speech.js';
import { roleKind } from './style.js';

const MAX_AGENTS = 64;
const TOWER_DOOR: Vec3 = [0, 0, 0.9];

/* ------------------------------------------------------------------ hooks */
function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(mq.matches);
    const on = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, []);
  return reduced;
}

function useNight(mode: CityTimeOfDay): number {
  const calc = () => { const d = new Date(); return nightness(mode, d.getHours() + d.getMinutes() / 60); };
  const [n, setN] = useState(calc);
  useEffect(() => {
    setN(calc());
    if (mode !== 'auto') return undefined;
    const t = setInterval(() => setN(calc()), 60_000);
    return () => clearInterval(t);
  }, [mode]);
  return n;
}

/* ------------------------------------------------------------------ agents */

/**
 * Agent ids are only unique within a session; the city mode shows several sessions at once. Inside the scene every
 * agent is keyed by session + id (parents resolved in the same session); `orig` maps keys back to the public id.
 */
export function sceneAgents(agents: readonly CityAgent[]): { list: CityAgent[]; orig: Map<string, string> } {
  const k = (session: string, id: string) => (session ? `${session}/${id}` : id);
  const orig = new Map<string, string>();
  const list: CityAgent[] = [];
  for (const a of agents) {
    const id = k(a.sessionId, a.id);
    if (orig.has(id)) continue; // exact duplicate: keep the first
    orig.set(id, a.id);
    const { parentId, ...rest } = a;
    list.push({ ...rest, id, ...(parentId ? { parentId: k(a.sessionId, parentId) } : {}) });
  }
  return { list, orig };
}

/** Raises the labels of agents standing close to an earlier one so names and bubbles never overlap. */
export function labelLifts(list: readonly CityAgent[], spots: Map<string, Spot>): Map<string, number> {
  const out = new Map<string, number>();
  const placed: { x: number; z: number; lift: number }[] = [];
  for (const a of list) {
    const p = spots.get(a.id)?.pos ?? STATIONS.plaza;
    let lift = 0;
    for (let guard = 0; guard < 16; guard++) {
      const clash = placed.some((q) => Math.abs(q.x - p[0]) < 1.9 && Math.abs(q.z - p[2]) < 1.6 && Math.abs(q.lift - lift) < 0.5);
      if (!clash) break;
      lift += 0.55;
    }
    placed.push({ x: p[0], z: p[2], lift });
    out.set(a.id, lift);
  }
  return out;
}

type Leaver = { agent: CityAgent; from: Vec3; to: Vec3 };

function Agents({ agents, selectedAgentId, onSelectAgent, reduced, lang, m }: {
  agents: CityAgent[]; selectedAgentId?: string; onSelectAgent?(id: string): void; reduced: boolean; lang: CityLang; m: CityMessages;
}) {
  const bus = useBus();
  const { list, orig } = useMemo(() => {
    const r = sceneAgents(agents);
    return { list: r.list.slice(0, MAX_AGENTS), orig: r.orig };
  }, [agents]);
  const select = onSelectAgent ? (key: string) => onSelectAgent(orig.get(key) ?? key) : undefined;
  const spots = useMemo(() => layoutSpots(list), [list]);
  const prev = useRef<CityAgent[]>([]);
  const spawn = useRef(new Map<string, Vec3>());
  const started = useRef(false);
  const lifts = useMemo(() => labelLifts(list, spots), [list, spots]);
  const [leavers, setLeavers] = useState<Leaver[]>([]);

  useEffect(() => {
    const now = new Set(list.map((a) => a.id));
    const before = new Map(prev.current.map((a) => [a.id, a]));
    const gone: Leaver[] = [];
    for (const a of prev.current) {
      if (now.has(a.id)) continue;
      // subagents walk back to their parent (or the tower) and hand over the result
      if (!reduced && a.parentId) {
        const p = bus.positions.get(a.parentId);
        const me = bus.positions.get(a.id);
        gone.push({ agent: { ...a, status: 'idle' }, from: me ? [me.x, 0, me.z] : TOWER_DOOR, to: p ? [p.x + 0.5, 0, p.z + 0.4] : TOWER_DOOR });
      }
    }
    for (const a of list) {
      if (before.has(a.id) || spawn.current.has(a.id)) continue;
      const parent = a.parentId ? bus.positions.get(a.parentId) : undefined;
      // new agents come out of the control tower; subagents receive an envelope from their parent
      spawn.current.set(a.id, TOWER_DOOR);
      if (parent && !reduced) bus.sendEnvelope([parent.x, 0, parent.z], TOWER_DOOR);
    }
    for (const id of [...spawn.current.keys()]) if (!now.has(id)) spawn.current.delete(id);
    const leaving = new Set(gone.map((g) => g.agent.id));
    for (const id of [...bus.positions.keys()]) if (!now.has(id) && !leaving.has(id)) bus.positions.delete(id);
    prev.current = list;
    started.current = true;
    // an agent that comes back cancels its own exit walk
    setLeavers((l) => (gone.length || l.some((x) => now.has(x.agent.id)) ? [...l, ...gone].filter((x) => !now.has(x.agent.id)) : l));
  }, [list, reduced, bus]);

  return <>
    {list.map((a) => (
      <Avatar key={a.id} agent={a} spot={spots.get(a.id) ?? { pos: STATIONS.plaza, face: 0 }} labelLift={lifts.get(a.id) ?? 0}
        // agents already there when the city opens stand at their spot; later ones walk out of the tower
        spawnAt={spawn.current.get(a.id) ?? (started.current ? TOWER_DOOR : (spots.get(a.id)?.pos ?? STATIONS.plaza))}
        selected={!!selectedAgentId && orig.get(a.id) === selectedAgentId} reduced={reduced} lang={lang} m={m} onSelect={select} />
    ))}
    {leavers.map((l) => {
      const spot: Spot = { pos: l.to, face: 0 };
      const done = () => {
        const p = l.agent.parentId ? bus.positions.get(l.agent.parentId) : undefined;
        bus.sendEnvelope(l.to, p ? [p.x, 0, p.z] : TOWER_DOOR);
        setLeavers((ls) => ls.filter((x) => x !== l));
      };
      return <Avatar key={`leaving-${l.agent.id}`} agent={l.agent} spot={spot} spawnAt={l.from} selected={false}
        reduced={reduced} lang={lang} m={m} onArrive={done} />;
    })}
  </>;
}

/* ------------------------------------------------------------------ camera */

type OrbitControlsImpl = ElementRef<typeof OrbitControls>;

const OVERVIEW_TARGET = new THREE.Vector3(0, 0, 0.6);
const OVERVIEW_POS = new THREE.Vector3(0, 13.5, 15.5);

/** Smoothly follows the focused avatar (keeping the user's orbit angle) or flies back to the city overview. */
function CameraRig({ focusId, reduced, controls }: {
  focusId?: string; reduced: boolean; controls: RefObject<OrbitControlsImpl | null>;
}) {
  const bus = useBus();
  const camera = useThree((s) => s.camera);
  const invalidate = useThree((s) => s.invalidate);
  const flying = useRef(true);
  useEffect(() => { flying.current = true; invalidate(); }, [focusId, invalidate]);
  const desired = useMemo(() => new THREE.Vector3(), []);
  const offset = useMemo(() => new THREE.Vector3(), []);
  useFrame((_, rawDelta) => {
    const c = controls.current;
    if (!c) return;
    const k = reduced ? 1 : Math.min(1, rawDelta * 3);
    const p = focusId ? bus.positions.get(focusId) : undefined;
    if (p) {
      desired.set(p.x, 0.8, p.z);
      offset.copy(camera.position).sub(c.target);
      const dist = offset.length();
      const want = flying.current ? 8 : dist; // zoom in once when focusing, then respect the user's zoom
      offset.setLength(dist + (want - dist) * k);
      c.target.lerp(desired, k);
      camera.position.copy(c.target).add(offset);
      if (flying.current && Math.abs(want - dist) < 0.05) flying.current = false;
      c.update();
      if (c.target.distanceTo(desired) > 0.01 || flying.current) invalidate();
    } else if (flying.current) {
      c.target.lerp(OVERVIEW_TARGET, k);
      camera.position.lerp(OVERVIEW_POS, k);
      c.update();
      if (c.target.distanceTo(OVERVIEW_TARGET) < 0.02 && camera.position.distanceTo(OVERVIEW_POS) < 0.05) flying.current = false;
      else invalidate();
    }
  });
  return null;
}


/* ------------------------------------------------------------------ city */

const srOnly: CSSProperties = {
  position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap',
};

function stationStates(agents: readonly CityAgent[]): Record<string, StationState> {
  const out: Record<string, StationState> = {};
  for (const c of RING_CATEGORIES) out[c] = { active: false, count: 0 };
  for (const a of agents) {
    if (a.status !== 'working' && a.status !== 'error') continue;
    const s = out[stationForCategory(a.category)]!;
    s.count++;
    if (a.status === 'working') s.active = true;
    if (a.status === 'error') s.result = 'error';
    else if (!s.result && a.lastStatus === 'ok') s.result = 'ok';
  }
  return out;
}

/** Everything drawn inside the canvas except camera/controls (exported for scene tests). */
export function CityWorld({ agents, pendingApprovals, lang, m, reduced, night, selectedAgentId, onSelectAgent, theme, saver = false }: {
  agents: CityAgent[]; pendingApprovals: number; lang: CityLang; m: CityMessages; reduced: boolean; night: number;
  selectedAgentId?: string; onSelectAgent?(id: string): void;
  /** Theme id or object (default `pueblo`); `saver` = energy-saving scene (no clouds, footprints or particles). */
  theme?: CityTheme | CityThemeInput | string; saver?: boolean;
}): ReactNode {
  const stations = useMemo(() => stationStates(agents), [agents]);
  const resolved = useMemo(() => resolveCityTheme(theme), [theme]);
  const look = useMemo(() => ({ theme: resolved, saver }), [resolved, saver]);
  const dusk = Math.max(night, Math.min(1, Math.max(0, resolved.palette.minNight ?? 0)));
  return <LookContext.Provider value={look}>
      <Lighting night={dusk} />
      <Ground />
      <Trees />
      <Lamps />
      {!saver && resolved.decor.clouds && <Clouds reduced={reduced} />}
      {!saver && resolved.decor.particles === 'snow' && <Snow reduced={reduced} />}
      {!saver && <Footprints />}
      <Envelopes />
      {RING_CATEGORIES.map((c) => (
        <Station key={c} category={c} label={m.stations[c]} state={stations[c]!} reduced={reduced} />
      ))}
      <ControlTower pending={pendingApprovals} reduced={reduced} m={m} />
      <Agents agents={agents} selectedAgentId={selectedAgentId} onSelectAgent={onSelectAgent} reduced={reduced} lang={lang} m={m} />
      <Shadows />
  </LookContext.Provider>;
}

/**
 * The 3D city. Renders on demand: frames are drawn only when props change or an animation is visible
 * (someone walking or working, approvals pending, footprints fading, camera moving). An idle city draws 0 frames.
 */
export function City({
  agents, pendingApprovals = 0, lang = 'es', onSelectAgent, selectedAgentId, focusAgentId, timeOfDay = 'auto', debugStats = false, theme, quality = 'auto',
}: CityProps): ReactNode {
  const m = messages(lang);
  const reduced = usePrefersReducedMotion();
  const night = useNight(timeOfDay);
  const q = useQuality(quality);
  const saver = q === 'saver';
  const labels = useRef<HTMLDivElement>(null);
  const stats = useRef<HTMLDivElement>(null);
  const controls = useRef<OrbitControlsImpl | null>(null);
  const bus = useMemo(createBus, []);
  const [follow, setFollow] = useState(false);
  const selectedExists = !!selectedAgentId && agents.some((a) => a.id === selectedAgentId);
  const focusPublic = focusAgentId ?? (follow && selectedExists ? selectedAgentId : undefined);
  const focusId = useMemo(() => {
    if (!focusPublic) return undefined;
    for (const [key, id] of sceneAgents(agents).orig) if (id === focusPublic) return key;
    return undefined;
  }, [agents, focusPublic]);
  return (
    <div style={{ position: 'relative', width: '100%', height: '100%', background: '#0e1524' }} role="region" aria-label={m.ariaLabel}
      data-city-theme={typeof theme === 'string' ? theme : theme?.id ?? 'pueblo'} data-city-quality={q}>
      {/* gl options are fixed at creation: switching quality remounts the canvas */}
      <Canvas key={q} frameloop="demand" dpr={saver ? 1 : [1, 1.5]} gl={{ antialias: !saver, powerPreference: 'low-power' }}
        camera={{ position: OVERVIEW_POS.toArray() as Vec3, fov: 45 }} flat
        onPointerMissed={() => { document.body.style.cursor = ''; }}>
        <LabelLayer.Provider value={labels}>
          <BusContext.Provider value={bus}>
            {saver && <FrameCap fps={30} />}
            <CityWorld agents={agents} pendingApprovals={pendingApprovals} lang={lang} m={m} reduced={reduced} night={night}
              selectedAgentId={selectedAgentId} onSelectAgent={onSelectAgent} theme={theme} saver={saver} />
            {debugStats && <DebugStats target={stats} m={m} />}
            <CameraRig focusId={focusId} reduced={reduced} controls={controls} />
            <OrbitControls ref={controls} enablePan={false} minDistance={4} maxDistance={40} minPolarAngle={0.3}
              maxPolarAngle={Math.PI / 2.25} enableDamping={!reduced} target={OVERVIEW_TARGET.toArray() as Vec3} />
          </BusContext.Provider>
        </LabelLayer.Provider>
      </Canvas>
      <div ref={labels} style={{ position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'hidden' }} />
      {debugStats && (
        <div ref={stats} aria-hidden style={{
          position: 'absolute', left: 8, top: 8, background: '#000000b3', color: '#9effa0', font: '11px/1.35 ui-monospace, monospace',
          padding: '4px 6px', borderRadius: 4, pointerEvents: 'none', whiteSpace: 'pre',
        }} />
      )}
      {focusAgentId === undefined && selectedExists && (
        <button type="button" onClick={() => setFollow((f) => !f)} aria-pressed={follow}
          style={{
            position: 'absolute', right: 10, bottom: 10, background: '#1d2230e6', color: '#fff', border: '1px solid #ffffff44',
            borderRadius: 8, padding: '5px 10px', font: '600 12px/1.2 system-ui, sans-serif', cursor: 'pointer',
          }}>
          {follow ? m.overview : m.follow}
        </button>
      )}
      <ul style={srOnly} aria-live="polite">
        {pendingApprovals > 0 && <li>{m.tower}: {m.pending(pendingApprovals)}</li>}
        {agents.map((a, i) => {
          const say = bubbleText(a, lang);
          const where = a.status === 'idle' ? m.plaza : a.status === 'waiting' ? m.tower : m.stations[stationForCategory(a.category)];
          return (
            <li key={`${a.sessionId}/${a.id}/${i}`}>
              {a.role ?? a.id} ({a.tool}, {m.roles[roleKind(a.role, !!a.parentId)]}) · {m.status[a.status]} · {where}
              {a.target ? ` · ${shortTarget(a.target)}` : ''}
              {say ? ` · ${m.says}: ${say}` : ''}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
