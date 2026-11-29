import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { StepCategory } from '@agentcity/spec';
import { GEO, glow, mat } from './resources.js';
import { Html } from './bus.js';
import { Bake } from './Bake.js';
import { STATIONS, STATION_COLORS } from './stations.js';
import { useLook, type CityTheme } from './theme.js';
import type { CityMessages } from './i18n.js';

export type StationState = { active: boolean; count: number; result?: 'ok' | 'error' };

export type BuildingAnim = (t: number, root: THREE.Object3D) => void;
type Anim = BuildingAnim;

/** Props every building shape receives. `body` replaces the main house of a classic building (its work props stay). */
export type BuildingProps = { on: boolean; result?: 'ok' | 'error'; wall: string; accent: string; body?: ReactNode };

/** Finds named children once and returns an animator closure. */
const byName = (root: THREE.Object3D, n: string): THREE.Object3D[] => {
  const out: THREE.Object3D[] = [];
  root.traverse((o) => { if (o.name === n) out.push(o); });
  return out;
};

function Windows({ on, y = 0.75, z = 0.81, xs = [-0.55, 0.55] }: { on: boolean; y?: number; z?: number; xs?: number[] }) {
  const { theme } = useLook();
  const m = on ? glow(theme.palette.windowOn) : mat(theme.palette.windowOff);
  return <>{xs.map((x) => <mesh key={x} geometry={GEO.box} material={m} scale={[0.36, 0.36, 0.04]} position={[x, y, z]} />)}</>;
}

function Door({ z = 0.81 }: { z?: number }) {
  return <mesh geometry={GEO.box} material={mat('#5a3d2b')} scale={[0.4, 0.62, 0.05]} position={[0, 0.31, z]} />;
}

/* --------------------------------------------------------------- per-category buildings */

function Library({ on, wall, accent, body }: BuildingProps) {
  return <>
    {body ?? <>
      <mesh geometry={GEO.box} material={mat(wall)} scale={[2.3, 1.3, 1.6]} position={[0, 0.65, 0]} />
      <mesh geometry={GEO.box} material={mat(accent)} scale={[2.5, 0.18, 1.8]} position={[0, 1.38, 0]} />
      {[-0.9, -0.3, 0.3, 0.9].map((x) => <mesh key={x} geometry={GEO.cyl6} material={mat('#f7f3ea')} scale={[0.12, 1.2, 0.12]} position={[x, 0.6, 0.88]} />)}
      <Windows on={on} xs={[-0.6, 0.6]} />
      <Door />
      {/* radar on the roof */}
      <group position={[0.5, 1.5, 0]}>
        <mesh geometry={GEO.cyl6} material={mat('#c9ced8')} scale={[0.08, 0.4, 0.08]} position={[0, 0.2, 0]} />
        <group name="radar" position={[0, 0.45, 0]}>
          <Bake deps={on}>
            <mesh geometry={GEO.cone} material={mat('#dfe6f2')} scale={[0.7, 0.22, 0.7]} rotation={[Math.PI * 0.75, 0, 0]} />
            <mesh geometry={GEO.ico} material={on ? mat('#7fd4ff') : mat('#7f8aa0')} scale={[0.08, 0.08, 0.08]} position={[0, 0.06, 0.12]} />
          </Bake>
        </group>
      </group>
    </>}
    {/* book piles at the door */}
    <group position={[0.95, 0, 1.25]}>
      <mesh geometry={GEO.box} material={mat('#8b3a3a')} scale={[0.36, 0.1, 0.26]} position={[0, 0.05, 0]} />
      <mesh geometry={GEO.box} material={mat('#3a6b8b')} scale={[0.32, 0.1, 0.24]} position={[0, 0.15, 0]} rotation={[0, 0.2, 0]} />
      <mesh name="page" geometry={GEO.box} material={mat('#f4ecd8')} scale={[0.15, 0.01, 0.22]} position={[0.08, 0.21, 0]} />
    </group>
  </>;
}
const libraryAnim: Anim = (t, root) => {
  for (const r of byName(root, 'radar')) r.rotation.y = t * 1.6;
  for (const p of byName(root, 'page')) p.rotation.z = -Math.abs(Math.sin(t * 2.5)) * Math.PI * 0.9;
};

