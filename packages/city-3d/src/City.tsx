import { createContext, useContext, useEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode, type CSSProperties, type RefObject } from 'react';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { Html as DreiHtml, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { StepCategory } from '@agentcity/spec';
import type { CityAgent, CityProps } from './types.js';
import { messages, type CityMessages } from './i18n.js';
import {
  RING_CATEGORIES, STATIONS, STATION_COLORS, colorForTool, layoutAgents, shortTarget, type Vec3,
} from './stations.js';

/**
 * Labels are portalled into an overlay div we own instead of the canvas' parent. With drei's default target,
 * unmounting the city (e.g. switching tabs) makes each label's cleanup call removeChild on a node React already
 * detached, which throws NotFoundError.
 */
const LabelLayer = createContext<RefObject<HTMLDivElement | null> | null>(null);
function Html(props: ComponentProps<typeof DreiHtml>): ReactNode {
  const layer = useContext(LabelLayer);
  return <DreiHtml {...props} {...(layer ? { portal: layer as RefObject<HTMLElement> } : {})} />;
}

/* ------------------------------------------------------------------ shared resources */
// One geometry per primitive and one material per colour, shared by the whole scene.
const GEO = {
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 8),
  cone: new THREE.ConeGeometry(0.5, 1, 6),
  ico: new THREE.IcosahedronGeometry(0.5, 0),
  body: new THREE.CylinderGeometry(0.18, 0.28, 0.6, 6).translate(0, 0.3, 0),
  head: new THREE.IcosahedronGeometry(0.2, 0).translate(0, 0.8, 0),
  halo: new THREE.TorusGeometry(0.45, 0.06, 4, 12).rotateX(-Math.PI / 2).translate(0, 0.03, 0),
};
const matCache = new Map<string, THREE.MeshLambertMaterial>();
function mat(color: string): THREE.MeshLambertMaterial {
  let m = matCache.get(color);
  if (!m) {
    m = new THREE.MeshLambertMaterial({ color, flatShading: true });
    matCache.set(color, m);
  }
  return m;
}
const AGENT_MAT = new THREE.MeshLambertMaterial({ flatShading: true });
const HALO_MAT = new THREE.MeshBasicMaterial({ toneMapped: false });
const MAX_AGENTS = 64;

const HALO_COLORS = {
  waiting: new THREE.Color('#f5a623'),
  blocked: new THREE.Color('#e5484d'),
  error: new THREE.Color('#e5484d'),
  selected: new THREE.Color('#ffffff'),
};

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

/* ------------------------------------------------------------------ stations */
type Part = { geo: keyof typeof GEO; pos: Vec3; scale: Vec3; color?: string };

/** Low-poly silhouette for each station, built from a handful of shared primitives. */
function stationParts(c: StepCategory): Part[] {
  const col = STATION_COLORS[c];
  switch (c) {
    case 'search': // library with radar dish
      return [
        { geo: 'box', pos: [0, 0.6, 0], scale: [2.2, 1.2, 1.6] },
        { geo: 'cyl', pos: [0, 1.5, 0], scale: [0.2, 0.6, 0.2], color: '#d8dde6' },
        { geo: 'cone', pos: [0, 2.0, 0], scale: [1.2, 0.4, 1.2], color: col },
      ];
    case 'read': // archive: stacked boxes
      return [
        { geo: 'box', pos: [0, 0.5, 0], scale: [2, 1, 1.4] },
        { geo: 'box', pos: [0, 1.25, 0], scale: [1.6, 0.5, 1.1], color: '#e8d9a8' },
        { geo: 'box', pos: [0, 1.7, 0], scale: [1.2, 0.4, 0.8] },
      ];
    case 'write': // workshop with pitched roof
      return [
        { geo: 'box', pos: [0, 0.6, 0], scale: [2, 1.2, 1.6] },
        { geo: 'cone', pos: [0, 1.6, 0], scale: [1.9, 0.8, 1.9], color: '#8b4a2b' },
      ];
    case 'execute': // factory with chimney
      return [
        { geo: 'box', pos: [0, 0.5, 0], scale: [2.4, 1, 1.6] },
        { geo: 'cyl', pos: [0.7, 1.4, 0], scale: [0.4, 1.8, 0.4], color: '#5a5e68' },
        { geo: 'box', pos: [-0.4, 1.1, 0], scale: [1, 0.3, 1.2], color: '#2a2d33' },
      ];
    case 'test': // lab: dome
      return [
        { geo: 'cyl', pos: [0, 0.4, 0], scale: [2, 0.8, 2] },
        { geo: 'ico', pos: [0, 1.0, 0], scale: [1.6, 1.2, 1.6], color: '#bff0dc' },
      ];
    case 'plan': // blueprint tower
      return [
        { geo: 'box', pos: [0, 1.2, 0], scale: [1, 2.4, 1] },
        { geo: 'box', pos: [0, 2.6, 0], scale: [1.4, 0.3, 1.4], color: '#e6f3fa' },
      ];
    case 'communicate': // antenna
      return [
        { geo: 'cyl', pos: [0, 0.2, 0], scale: [1.8, 0.4, 1.8], color: '#d8d2c4' },
        { geo: 'cone', pos: [0, 1.6, 0], scale: [0.5, 2.6, 0.5] },
        { geo: 'ico', pos: [0, 3.0, 0], scale: [0.4, 0.4, 0.4], color: '#ffe08a' },
      ];
    default: // generic station: simple kiosk
      return [
        { geo: 'box', pos: [0, 0.5, 0], scale: [1.6, 1, 1.6] },
        { geo: 'box', pos: [0, 1.15, 0], scale: [1.9, 0.2, 1.9], color: '#6d7278' },
      ];
  }
}

