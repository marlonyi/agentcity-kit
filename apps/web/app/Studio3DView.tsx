'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import {
  ContactShadows,
  Environment,
  Float,
  Grid,
  Html,
  Lightformer,
  OrbitControls,
  QuadraticBezierLine,
  RoundedBox,
  Sparkles,
} from '@react-three/drei';
import type { StepCategory } from '@agent-city/spec';
import {
  agentUsage,
  classifyModel,
  formatTokens,
  formatUsd,
  mainAgentId,
  savings,
  selectAgents,
  selectCityOverview,
  selectSelectedSession,
  selectSessionApprovals,
  t,
  type AgentView,
  type I18nKey,
  type Lang,
} from '@agent-city/ui-core';
import { useAgentCity } from '@agent-city/ui-core/react';
import {
  AgentInspector,
  AgentList,
  ApprovalGate,
  Icon,
  LiveActivityStrip,
  ModeSwitch,
  useActions,
  useUiTheme,
} from '@agent-city/ui-2d';

type CameraPreset = 'iso' | 'top' | 'follow';

type StationSpec = {
  id: StepCategory;
  labelKey: I18nKey;
  color: string;
  angle: number;
};

const STATIONS: StationSpec[] = [
  { id: 'read', labelKey: 'cat.read', color: '#3B82F6', angle: -Math.PI * 0.85 },
  { id: 'search', labelKey: 'cat.search', color: '#06B6D4', angle: -Math.PI * 0.57 },
  { id: 'plan', labelKey: 'cat.plan', color: '#8B5CF6', angle: -Math.PI * 0.28 },
  { id: 'write', labelKey: 'cat.write', color: '#F2541B', angle: 0 },
  { id: 'execute', labelKey: 'cat.execute', color: '#F59E0B', angle: Math.PI * 0.28 },
  { id: 'test', labelKey: 'cat.test', color: '#10B981', angle: Math.PI * 0.57 },
  { id: 'communicate', labelKey: 'cat.communicate', color: '#EC4899', angle: Math.PI * 0.85 },
];

const STATION_RADIUS = 6.8;

function stationPos(id: StepCategory | 'plaza'): [number, number, number] {
  if (id === 'plaza') return [0, 0, 0];
  const st = STATIONS.find((s) => s.id === id);
  if (!st) return [0, 0, 0];
  return [Math.cos(st.angle) * STATION_RADIUS, 0, Math.sin(st.angle) * STATION_RADIUS];
}

function providerColor(tool: string, model?: string): string {
  const m = (model ?? '').toLowerCase();
  const tl = tool.toLowerCase();
  if (m.includes('gemini') || tl === 'antigravity' || tl === 'gemini') return '#3B82F6';
  if (m.includes('claude') || m.includes('opus') || m.includes('sonnet') || m.includes('haiku') || tl === 'claude-code') return '#E07A5F';
  if (m.includes('gpt') || m.includes('o1') || m.includes('o3') || m.includes('o4') || tl === 'codex') return '#10B981';
  if (tl === 'cursor') return '#8B5CF6';
  return '#F2541B';
}

type Placed3DAgent = {
  key: string;
  id: string;
  parentId?: string;
  role?: string;
  tool: string;
  sessionId: string;
  sessionLabel?: string;
  model?: string;
  modelLabel?: string;
  tokens?: number;
  costUsd?: number;
  kind: AgentView['activity']['kind'];
  station: StepCategory | 'plaza';
  doing: string;
  pendingApprovalId?: string;
  color: string;
  targetPos: [number, number, number];
};

function shortText(s: string, n = 22): string {
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}

/** Architectural studio palette for Daylight Ceramic & Nocturnal Graphite themes. */
function studioPalette(dark: boolean) {
  return dark
    ? {
        bg: '#0C0E13',
        floor: '#11141B',
        island: '#181C25',
        islandRim: '#2B3140',
        stationBase: '#161A22',
        stationTop: '#222834',
        metal: '#3A4254',
        metalDark: '#1E232E',
        glass: '#60A5FA',
        gridCell: '#1F2430',
        gridSection: '#2E3647',
        visor: '#0B0D12',
        signal: '#FF5E26',
      }
    : {
        bg: '#D9D6CC',
        floor: '#E3E0D6',
        island: '#F4F2EC',
        islandRim: '#B9B4A6',
        stationBase: '#D5D1C5',
        stationTop: '#FAF9F5',
        metal: '#7D8491',
        metalDark: '#2A2F3A',
        glass: '#2563EB',
        gridCell: '#C9C5B8',
        gridSection: '#ABA595',
        visor: '#14171F',
        signal: '#F2541B',
      };
}

/** Smooth camera controller for Isometric / Top / Follow presets. */
function CameraRig({
  preset,
  focusPos,
  controlsRef,
}: {
  preset: CameraPreset;
  focusPos?: [number, number, number];
  controlsRef: React.RefObject<ComponentRef<typeof OrbitControls> | null>;
}) {
  const { camera } = useThree();
  const desiredPos = useRef(new THREE.Vector3(12.2, 9.8, 12.2));
  const desiredTarget = useRef(new THREE.Vector3(0, 0.7, 0));
  const lastPreset = useRef<CameraPreset | null>(null);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const ctrl = controlsRef.current;
    if (!ctrl) return;

    if (preset === 'follow' && focusPos) {
      desiredTarget.current.set(focusPos[0], 1.0, focusPos[2]);
      desiredPos.current.set(focusPos[0] + 6.2, 5.5, focusPos[2] + 6.2);
      camera.position.lerp(desiredPos.current, 1 - Math.exp(-dt * 4));
      ctrl.target.lerp(desiredTarget.current, 1 - Math.exp(-dt * 5));
      ctrl.update();
      lastPreset.current = preset;
      return;
    }

    if (lastPreset.current !== preset) {
      if (preset === 'top') {
        desiredPos.current.set(0.01, 19.5, 0.01);
        desiredTarget.current.set(0, 0, 0);
      } else {
        desiredPos.current.set(12.4, 9.6, 12.4);
        desiredTarget.current.set(0, 0.7, 0);
      }
      camera.position.lerp(desiredPos.current, 1 - Math.exp(-dt * 5.2));
      ctrl.target.lerp(desiredTarget.current, 1 - Math.exp(-dt * 5.2));
      ctrl.update();
      if (camera.position.distanceTo(desiredPos.current) < 0.08) {
        lastPreset.current = preset;
      }
    }
  });

  return null;
}