function Archive({ on, wall, accent, body }: BuildingProps) {
  return <>
    {body ?? <>
      <mesh geometry={GEO.box} material={mat(wall)} scale={[2.1, 1.1, 1.5]} position={[0, 0.55, 0]} />
      <mesh geometry={GEO.box} material={mat(accent)} scale={[1.7, 0.5, 1.2]} position={[0, 1.35, 0]} />
      <mesh geometry={GEO.box} material={mat('#a8831a')} scale={[1.3, 0.35, 0.9]} position={[0, 1.78, 0]} />
      <Windows on={on} z={0.76} xs={[-0.6, 0.6]} y={0.7} />
      <Door z={0.76} />
    </>}
    {/* filing cabinet with drawers */}
    <group position={[-0.95, 0, 1.15]}>
      <mesh geometry={GEO.box} material={mat('#7d8794')} scale={[0.45, 0.9, 0.4]} position={[0, 0.45, 0]} />
      {[0.2, 0.48, 0.76].map((y, i) => (
        <mesh key={y} name={i === 2 ? 'drawer' : undefined} geometry={GEO.box} material={mat('#9aa5b3')} scale={[0.4, 0.22, 0.38]} position={[0, y, 0.03]} />
      ))}
      <mesh name="folder" geometry={GEO.box} material={mat('#e6b84a')} scale={[0.3, 0.2, 0.02]} position={[0, 0.95, 0.1]} />
    </group>
  </>;
}
const archiveAnim: Anim = (t, root) => {
  const k = (Math.sin(t * 1.8) + 1) / 2;
  for (const d of byName(root, 'drawer')) d.position.z = 0.03 + 0.25 * k;
  for (const f of byName(root, 'folder')) { f.position.y = 0.85 + 0.25 * k; f.position.z = 0.1 + 0.25 * k; }
};

function Workshop({ on, wall, accent, body }: BuildingProps) {
  return <>
    {body ?? <>
      <mesh geometry={GEO.box} material={mat(wall)} scale={[2.1, 1.2, 1.6]} position={[0, 0.6, 0]} />
      <mesh geometry={GEO.cone} material={mat(accent === STATION_COLORS.write ? '#9c4f2e' : accent)} scale={[2.2, 0.9, 2]} position={[0, 1.65, 0]} rotation={[0, Math.PI / 6, 0]} />
      <Windows on={on} xs={[-0.6, 0.6]} />
      <Door />
    </>}
    {/* workbench with the piece that grows while editing */}
    <group position={[0.75, 0, 1.25]}>
      <mesh geometry={GEO.box} material={mat('#8a5a33')} scale={[0.7, 0.08, 0.45]} position={[0, 0.5, 0]} />
      <mesh geometry={GEO.box} material={mat('#6b4426')} scale={[0.08, 0.5, 0.08]} position={[-0.28, 0.25, 0]} />
      <mesh geometry={GEO.box} material={mat('#6b4426')} scale={[0.08, 0.5, 0.08]} position={[0.28, 0.25, 0]} />
      <mesh name="block" geometry={GEO.box} material={mat(STATION_COLORS.write)} scale={[0.28, 0.1, 0.28]} position={[0, 0.59, 0]} />
      {[0, 1, 2, 3].map((i) => <mesh key={i} name="spark" visible={on} geometry={GEO.ico} material={glow('#ffd34d')} scale={[0.04, 0.04, 0.04]} position={[0, 0.7, 0]} />)}
    </group>
  </>;
}
const workshopAnim: Anim = (t, root) => {
  const g = (t * 0.25) % 1; // the block grows over 4 s then starts again
  for (const b of byName(root, 'block')) { b.scale.y = 0.1 + g * 0.45; b.position.y = 0.54 + b.scale.y / 2; }
  byName(root, 'spark').forEach((s, i) => {
    const k = (t * 3 + i * 0.25) % 1;
    const a = i * 1.7 + Math.floor(t * 3);
    s.position.set(Math.cos(a) * k * 0.35, 0.72 + Math.sin(k * Math.PI) * 0.3, Math.sin(a) * k * 0.35);
    s.scale.setScalar(0.05 * (1 - k));
  });
};

