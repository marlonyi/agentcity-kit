import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import type { CityAgent } from './types.js';
import type { CityMessages } from './i18n.js';
import { GEO, SELECT_MAT, glow } from './resources.js';
import { VC_LAMBERT, mergeParts } from './merge.js';
import { LOCK_PARTS, PIVOTS, avatarGeometries, avatarHeadWithEyes } from './avatarModel.js';
import { Html, useBus } from './bus.js';
import { animationFor, blendPose, heldPropFor, isAnimated, poseAt, restPose, type AnimKind, type Pose } from './anim.js';
import { routeBetween, routeLength, sampleRoute, hash, type Spot, type Vec3 } from './stations.js';
import { roleKind, skinForAgent, uniformForTool } from './style.js';
import { themedUniform, useLook } from './theme.js';
import { bubbleText } from './speech.js';
import type { CityLang } from './types.js';

const WALK_SPEED = 2.4; // units per second
const CELEBRATE_S = 1.5;
const BUBBLE_S = 5.5;

export type AvatarProps = {
  agent: CityAgent;
  spot: Spot;
  spawnAt: Vec3;
  selected: boolean;
  reduced: boolean;
  lang: CityLang;
  m: CityMessages;
  onSelect?(id: string): void;
  /** Leaving avatars walk to `spot` and then call this. */
  onArrive?(): void;
  /** Extra height of the name/bubble column to avoid overlapping a neighbour's label. */
  labelLift?: number;
};

type Rig = {
  root: THREE.Group | null; body: THREE.Group | null; torso: THREE.Group | null; chest: THREE.Mesh | null;
  head: THREE.Group | null; eyes: THREE.Group | null; armL: THREE.Group | null; armR: THREE.Group | null;
  legL: THREE.Group | null; legR: THREE.Group | null; smoke: THREE.Group | null; lock: THREE.Group | null;
};

const LOCK_GEO = mergeParts(LOCK_PARTS);

/** Applies a pose to the rigid segments (elbows/knees are folded into the arm/leg swing). */
function applyPose(r: Rig, p: Pose): void {
  r.body?.position.set(0, 0.5 + p.y, 0);
  r.torso?.rotation.set(p.lean, p.twist, 0);
  r.chest?.scale.set(1, p.breathe, 1);
  r.head?.rotation.set(p.headX, p.headY, p.headZ);
  r.armL?.rotation.set(p.armLX + p.elbowL * 0.5, 0, p.armLZ);
  r.armR?.rotation.set(p.armRX + p.elbowR * 0.5, 0, p.armRZ);
  r.legL?.rotation.set(p.legL - p.kneeL * 0.3, 0, 0);
  r.legR?.rotation.set(p.legR - p.kneeR * 0.3, 0, 0);
}

const lerpAngle = (a: number, b: number, k: number): number => {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * k;
};

/* ------------------------------------------------------------------ avatar */

type Motion = {
  pos: THREE.Vector3; heading: number; route: Vec3[]; routeLen: number; s: number; key: string;
  celebrateUntil: number; nextBlink: number; blinkUntil: number; lastPrint: number; printSide: number;
  pose: Pose; kind: AnimKind;
};

