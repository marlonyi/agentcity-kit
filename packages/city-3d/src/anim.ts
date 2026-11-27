import type { StepCategory } from '@agentcity/spec';
import type { CityAgent } from './types.js';
import { stationForCategory } from './stations.js';

/**
 * What the avatar is doing once it stands at its spot. Walking and the one-shot "celebrate" are layered on top
 * by the scene. Every category has its own work animation; anything unknown uses `other`.
 */
export type AnimKind =
  | 'idle' | 'waiting' | 'blocked' | 'error' | 'celebrate' | 'walk'
  | `work-${StepCategory}`;

/** Prop held in the right hand while doing an animation. */
export type HeldProp = 'none' | 'book' | 'scroll' | 'hammer' | 'flask' | 'blueprint' | 'megaphone' | 'wrench';

/** Static animation for an agent at rest at its spot. Total: unknown status/category never throws. */
export function animationFor(agent: Pick<CityAgent, 'status' | 'category'>): AnimKind {
  switch (agent.status) {
    case 'working': return `work-${stationForCategory(agent.category)}`;
    case 'waiting': return 'waiting';
    case 'blocked': return 'blocked';
    case 'error': return 'error';
    default: return 'idle';
  }
}

export function heldPropFor(kind: AnimKind): HeldProp {
  switch (kind) {
    case 'work-search': return 'book';
    case 'work-read': return 'scroll';
    case 'work-write': return 'hammer';
    case 'work-test': return 'flask';
    case 'work-plan': return 'blueprint';
    case 'work-communicate': return 'megaphone';
    case 'work-other': return 'wrench';
    default: return 'none';
  }
}

/** Joint angles (radians) and offsets of the articulated avatar. */
export type Pose = {
  y: number; // vertical offset of the whole body (bob / jump)
  lean: number; // torso pitch
  twist: number; // torso yaw
  headX: number; headY: number; headZ: number;
  armLX: number; armLZ: number; elbowL: number;
  armRX: number; armRZ: number; elbowR: number;
  legL: number; kneeL: number; legR: number; kneeR: number;
  breathe: number; // chest scale-y factor (1 = rest)
};

const REST: Pose = {
  y: 0, lean: 0, twist: 0, headX: 0, headY: 0, headZ: 0,
  armLX: 0, armLZ: 0.12, elbowL: -0.15, armRX: 0, armRZ: -0.12, elbowR: -0.15,
  legL: 0, kneeL: 0, legR: 0, kneeR: 0, breathe: 1,
};

/** Returns the rest pose (used with prefers-reduced-motion as the frozen frame of every animation). */
export function restPose(): Pose {
  return { ...REST };
}

const s = Math.sin;
const c = Math.cos;

/**
 * Procedural pose for animation `kind` at time `t` (seconds). `phase` desynchronises avatars.
 * Pure function of its inputs; with `reduced` it returns a static, readable pose (no cycles).
 */