function Factory({ on, wall, accent, body }: BuildingProps) {
  return <>
    {body ?? <>
      <mesh geometry={GEO.box} material={mat(wall)} scale={[2.5, 1.1, 1.6]} position={[0, 0.55, 0]} />
      {[-0.8, 0, 0.8].map((x) => <mesh key={x} geometry={GEO.box} material={mat(accent === STATION_COLORS.execute ? '#8a8f9c' : accent)} scale={[0.8, 0.35, 1.6]} position={[x, 1.25, 0]} rotation={[0, 0, 0.5]} />)}
      <mesh geometry={GEO.cyl} material={mat('#6a6f7a')} scale={[0.4, 1.6, 0.4]} position={[0.85, 1.6, -0.4]} />
      <mesh geometry={GEO.cyl} material={mat('#c0504d')} scale={[0.42, 0.12, 0.42]} position={[0.85, 2.3, -0.4]} />
      {[0, 1, 2].map((i) => <mesh key={i} name="smoke" visible={on} geometry={GEO.ico} material={glow('#d9dde3', 0.75)} position={[0.85, 2.5, -0.4]} />)}
      <Windows on={on} y={0.6} xs={[-0.8, 0.8]} />
      <Door />
      {/* gears on the facade */}
      <mesh name="gear" geometry={GEO.gear} material={mat('#e2b93b')} scale={[0.5, 0.08, 0.5]} position={[-0.35, 0.82, 0.82]} rotation={[Math.PI / 2, 0, 0]} />
      <mesh name="gear2" geometry={GEO.gear} material={mat('#d9a520')} scale={[0.32, 0.08, 0.32]} position={[0.08, 0.92, 0.82]} rotation={[Math.PI / 2, 0, 0]} />
    </>}
    {/* conveyor belt with crates */}
    <group position={[0, 0, 1.3]}>
      <mesh geometry={GEO.box} material={mat('#2e323b')} scale={[2.2, 0.12, 0.38]} position={[0, 0.3, 0]} />
      {[0, 1, 2].map((i) => <mesh key={i} name="crate" geometry={GEO.box} material={mat('#c9945a')} scale={[0.22, 0.2, 0.22]} position={[-0.8 + i * 0.7, 0.46, 0]} />)}
    </group>
    {/* lever the avatar pulls */}
    <group position={[-1.1, 0, 1.0]}>
      <mesh geometry={GEO.box} material={mat('#4a4f58')} scale={[0.22, 0.5, 0.22]} position={[0, 0.25, 0]} />
      <group name="lever" position={[0, 0.5, 0]}>
        <Bake>
          <mesh geometry={GEO.cyl6} material={mat('#9aa3ad')} scale={[0.04, 0.4, 0.04]} position={[0, 0.2, 0]} />
          <mesh geometry={GEO.ico} material={mat('#e5484d')} scale={[0.1, 0.1, 0.1]} position={[0, 0.42, 0]} />
        </Bake>
      </group>
    </group>
  </>;
}
const factoryAnim: Anim = (t, root) => {
  for (const g of byName(root, 'gear')) g.rotation.y = t * 1.5;
  for (const g of byName(root, 'gear2')) g.rotation.y = -t * 2.4;
  for (const l of byName(root, 'lever')) l.rotation.x = Math.sin(t * 2.4) * 0.6;
  byName(root, 'crate').forEach((c, i) => { c.position.x = -1 + ((t * 0.5 + i * 0.7) % 2.1); });
  byName(root, 'smoke').forEach((s, i) => {
    const k = (t * 0.45 + i / 3) % 1;
    s.position.set(0.85 + k * 0.4, 2.45 + k * 1.1, -0.4 - k * 0.2);
    s.scale.setScalar(0.2 + k * 0.35);
  });
};