/** Articulated low-poly avatar: walks along the streets, works with an animation per category, reacts to status. */
export function Avatar({ agent, spot, spawnAt, selected, reduced, lang, m, onSelect, onArrive, labelLift = 0 }: AvatarProps): ReactNode {
  const bus = useBus();
  const invalidate = useThree((s) => s.invalidate);
  const isSub = !!agent.parentId;
  const role = roleKind(agent.role, isSub);
  const { theme, saver } = useLook();
  const uni = themedUniform(uniformForTool(agent.tool), theme, agent.tool);
  const skin = skinForAgent(agent.id);
  const phase = (hash(agent.id) % 1000) / 100;
  const scale = isSub ? 0.8 : 1;

  const rig = useRef<Rig>({
    root: null, body: null, torso: null, chest: null, head: null, eyes: null, armL: null, armR: null,
    legL: null, legR: null, smoke: null, lock: null,
  });
  const set = <K extends keyof Rig>(k: K) => (v: Rig[K]) => { rig.current[k] = v; };

  const motion = useRef<Motion | null>(null);
  if (!motion.current) {
    const start = reduced ? spot.pos : spawnAt;
    motion.current = {
      pos: new THREE.Vector3(start[0], 0, start[2]), heading: spot.face, route: [], routeLen: 0, s: 0, key: '',
      celebrateUntil: 0, nextBlink: 2 + phase % 3, blinkUntil: 0, lastPrint: 0, printSide: 1, pose: restPose(), kind: 'idle',
    };
  }

  // Celebrate when a step finishes fine (working -> idle without an error result).
  const prevStatus = useRef(agent.status);
  const [celebrating, setCelebrating] = useState(false);
  useEffect(() => {
    const was = prevStatus.current;
    prevStatus.current = agent.status;
    if (was === 'working' && agent.status === 'idle' && agent.lastStatus !== 'error' && agent.lastStatus !== 'blocked') {
      motion.current!.celebrateUntil = -1; // armed: set to clock time on next frame
      setCelebrating(true);
      const t = setTimeout(() => setCelebrating(false), CELEBRATE_S * 1000);
      invalidate();
      return () => clearTimeout(t);
    }
    return undefined;
  }, [agent.status, agent.lastStatus, invalidate]);

  // Bubble: appears when the text changes, fades after a while (sticky for waiting/blocked/error).
  const base = bubbleText(agent, lang);
  const text = base || (celebrating ? bubbleText({ ...agent, lastStatus: 'ok' }, lang) : '');
  const sticky = agent.status === 'waiting' || agent.status === 'blocked' || agent.status === 'error';
  const [shown, setShown] = useState(true);
  useEffect(() => {
    setShown(true);
    if (sticky || !text) return undefined;
    const t = setTimeout(() => setShown(false), BUBBLE_S * 1000);
    return () => clearTimeout(t);
  }, [text, sticky]);

  const held = heldPropFor(animationFor(agent));
  const sad = agent.status === 'error' || agent.status === 'blocked';
  const geos = useMemo(() => avatarGeometries({ role, uniform: uni, skin, held, sad }), [role, uni, skin, held, sad]);
  const headEyes = useMemo(() => (saver ? avatarHeadWithEyes({ role, uniform: uni, skin, held, sad }) : undefined), [saver, role, uni, skin, held, sad]);
  const spotKey = `${spot.pos[0]},${spot.pos[2]}`;
  useEffect(() => { invalidate(); }, [spotKey, agent.status, agent.category, selected, reduced, invalidate]);

  useFrame(({ clock }, rawDelta) => {
    const mo = motion.current!;
    const r = rig.current;
    if (!r.root) return;
    const now = clock.elapsedTime;
    const dt = Math.min(rawDelta, 0.1);
    let busy = false;

    if (mo.celebrateUntil === -1) mo.celebrateUntil = now + CELEBRATE_S;
    const isCelebrating = now < mo.celebrateUntil;

    // new destination -> plan a route along the streets
    if (mo.key !== spotKey) {
      mo.key = spotKey;
      if (reduced) {
        mo.pos.set(spot.pos[0], 0, spot.pos[2]);
        mo.route = [];
      } else {
        mo.route = routeBetween([mo.pos.x, 0, mo.pos.z], spot.pos);
        mo.routeLen = routeLength(mo.route);
        mo.s = 0;
      }
    }

    let walking = false;
    if (mo.route.length > 1 && !isCelebrating) {
      mo.s += WALK_SPEED * dt;
      const smp = sampleRoute(mo.route, mo.s);
      mo.pos.set(smp.pos[0], 0, smp.pos[2]);
      mo.heading = lerpAngle(mo.heading, smp.heading, Math.min(1, dt * 10));
      walking = !smp.done;
      if (smp.done) {
        mo.route = [];
        onArrive?.();
      } else if (mo.s - mo.lastPrint > 0.32) {
        mo.lastPrint = mo.s;
        mo.printSide = -mo.printSide;
        bus.emitFootprint(mo.pos.x, mo.pos.z, mo.heading, mo.printSide * 0.08 * scale);
      }
      busy = true;
    } else if (!walking) {
      const before = mo.heading;
      mo.heading = reduced ? spot.face : lerpAngle(mo.heading, spot.face, Math.min(1, dt * 6));
      if (Math.abs(before - mo.heading) > 0.002) busy = true;
    }

    const kind: AnimKind = walking ? 'walk' : isCelebrating ? 'celebrate' : animationFor(agent);
    mo.kind = kind;
    const target = poseAt(kind, now, phase, reduced);
    if (reduced) Object.assign(mo.pose, target);
    else if (blendPose(mo.pose, target, Math.min(1, dt * 12))) busy = true;
    applyPose(r, mo.pose);
    if (!reduced && (isAnimated(kind) || isCelebrating)) busy = true;

    r.root.position.copy(mo.pos);
    r.root.rotation.y = mo.heading;
    bus.positions.set(agent.id, mo.pos);

    // blink (never with reduced motion)
    if (r.eyes) {
      if (!reduced && now > mo.nextBlink) { mo.blinkUntil = now + 0.12; mo.nextBlink = now + 2.5 + ((phase * 7 + now) % 3); }
      r.eyes.scale.y = !reduced && now < mo.blinkUntil ? 0.15 : 1;
    }
    // grey smoke puffs over the head on error
    if (r.smoke) {
      r.smoke.visible = agent.status === 'error';
      if (r.smoke.visible) r.smoke.children.forEach((c, i) => {
        const k = reduced ? i / 3 : ((now * 0.6 + i / 3) % 1);
        c.position.set(Math.sin(k * 6 + i) * 0.1, 1.45 + k * 0.6, 0);
        c.scale.setScalar(0.12 + k * 0.18);
      });
    }
    if (r.lock) {
      r.lock.visible = agent.status === 'blocked';
      if (r.lock.visible && !reduced) r.lock.rotation.y = Math.sin(now * 1.5) * 0.4;
    }
    if (busy) invalidate();
  });


  const click = (e: ThreeEvent<MouseEvent>) => { e.stopPropagation(); onSelect?.(agent.id); };
  const baseName = agent.role ?? (isSub ? m.subagent : agent.tool);
  const name = agent.peer ? `${agent.peer} · ${baseName}` : baseName;
  const accent = agent.status === 'waiting' ? '#f5a623' : agent.status === 'blocked' || agent.status === 'error' ? '#e5484d' : uni.shirt;

  return (
    <group ref={set('root')} onClick={click} scale={scale}
      onPointerOver={() => { document.body.style.cursor = 'pointer'; }} onPointerOut={() => { document.body.style.cursor = ''; }}>
      {selected && <mesh geometry={GEO.ring} material={SELECT_MAT} scale={[0.85, 1, 0.85]} position={[0, 0.02, 0]} raycast={() => null} />}
      <group ref={set('body')} position={[0, 0.5, 0]}>
        <group ref={set('legL')} position={PIVOTS.legL}><mesh geometry={geos.legL} material={VC_LAMBERT} /></group>
        <group ref={set('legR')} position={PIVOTS.legR}><mesh geometry={geos.legR} material={VC_LAMBERT} /></group>
        <group ref={set('torso')}>
          <mesh ref={set('chest')} geometry={geos.torso} material={VC_LAMBERT} />
          <group ref={set('armL')} position={PIVOTS.armL}><mesh geometry={geos.armL} material={VC_LAMBERT} /></group>
          <group ref={set('armR')} position={PIVOTS.armR}><mesh geometry={geos.armR} material={VC_LAMBERT} /></group>
          <group ref={set('head')} position={PIVOTS.head}>
            {saver ? <mesh geometry={headEyes!} material={VC_LAMBERT} /> : <>
              <mesh geometry={geos.head} material={VC_LAMBERT} />
              <group ref={set('eyes')} position={PIVOTS.eyes}><mesh geometry={geos.eyes} material={VC_LAMBERT} /></group>
            </>}
          </group>
        </group>
      </group>
      {/* status effects (drawn only while visible) */}
      <group ref={set('smoke')} visible={false}>
        {[0, 1, 2].map((i) => <mesh key={i} geometry={GEO.ico} material={glow('#8b9099', 0.7)} raycast={() => null} />)}
      </group>
      <group ref={set('lock')} visible={false} position={[0, 1.75, 0]}>
        <mesh geometry={LOCK_GEO} material={VC_LAMBERT} raycast={() => null} />
      </group>
      <Html position={[0, (isSub ? 2.05 : 1.85) + labelLift / scale, 0]} center zIndexRange={[30, 10]} style={{ pointerEvents: 'none' }}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3, transform: 'translateY(-50%)' }}>
          {agent.status === 'waiting' && (
            <div aria-hidden style={{
              width: 26, height: 26, borderRadius: 13, background: '#f5a623', color: '#1d2230', font: '800 18px/26px system-ui, sans-serif',
              textAlign: 'center', boxShadow: '0 0 12px #f5a623aa', animation: reduced ? undefined : 'none',
            }}>?</div>
          )}
          {text && (
            <div style={{
              maxWidth: 220, background: '#fffdf7', color: '#1d2230', font: '500 11px/1.3 system-ui, sans-serif',
              padding: '4px 8px', borderRadius: 10, border: `2px solid ${accent}`, whiteSpace: 'nowrap', overflow: 'hidden',
              textOverflow: 'ellipsis', boxShadow: '0 2px 6px #0006', opacity: shown ? 1 : 0,
              transition: reduced ? undefined : 'opacity 600ms ease', position: 'relative',
            }}>{text}</div>
          )}
          <button type="button" onClick={() => onSelect?.(agent.id)} aria-pressed={selected}
            title={`${name} · ${agent.tool} · ${m.roles[role]} · ${m.status[agent.status]}`}
            style={{
              pointerEvents: 'auto', cursor: 'pointer', background: selected ? '#ffffff' : '#1d2230dd', color: selected ? '#1d2230' : '#ffffff',
              border: `1px solid ${accent}`, borderRadius: 8, font: '600 10px/1.2 system-ui, sans-serif', padding: '1px 6px', whiteSpace: 'nowrap',
            }}>
            <span aria-hidden style={{ display: 'inline-block', width: 7, height: 7, borderRadius: 4, background: uni.shirt, marginRight: 4 }} />
            {name}
          </button>
        </div>
      </Html>
    </group>
  );
}