function Station({ category, label }: { category: StepCategory; label: string }) {
  const p = STATIONS[category];
  const parts = useMemo(() => stationParts(category), [category]);
  return (
    <group position={p} rotation={[0, -Math.atan2(p[2], p[0]) - Math.PI / 2, 0]}>
      {parts.map((part, i) => (
        <mesh key={i} geometry={GEO[part.geo]} material={mat(part.color ?? STATION_COLORS[category])}
          position={part.pos} scale={part.scale} />
      ))}
      <Html position={[0, 3.4, 0]} center zIndexRange={[10, 0]} style={{ pointerEvents: 'none' }}>
        <div style={labelStyle('#ffffffcc', '#1d2230')}>{label}</div>
      </Html>
    </group>
  );
}

function ControlTower({ pending, reduced, m }: { pending: number; reduced: boolean; m: CityMessages }) {
  const beacon = useMemo(() => new THREE.MeshLambertMaterial({ color: '#4a5263', emissive: '#000000', flatShading: true }), []);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => () => beacon.dispose(), [beacon]);
  useEffect(() => {
    beacon.emissive.set(pending > 0 ? '#f5a623' : '#000000');
    beacon.color.set(pending > 0 ? '#ffcf70' : '#4a5263');
    beacon.emissiveIntensity = 1;
    invalidate();
  }, [pending, beacon, invalidate]);
  useFrame(({ clock }) => {
    if (pending <= 0 || reduced) return;
    beacon.emissiveIntensity = 0.4 + 0.6 * (0.5 + 0.5 * Math.sin(clock.elapsedTime * 6));
    invalidate(); // keep animating only while approvals are pending
  });
  return (
    <group position={STATIONS.tower}>
      <mesh geometry={GEO.cyl} material={mat('#c9ced8')} position={[0, 1.5, 0]} scale={[1.2, 3, 1.2]} />
      <mesh geometry={GEO.cyl} material={mat('#3b4252')} position={[0, 3.2, 0]} scale={[1.8, 0.4, 1.8]} />
      <mesh geometry={GEO.ico} material={beacon} position={[0, 3.8, 0]} scale={[0.9, 0.9, 0.9]} />
      <Html position={[0, 4.8, 0]} center zIndexRange={[10, 0]} style={{ pointerEvents: 'none' }}>
        <div style={labelStyle(pending > 0 ? '#f5a623' : '#ffffffcc', '#1d2230')}>
          {m.tower}{pending > 0 ? ` · ${m.pending(pending)}` : ''}
        </div>
      </Html>
    </group>
  );
}

/* ------------------------------------------------------------------ agents */
const tmpObj = new THREE.Object3D();
const tmpColor = new THREE.Color();