function Lab({ on, result, wall, accent, body }: BuildingProps) {
  const liquid = result === 'error' ? '#ff5d5d' : result === 'ok' ? '#5be38f' : '#6fd6e8';
  return <>
    {body ?? <>
      <mesh geometry={GEO.cyl} material={mat(wall)} scale={[2.1, 0.9, 2.1]} position={[0, 0.45, 0]} />
      <mesh geometry={GEO.dome} material={glow(on ? '#c6f5e2' : '#a9cfc2', 0.75)} scale={[1.9, 1.5, 1.9]} position={[0, 0.9, 0]} />
      <mesh geometry={GEO.cyl6} material={mat(accent)} scale={[0.1, 0.5, 0.1]} position={[0, 1.85, 0]} />
      <Windows on={on} y={0.5} z={1.02} xs={[-0.55, 0.55]} />
    </>}
    {/* bench with bubbling flasks */}
    <group position={[0.1, 0, 1.4]}>
      <mesh geometry={GEO.box} material={mat('#f2f4f6')} scale={[1.1, 0.08, 0.4]} position={[0, 0.5, 0]} />
      <mesh geometry={GEO.box} material={mat('#c5ccd4')} scale={[1.0, 0.46, 0.35]} position={[0, 0.23, 0]} />
      {[-0.35, 0, 0.35].map((x) => (
        <group key={x} position={[x, 0.54, 0]}>
          <mesh geometry={GEO.cone} material={glow(liquid)} scale={[0.2, 0.22, 0.2]} position={[0, 0.11, 0]} />
          <mesh geometry={GEO.cyl6} material={glow('#dff4fb')} scale={[0.06, 0.14, 0.06]} position={[0, 0.27, 0]} />
          <mesh name="bubble" visible={on} geometry={GEO.ico} material={glow(liquid)} scale={[0.04, 0.04, 0.04]} position={[0, 0.35, 0]} />
        </group>
      ))}
    </group>
  </>;
}
const labAnim: Anim = (t, root) => {
  byName(root, 'bubble').forEach((b, i) => {
    const k = (t * 0.9 + i * 0.37) % 1;
    b.position.set(Math.sin(i * 3 + t * 3) * 0.03, 0.3 + k * 0.45, 0);
    b.scale.setScalar(0.05 * (1 - k * 0.6));
  });
};

function BlueprintTower({ on, wall, accent, body }: BuildingProps) {
  return <>
    {body ?? <>
      <mesh geometry={GEO.box} material={mat(wall)} scale={[1.1, 2.6, 1.1]} position={[0, 1.3, -0.2]} />
      <mesh geometry={GEO.box} material={mat(accent)} scale={[1.5, 0.25, 1.5]} position={[0, 2.7, -0.2]} />
      <mesh geometry={GEO.cone} material={mat(accent === STATION_COLORS.plan ? '#2f6fb0' : accent)} scale={[1.2, 0.6, 1.2]} position={[0, 3.1, -0.2]} rotation={[0, Math.PI / 6, 0]} />
      <Windows on={on} y={1.9} z={0.37} xs={[-0.25, 0.25]} />
      <Windows on={on} y={1.2} z={0.37} xs={[-0.25, 0.25]} />
      <Door z={0.37} />
    </>}
    {/* easel with the blueprint that unrolls while planning */}
    <group position={[0.85, 0, 1.0]} rotation={[0, -0.4, 0]}>
      <mesh geometry={GEO.box} material={mat('#8a5a33')} scale={[0.05, 1.1, 0.05]} position={[-0.35, 0.55, 0]} rotation={[0, 0, -0.08]} />
      <mesh geometry={GEO.box} material={mat('#8a5a33')} scale={[0.05, 1.1, 0.05]} position={[0.35, 0.55, 0]} rotation={[0, 0, 0.08]} />
      <group name="sheet" position={[0, 1.0, 0.04]}>
        <Bake>
          <mesh geometry={GEO.box} material={mat('#2f6fb0')} scale={[0.8, 0.6, 0.02]} position={[0, -0.3, 0]} />
          {[-0.2, -0.35, -0.5].map((y) => <mesh key={y} geometry={GEO.box} material={mat('#cfe8ff')} scale={[0.55, 0.02, 0.025]} position={[0, y, 0]} />)}
          <mesh geometry={GEO.box} material={mat('#cfe8ff')} scale={[0.02, 0.3, 0.025]} position={[0.15, -0.35, 0]} />
        </Bake>
      </group>
      <mesh geometry={GEO.cyl6} material={mat('#e6f3fa')} scale={[0.06, 0.86, 0.06]} position={[0, 1.02, 0.04]} rotation={[0, 0, Math.PI / 2]} />
    </group>
  </>;
}
const planAnim: Anim = (t, root) => {
  const k = Math.min(1, ((t * 0.3) % 1.4)); // unroll, hold, start again
  for (const s of byName(root, 'sheet')) s.scale.y = 0.08 + 0.92 * k;
};