/** Multi-tiered brutalist/TE Central Orchestrator Spire with gyroscope rings & live token gauges. */
function OrchestratorSpire({
  dark,
  totalTokens,
  savedPct,
  delegatedPct,
  activeCount,
  pendingCount,
  lang,
  onReset,
}: {
  dark: boolean;
  totalTokens: number;
  savedPct: number;
  delegatedPct: number;
  activeCount: number;
  pendingCount: number;
  lang: Lang;
  onReset: () => void;
}) {
  const pal = studioPalette(dark);
  const outerRingRef = useRef<THREE.Mesh>(null);
  const innerRingRef = useRef<THREE.Mesh>(null);
  const coreRef = useRef<THREE.Mesh>(null);

  const tokenRatio = Math.min(1, Math.log10(Math.max(10, totalTokens)) / 7);
  const gaugeH = 0.35 + tokenRatio * 1.85;
  const statusColor = pendingCount > 0 ? pal.signal : activeCount > 0 ? '#10B981' : '#64748B';
  const gaugeColor = delegatedPct >= 30 ? '#10B981' : delegatedPct > 0 ? '#F59E0B' : pal.signal;

  useFrame((state, delta) => {
    const speed = activeCount > 0 ? 1.2 : 0.3;
    if (outerRingRef.current) {
      outerRingRef.current.rotation.z += delta * speed;
      outerRingRef.current.rotation.x = Math.PI / 2 + Math.sin(state.clock.elapsedTime * 0.9) * 0.14;
    }
    if (innerRingRef.current) {
      innerRingRef.current.rotation.z -= delta * speed * 1.4;
      innerRingRef.current.rotation.y = Math.cos(state.clock.elapsedTime * 1.1) * 0.25;
    }
    if (coreRef.current) {
      const s = pendingCount > 0 ? 1 + Math.sin(state.clock.elapsedTime * 6) * 0.22 : 1 + Math.sin(state.clock.elapsedTime * 2) * 0.05;
      coreRef.current.scale.setScalar(s);
    }
  });

  return (
    <group position={[0, 0, 0]} onClick={(e) => { e.stopPropagation(); onReset(); }}>
      {/* Stepped octagonal architectural dais */}
      <mesh position={[0, 0.09, 0]} receiveShadow castShadow>
        <cylinderGeometry args={[2.6, 2.85, 0.18, 8]} />
        <meshStandardMaterial color={pal.islandRim} roughness={0.55} metalness={0.35} />
      </mesh>
      <mesh position={[0, 0.22, 0]} receiveShadow castShadow>
        <cylinderGeometry args={[2.25, 2.4, 0.1, 8]} />
        <meshStandardMaterial color={pal.stationTop} roughness={0.45} metalness={0.18} />
      </mesh>
      {/* Glowing perimeter ring embedded in dais */}
      <mesh position={[0, 0.28, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[2.02, 2.12, 48]} />
        <meshStandardMaterial color={statusColor} emissive={statusColor} emissiveIntensity={activeCount > 0 ? 1.2 : 0.4} />
      </mesh>

      {/* Dark anodized mechanical core */}
      <RoundedBox args={[1.32, 2.6, 1.32]} radius={0.14} smoothness={4} position={[0, 1.55, 0]} castShadow receiveShadow>
        <meshStandardMaterial color={pal.metalDark} roughness={0.38} metalness={0.62} />
      </RoundedBox>

      {/* 4 corner brushed-metal architectural fins */}
      {([
        [0.64, 0.64],
        [-0.64, 0.64],
        [0.64, -0.64],
        [-0.64, -0.64],
      ] as const).map(([fx, fz], i) => (
        <RoundedBox key={i} args={[0.24, 2.85, 0.24]} radius={0.05} smoothness={2} position={[fx, 1.66, fz]} castShadow>
          <meshStandardMaterial color={pal.stationTop} roughness={0.32} metalness={0.35} />
        </RoundedBox>
      ))}

      {/* 4 vertical glowing token telemetry bars on all 4 faces */}
      {([
        [0, 0.68, 0],
        [0, -0.68, 0],
        [0.68, 0, Math.PI / 2],
        [-0.68, 0, Math.PI / 2],
      ] as const).map(([bx, bz, rotY], i) => (
        <RoundedBox
          key={i}
          args={[0.28, gaugeH, 0.08]}
          radius={0.03}
          smoothness={2}
          position={[bx, 0.45 + gaugeH / 2, bz]}
          rotation={[0, rotY, 0]}
        >
          <meshStandardMaterial
            color={gaugeColor}
            emissive={gaugeColor}
            emissiveIntensity={activeCount > 0 ? 1.25 : 0.55}
            roughness={0.2}
          />
        </RoundedBox>
      ))}

      {/* Upper glass observatory dome */}
      <mesh position={[0, 3.12, 0]} castShadow>
        <cylinderGeometry args={[0.72, 0.84, 0.55, 24]} />
        <meshPhysicalMaterial
          color={pal.glass}
          roughness={0.12}
          metalness={0.1}
          transmission={0.65}
          thickness={0.5}
          transparent
          opacity={0.78}
        />
      </mesh>

      {/* Dual counter-rotating telemetry gyroscope rings */}
      <mesh ref={outerRingRef} position={[0, 3.35, 0]}>
        <torusGeometry args={[1.38, 0.045, 16, 64]} />
        <meshStandardMaterial color={statusColor} emissive={statusColor} emissiveIntensity={1.15} roughness={0.2} metalness={0.5} />
      </mesh>
      <mesh ref={innerRingRef} position={[0, 3.35, 0]}>
        <torusGeometry args={[1.02, 0.03, 12, 48]} />
        <meshStandardMaterial color={pal.signal} emissive={pal.signal} emissiveIntensity={0.85} roughness={0.25} metalness={0.5} />
      </mesh>

      {/* Levitating holographic crown core */}
      <Float speed={2.5} rotationIntensity={0.8} floatIntensity={0.35}>
        <mesh ref={coreRef} position={[0, 3.55, 0]}>
          <octahedronGeometry args={[0.3, 0]} />
          <meshStandardMaterial color={statusColor} emissive={statusColor} emissiveIntensity={1.6} roughness={0.15} metalness={0.4} />
        </mesh>
      </Float>

      {/* Compact fixed-size spire badge */}
      <Html position={[0, 4.35, 0]} center zIndexRange={[10, 0]}>
        <div className="ac-3d-micro-tower">
          <span className="ac-3d-dot" style={{ background: statusColor }} />
          <span>{lang === 'es' ? 'TORRE AC-01' : 'TOWER AC-01'}</span>
          {totalTokens > 0 ? <span className="ac-3d-micro-val">{formatTokens(totalTokens)}</span> : null}
          {savedPct > 0 ? <span style={{ color: '#10B981', fontWeight: 700 }}>−{savedPct}%</span> : null}
        </div>
      </Html>
    </group>
  );
}

/** Bespoke architectural sculpture unique to each of the 7 tool stations. */
function StationArchitecture({
  id,
  color,
  active,
  dark,
}: {
  id: StepCategory;
  color: string;
  active: boolean;
  dark: boolean;
}) {
  const pal = studioPalette(dark);
  const animRef = useRef<THREE.Group>(null);
  const emissive = active ? 1.45 : 0.38;

  useFrame((state, delta) => {
    if (!animRef.current) return;
    const speed = active ? 2.2 : 0.45;
    if (id === 'search' || id === 'plan' || id === 'test') {
      animRef.current.rotation.y += delta * speed;
    } else if (id === 'communicate') {
      const s = 1 + Math.sin(state.clock.elapsedTime * (active ? 6 : 2)) * 0.14;
      animRef.current.scale.set(s, 1, s);
    }
  });

  switch (id) {
    case 'read':
      // Archive Data Vault: 3 staggered illuminated glass/metal library blades
      return (
        <group position={[-0.55, 0.3, -0.45]}>
          {[0, 0.42, 0.84].map((x, i) => (
            <group key={i} position={[x, 0, i === 1 ? -0.1 : 0]}>
              <RoundedBox args={[0.26, 0.95 + i * 0.22, 0.65]} radius={0.04} smoothness={2} position={[0, (0.95 + i * 0.22) / 2, 0]} castShadow>
                <meshStandardMaterial color={pal.metalDark} roughness={0.4} metalness={0.55} />
              </RoundedBox>
              <mesh position={[0, (0.95 + i * 0.22) / 2, 0.34]}>
                <boxGeometry args={[0.07, 0.7 + i * 0.18, 0.03]} />
                <meshStandardMaterial color={color} emissive={color} emissiveIntensity={emissive} />
              </mesh>
            </group>
          ))}
        </group>
      );

    case 'search':
      // Rotating Parabolic Radar Dish on precision mast
      return (
        <group position={[0, 0.3, -0.45]}>
          <mesh position={[0, 0.45, 0]} castShadow>
            <cylinderGeometry args={[0.14, 0.22, 0.9, 16]} />
            <meshStandardMaterial color={pal.metal} roughness={0.35} metalness={0.65} />
          </mesh>
          <group ref={animRef} position={[0, 1.05, 0]}>
            <mesh rotation={[Math.PI * 0.32, 0, 0]} castShadow>
              <cylinderGeometry args={[0.62, 0.12, 0.24, 24, 1, true]} />
              <meshStandardMaterial color={pal.stationTop} roughness={0.3} metalness={0.45} side={THREE.DoubleSide} />
            </mesh>
            <mesh position={[0, 0.12, 0.26]}>
              <sphereGeometry args={[0.1, 14, 14]} />
              <meshStandardMaterial color={color} emissive={color} emissiveIntensity={emissive} />
            </mesh>
          </group>
        </group>
      );

    case 'plan':
      // Blueprint Holo-Table with levitating wireframe crystal
      return (
        <group position={[0, 0.3, -0.35]}>
          <RoundedBox args={[1.4, 0.14, 1.0]} radius={0.04} smoothness={2} position={[0, 0.46, 0]} castShadow>
            <meshStandardMaterial color={pal.metalDark} roughness={0.38} metalness={0.55} />
          </RoundedBox>
          <mesh position={[0, 0.22, 0]} castShadow>
            <cylinderGeometry args={[0.2, 0.32, 0.44, 16]} />
            <meshStandardMaterial color={pal.metal} roughness={0.4} metalness={0.55} />
          </mesh>
          <group ref={animRef} position={[0, 1.05, 0]}>
            <mesh>
              <icosahedronGeometry args={[0.36, 0]} />
              <meshStandardMaterial color={color} emissive={color} emissiveIntensity={emissive} wireframe />
            </mesh>
            <mesh>
              <octahedronGeometry args={[0.18, 0]} />
              <meshStandardMaterial color={color} emissive={color} emissiveIntensity={emissive} />
            </mesh>
          </group>
        </group>
      );

    case 'write':
      // Dual-Display Code Forge with glowing orange status fin
      return (
        <group position={[0, 0.3, -0.45]}>
          <RoundedBox args={[0.92, 0.68, 0.08]} radius={0.03} smoothness={2} position={[-0.44, 0.72, 0]} rotation={[0, 0.22, 0]} castShadow>
            <meshStandardMaterial color={pal.metalDark} roughness={0.35} metalness={0.6} />
          </RoundedBox>
          <mesh position={[-0.42, 0.72, 0.05]} rotation={[0, 0.22, 0]}>
            <planeGeometry args={[0.78, 0.52]} />
            <meshStandardMaterial color={color} emissive={color} emissiveIntensity={active ? 1.1 : 0.3} />
          </mesh>
          <RoundedBox args={[0.92, 0.68, 0.08]} radius={0.03} smoothness={2} position={[0.44, 0.72, 0]} rotation={[0, -0.22, 0]} castShadow>
            <meshStandardMaterial color={pal.metalDark} roughness={0.35} metalness={0.6} />
          </RoundedBox>
          <mesh position={[0.42, 0.72, 0.05]} rotation={[0, -0.22, 0]}>
            <planeGeometry args={[0.78, 0.52]} />
            <meshStandardMaterial color={color} emissive={color} emissiveIntensity={active ? 0.9 : 0.22} />
          </mesh>
          <mesh position={[0, 0.22, -0.08]} castShadow>
            <boxGeometry args={[0.24, 0.44, 0.24]} />
            <meshStandardMaterial color={pal.metal} roughness={0.4} metalness={0.6} />
          </mesh>
        </group>
      );

    case 'execute':
      // Compute Server Rack Monolith with stacked cooling blades & LEDs
      return (
        <group position={[0, 0.3, -0.45]}>
          <RoundedBox args={[1.15, 1.38, 0.75]} radius={0.06} smoothness={3} position={[0, 0.69, 0]} castShadow>
            <meshStandardMaterial color={pal.metalDark} roughness={0.38} metalness={0.65} />
          </RoundedBox>
          {[0.32, 0.58, 0.84, 1.1].map((y, i) => (
            <mesh key={i} position={[0, y, 0.39]}>
              <boxGeometry args={[0.88, 0.08, 0.03]} />
              <meshStandardMaterial color={color} emissive={color} emissiveIntensity={active ? 1.4 - i * 0.12 : 0.3} />
            </mesh>
          ))}
        </group>
      );

    case 'test':
      // QA Glass Containment Chamber with spinning emerald core
      return (
        <group position={[0, 0.3, -0.42]}>
          <mesh position={[0, 0.08, 0]} castShadow>
            <cylinderGeometry args={[0.56, 0.62, 0.16, 24]} />
            <meshStandardMaterial color={pal.metalDark} roughness={0.35} metalness={0.6} />
          </mesh>
          <mesh position={[0, 0.74, 0]}>
            <cylinderGeometry args={[0.48, 0.48, 1.16, 24]} />
            <meshPhysicalMaterial color={color} roughness={0.12} transmission={0.72} thickness={0.4} transparent opacity={0.45} />
          </mesh>
          <mesh position={[0, 1.36, 0]} castShadow>
            <cylinderGeometry args={[0.52, 0.54, 0.12, 24]} />
            <meshStandardMaterial color={pal.metalDark} roughness={0.35} metalness={0.6} />
          </mesh>
          <group ref={animRef} position={[0, 0.74, 0]}>
            <mesh>
              <octahedronGeometry args={[0.26, 0]} />
              <meshStandardMaterial color={color} emissive={color} emissiveIntensity={emissive} roughness={0.2} />
            </mesh>
          </group>
        </group>
      );

    default:
      // Comms Relay Twin Antenna Masts with pulsing signal rings
      return (
        <group position={[0, 0.3, -0.45]}>
          {[-0.36, 0.36].map((x, i) => (
            <mesh key={i} position={[x, 0.75 + i * 0.18, 0]} castShadow>
              <cylinderGeometry args={[0.04, 0.1, 1.5 + i * 0.36, 12]} />
              <meshStandardMaterial color={pal.metal} roughness={0.3} metalness={0.7} />
            </mesh>
          ))}
          <group ref={animRef} position={[0, 1.32, 0]}>
            <mesh rotation={[Math.PI / 2, 0, 0]}>
              <torusGeometry args={[0.42, 0.03, 12, 32]} />
              <meshStandardMaterial color={color} emissive={color} emissiveIntensity={emissive} />
            </mesh>
            <mesh position={[0, 0.25, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <torusGeometry args={[0.24, 0.025, 12, 24]} />
              <meshStandardMaterial color={color} emissive={color} emissiveIntensity={emissive} />
            </mesh>
          </group>
        </group>
      );
  }
}

/** Glowing floor conduit connecting the central spire to a workstation pad. */
function FloorConduit({
  spec,
  active,
  dark,
}: {
  spec: StationSpec;
  active: boolean;
  dark: boolean;
}) {
  const pulseRef = useRef<THREE.Mesh>(null);
  const [sx, , sz] = stationPos(spec.id);
  const len = STATION_RADIUS - 2.6;
  const midX = Math.cos(spec.angle) * (2.5 + len / 2);
  const midZ = Math.sin(spec.angle) * (2.5 + len / 2);
  const pal = studioPalette(dark);

  useFrame((state) => {
    if (!pulseRef.current || !active) return;
    const u = (state.clock.elapsedTime * 0.85) % 1;
    const r = 2.4 + u * (STATION_RADIUS - 2.9);
    pulseRef.current.position.set(Math.cos(spec.angle) * r, 0.09, Math.sin(spec.angle) * r);
  });

  return (
    <group>
      {/* Recessed conduit track */}
      <mesh position={[midX, 0.025, midZ]} rotation={[0, -spec.angle, 0]} receiveShadow>
        <boxGeometry args={[len, 0.04, 0.22]} />
        <meshStandardMaterial color={pal.islandRim} roughness={0.6} metalness={0.35} />
      </mesh>
      {/* Center fiber-optic strip */}
      <mesh position={[midX, 0.05, midZ]} rotation={[0, -spec.angle, 0]}>
        <boxGeometry args={[len - 0.1, 0.02, 0.06]} />
        <meshStandardMaterial
          color={spec.color}
          emissive={spec.color}
          emissiveIntensity={active ? 1.5 : 0.22}
        />
      </mesh>
      {/* Animated data pulse traveling down active conduit */}
      {active ? (
        <mesh ref={pulseRef} position={[sx * 0.5, 0.09, sz * 0.5]}>
          <sphereGeometry args={[0.1, 12, 12]} />
          <meshStandardMaterial color={spec.color} emissive={spec.color} emissiveIntensity={2.0} />
        </mesh>
      ) : null}
    </group>
  );
}

/** One of the 7 architectural workstation pads around the central spire. */
function StationPad({
  spec,
  dark,
  activeCount,
  lang,
}: {
  spec: StationSpec;
  dark: boolean;
  activeCount: number;
  lang: Lang;
}) {
  const pal = studioPalette(dark);
  const [x, , z] = stationPos(spec.id);
  const active = activeCount > 0;

  return (
    <group>
      <FloorConduit spec={spec} active={active} dark={dark} />
      <group position={[x, 0, z]} rotation={[0, -spec.angle - Math.PI / 2, 0]}>
        {/* Heavy architectural plinth */}
        <RoundedBox args={[2.75, 0.24, 2.35]} radius={0.12} smoothness={3} position={[0, 0.12, 0]} castShadow receiveShadow>
          <meshStandardMaterial color={pal.stationBase} roughness={0.62} metalness={0.28} />
        </RoundedBox>
        {/* Precision ceramic deck */}
        <RoundedBox args={[2.48, 0.08, 2.08]} radius={0.07} smoothness={2} position={[0, 0.26, 0]} receiveShadow>
          <meshStandardMaterial color={pal.stationTop} roughness={0.48} metalness={0.12} />
        </RoundedBox>
        {/* Front illuminated status edge */}
        <RoundedBox args={[1.9, 0.06, 0.1]} radius={0.02} smoothness={2} position={[0, 0.31, 0.96]}>
          <meshStandardMaterial
            color={spec.color}
            emissive={spec.color}
            emissiveIntensity={active ? 1.7 : 0.35}
            roughness={0.2}
          />
        </RoundedBox>

        {/* Unique 3D architectural sculpture for this tool */}
        <StationArchitecture id={spec.id} color={spec.color} active={active} dark={dark} />

        {/* Compact fixed-pixel label (never scales huge!) */}
        <Html position={[0, 0.35, 1.48]} center zIndexRange={[5, 0]}>
          <div className={`ac-3d-micro-station${active ? ' ac-3d-micro-station-on' : ''}`}>
            <span className="ac-3d-dot" style={{ background: spec.color }} />
            <span>{t(spec.labelKey, lang)}</span>
            {active ? <span className="ac-3d-micro-cnt">{activeCount}</span> : null}
          </div>
        </Html>
      </group>
    </group>
  );
}

/** Articulated industrial-design 3D agent bot (hover ring, metallic torso, visor + optical eyes). */
function AgentBot({
  agent,
  dark,
  focused,
  onPick,
  onDecide,
}: {
  agent: Placed3DAgent;
  dark: boolean;
  focused: boolean;
  onPick: (id: string) => void;
  onDecide: (requestId: string, decision: 'allow' | 'deny') => void;
}) {
  const pal = studioPalette(dark);
  const groupRef = useRef<THREE.Group>(null);
  const ringRef = useRef<THREE.Mesh>(null);
  const currentPos = useRef(new THREE.Vector3(...agent.targetPos));
  const targetVec = useMemo(() => new THREE.Vector3(...agent.targetPos), [agent.targetPos]);
  const [hovered, setHovered] = useState(false);

  const ledColor =
    agent.kind === 'step'
      ? '#10B981'
      : agent.kind === 'waiting'
        ? '#F2541B'
        : agent.kind === 'blocked'
          ? '#EF4444'
          : '#94A3B8';

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    currentPos.current.lerp(targetVec, 1 - Math.exp(-dt * 4.8));
    const bob =
      agent.kind === 'step'
        ? Math.sin(state.clock.elapsedTime * 5 + agent.id.length) * 0.1 + 0.22
        : agent.kind === 'waiting'
          ? Math.sin(state.clock.elapsedTime * 7) * 0.12 + 0.28
          : Math.sin(state.clock.elapsedTime * 2 + agent.id.length) * 0.04 + 0.1;

    if (groupRef.current) {
      groupRef.current.position.set(currentPos.current.x, 0.32 + bob, currentPos.current.z);
      // Gently face outward or toward movement
      groupRef.current.rotation.y = Math.sin(state.clock.elapsedTime * 0.6 + agent.id.length) * 0.22;
    }
    if (ringRef.current) {
      ringRef.current.rotation.z += delta * (agent.kind === 'step' ? 2.4 : 0.6);
    }
  });

  const expanded = focused || hovered || !!agent.pendingApprovalId;

  return (
    <group
      ref={groupRef}
      position={[agent.targetPos[0], 0.42, agent.targetPos[2]]}
      onClick={(e) => {
        e.stopPropagation();
        onPick(agent.id);
      }}
      onPointerOver={(e) => {
        e.stopPropagation();
        setHovered(true);
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        setHovered(false);
        document.body.style.cursor = 'auto';
      }}
    >
      {/* Selection floor ring */}
      {focused ? (
        <mesh position={[0, -0.26, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.58, 0.74, 36]} />
          <meshStandardMaterial color={pal.signal} emissive={pal.signal} emissiveIntensity={1.4} side={THREE.DoubleSide} />
        </mesh>
      ) : null}

      {/* Hover magnetic thruster ring */}
      <mesh ref={ringRef} position={[0, 0.02, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.38, 0.04, 12, 32]} />
        <meshStandardMaterial color={ledColor} emissive={ledColor} emissiveIntensity={agent.kind === 'idle' ? 0.5 : 1.5} roughness={0.2} />
      </mesh>

      {/* Tapered anodized lower hull */}
      <mesh position={[0, 0.28, 0]} castShadow>
        <cylinderGeometry args={[0.36, 0.24, 0.42, 24]} />
        <meshStandardMaterial color={pal.metalDark} roughness={0.35} metalness={0.62} />
      </mesh>

      {/* Provider-colored armor collar */}
      <mesh position={[0, 0.52, 0]} castShadow>
        <cylinderGeometry args={[0.38, 0.36, 0.16, 24]} />
        <meshStandardMaterial color={agent.color} roughness={0.28} metalness={0.35} />
      </mesh>

      {/* Side articulated thruster pods */}
      {[-0.44, 0.44].map((x, i) => (
        <RoundedBox key={i} args={[0.14, 0.34, 0.22]} radius={0.05} smoothness={2} position={[x, 0.44, 0]} castShadow>
          <meshStandardMaterial color={pal.stationTop} roughness={0.32} metalness={0.35} />
        </RoundedBox>
      ))}

      {/* Sculpted ceramic head */}
      <RoundedBox args={[0.62, 0.46, 0.52]} radius={0.14} smoothness={4} position={[0, 0.88, 0]} castShadow>
        <meshStandardMaterial color={pal.stationTop} roughness={0.26} metalness={0.22} />
      </RoundedBox>

      {/* Glossy dark visor */}
      <RoundedBox args={[0.5, 0.24, 0.08]} radius={0.05} smoothness={2} position={[0, 0.88, 0.25]}>
        <meshStandardMaterial color={pal.visor} roughness={0.12} metalness={0.85} />
      </RoundedBox>

      {/* Twin glowing optical eyes */}
      {[-0.12, 0.12].map((ex, i) => (
        <mesh key={i} position={[ex, 0.88, 0.3]}>
          <sphereGeometry args={[0.048, 12, 12]} />
          <meshStandardMaterial color={agent.color} emissive={agent.color} emissiveIntensity={1.9} />
        </mesh>
      ))}

      {/* Top antenna & status crown */}
      <mesh position={[0, 1.22, 0]}>
        <cylinderGeometry args={[0.02, 0.02, 0.24, 8]} />
        <meshStandardMaterial color={pal.metal} roughness={0.3} metalness={0.7} />
      </mesh>
      <mesh position={[0, 1.38, 0]}>
        <sphereGeometry args={[0.08, 14, 14]} />
        <meshStandardMaterial color={ledColor} emissive={ledColor} emissiveIntensity={1.6} />
      </mesh>

      {/* Approval beacon beam */}
      {agent.pendingApprovalId ? (
        <mesh position={[0, 1.85, 0]}>
          <cylinderGeometry args={[0.028, 0.028, 0.9, 10]} />
          <meshStandardMaterial color={pal.signal} emissive={pal.signal} emissiveIntensity={1.8} />
        </mesh>
      ) : null}

      {/* Crisp compact HUD pill (NO distanceFactor so it stays clean & legible!) */}
      <Html position={[0, agent.pendingApprovalId ? 2.45 : 1.78, 0]} center zIndexRange={[20, 0]}>
        <div
          className={`ac-3d-bot-pill${expanded ? ' ac-3d-bot-pill-open' : ''}${focused ? ' ac-3d-bot-pill-focus' : ''}${agent.pendingApprovalId ? ' ac-3d-bot-pill-alert' : ''}`}
          onClick={(e) => { e.stopPropagation(); onPick(agent.id); }}
        >
          <div className="ac-3d-bot-head">
            <span className="ac-3d-dot" style={{ background: ledColor }} />
            <strong>{shortText(agent.id, 16)}</strong>
            {agent.modelLabel ? <span className="ac-3d-bot-model">{agent.modelLabel}</span> : null}
          </div>
          {expanded ? (
            <div className="ac-3d-bot-meta">
              <span>{shortText(agent.doing, 22)}</span>
              {agent.tokens && agent.tokens > 0 ? (
                <span className="ac-3d-bot-tok">
                  {formatTokens(agent.tokens)}
                  {agent.costUsd && agent.costUsd > 0 ? ` · ${formatUsd(agent.costUsd)}` : ''}
                </span>
              ) : null}
            </div>
          ) : null}
          {agent.pendingApprovalId ? (
            <div className="ac-3d-agent-actions" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                className="ac-btn ac-btn-small ac-allow"
                onClick={() => onDecide(agent.pendingApprovalId!, 'allow')}
              >
                <Icon name="check" size={11} /> OK
              </button>
              <button
                type="button"
                className="ac-btn ac-btn-small ac-deny"
                onClick={() => onDecide(agent.pendingApprovalId!, 'deny')}
              >
                <Icon name="x" size={11} /> Deny
              </button>
            </div>
          ) : null}
        </div>
      </Html>
    </group>
  );
}

/** Animated 3D delegation arc with glowing data pulse traveling from parent -> child. */
function DelegationArc({
  from,
  to,
  color,
}: {
  from: [number, number, number];
  to: [number, number, number];
  color: string;
}) {
  const pulseRef = useRef<THREE.Mesh>(null);
  const start = useMemo(() => new THREE.Vector3(from[0], 1.35, from[2]), [from]);
  const end = useMemo(() => new THREE.Vector3(to[0], 1.35, to[2]), [to]);
  const mid = useMemo(
    () => new THREE.Vector3((from[0] + to[0]) / 2, 3.25, (from[2] + to[2]) / 2),
    [from, to],
  );
  const curve = useMemo(() => new THREE.QuadraticBezierCurve3(start, mid, end), [start, mid, end]);

  useFrame((state) => {
    if (!pulseRef.current) return;
    const u = (state.clock.elapsedTime * 0.6) % 1;
    pulseRef.current.position.copy(curve.getPoint(u));
  });

  return (
    <group>
      <QuadraticBezierLine
        start={start}
        mid={mid}
        end={end}
        color={color}
        lineWidth={2.4}
        dashed
        dashScale={2}
        gapSize={0.5}
      />
      <mesh ref={pulseRef}>
        <sphereGeometry args={[0.12, 14, 14]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={2.0} />
      </mesh>
    </group>
  );
}

/** Inner Three.js architectural scene with local procedural Studio Lightformers. */
function StudioScene({
  agents,
  dark,
  lang,
  preset,
  focusAgentId,
  pendingCount,
  totalTokens,
  savedPct,
  delegatedPct,
  onPick,
  onReset,
  onDecide,
}: {
  agents: Placed3DAgent[];
  dark: boolean;
  lang: Lang;
  preset: CameraPreset;
  focusAgentId?: string;
  pendingCount: number;
  totalTokens: number;
  savedPct: number;
  delegatedPct: number;
  onPick: (id: string) => void;
  onReset: () => void;
  onDecide: (requestId: string, decision: 'allow' | 'deny') => void;
}) {
  const pal = studioPalette(dark);
  const controlsRef = useRef<ComponentRef<typeof OrbitControls> | null>(null);

  const activeByStation = useMemo(() => {
    const map = new Map<StepCategory, number>();
    for (const a of agents) {
      if (a.station !== 'plaza' && a.kind === 'step') {
        map.set(a.station, (map.get(a.station) ?? 0) + 1);
      }
    }
    return map;
  }, [agents]);

  const activeTotal = agents.filter((a) => a.kind === 'step').length;
  const focused = agents.find((a) => a.id === focusAgentId);

  const delegations = useMemo(() => {
    const byKey = new Map<string, Placed3DAgent>();
    for (const a of agents) byKey.set(`${a.sessionId}:${a.id}`, a);
    const links: { key: string; from: [number, number, number]; to: [number, number, number] }[] = [];
    for (const a of agents) {
      if (!a.parentId) continue;
      const parent = byKey.get(`${a.sessionId}:${a.parentId}`);
      if (parent && parent.key !== a.key) {
        links.push({ key: `${parent.key}->${a.key}`, from: parent.targetPos, to: a.targetPos });
      }
    }
    return links;
  }, [agents]);

  return (
    <>
      <color attach="background" args={[pal.bg]} />
      <fog attach="fog" args={[pal.bg, 24, 48]} />

      {/* 100% local procedural studio reflections (zero external HDRI CDN) */}
      <Environment resolution={256}>
        <group rotation={[-Math.PI / 3, 0, 1]}>
          <Lightformer form="rect" intensity={dark ? 2.2 : 2.6} rotation-x={Math.PI / 2} position={[0, 6, -4]} scale={[12, 6, 1]} color={dark ? '#93C5FD' : '#FFFBEB'} />
          <Lightformer form="circle" intensity={dark ? 1.8 : 1.5} rotation-y={Math.PI / 2} position={[-8, 3, 0]} scale={[5, 5, 1]} color={dark ? '#FF5E26' : '#FFFFFF'} />
          <Lightformer form="rect" intensity={1.4} rotation-y={-Math.PI / 2} position={[8, 4, 2]} scale={[8, 4, 1]} color={dark ? '#38BDF8' : '#FEF3C7'} />
          <Lightformer form="ring" intensity={1.2} rotation-x={Math.PI / 2} position={[0, 8, 0]} scale={10} color="#FFFFFF" />
        </group>
      </Environment>

      {/* Key + Rim + Fill studio lighting */}
      <ambientLight intensity={dark ? 0.35 : 0.6} />
      <directionalLight
        position={[12, 18, 10]}
        intensity={dark ? 1.8 : 1.5}
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-near={1}
        shadow-camera-far={45}
        shadow-camera-left={-13}
        shadow-camera-right={13}
        shadow-camera-top={13}
        shadow-camera-bottom={-13}
        shadow-bias={-0.0004}
      />
      <pointLight position={[0, 5.2, 0]} intensity={dark ? 3.2 : 1.6} distance={14} color={pal.signal} />

      {/* Infinite studio floor + elevated circular architectural island */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.22, 0]} receiveShadow onClick={onReset}>
        <planeGeometry args={[80, 80]} />
        <meshStandardMaterial color={pal.floor} roughness={0.92} metalness={0.04} />
      </mesh>
      <mesh position={[0, -0.1, 0]} receiveShadow castShadow onClick={onReset}>
        <cylinderGeometry args={[9.4, 9.8, 0.2, 64]} />
        <meshStandardMaterial color={pal.island} roughness={0.7} metalness={0.14} />
      </mesh>
      <mesh position={[0, 0.005, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[9.15, 9.35, 72]} />
        <meshStandardMaterial color={pal.islandRim} roughness={0.45} metalness={0.5} />
      </mesh>
      <Grid
        position={[0, 0.004, 0]}
        args={[40, 40]}
        cellSize={1}
        cellThickness={0.5}
        cellColor={pal.gridCell}
        sectionSize={4}
        sectionThickness={1}
        sectionColor={pal.gridSection}
        fadeDistance={28}
        fadeStrength={1.3}
      />
      <ContactShadows position={[0, 0.008, 0]} opacity={dark ? 0.65 : 0.36} scale={24} blur={2.0} far={8} />

      {/* Subtle ambient telemetry dust particles */}
      <Sparkles
        count={36}
        scale={[18, 6, 18]}
        position={[0, 3, 0]}
        size={dark ? 2.4 : 1.6}
        speed={0.25}
        opacity={dark ? 0.45 : 0.25}
        color={pal.signal}
      />

      {/* Central Orchestrator Spire */}
      <OrchestratorSpire
        dark={dark}
        totalTokens={totalTokens}
        savedPct={savedPct}
        delegatedPct={delegatedPct}
        activeCount={activeTotal}
        pendingCount={pendingCount}
        lang={lang}
        onReset={onReset}
      />

      {/* 7 Bespoke Architectural Workstation Pads + Floor Conduits */}
      {STATIONS.map((spec) => (
        <StationPad
          key={spec.id}
          spec={spec}
          dark={dark}
          activeCount={activeByStation.get(spec.id) ?? 0}
          lang={lang}
        />
      ))}

      {/* 3D Delegation Arcs (Parent -> Subagents) */}
      {delegations.map((d) => (
        <DelegationArc key={d.key} from={d.from} to={d.to} color={pal.signal} />
      ))}

      {/* Articulated 3D Agent Bots */}
      {agents.map((a) => (
        <AgentBot
          key={a.key}
          agent={a}
          dark={dark}
          focused={a.id === focusAgentId}
          onPick={onPick}
          onDecide={onDecide}
        />
      ))}

      <OrbitControls
        ref={controlsRef}
        makeDefault
        enableDamping
        dampingFactor={0.08}
        minDistance={6}
        maxDistance={28}
        maxPolarAngle={Math.PI / 2.12}
      />
      <CameraRig preset={preset} focusPos={focused?.targetPos} controlsRef={controlsRef} />
    </>
  );
}

/**
 * Full-bleed AC-01 Tactile Architectural 3D Studio:
 * - Edge-to-edge 3D viewport + true browser Fullscreen toggle (`F` or button)
 * - Floating frosted-glass top toolbar, bottom-left activity ticker, and collapsible right inspector drawer
 */
export function Studio3DView({
  embedded = false,
  height = '42vh',
}: {
  embedded?: boolean;
  height?: string;
}) {
  const mode = useAgentCity((s) => s.viewMode);
  const agents = useAgentCity(selectAgents);
  const session = useAgentCity(selectSelectedSession);
  const approvals = useAgentCity(selectSessionApprovals);
  const overview = useAgentCity(selectCityOverview);
  const lang = useAgentCity((s) => s.lang);
  const picked = useAgentCity((s) => s.focusAgentId);
  const setFocus = useAgentCity((s) => s.setFocusAgent);
  const { decide } = useActions();
  const { theme: themeMode } = useUiTheme();

  const containerRef = useRef<HTMLDivElement>(null);
  const dwellRef = useRef(new Map<string, { station: StepCategory; doing: string; until: number }>());
  const [dwellTick, setDwellTick] = useState(0);
  const [liveOnly, setLiveOnly] = useState(true);
  const [preset, setPreset] = useState<CameraPreset>('iso');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const dark = themeMode === 'dark';
  const city = mode === 'city';
  const liveOverview = overview.filter((c) => !c.session.endedAt);
  const hasLive = liveOverview.length > 0;
  const shownOverview = city && liveOnly && hasLive ? liveOverview : overview;

  // Keep bots at their last active workstation for 12s so tool calls remain clearly visible when switching to 3D Studio
  useEffect(() => {
    const DWELL_MS = 12000;
    const now = Date.now();
    const groups = city ? shownOverview.map((g) => ({ sid: g.session.id, list: g.agents })) : session ? [{ sid: session.id, list: agents }] : [];
    for (const g of groups) {
      for (const a of g.list) {
        const act = a.activity;
        if (act.kind === 'step' && STATIONS.some((s) => s.id === act.category)) {
          dwellRef.current.set(`${g.sid}:${a.id}`, {
            station: act.category,
            doing: act.target ?? act.action,
            until: now + DWELL_MS,
          });
        }
      }
    }
    let nextWake = Infinity;
    for (const [k, v] of dwellRef.current) {
      if (v.until <= now) dwellRef.current.delete(k);
      else if (v.until < nextWake) nextWake = v.until;
    }
    if (!Number.isFinite(nextWake)) return;
    const timer = setTimeout(() => setDwellTick((n) => n + 1), Math.max(80, nextWake - now + 40));
    return () => clearTimeout(timer);
  }, [agents, city, session, shownOverview, dwellTick]);

  useEffect(() => {
    const onFs = () => setIsFullscreen(document.fullscreenElement === containerRef.current);
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const toggleFullscreen = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    if (document.fullscreenElement === el) {
      void document.exitFullscreen?.();
    } else {
      void el.requestFullscreen?.();
    }
  }, []);

  const { placed, pendingCount, totalTokens } = useMemo(() => {
    const raw: Omit<Placed3DAgent, 'targetPos'>[] = [];
    let pend = 0;
    let tokSum = 0;

    const pushGroup = (
      list: AgentView[],
      sess: typeof session,
      groupApprovals: typeof approvals,
      multi: boolean,
    ) => {
      pend += groupApprovals.length;
      if (sess?.usage?.total) tokSum += sess.usage.total;
      const approvalByAgent = new Map<string, string>();
      for (const ap of groupApprovals) {
        if (!approvalByAgent.has(ap.event.agent.id)) approvalByAgent.set(ap.event.agent.id, ap.requestId);
      }
      for (const a of list) {
        const u = agentUsage(sess?.usage, a.id);
        const model = u?.model ?? a.model;
        const profile = model ? classifyModel(model, u?.tier) : undefined;
        const modelLabel = profile?.label;
        const costUsd = u && profile
          ? (u.input * profile.price.input + u.output * profile.price.output + u.cacheWrite * profile.price.input * 1.25 + u.cacheRead * profile.price.input * 0.1) / 1e6
          : undefined;
        const sid = sess?.id ?? 'default';
        const agentKey = `${sid}:${a.id}`;
        const act = a.activity;
        const activeStation = act.kind === 'step' && STATIONS.some((s) => s.id === act.category) ? act.category : undefined;
        const dwell = !activeStation && act.kind === 'idle' ? dwellRef.current.get(agentKey) : undefined;
        const dwellActive = dwell && dwell.until > Date.now() ? dwell : undefined;
        const station: StepCategory | 'plaza' = activeStation ?? dwellActive?.station ?? 'plaza';
        const effectiveKind: AgentView['activity']['kind'] = dwellActive ? 'step' : act.kind;
        const doing =
          act.kind === 'step'
            ? (act.target ?? act.action)
            : dwellActive
              ? dwellActive.doing
              : act.kind === 'waiting'
                ? t('agent.waiting', lang)
                : act.kind === 'blocked'
                  ? t('agent.blocked', lang)
                  : act.kind === 'done'
                    ? t('agent.done', lang)
                    : t('agent.idle', lang);
        raw.push({
          key: agentKey,
          id: a.id,
          parentId: a.parentId,
          role: a.role,
          tool: sess?.tool ?? 'agentcity',
          sessionId: sid,
          sessionLabel: multi ? (sess?.project ?? sess?.tool) : undefined,
          model,
          modelLabel,
          tokens: u?.tokens,
          costUsd,
          kind: effectiveKind,
          station,
          doing,
          pendingApprovalId: approvalByAgent.get(a.id),
          color: providerColor(sess?.tool ?? '', model),
        });
      }
    };

    if (city) {
      for (const g of shownOverview) pushGroup(g.agents, g.session, g.approvals, true);
    } else if (session) {
      pushGroup(agents, session, approvals, false);
    }

    const byStation = new Map<StepCategory | 'plaza', Omit<Placed3DAgent, 'targetPos'>[]>();
    for (const a of raw) {
      const arr = byStation.get(a.station) ?? [];
      arr.push(a);
      byStation.set(a.station, arr);
    }

    const out: Placed3DAgent[] = [];
    for (const [st, list] of byStation) {
      const [sx, , sz] = stationPos(st);
      list.forEach((a, idx) => {
        if (st === 'plaza') {
          const angle = (idx / Math.max(1, list.length)) * Math.PI * 2 + Math.PI * 0.35;
          const r = list.length <= 4 ? 3.45 : 3.9;
          out.push({ ...a, targetPos: [Math.cos(angle) * r, 0, Math.sin(angle) * r] });
        } else {
          const spread = (idx - (list.length - 1) / 2) * 0.9;
          out.push({ ...a, targetPos: [sx + spread * 0.72, 0, sz + 0.35 + (idx % 2 === 0 ? 0.12 : -0.16)] });
        }
      });
    }

    return { placed: out, pendingCount: pend, totalTokens: tokSum };
  }, [agents, approvals, city, dwellTick, lang, session, shownOverview]);

  const eff = useMemo(
    () => savings(city ? shownOverview.map((g) => g.session.usage) : [session?.usage]),
    [city, session, shownOverview],
  );

  const focusAgentId = city
    ? picked
    : (picked && agents.some((a) => a.id === picked) ? picked : mainAgentId(agents));
  const focused = placed.find((a) => a.id === focusAgentId) ?? placed[0];

  const onDecide = (requestId: string, d: 'allow' | 'deny') => {
    void decide(requestId, d);
  };

  const handlePick = (id: string) => {
    const next = picked === id ? undefined : id;
    setFocus(next);
    if (next && !embedded) setDrawerOpen(true);
  };

  return (
    <div
      ref={containerRef}
      className={embedded ? 'ac-studio-embedded' : 'ac-studio-full'}
      style={embedded ? { height, minHeight: 340 } : undefined}
    >
      {/* Full-bleed 3D Canvas */}
      <div className="ac-studio-canvas-wrap">
        <Canvas shadows dpr={[1, 2]} camera={{ position: [12.4, 9.6, 12.4], fov: 36, near: 0.1, far: 120 }}>
          <StudioScene
            agents={placed}
            dark={dark}
            lang={lang}
            preset={preset}
            focusAgentId={focusAgentId}
            pendingCount={pendingCount}
            totalTokens={totalTokens}
            savedPct={eff.savedPct}
            delegatedPct={eff.delegatedPct}
            onPick={handlePick}
            onReset={() => { setFocus(undefined); setPreset('iso'); }}
            onDecide={onDecide}
          />
        </Canvas>
      </div>

      {!embedded ? (
        <>
          {/* Floating Glass Top Toolbar */}
          <div className="ac-studio-hud-top">
            <div className="ac-studio-glass ac-row">
              <span className="ac-rf-led ac-rf-led-ok" />
              <span className="ac-field-code">STUDIO-3D // AC-01</span>
              <span className="ac-pill">{placed.length} {lang === 'es' ? 'agentes' : 'agents'}</span>
              {focused?.modelLabel ? <span className="ac-pill">{focused.modelLabel}</span> : null}
              {totalTokens > 0 ? <span className="ac-pill">Σ {formatTokens(totalTokens)}</span> : null}
              {pendingCount > 0 ? (
                <span className="ac-pill ac-pill-signal">
                  {pendingCount} {lang === 'es' ? 'pend.' : 'pending'}
                </span>
              ) : null}
            </div>

            <div className="ac-studio-glass ac-row">
              <ModeSwitch />
              {city && overview.length > 1 ? (
                <div className="ac-seg" role="radiogroup" aria-label={lang === 'es' ? 'Filtro de sesiones' : 'Session filter'}>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={liveOnly && hasLive}
                    disabled={!hasLive}
                    className="ac-seg-btn"
                    onClick={() => setLiveOnly(true)}
                  >
                    {lang === 'es' ? 'En vivo' : 'Live'}
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={!liveOnly || !hasLive}
                    className="ac-seg-btn"
                    onClick={() => setLiveOnly(false)}
                  >
                    {lang === 'es' ? `Todas (${overview.length})` : `All (${overview.length})`}
                  </button>
                </div>
              ) : null}
              <div className="ac-seg" role="radiogroup" aria-label={lang === 'es' ? 'Cámara 3D' : '3D Camera'}>
                <button type="button" role="radio" aria-checked={preset === 'iso'} className="ac-seg-btn" onClick={() => setPreset('iso')}>
                  {lang === 'es' ? 'Iso' : 'Iso'}
                </button>
                <button type="button" role="radio" aria-checked={preset === 'top'} className="ac-seg-btn" onClick={() => setPreset('top')}>
                  {lang === 'es' ? 'Cenital' : 'Top'}
                </button>
                <button type="button" role="radio" aria-checked={preset === 'follow'} className="ac-seg-btn" onClick={() => setPreset('follow')}>
                  {lang === 'es' ? 'Seguir' : 'Follow'}
                </button>
              </div>
              <button
                type="button"
                className={drawerOpen || pendingCount > 0 ? 'ac-btn ac-btn-small ac-sel' : 'ac-btn ac-btn-small'}
                onClick={() => setDrawerOpen((v) => !v)}
              >
                {lang === 'es' ? 'Inspector' : 'Inspector'}
              </button>
              <button
                type="button"
                className={isFullscreen ? 'ac-btn ac-btn-small ac-sel' : 'ac-btn ac-btn-small'}
                onClick={toggleFullscreen}
                title={lang === 'es' ? 'Pantalla completa' : 'Fullscreen'}
              >
                {isFullscreen ? (lang === 'es' ? 'Salir' : 'Exit') : (lang === 'es' ? 'Pantalla completa' : 'Fullscreen')}
              </button>
            </div>
          </div>

          {/* Floating Bottom-Left Live Activity Ticker */}
          <div className="ac-studio-hud-bottom">
            <LiveActivityStrip limit={3} />
          </div>

          {/* Collapsible Floating Right Glass Inspector Drawer */}
          {drawerOpen || pendingCount > 0 ? (
            <aside className="ac-studio-drawer">
              <div className="ac-studio-drawer-head">
                <span className="ac-field-code">{lang === 'es' ? 'INSPECTOR EN VIVO' : 'LIVE INSPECTOR'}</span>
                <button type="button" className="ac-btn ac-btn-small" onClick={() => setDrawerOpen(false)}>
                  <Icon name="x" size={12} />
                </button>
              </div>
              <div className="ac-studio-drawer-body">
                <ApprovalGate />
                <AgentInspector />
                <AgentList />
              </div>
            </aside>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