export function poseAt(kind: AnimKind, t: number, phase = 0, reduced = false): Pose {
  const p = restPose();
  const T = reduced ? 0 : t + phase;
  const breath = reduced ? 1 : 1 + 0.025 * s(T * 2.2);
  p.breathe = breath;
  switch (kind) {
    case 'walk': {
      const w = T * 9;
      p.legL = 0.6 * s(w); p.legR = -0.6 * s(w);
      p.kneeL = 0.7 * Math.max(0, -s(w)); p.kneeR = 0.7 * Math.max(0, s(w));
      p.armLX = -0.55 * s(w); p.armRX = 0.55 * s(w);
      p.elbowL = -0.4; p.elbowR = -0.4;
      p.y = reduced ? 0 : 0.045 * Math.abs(c(w));
      p.lean = 0.08;
      p.headX = -0.04;
      break;
    }
    case 'idle':
      p.headY = reduced ? 0 : 0.25 * s(T * 0.5);
      p.armLZ = 0.1 + 0.02 * s(T * 2.2); p.armRZ = -p.armLZ;
      break;
    case 'celebrate': {
      const j = reduced ? 0 : Math.abs(s(T * 6));
      p.y = 0.35 * j;
      p.armLX = -2.8; p.armRX = -2.8; p.armLZ = 0.35; p.armRZ = -0.35;
      p.elbowL = -0.1; p.elbowR = -0.1;
      p.legL = -0.3 * j; p.legR = -0.3 * j; p.kneeL = 0.8 * j; p.kneeR = 0.8 * j;
      p.headX = -0.2;
      break;
    }
    case 'waiting':
      // right hand raised, gentle wave; weight shifting from foot to foot
      p.armRX = -2.9; p.armRZ = -0.25 + (reduced ? 0 : 0.2 * s(T * 4)); p.elbowR = -0.3;
      p.armLZ = 0.15;
      p.headX = -0.15; p.headZ = reduced ? 0 : 0.06 * s(T * 1.5);
      p.twist = reduced ? 0 : 0.05 * s(T * 1.5);
      break;
    case 'blocked':
      // arms crossed, head down
      p.armLX = -1.2; p.armRX = -1.2; p.armLZ = -0.6; p.armRZ = 0.6; p.elbowL = -1.6; p.elbowR = -1.6;
      p.headX = 0.35;
      p.lean = 0.05;
      break;
    case 'error':
      // scratching the head with the right hand
      p.armRX = -2.6; p.armRZ = -0.5; p.elbowR = -1.9 + (reduced ? 0 : 0.3 * s(T * 14));
      p.headZ = 0.18; p.headX = 0.05;
      p.armLZ = 0.2;
      break;
    case 'work-search':
      // holds a book in the left hand, flips pages with the right, head scanning
      p.armLX = -1.1; p.elbowL = -1.0; p.armLZ = -0.2;
      p.armRX = -1.0 + (reduced ? 0 : 0.25 * Math.max(0, s(T * 3))); p.elbowR = -1.1; p.armRZ = 0.2;
      p.headX = 0.3; p.headY = reduced ? 0 : 0.2 * s(T * 0.9);
      break;
    case 'work-read':
      // unrolls a scroll with both hands, reading line by line
      p.armLX = -1.2; p.armRX = -1.2; p.elbowL = -0.7; p.elbowR = -0.7;
      p.armLZ = 0.45; p.armRZ = -0.45;
      p.headX = 0.2 + (reduced ? 0 : 0.08 * s(T * 1.6));
      p.headY = reduced ? 0 : 0.18 * s(T * 0.8);
      break;
    case 'work-write': {
      // hammering: right arm swings down, left steadies the piece
      const h = reduced ? 0.5 : (s(T * 8) + 1) / 2;
      p.armRX = -2.2 + 1.5 * h; p.elbowR = -0.5; p.armRZ = -0.1;
      p.armLX = -1.0; p.elbowL = -0.9; p.armLZ = 0.1;
      p.lean = 0.25; p.headX = 0.35;
      p.y = reduced ? 0 : -0.02 * h;
      break;
    }
    case 'work-execute': {
      // pulls the factory lever back and forth
      const l = reduced ? 0 : s(T * 2.4);
      p.armRX = -1.4 + 0.5 * l; p.armLX = -1.4 + 0.5 * l; p.elbowL = -0.3; p.elbowR = -0.3;
      p.armLZ = -0.15; p.armRZ = 0.15;
      p.lean = 0.12 - 0.12 * l;
      p.legL = 0.25; p.legR = -0.25; p.kneeR = 0.2;
      break;
    }
    case 'work-test':
      // shakes a flask and peers at it
      p.armRX = -1.6; p.elbowR = -1.0 + (reduced ? 0 : 0.2 * s(T * 10)); p.armRZ = 0.25;
      p.armLX = -0.4; p.elbowL = -1.2;
      p.headX = 0.1; p.headZ = reduced ? 0 : 0.12 * s(T * 1.3);
      break;
    case 'work-plan':
      // points at the blueprint board
      p.armRX = -1.9 + (reduced ? 0 : 0.2 * s(T * 2)); p.armRZ = -0.15 + (reduced ? 0 : 0.25 * s(T * 1.1)); p.elbowR = -0.1;
      p.armLX = -0.9; p.elbowL = -1.3; p.armLZ = 0.15;
      p.headX = -0.2; p.headY = reduced ? 0 : 0.15 * s(T * 1.1);
      break;
    case 'work-communicate':
      // megaphone up, other hand waving
      p.armRX = -1.6; p.elbowR = -1.4; p.armRZ = 0.3;
      p.armLX = -2.6; p.armLZ = 0.3 + (reduced ? 0 : 0.3 * s(T * 5)); p.elbowL = -0.2;
      p.headX = -0.25;
      p.y = reduced ? 0 : 0.02 * Math.abs(s(T * 5));
      break;
    case 'work-other':
      // tinkering with a wrench
      p.armRX = -1.3; p.elbowR = -0.8; p.armRZ = (reduced ? 0 : 0.35 * s(T * 5)) - 0.1;
      p.armLX = -1.1; p.elbowL = -0.9;
      p.lean = 0.15; p.headX = 0.3;
      break;
  }
  return p;
}

/** True when an animation keeps moving by itself (the scene must keep requesting frames). */
export function isAnimated(kind: AnimKind): boolean {
  return kind !== 'idle' && kind !== 'blocked';
}

/** Moves `cur` towards `target` by factor k (0..1) in place; returns true while still noticeably different. */
export function blendPose(cur: Pose, target: Pose, k: number): boolean {
  let moving = false;
  for (const key of Object.keys(target) as (keyof Pose)[]) {
    const d = target[key] - cur[key];
    cur[key] += d * k;
    if (Math.abs(d) > 0.01) moving = true;
  }
  return moving;
}
