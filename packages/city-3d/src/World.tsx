import { useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { GEO, SHADOW_MAT, glow, mat } from './resources.js';
import { useBus } from './bus.js';
import { Bake } from './Bake.js';
import { AVENUE_ANGLE, ROAD_RADIUS, STATIONS, RING_CATEGORIES, stationAngle, hash, type Vec3 } from './stations.js';
import { useLook, type DayNight, type TreeKind } from './theme.js';

/* ------------------------------------------------------------------ day / night */

const C = (s: string) => new THREE.Color(s);
const mix = (dn: DayNight, night: number, out: THREE.Color): THREE.Color => out.copy(C(dn.day)).lerp(C(dn.night), night);

const groundMat = new THREE.MeshLambertMaterial({ color: '#86b46a', flatShading: true });
const roadMat = new THREE.MeshLambertMaterial({ color: '#d9cdb3', flatShading: true });
roadMat.userData.mergeSame = true; // ring road + spokes become one draw call (colour still follows day/night)
const waterMat = new THREE.MeshLambertMaterial({ color: '#2fa7c9', flatShading: true });
const lampMat = new THREE.MeshBasicMaterial({ color: '#fff1c1', toneMapped: false });
const lampGlowMat = new THREE.MeshBasicMaterial({ color: '#ffd98a', toneMapped: false, transparent: true, opacity: 0, depthWrite: false });

export function Lighting({ night }: { night: number }): ReactNode {
  const { theme } = useLook();
  const p = theme.palette;
  const scene = useThree((s) => s.scene);
  const invalidate = useThree((s) => s.invalidate);
  const hemi = useRef<THREE.HemisphereLight>(null);
  const sun = useRef<THREE.DirectionalLight>(null);
  useLayoutEffect(() => {
    const bg = mix(p.sky, night, new THREE.Color());
    scene.background = bg;
    scene.fog = new THREE.Fog(bg, p.water ? 40 : 30, p.water ? 75 : 60);
    mix(p.ground, night, groundMat.color);
    mix(p.road, night, roadMat.color);
    roadMat.emissive.set(p.roadGlow ?? '#000000').multiplyScalar(p.roadGlow ? 0.35 + 0.65 * night : 0);
    if (p.water) mix(p.water, night, waterMat.color);
    lampMat.color.set(night > 0.4 ? p.lamp : '#d8d2c0');
    lampGlowMat.color.set(p.lampGlow);
    lampGlowMat.opacity = 0.35 * night;
    if (hemi.current) {
      mix(p.hemi, night, hemi.current.color);
      hemi.current.intensity = 1.7 - 1.0 * night;
    }
    if (sun.current) {
      sun.current.intensity = 1.5 - 1.2 * night;
      sun.current.color.set(night > 0.5 ? '#9fb4ff' : '#ffe2b8');
    }
    invalidate();
  }, [night, p, scene, invalidate]);
  return <>
    <hemisphereLight ref={hemi} args={['#fff4e0', '#5d7a4a', 1.7]} />
    <directionalLight ref={sun} position={[10, 16, 8]} intensity={1.5} />
  </>;
}

/* ------------------------------------------------------------------ ground and streets */

function spokeTransform(a: number, r0: number, r1: number, width: number): { pos: Vec3; rot: number; scale: Vec3 } {
  const mid = (r0 + r1) / 2;
  return { pos: [Math.cos(a) * mid, 0.02, Math.sin(a) * mid], rot: -a, scale: [r1 - r0, 0.02, width] };
}

export function Ground(): ReactNode {
  const { theme, saver } = useLook();
  const p = theme.palette;
  const island = !!p.water;
  const spokes = useMemo(() => [
    ...RING_CATEGORIES.map((c) => spokeTransform(stationAngle(c), ROAD_RADIUS, 8.3, 0.8)),
    spokeTransform(AVENUE_ANGLE, 1.2, ROAD_RADIUS, 1.0),
  ], []);
  const line = p.roadLineGlow ? glow(p.roadLine) : mat(p.roadLine);
  const dashes = saver ? 12 : 24;
  const plazaX = STATIONS.plaza[0] + 1.6;
  const plazaZ = STATIONS.plaza[2] + 0.6;
  return <Bake deps={`${theme.id}|${saver}`}>
    {island && <>
      <mesh geometry={GEO.disc} material={waterMat} scale={[140, 1, 140]} position={[0, -0.06, 0]} />
      <mesh geometry={GEO.disc} material={mat(p.beach ?? '#efd9a0')} scale={[31, 1, 31]} position={[0, -0.02, 0]} />
    </>}
    <mesh geometry={GEO.disc} material={groundMat} scale={island ? [27, 1, 27] : [34, 1, 34]} position={[0, 0, 0]} />
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.018, 0]} material={roadMat}>
      <ringGeometry args={[ROAD_RADIUS - 0.5, ROAD_RADIUS + 0.5, 48]} />
    </mesh>
    {/* dashed centre line on the ring road */}
    {Array.from({ length: dashes }, (_, i) => {
      const a = (i / dashes) * Math.PI * 2;
      return <mesh key={i} geometry={GEO.box} material={line} position={[Math.cos(a) * ROAD_RADIUS, 0.03, Math.sin(a) * ROAD_RADIUS]}
        rotation={[0, -a + Math.PI / 2, 0]} scale={[0.5, 0.01, p.roadLineGlow ? 0.09 : 0.06]} />;
    })}
    {/* neon: glowing kerbs on both sides of the ring road */}
    {p.roadLineGlow && [ROAD_RADIUS + 0.5, ROAD_RADIUS - 0.5].map((r) => (
      <mesh key={r} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.026, 0]} material={glow(theme.decor.crown)}>
        <ringGeometry args={[r - 0.05, r + 0.05, 48]} />
      </mesh>
    ))}
    {spokes.map((s, i) => <mesh key={i} geometry={GEO.box} material={roadMat} position={s.pos} rotation={[0, s.rot, 0]} scale={s.scale} />)}
    <mesh geometry={GEO.disc} material={mat(p.plaza)} scale={[3.6, 1, 3.0]} position={[STATIONS.plaza[0], 0.025, STATIONS.plaza[2] + 0.3]} />
    {/* fountain in the plaza (no fountain: a snowman instead) */}
    {theme.decor.fountain ? (
      <group position={[plazaX, 0, plazaZ]}>
        <mesh geometry={GEO.cyl} material={mat('#c9c2b0')} scale={[0.7, 0.2, 0.7]} position={[0, 0.1, 0]} />
        <mesh geometry={GEO.cyl} material={glow(p.water ? '#5fd0f0' : p.roadLineGlow ? p.roadLine : '#7fc8e8', 0.85)} scale={[0.58, 0.04, 0.58]} position={[0, 0.21, 0]} />
        <mesh geometry={GEO.cyl6} material={mat('#c9c2b0')} scale={[0.1, 0.5, 0.1]} position={[0, 0.4, 0]} />
      </group>
    ) : (
      <group position={[plazaX, 0, plazaZ]}>
        <mesh geometry={GEO.ball} material={mat('#f7f9fc')} scale={[0.62, 0.58, 0.62]} position={[0, 0.28, 0]} />
        <mesh geometry={GEO.ball} material={mat('#f7f9fc')} scale={[0.44, 0.42, 0.44]} position={[0, 0.72, 0]} />
        <mesh geometry={GEO.ball} material={mat('#f7f9fc')} scale={[0.3, 0.3, 0.3]} position={[0, 1.05, 0]} />
        <mesh geometry={GEO.cone} material={mat('#f08a24')} scale={[0.06, 0.2, 0.06]} position={[0, 1.05, 0.2]} rotation={[Math.PI / 2, 0, 0]} />
        <mesh geometry={GEO.cyl6} material={mat('#c0392b')} scale={[0.34, 0.07, 0.34]} position={[0, 0.9, 0]} />
        <mesh geometry={GEO.cyl6} material={mat('#2b2b2b')} scale={[0.26, 0.22, 0.26]} position={[0, 1.27, 0]} />
      </group>
    )}
  </Bake>;
}