function Antenna({ on, wall, accent, body }: BuildingProps) {
  return <>
    {body ?? <>
      <mesh geometry={GEO.cyl} material={mat('#d8d2c4')} scale={[2.0, 0.35, 2.0]} position={[0, 0.17, 0]} />
      <mesh geometry={GEO.box} material={mat(wall)} scale={[1.2, 0.9, 1.0]} position={[0, 0.8, 0]} />
      <Windows on={on} y={0.85} z={0.51} xs={[-0.3, 0.3]} />
      <mesh geometry={GEO.cone} material={mat(accent)} scale={[0.35, 2.4, 0.35]} position={[0, 2.4, 0]} />
      <mesh geometry={GEO.ico} material={on ? glow('#ffe08a') : mat('#bba066')} scale={[0.3, 0.3, 0.3]} position={[0, 3.65, 0]} />
      {[0, 1, 2].map((i) => (
        <mesh key={i} name="wave" visible={on} geometry={GEO.torus} material={glow('#e7b6ff', 0.55)} position={[0, 3.65, 0]} rotation={[Math.PI / 2, 0, 0]} />
      ))}
    </>}
    {/* the plaza bench where messages are dropped */}
    <mesh geometry={GEO.box} material={mat('#9c6b4a')} scale={[0.9, 0.08, 0.3]} position={[-0.9, 0.4, 1.2]} />
    <mesh name="note" visible={on} geometry={GEO.box} material={mat('#fffdf7')} scale={[0.36, 0.24, 0.02]} position={[0.85, 1.45, 0.9]} />
  </>;
}
const antennaAnim: Anim = (t, root) => {
  byName(root, 'wave').forEach((w, i) => {
    const k = (t * 0.6 + i / 3) % 1;
    w.scale.setScalar(0.3 + k * 2.2);
  });
  for (const n of byName(root, 'note')) n.position.y = 1.45 + Math.sin(t * 2) * 0.08;
};

function Kiosk({ on, wall, accent, body }: BuildingProps) {
  return <>
    {body ?? <>
      <mesh geometry={GEO.box} material={mat(wall)} scale={[1.5, 1.0, 1.4]} position={[0, 0.5, 0]} />
      <mesh geometry={GEO.box} material={mat('#6d7278')} scale={[1.9, 0.12, 1.8]} position={[0, 1.08, 0.1]} />
      {[-0.6, -0.2, 0.2, 0.6].map((x, i) => (
        <mesh key={x} geometry={GEO.box} material={mat(i % 2 ? '#f2f2f2' : accent)} scale={[0.4, 0.06, 0.5]} position={[x, 0.98, 0.95]} rotation={[0.4, 0, 0]} />
      ))}
      <Windows on={on} y={0.6} z={0.71} xs={[0]} />
    </>}
    <group name="sign" position={[body ? 1.3 : 0, body ? 1.0 : 1.6, body ? 1.0 : 0]}>
      <Bake deps={on}>
        <mesh geometry={GEO.box} material={mat('#3b4252')} scale={[0.06, body ? 1.4 : 0.5, 0.06]} position={[0, body ? -0.65 : -0.2, 0]} />
        <mesh geometry={GEO.box} material={on ? mat('#ffe08a') : mat('#c7ccd3')} scale={[0.6, 0.35, 0.06]} position={[0, 0.15, 0]} />
      </Bake>
    </group>
  </>;
}
const kioskAnim: Anim = (t, root) => { for (const s of byName(root, 'sign')) s.rotation.y = t * 1.2; };