function Agents({ agents, selectedAgentId, onSelectAgent, reduced, m }: {
  agents: CityAgent[]; selectedAgentId?: string; onSelectAgent?(id: string): void; reduced: boolean; m: CityMessages;
}) {
  const list = useMemo(() => agents.slice(0, MAX_AGENTS), [agents]);
  const targets = useMemo(() => layoutAgents(list), [list]);
  const current = useRef(new Map<string, THREE.Vector3>());
  const body = useRef<THREE.InstancedMesh>(null);
  const head = useRef<THREE.InstancedMesh>(null);
  const halo = useRef<THREE.InstancedMesh>(null);
  const labels = useRef(new Map<string, THREE.Group>());
  const invalidate = useThree((s) => s.invalidate);

  // Colours change only with props.
  useEffect(() => {
    list.forEach((a, i) => {
      tmpColor.set(colorForTool(a.tool));
      body.current?.setColorAt(i, tmpColor);
      head.current?.setColorAt(i, tmpColor.clone().offsetHSL(0, 0, 0.15));
      const hc = a.status === 'waiting' ? HALO_COLORS.waiting
        : a.status === 'blocked' || a.status === 'error' ? HALO_COLORS.error
          : HALO_COLORS.selected;
      halo.current?.setColorAt(i, hc);
    });
    for (const r of [body, head, halo]) {
      if (!r.current) continue;
      r.current.count = list.length;
      if (r.current.instanceColor) r.current.instanceColor.needsUpdate = true;
    }
    // drop positions of agents that left
    const ids = new Set(list.map((a) => a.id));
    for (const k of current.current.keys()) if (!ids.has(k)) current.current.delete(k);
    invalidate();
  }, [list, invalidate]);

  useEffect(() => { invalidate(); }, [selectedAgentId, reduced, invalidate]);

  useFrame(({ clock }, delta) => {
    let animating = false;
    const step = Math.min(1, delta * 3);
    list.forEach((a, i) => {
      const tgt = targets.get(a.id) ?? [0, 0, 0];
      let cur = current.current.get(a.id);
      if (!cur) {
        // new agents appear at the plaza and walk out
        cur = reduced ? new THREE.Vector3(...tgt) : new THREE.Vector3(STATIONS.plaza[0], 0, STATIONS.plaza[2]);
        current.current.set(a.id, cur);
      }
      const dx = tgt[0] - cur.x;
      const dz = tgt[2] - cur.z;
      const dist = Math.hypot(dx, dz);
      let bob = 0;
      let heading = 0;
      if (reduced || dist < 0.02) {
        cur.set(tgt[0], 0, tgt[2]); // teleport when motion is reduced
      } else {
        cur.x += dx * step;
        cur.z += dz * step;
        heading = Math.atan2(dx, dz);
        bob = Math.abs(Math.sin(clock.elapsedTime * 12)) * 0.08;
        animating = true;
      }
      const s = a.parentId ? 0.6 : 1; // subagents are smaller
      tmpObj.position.set(cur.x, bob, cur.z);
      tmpObj.rotation.set(0, heading, 0);
      tmpObj.scale.setScalar(s);
      tmpObj.updateMatrix();
      body.current?.setMatrixAt(i, tmpObj.matrix);
      head.current?.setMatrixAt(i, tmpObj.matrix);

      const flagged = a.status === 'waiting' || a.status === 'blocked' || a.status === 'error';
      const selected = a.id === selectedAgentId;
      let hs = flagged || selected ? s : 0;
      if (a.status === 'waiting' && !reduced) {
        hs *= 1 + 0.15 * Math.sin(clock.elapsedTime * 5);
        animating = true;
      }
      tmpObj.position.set(cur.x, 0, cur.z);
      tmpObj.rotation.set(0, 0, 0);
      tmpObj.scale.set(hs, 1, hs);
      tmpObj.updateMatrix();
      halo.current?.setMatrixAt(i, tmpObj.matrix);

      labels.current.get(a.id)?.position.set(cur.x, 0, cur.z);
    });
    for (const r of [body, head, halo]) if (r.current) r.current.instanceMatrix.needsUpdate = true;
    if (animating) invalidate();
  });

  const onClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    const a = e.instanceId !== undefined ? list[e.instanceId] : undefined;
    if (a) onSelectAgent?.(a.id);
  };
  const setCursor = (c: string) => () => { document.body.style.cursor = c; };

  return (
    <>
      <instancedMesh ref={body} args={[GEO.body, AGENT_MAT, MAX_AGENTS]} onClick={onClick}
        onPointerOver={setCursor('pointer')} onPointerOut={setCursor('')} frustumCulled={false} />
      <instancedMesh ref={head} args={[GEO.head, AGENT_MAT, MAX_AGENTS]} onClick={onClick} frustumCulled={false} />
      <instancedMesh ref={halo} args={[GEO.halo, HALO_MAT, MAX_AGENTS]} frustumCulled={false} raycast={() => null} />
      {list.map((a) => {
        const color = a.status === 'waiting' ? '#f5a623' : a.status === 'blocked' || a.status === 'error' ? '#e5484d' : '#ffffffdd';
        const target = shortTarget(a.target);
        return (
          <group key={a.id} ref={(g) => { if (g) labels.current.set(a.id, g); else labels.current.delete(a.id); }}>
            <Html position={[0, a.parentId ? 0.9 : 1.35, 0]} center zIndexRange={[20, 10]}>
              <button type="button" onClick={() => onSelectAgent?.(a.id)}
                aria-pressed={a.id === selectedAgentId}
                title={`${a.role ?? a.id} · ${a.tool} · ${m.status[a.status]}`}
                style={{ ...labelStyle(color, '#1d2230'), cursor: 'pointer', border: a.id === selectedAgentId ? '1px solid #fff' : 'none' }}>
                {a.role ?? (a.parentId ? m.subagent : a.tool)}{target ? ` · ${target}` : ''}
              </button>
            </Html>
          </group>
        );
      })}
    </>
  );
}