/* ------------------------------------------------------------------ trees, lamps, clouds (instanced) */

function treeSpots(count: number): { pos: Vec3; s: number }[] {
  const out: { pos: Vec3; s: number }[] = [];
  const stationAngles = RING_CATEGORIES.map(stationAngle);
  const clear = (a: number, tol: number) => [...stationAngles, AVENUE_ANGLE].every((b) => {
    const d = Math.abs(((a - b + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
    return d > tol;
  });
  for (let i = 0; out.length < count && i < 400; i++) {
    const h = hash('tree' + i);
    const outer = i % 3 !== 0;
    const r = outer ? 11 + (h % 500) / 100 : 2.6 + (h % 220) / 100;
    const a = ((h >>> 9) % 6283) / 1000;
    if (!clear(a, outer ? 0.22 : 0.5)) continue;
    out.push({ pos: [Math.cos(a) * r, 0, Math.sin(a) * r], s: 0.7 + ((h >>> 3) % 60) / 100 });
  }
  return out;
}

const tmp = new THREE.Object3D();

type Layer = { geo: THREE.BufferGeometry; place: (x: number, z: number, s: number, i: number) => void };

/** Three instanced layers per tree kind (trunk, crown, top); `place` leaves the matrix in `tmp`. Unknown kinds give conifers. */
export function treeLayers(kind: TreeKind | string): [Layer, Layer, Layer] {
  const at = (x: number, y: number, z: number, sx: number, sy: number, sz: number, rx = 0, ry = 0, rz = 0) => {
    tmp.position.set(x, y, z); tmp.rotation.set(rx, ry, rz); tmp.scale.set(sx, sy, sz); tmp.updateMatrix();
  };
  switch (kind) {
    case 'palm': return [
      { geo: GEO.cyl6, place: (x, z, s, i) => at(x, 0.8 * s, z, 0.14 * s, 1.6 * s, 0.14 * s, 0, i, 0.12) },
      { geo: GEO.cone, place: (x, z, s, i) => at(x - 0.19 * s, 1.62 * s, z, 1.7 * s, 0.32 * s, 1.7 * s, Math.PI, i, 0) },
      { geo: GEO.ico, place: (x, z, s) => at(x - 0.19 * s, 1.5 * s, z, 0.28 * s, 0.22 * s, 0.28 * s) },
    ];
    case 'round': return [
      { geo: GEO.cyl6, place: (x, z, s, i) => at(x, 0.3 * s, z, 0.16 * s, 0.6 * s, 0.16 * s, 0, i) },
      { geo: GEO.ico, place: (x, z, s, i) => at(x, 0.95 * s, z, 0.95 * s, 0.85 * s, 0.95 * s, 0, i) },
      { geo: GEO.ico, place: (x, z, s, i) => at(x + 0.2 * s, 1.3 * s, z, 0.5 * s, 0.45 * s, 0.5 * s, 0, i) },
    ];
    case 'neon': return [
      { geo: GEO.cyl6, place: (x, z, s) => at(x, 0.7 * s, z, 0.1 * s, 1.4 * s, 0.1 * s) },
      { geo: GEO.ico, place: (x, z, s, i) => at(x, 1.55 * s, z, 0.4 * s, 0.4 * s, 0.4 * s, 0, i) },
      { geo: GEO.torus, place: (x, z, s, i) => at(x, 1.55 * s, z, 0.75 * s, 0.75 * s, 0.75 * s, 0.3, i, 0) },
    ];
    default: return [
      { geo: GEO.cyl6, place: (x, z, s, i) => at(x, 0.25 * s, z, 0.16 * s, 0.5 * s, 0.16 * s, 0, i) },
      { geo: GEO.cone, place: (x, z, s, i) => at(x, 0.85 * s, z, 0.95 * s, 0.9 * s, 0.95 * s, 0, i) },
      { geo: GEO.cone, place: (x, z, s, i) => at(x, 1.35 * s, z, 0.65 * s, 0.7 * s, 0.65 * s, 0, i) },
    ];
  }
}

function TreeLayer({ layer, spots, material }: { layer: Layer; spots: { pos: Vec3; s: number }[]; material: THREE.Material }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    spots.forEach((t, i) => { layer.place(t.pos[0], t.pos[2], t.s, i); m.setMatrixAt(i, tmp.matrix); });
    m.instanceMatrix.needsUpdate = true;
  }, [layer, spots]);
  return <instancedMesh ref={ref} args={[layer.geo, material, spots.length]} raycast={() => null} />;
}

export function Trees(): ReactNode {
  const { theme, saver } = useLook();
  const d = theme.decor;
  const count = d.tree === 'none' ? 0 : Math.max(0, Math.min(200, Math.round(saver ? d.trees / 2 : d.trees)));
  const spots = useMemo(() => treeSpots(count), [count]);
  const layers = useMemo(() => treeLayers(d.tree), [d.tree]);
  if (!spots.length) return null;
  const crownMat = (c: string) => (d.crownGlow ? glow(c) : mat(c));
  const mats = [mat(d.trunk), crownMat(d.crown), crownMat(d.crown2)];
  return <>
    {layers.map((l, k) => <TreeLayer key={`${d.tree}-${k}-${spots.length}`} layer={l} spots={spots} material={mats[k]!} />)}
  </>;
}

export function Lamps(): ReactNode {
  const { saver } = useLook();
  const spots = useMemo(() => {
    const out: Vec3[] = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      if (Math.abs(a - AVENUE_ANGLE) < 0.1) continue;
      out.push([Math.cos(a) * (ROAD_RADIUS + 0.8), 0, Math.sin(a) * (ROAD_RADIUS + 0.8)]);
    }
    out.push([-0.8, 0, 5.2], [0.8, 0, 5.2]);
    return out;
  }, []);
  const posts = useRef<THREE.InstancedMesh>(null);
  const heads = useRef<THREE.InstancedMesh>(null);
  const halos = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    spots.forEach((p, i) => {
      tmp.rotation.set(0, 0, 0);
      tmp.position.set(p[0], 0.6, p[2]); tmp.scale.set(0.07, 1.2, 0.07); tmp.updateMatrix(); posts.current?.setMatrixAt(i, tmp.matrix);
      tmp.position.set(p[0], 1.28, p[2]); tmp.scale.set(0.22, 0.22, 0.22); tmp.updateMatrix(); heads.current?.setMatrixAt(i, tmp.matrix);
      tmp.position.set(p[0], 0.03, p[2]); tmp.scale.set(1.8, 1, 1.8); tmp.updateMatrix(); halos.current?.setMatrixAt(i, tmp.matrix);
    });
    for (const r of [posts, heads, halos]) if (r.current) r.current.instanceMatrix.needsUpdate = true;
  }, [spots, saver]);
  return <>
    <instancedMesh ref={posts} args={[GEO.cyl6, mat('#3b4252'), spots.length]} raycast={() => null} />
    <instancedMesh ref={heads} args={[GEO.ico, lampMat, spots.length]} raycast={() => null} />
    {!saver && <instancedMesh ref={halos} args={[GEO.disc, lampGlowMat, spots.length]} raycast={() => null} />}
  </>;
}