/* --------------------------------------------------------------- themed bodies */

/** Round hut with a thatched roof (island). */
function HutBody({ on, wall, accent }: BuildingProps) {
  return <>
    <mesh geometry={GEO.cyl} material={mat(wall)} scale={[1.9, 1.1, 1.9]} position={[0, 0.55, 0]} />
    <mesh geometry={GEO.cyl} material={mat('#9c7346')} scale={[2.0, 0.12, 2.0]} position={[0, 0.06, 0]} />
    <mesh geometry={GEO.cone} material={mat('#d9b56b')} scale={[2.7, 1.2, 2.7]} position={[0, 1.65, 0]} rotation={[0, 0.3, 0]} />
    <mesh geometry={GEO.cone} material={mat('#c49a4e')} scale={[1.5, 0.6, 1.5]} position={[0, 2.25, 0]} rotation={[0, 0.8, 0]} />
    <mesh geometry={GEO.cyl6} material={mat(accent)} scale={[1.95, 0.14, 1.95]} position={[0, 0.98, 0]} />
    <Windows on={on} y={0.62} z={0.93} xs={[-0.5, 0.5]} />
    <Door z={0.93} />
  </>;
}

/** Snow igloo with an entrance tunnel and a small flag (winter). */
function IglooBody({ on, accent }: BuildingProps) {
  const snow = mat('#f4f8fb');
  return <>
    <mesh geometry={GEO.dome} material={snow} scale={[2.3, 2.1, 2.3]} position={[0, 0, -0.1]} />
    <mesh geometry={GEO.cyl} material={mat('#dde7f0')} scale={[2.32, 0.08, 2.32]} position={[0, 0.42, -0.1]} />
    <mesh geometry={GEO.cyl} material={snow} scale={[0.8, 0.9, 0.8]} position={[0, 0.34, 1.05]} rotation={[Math.PI / 2, 0, 0]} />
    <mesh geometry={GEO.box} material={on ? glow('#ffc86b') : mat('#3b4458')} scale={[0.42, 0.42, 0.05]} position={[0, 0.3, 1.5]} />
    <mesh geometry={GEO.cyl6} material={mat('#5e4330')} scale={[0.05, 0.8, 0.05]} position={[0.4, 1.3, -0.2]} />
    <mesh geometry={GEO.box} material={mat(accent)} scale={[0.4, 0.24, 0.03]} position={[0.6, 1.58, -0.2]} />
  </>;
}

/** Tall dark block with glowing stripes and a rooftop ring (neon). */
function NeonTowerBody({ on, wall, accent }: BuildingProps) {
  return <>
    <mesh geometry={GEO.box} material={mat(wall)} scale={[1.6, 3.4, 1.4]} position={[0, 1.7, -0.1]} />
    {[0.8, 1.6, 2.4, 3.2].map((y) => <mesh key={y} geometry={GEO.box} material={glow(accent)} scale={[1.64, 0.07, 1.44]} position={[0, y, -0.1]} />)}
    <mesh geometry={GEO.box} material={glow(on ? accent : '#3a3358')} scale={[0.07, 3.2, 0.07]} position={[0.8, 1.7, 0.62]} />
    <mesh geometry={GEO.box} material={glow(on ? accent : '#3a3358')} scale={[0.07, 3.2, 0.07]} position={[-0.8, 1.7, 0.62]} />
    <Windows on={on} y={1.2} z={0.62} xs={[-0.35, 0.35]} />
    <Windows on={on} y={2.0} z={0.62} xs={[-0.35, 0.35]} />
    <Door z={0.62} />
    <mesh geometry={GEO.cyl6} material={mat('#2a2740')} scale={[0.06, 0.9, 0.06]} position={[0, 3.85, -0.1]} />
    <mesh name="halo" geometry={GEO.torus} material={glow(accent, 0.8)} scale={[0.8, 0.8, 0.8]} position={[0, 4.0, -0.1]} rotation={[Math.PI / 2, 0, 0]} />
  </>;
}

/* --------------------------------------------------------------- shape registry */

/**
 * A building shape. `building`: a full building (house + work props). `body`: only the house; the station's own
 * classic building keeps its work props in front (so a themed library still has its book piles).
 */
