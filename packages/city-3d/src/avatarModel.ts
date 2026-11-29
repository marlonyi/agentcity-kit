import type * as THREE from 'three';
import { GEO } from './resources.js';
import { P, T, mergeParts, within, type Part } from './merge.js';
import type { HeldProp } from './anim.js';
import type { RoleKind, Uniform } from './style.js';

/** Rigid segments of an avatar; each one is a single merged mesh (one draw call). */
export const AVATAR_SEGMENTS = ['torso', 'head', 'eyes', 'armL', 'armR', 'legL', 'legR'] as const;
export type AvatarSegment = (typeof AVATAR_SEGMENTS)[number];

export type AvatarSpec = { role: RoleKind; uniform: Uniform; skin: string; held: HeldProp; sad: boolean };

// Segment pivots (in the body frame; the body sits at y = 0.5 above the feet).
export const PIVOTS = {
  legL: [0.1, 0, 0], legR: [-0.1, 0, 0], armL: [0.24, 0.42, 0], armR: [-0.24, 0.42, 0], head: [0, 0.5, 0], eyes: [0, 0.22, 0.15],
} as const;

const HAND_Y = -0.4;

function heldItem(kind: HeldProp): Part[] {
  switch (kind) {
    case 'book':
      return within(T([0, -0.04, 0.06], [0.3, 0, 0]), [
        P(GEO.box, '#8b3a3a', [0, 0, 0], [0.16, 0.2, 0.05]),
        P(GEO.box, '#f4ecd8', [0.012, 0, 0], [0.14, 0.18, 0.055]),
      ]);
    case 'scroll':
      return within(T([0.1, -0.03, 0.06], [0, 0, Math.PI / 2]), [
        P(GEO.cyl6, '#f1e4c3', [0, 0, 0], [0.06, 0.34, 0.06]),
        P(GEO.box, '#f7efdc', [0, 0, -0.1], [0.005, 0.3, 0.2]),
      ]);
    case 'hammer':
      return within(T([0, -0.02, 0.05], [Math.PI / 2, 0, 0]), [
        P(GEO.cyl6, '#9b6a3c', [0, 0.12, 0], [0.04, 0.32, 0.04]),
        P(GEO.box, '#6f7682', [0, 0.28, 0], [0.16, 0.08, 0.08]),
      ]);
    case 'flask':
      return within(T([0, -0.02, 0.06]), [
        P(GEO.cone, '#9fe8c6', [0, 0.08, 0], [0.16, 0.18, 0.16]),
        P(GEO.cyl6, '#e9fbf3', [0, 0.21, 0], [0.05, 0.1, 0.05]),
      ]);
    case 'blueprint':
      return [P(GEO.box, '#2f6fb0', [0, -0.05, 0.1], [0.02, 0.22, 0.3], [0, 0.4, 0])];
    case 'megaphone':
      return [P(GEO.cone, '#e8c547', [0, -0.02, 0.14], [0.14, 0.26, 0.14], [-Math.PI / 2, 0, 0])];
    case 'wrench':
      return within(T([0, -0.02, 0.06], [Math.PI / 2, 0, 0]), [
        P(GEO.box, '#9aa3ad', [0, 0.1, 0], [0.04, 0.26, 0.03]),
        P(GEO.torus, '#9aa3ad', [0, 0.25, 0], 0.07),
      ]);
    default:
      return [];
  }
}

function offHand(role: RoleKind): Part[] {
  if (role === 'director') // clipboard
    return within(T([0, -0.04, 0.05], [0.4, 0, 0]), [
      P(GEO.box, '#8a5a33', [0, 0, 0], [0.16, 0.22, 0.02]),
      P(GEO.box, '#ffffff', [0, -0.01, 0], [0.13, 0.17, 0.025]),
    ]);
  if (role === 'reviewer') // magnifying glass
    return within(T([0, -0.03, 0.05]), [
      P(GEO.cyl6, '#6b4a2b', [0, 0, 0], [0.03, 0.14, 0.03]),
      P(GEO.torus, '#c9a227', [0, 0.12, 0], 0.1),
      P(GEO.disc, '#cfefff', [0, 0.12, 0], 0.16, [Math.PI / 2, 0, 0]),
    ]);
  return [];
}

function headGear(role: RoleKind, trim: string, hair: string): Part[] {
  const cap = P(GEO.dome, hair, [0, 0.03, -0.01], [0.36, 0.3, 0.36]);
  switch (role) {
    case 'director':
      return [
        P(GEO.dome, trim, [0, 0.05, 0], [0.37, 0.26, 0.37]),
        P(GEO.box, trim, [0, 0.06, 0.2], [0.26, 0.025, 0.16]),
        P(GEO.ico, '#ffd166', [0, 0.15, 0.16], 0.07),
      ];
    case 'coder':
      return [
        cap,
        P(GEO.halfTorus, '#2b2f3a', [0, 0.02, 0], 0.4),
        P(GEO.cyl, '#2b2f3a', [-0.2, 0.01, 0], [0.08, 0.08, 0.13], [0, 0, Math.PI / 2]),
        P(GEO.cyl, '#2b2f3a', [0.2, 0.01, 0], [0.08, 0.08, 0.13], [0, 0, Math.PI / 2]),
        P(GEO.ico, '#5be3ff', [0.25, 0.01, 0], 0.05),
      ];
    case 'tester':
      return [cap, P(GEO.box, '#9be8ff', [0, 0.09, 0.17], [0.3, 0.06, 0.05])];
    case 'reviewer':
      return [
        cap,
        P(GEO.torus, '#1d2230', [-0.07, -0.02, 0.19], 0.07),
        P(GEO.torus, '#1d2230', [0.07, -0.02, 0.19], 0.07),
      ];
    case 'researcher':
      return [
        P(GEO.dome, '#c9a66b', [0, 0.06, 0], [0.4, 0.22, 0.4]),
        P(GEO.cyl, '#c9a66b', [0, 0.06, 0], [0.56, 0.02, 0.56]),
      ];
  }
}