/* ------------------------------------------------------------------ snow */

const FLAKES = 140;
const flakeMat = new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false, transparent: true, opacity: 0.9 });

/** Light snowfall (one instanced draw call). Falls only when a frame is drawn anyway; never requests frames. */
export function Snow({ reduced }: { reduced: boolean }): ReactNode {
  const ref = useRef<THREE.InstancedMesh>(null);
  const seeds = useMemo(() => Array.from({ length: FLAKES }, (_, i) => {
    const h = hash('flake' + i);
    return { x: (h % 3600) / 100 - 18, z: ((h >>> 8) % 3200) / 100 - 18, y: (h >>> 4) % 12, v: 0.5 + ((h >>> 12) % 50) / 100 };
  }), []);
  const place = (t: number) => {
    const m = ref.current;
    if (!m) return;
    seeds.forEach((f, i) => {
      const y = 12 - (((12 - f.y) + t * f.v) % 12);
      tmp.position.set(f.x + Math.sin(t * 0.7 + i) * 0.3, y, f.z);
      tmp.rotation.set(0, 0, 0);
      tmp.scale.setScalar(0.08);
      tmp.updateMatrix();
      m.setMatrixAt(i, tmp.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
  };
  useLayoutEffect(() => place(0));
  useFrame(({ clock }) => { if (!reduced) place(clock.elapsedTime); });
  return <instancedMesh ref={ref} args={[GEO.ico, flakeMat, FLAKES]} raycast={() => null} frustumCulled={false} />;
}

const CLOUDS = 6;
const PUFFS = 3;
const cloudMat = new THREE.MeshLambertMaterial({ color: '#ffffff', flatShading: true, transparent: true, opacity: 0.85 });

/** Slow clouds. They drift only when a frame is drawn anyway; they never request frames. */
export function Clouds({ reduced }: { reduced: boolean }): ReactNode {
  const { theme } = useLook();
  useLayoutEffect(() => { cloudMat.color.set(theme.palette.cloud); }, [theme.palette.cloud]);
  const ref = useRef<THREE.InstancedMesh>(null);
  const seeds = useMemo(() => Array.from({ length: CLOUDS }, (_, i) => {
    const h = hash('cloud' + i);
    // far behind the city and high above it: they drift along the horizon and never sit between camera and city
    return { x: (h % 6000) / 100 - 30, z: -24 - ((h >>> 8) % 1000) / 100, y: 15 + (h % 4), s: 0.45 + ((h >>> 4) % 35) / 100 };
  }), []);
  const place = (t: number) => {
    const m = ref.current;
    if (!m) return;
    seeds.forEach((c, i) => {
      const x = ((c.x + t * 0.12 + 30) % 60 + 60) % 60 - 30;
      for (let k = 0; k < PUFFS; k++) {
        tmp.position.set(x + (k - 1) * 1.1 * c.s, c.y + (k === 1 ? 0.3 : 0), c.z);
        tmp.rotation.set(0, k, 0);
        tmp.scale.set(1.6 * c.s * (k === 1 ? 1.3 : 1), 0.9 * c.s, 1.2 * c.s);
        tmp.updateMatrix();
        m.setMatrixAt(i * PUFFS + k, tmp.matrix);
      }
    });
    m.instanceMatrix.needsUpdate = true;
  };
  useLayoutEffect(() => place(0));
  useFrame(({ clock }) => { if (!reduced) place(clock.elapsedTime); });
  return <instancedMesh ref={ref} args={[GEO.ico, cloudMat, CLOUDS * PUFFS]} raycast={() => null} frustumCulled={false} />;
}

/* ------------------------------------------------------------------ footprints */

const MAX_PRINTS = 96;
const PRINT_LIFE = 2.6;
const printMat = new THREE.MeshBasicMaterial({ color: '#3b3226', transparent: true, opacity: 0.35, depthWrite: false });

/** Ephemeral footprints left by walking avatars (ring buffer, one instanced draw call). */
export function Footprints(): ReactNode {
  const bus = useBus();
  const ref = useRef<THREE.InstancedMesh>(null);
  const invalidate = useThree((s) => s.invalidate);
  const prints = useRef<{ x: number; z: number; h: number; born: number }[]>([]);
  const head = useRef(0);
  const now = useRef(0);
  useEffect(() => {
    bus.emitFootprint = (x, z, h, side) => {
      const p = { x: x + Math.cos(h) * side, z: z - Math.sin(h) * side, h, born: now.current };
      prints.current[head.current] = p;
      head.current = (head.current + 1) % MAX_PRINTS;
    };
    return () => { bus.emitFootprint = () => {}; };
  }, [bus]);
  useFrame(({ clock }) => {
    now.current = clock.elapsedTime;
    const m = ref.current;
    if (!m) return;
    let alive = false;
    for (let i = 0; i < MAX_PRINTS; i++) {
      const p = prints.current[i];
      const age = p ? now.current - p.born : PRINT_LIFE;
      const k = age < PRINT_LIFE ? 1 - age / PRINT_LIFE : 0;
      if (p && k > 0) {
        alive = true;
        tmp.position.set(p.x, 0.035, p.z);
        tmp.rotation.set(0, p.h, 0);
        tmp.scale.set(0.09 * k, 1, 0.15 * k);
      } else {
        tmp.position.set(0, -10, 0);
        tmp.scale.set(0, 0, 0);
      }
      tmp.updateMatrix();
      m.setMatrixAt(i, tmp.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
    if (alive) invalidate();
  });
  return <instancedMesh ref={ref} args={[GEO.disc, printMat, MAX_PRINTS]} raycast={() => null} frustumCulled={false} />;
}

/* ------------------------------------------------------------------ handoff envelopes */

const MAX_ENVELOPES = 8;
const FLIGHT_S = 1.3;

/** Envelopes/parcels that fly in an arc between two avatars on handoff (subagent start and return). */
export function Envelopes(): ReactNode {
  const bus = useBus();
  const invalidate = useThree((s) => s.invalidate);
  const groups = useRef<(THREE.Group | null)[]>([]);
  const flights = useRef<{ from: Vec3; to: Vec3; born: number }[]>([]);
  const clockRef = useRef(0);
  const pendingBirth = useRef(false);
  useEffect(() => {
    bus.sendEnvelope = (from, to) => {
      if (flights.current.length >= MAX_ENVELOPES) flights.current.shift();
      flights.current.push({ from, to, born: -1 });
      pendingBirth.current = true;
      invalidate();
    };
    return () => { bus.sendEnvelope = () => {}; };
  }, [bus, invalidate]);
  useFrame(({ clock }) => {
    clockRef.current = clock.elapsedTime;
    const t = clock.elapsedTime;
    if (pendingBirth.current) { for (const f of flights.current) if (f.born < 0) f.born = t; pendingBirth.current = false; }
    flights.current = flights.current.filter((f) => t - f.born < FLIGHT_S);
    for (let i = 0; i < MAX_ENVELOPES; i++) {
      const g = groups.current[i];
      if (!g) continue;
      const f = flights.current[i];
      g.visible = !!f;
      if (!f) continue;
      const k = (t - f.born) / FLIGHT_S;
      g.position.set(
        f.from[0] + (f.to[0] - f.from[0]) * k,
        1.1 + Math.sin(k * Math.PI) * 1.6,
        f.from[2] + (f.to[2] - f.from[2]) * k,
      );
      g.rotation.set(0, k * Math.PI * 2, Math.sin(k * Math.PI * 4) * 0.3);
    }
    if (flights.current.length) invalidate();
  });
  return <>
    {Array.from({ length: MAX_ENVELOPES }, (_, i) => (
      <group key={i} ref={(g) => { groups.current[i] = g; }} visible={false}>
        <mesh geometry={GEO.box} material={mat('#fffaf0')} scale={[0.34, 0.22, 0.04]} />
        <mesh geometry={GEO.cone} material={mat('#e5484d')} scale={[0.08, 0.05, 0.08]} position={[0, 0, 0.03]} rotation={[Math.PI / 2, 0, 0]} />
      </group>
    ))}
  </>;
}

/* ------------------------------------------------------------------ blob shadows */

const MAX_SHADOWS = 80;

/** Blob shadows of every avatar in one instanced draw call (reads live positions from the scene bus). */
export function Shadows(): ReactNode {
  const bus = useBus();
  const ref = useRef<THREE.InstancedMesh>(null);
  useFrame(() => {
    const m = ref.current;
    if (!m) return;
    let i = 0;
    for (const p of bus.positions.values()) {
      if (i >= MAX_SHADOWS) break;
      tmp.position.set(p.x, 0.015, p.z);
      tmp.rotation.set(0, 0, 0);
      tmp.scale.set(0.6, 1, 0.5);
      tmp.updateMatrix();
      m.setMatrixAt(i++, tmp.matrix);
    }
    m.count = i;
    m.instanceMatrix.needsUpdate = true;
  });
  return <instancedMesh ref={ref} args={[GEO.disc, SHADOW_MAT, MAX_SHADOWS]} raycast={() => null} frustumCulled={false} />;
}