export type BuildingShape =
  | { kind: 'building'; C: (p: BuildingProps) => ReactNode; anim?: BuildingAnim }
  | { kind: 'body'; C: (p: BuildingProps) => ReactNode; anim?: BuildingAnim };

const CLASSIC: Record<StepCategory, string> = {
  search: 'library', read: 'archive', write: 'workshop', execute: 'factory', test: 'lab', plan: 'blueprint', communicate: 'antenna', other: 'kiosk',
};

const SHAPES = new Map<string, BuildingShape>([
  ['library', { kind: 'building', C: Library, anim: libraryAnim }],
  ['archive', { kind: 'building', C: Archive, anim: archiveAnim }],
  ['workshop', { kind: 'building', C: Workshop, anim: workshopAnim }],
  ['factory', { kind: 'building', C: Factory, anim: factoryAnim }],
  ['lab', { kind: 'building', C: Lab, anim: labAnim }],
  ['blueprint', { kind: 'building', C: BlueprintTower, anim: planAnim }],
  ['antenna', { kind: 'building', C: Antenna, anim: antennaAnim }],
  ['kiosk', { kind: 'building', C: Kiosk, anim: kioskAnim }],
  ['hut', { kind: 'body', C: HutBody }],
  ['igloo', { kind: 'body', C: IglooBody }],
  ['neonTower', { kind: 'body', C: NeonTowerBody, anim: (t, root) => { for (const h of byName(root, 'halo')) h.rotation.z = t * 1.5; } }],
]);

/** Registers a building shape usable from any theme (`theme.buildings[category] = id`). Replaces an existing id. */
export function registerBuildingShape(id: string, shape: BuildingShape): void {
  SHAPES.set(id, shape);
}

export function buildingShapeIds(): string[] {
  return [...SHAPES.keys()];
}

/** Resolves what a station draws for a theme. Unknown categories use the kiosk; unknown shape ids the classic building. */
export function resolveBuilding(theme: CityTheme, category: string): { classic: BuildingShape & { kind: 'building' }; body?: BuildingShape } {
  const cat = (category in CLASSIC ? category : 'other') as StepCategory;
  const classic = SHAPES.get(CLASSIC[cat]) as BuildingShape & { kind: 'building' };
  const wanted = SHAPES.get(theme.buildings[cat] ?? CLASSIC[cat]);
  if (!wanted) return { classic };
  if (wanted.kind === 'building') return { classic: wanted as BuildingShape & { kind: 'building' } };
  return { classic, body: wanted };
}

/**
 * A station building. Its props move only while an agent works there; it never requests frames on its own
 * (the working avatar already does), so an idle city costs zero frames. In saver mode props stay still.
 */
export function Station({ category, label, state, reduced }: {
  category: StepCategory; label: string; state: StationState; reduced: boolean;
}): ReactNode {
  const { theme, saver } = useLook();
  const p = STATIONS[category] ?? STATIONS.other;
  const root = useRef<THREE.Group>(null);
  const { classic, body } = resolveBuilding(theme, category);
  const C = classic.C;
  const B = body?.C;
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => { invalidate(); }, [state.active, state.result, invalidate]);
  useFrame(({ clock }) => {
    if (!state.active || reduced || saver || !root.current) return;
    classic.anim?.(clock.elapsedTime, root.current);
    body?.anim?.(clock.elapsedTime, root.current);
  });
  const rotY = Math.atan2(-p[0], -p[2]); // front (+z) faces the centre
  const rotated = useMemo<[number, number, number]>(() => [0, rotY, 0], [rotY]);
  const cat = (category in STATION_COLORS ? category : 'other') as StepCategory;
  const look: BuildingProps = {
    on: state.active,
    wall: theme.palette.walls[cat] ?? '#d8dbe0',
    accent: theme.palette.accents[cat] ?? STATION_COLORS[cat],
    ...(state.result ? { result: state.result } : {}),
  };
  return (
    <group position={p} rotation={rotated}>
      <group ref={root}>
        <Bake deps={`${state.active}|${state.result ?? ''}|${theme.id}`}>
        <mesh geometry={GEO.disc} material={mat(theme.palette.pad)} scale={[3.6, 1, 3.4]} position={[0, 0.012, 0.5]} />
        <C {...look} {...(B ? { body: <B {...look} /> } : {})} />
        </Bake>
      </group>
      <Html position={[0, 3.9, 0]} center zIndexRange={[10, 0]} style={{ pointerEvents: 'none' }}>
        <div style={{
          background: state.active ? STATION_COLORS[cat] : '#1d2230cc', color: '#ffffff',
          font: '600 11px/1.2 system-ui, sans-serif', padding: '2px 7px', borderRadius: 6, whiteSpace: 'nowrap', userSelect: 'none',
          border: '1px solid #ffffff33',
        }}>{label}{state.count > 0 ? ` · ${state.count}` : ''}</div>
      </Html>
    </group>
  );
}