function bodyGear(role: RoleKind): Part[] {
  if (role === 'tester') return [ // lab coat, longer than the torso
    P(GEO.box, '#f3f5f7', [0, 0.2, 0], [0.41, 0.5, 0.27]),
    P(GEO.box, '#f3f5f7', [0, -0.08, 0], [0.4, 0.14, 0.26]),
  ];
  if (role === 'researcher') return [ // backpack with bedroll
    P(GEO.box, '#7a5a3a', [0, 0.22, -0.18], [0.3, 0.34, 0.14]),
    P(GEO.cyl6, '#3f6b4a', [0, 0.42, -0.2], [0.1, 0.32, 0.1], [0, 0, Math.PI / 2]),
  ];
  return [];
}

/** Parts of every segment, in the segment's own pivot frame. Pure (no GPU). */
export function avatarParts(spec: AvatarSpec): Record<AvatarSegment, Part[]> {
  const { role, uniform: u, skin } = spec;
  const sleeve = role === 'tester' ? '#f3f5f7' : u.shirt;
  const leg = (): Part[] => [
    P(GEO.limb, u.pants, [0, 0, 0], [0.13, 0.25, 0.13]),
    P(GEO.limb, u.pants, [0, -0.25, 0], [0.12, 0.22, 0.12]),
    P(GEO.box, '#2a2522', [0, -0.49, 0.03], [0.13, 0.06, 0.2]),
  ];
  const arm = (extra: Part[]): Part[] => [
    P(GEO.limb, u.shirt, [0, 0, 0], [0.1, 0.2, 0.1]),
    P(GEO.limb, sleeve, [0, -0.2, 0], [0.09, 0.17, 0.09]),
    P(GEO.ico, skin, [0, HAND_Y, 0], 0.1),
    ...within(T([0, HAND_Y, 0]), extra),
  ];
  return {
    torso: [
      P(GEO.box, u.shirt, [0, 0.24, 0], [0.38, 0.44, 0.24]),
      P(GEO.box, u.trim, [0, 0.03, 0], [0.385, 0.05, 0.245]),
      P(GEO.box, u.trim, [0, 0.44, 0], [0.2, 0.05, 0.25]),
      ...bodyGear(role),
    ],
    head: [
      P(GEO.box, skin, [0, 0.02, 0], [0.09, 0.08, 0.09]),
      ...within(T([0, 0.2, 0]), [
        P(GEO.ball, skin, [0, 0, 0], [0.34, 0.32, 0.32]),
        P(GEO.box, '#f29a8e', [-0.11, -0.05, 0.14], [0.05, 0.025, 0.02]),
        P(GEO.box, '#f29a8e', [0.11, -0.05, 0.14], [0.05, 0.025, 0.02]),
        P(GEO.box, '#7a3b33', [0, -0.08, 0.155], [0.06, spec.sad ? 0.012 : 0.022, 0.02]),
        ...headGear(role, u.trim, u.hair),
      ]),
    ],
    eyes: [
      P(GEO.box, '#1b1b22', [-0.07, 0, 0], [0.045, 0.06, 0.03]),
      P(GEO.box, '#1b1b22', [0.07, 0, 0], [0.045, 0.06, 0.03]),
    ],
    armL: arm(offHand(role)),
    armR: arm(heldItem(spec.held)),
    legL: leg(),
    legR: leg(),
  };
}

const cache = new Map<string, Record<AvatarSegment, THREE.BufferGeometry>>();

/**
 * One merged geometry per segment (vertex colours). Cached per look, so avatars of the same tool/role share
 * GPU buffers; the number of looks is small and bounded, so the cache is never evicted.
 */
export function avatarGeometries(spec: AvatarSpec): Record<AvatarSegment, THREE.BufferGeometry> {
  const key = JSON.stringify(spec);
  let g = cache.get(key);
  if (!g) {
    const parts = avatarParts(spec);
    g = Object.fromEntries(AVATAR_SEGMENTS.map((s) => [s, mergeParts(parts[s])])) as Record<AvatarSegment, THREE.BufferGeometry>;
    cache.set(key, g);
  }
  return g;
}

/** Padlock shown over a blocked avatar: one merged mesh. */
export const LOCK_PARTS: Part[] = [
  P(GEO.box, '#e5484d', [0, 0, 0], [0.28, 0.22, 0.12]),
  P(GEO.halfTorus, '#b8bec8', [0, 0.1, 0], [0.22, 0.22, 0.4]),
  P(GEO.box, '#3a1214', [0, 0, 0], [0.05, 0.08, 0.13]),
];

const headCache = new Map<string, THREE.BufferGeometry>();
/** Saver mode: head and eyes in one mesh (no blinking, one draw call less per avatar). Cached per look. */
export function avatarHeadWithEyes(spec: AvatarSpec): THREE.BufferGeometry {
  const key = JSON.stringify(spec);
  let g = headCache.get(key);
  if (!g) {
    const parts = avatarParts(spec);
    g = mergeParts([...parts.head, ...within(T([...PIVOTS.eyes]), parts.eyes)]);
    headCache.set(key, g);
  }
  return g;
}