/* ------------------------------------------------------------------ city */
function labelStyle(bg: string, fg: string): CSSProperties {
  return {
    background: bg, color: fg, font: '600 11px/1.2 system-ui, sans-serif', padding: '2px 6px',
    borderRadius: 4, whiteSpace: 'nowrap', userSelect: 'none',
  };
}

const srOnly: CSSProperties = {
  position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap',
};

/** The 3D city. Renders on demand: frames are drawn only when props change or an animation is active. */
export function City({ agents, pendingApprovals = 0, lang = 'es', onSelectAgent, selectedAgentId }: CityProps): ReactNode {
  const m = messages(lang);
  const reduced = usePrefersReducedMotion();
  const labels = useRef<HTMLDivElement>(null);
  return (
    <div style={{ position: 'relative', width: '100%', height: '100%' }} role="region" aria-label={m.ariaLabel}>
      <Canvas frameloop="demand" dpr={[1, 1.5]} gl={{ antialias: true, powerPreference: 'low-power' }}
        camera={{ position: [0, 16, 18], fov: 45 }} flat>
        <LabelLayer.Provider value={labels}>
        <color attach="background" args={['#cfe3ee']} />
        <hemisphereLight args={['#ffffff', '#8aa07a', 1.6]} />
        <directionalLight position={[8, 14, 6]} intensity={1.4} />
        <mesh rotation={[-Math.PI / 2, 0, 0]} material={mat('#a7c98f')}>
          <circleGeometry args={[14, 24]} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]} material={mat('#d9cfb8')}>
          <ringGeometry args={[5.5, 6.5, 24]} />
        </mesh>
        <mesh position={[STATIONS.plaza[0], 0.02, STATIONS.plaza[2]]} rotation={[-Math.PI / 2, 0, 0]} material={mat('#e8e0cc')}>
          <circleGeometry args={[1.8, 12]} />
        </mesh>
        {RING_CATEGORIES.map((c) => <Station key={c} category={c} label={m.stations[c]} />)}
        <ControlTower pending={pendingApprovals} reduced={reduced} m={m} />
        <Agents agents={agents} selectedAgentId={selectedAgentId} onSelectAgent={onSelectAgent} reduced={reduced} m={m} />
        <OrbitControls enablePan={false} minDistance={10} maxDistance={40} minPolarAngle={0.3}
          maxPolarAngle={Math.PI / 2.3} enableDamping={!reduced} target={[0, 0, 0]} />
        </LabelLayer.Provider>
      </Canvas>
      <div ref={labels} style={{ position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'hidden' }} />
      <ul style={srOnly} aria-live="polite">
        {pendingApprovals > 0 && <li>{m.tower}: {m.pending(pendingApprovals)}</li>}
        {agents.map((a) => (
          <li key={a.id}>
            {a.role ?? a.id} ({a.tool}) · {m.status[a.status]}
            {a.status !== 'idle' ? ` · ${m.stations[a.category ?? 'other'] ?? m.stations.other}` : ` · ${m.plaza}`}
            {a.target ? ` · ${shortTarget(a.target)}` : ''}
          </li>
        ))}
      </ul>
    </div>
  );
}