/** Control tower in the centre: a lighthouse whose beam turns amber while approvals are pending. */
export function ControlTower({ pending, reduced, m }: { pending: number; reduced: boolean; m: CityMessages }): ReactNode {
  const { theme } = useLook();
  const tw = theme.palette.tower;
  const beam = useRef<THREE.Group>(null);
  const invalidate = useThree((s) => s.invalidate);
  const hot = pending > 0;
  useEffect(() => { invalidate(); }, [hot, invalidate]);
  useFrame(({ clock }) => {
    if (!beam.current || reduced) return;
    beam.current.rotation.y = clock.elapsedTime * (hot ? 2.2 : 0.6);
    if (hot) invalidate(); // keep turning only while approvals are pending
  });
  const lamp = hot ? '#f5a623' : '#fff3c4';
  return (
    <group position={STATIONS.tower}>
      <Bake deps={`${hot}|${theme.id}`}>
      <mesh geometry={GEO.disc} material={mat(theme.palette.pad)} scale={[3.2, 1, 3.2]} position={[0, 0.013, 0]} />
      <mesh geometry={GEO.cyl} material={mat(tw.base)} scale={[1.3, 0.5, 1.3]} position={[0, 0.25, 0]} />
      {[0, 1, 2].map((i) => (
        <mesh key={i} geometry={GEO.cyl} material={mat(i % 2 ? tw.b : tw.a)} scale={[1.0 - i * 0.1, 0.9, 1.0 - i * 0.1]} position={[0, 0.95 + i * 0.9, 0]} />
      ))}
      <mesh geometry={GEO.box} material={mat('#5a3d2b')} scale={[0.36, 0.55, 0.1]} position={[0, 0.52, 0.62]} />
      <mesh geometry={GEO.cyl} material={mat('#3b4252')} scale={[1.2, 0.12, 1.2]} position={[0, 3.25, 0]} />
      <mesh geometry={GEO.cyl6} material={glow(hot ? '#ffcf70' : '#fff8dc', 0.85)} scale={[0.7, 0.55, 0.7]} position={[0, 3.6, 0]} />
      <mesh geometry={GEO.cone} material={mat('#3b4252')} scale={[0.95, 0.5, 0.95]} position={[0, 4.12, 0]} />
      </Bake>
      <group ref={beam} name="beam" position={[0, 3.6, 0]}>
        <mesh geometry={GEO.ico} material={glow(lamp)} scale={[0.32, 0.32, 0.32]} />
        <mesh geometry={GEO.cone} material={glow(lamp, hot ? 0.35 : 0.14)} scale={[0.7, 3.2, 0.7]} position={[0, 0, 1.7]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null} />
      </group>
      <Html position={[0, 5.0, 0]} center zIndexRange={[10, 0]} style={{ pointerEvents: 'none' }}>
        <div style={{
          background: hot ? '#f5a623' : '#1d2230cc', color: hot ? '#1d2230' : '#ffffff',
          font: '700 11px/1.2 system-ui, sans-serif', padding: '2px 8px', borderRadius: 6, whiteSpace: 'nowrap', border: '1px solid #ffffff33',
        }}>{m.tower}{hot ? ` · ${m.pending(pending)}` : ''}</div>
      </Html>
    </group>
  );
}
