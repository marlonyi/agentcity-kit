import * as THREE from 'three';

/** A rigid piece to merge: unit geometry, colour and its transform relative to the merged mesh origin. */
export type Part = { geo: THREE.BufferGeometry; color: string | THREE.Color; matrix: THREE.Matrix4 };

type V3 = readonly [number, number, number];
const e = new THREE.Euler();
const q = new THREE.Quaternion();

/** Matrix from position / rotation (XYZ euler) / scale (number = uniform). */
export function T(pos: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], scale: V3 | number = 1): THREE.Matrix4 {
  const s = typeof scale === 'number' ? new THREE.Vector3(scale, scale, scale) : new THREE.Vector3(...scale);
  q.setFromEuler(e.set(rot[0], rot[1], rot[2]));
  return new THREE.Matrix4().compose(new THREE.Vector3(...pos), q, s);
}

/** Shorthand for a part. */
export function P(geo: THREE.BufferGeometry, color: string, pos?: V3, scale?: V3 | number, rot?: V3): Part {
  return { geo, color, matrix: T(pos, rot, scale) };
}

/** Re-parents parts under a transform (like nesting them in a <group>). */
export function within(parent: THREE.Matrix4, parts: Part[]): Part[] {
  return parts.map((p) => ({ ...p, matrix: parent.clone().multiply(p.matrix) }));
}

const tmpColor = new THREE.Color();

/**
 * Merges rigid parts into one non-indexed geometry with per-vertex colours (position, normal, color), so a whole
 * segment is drawn with a single draw call and a shared vertex-colour material.
 */
export function mergeParts(parts: readonly Part[]): THREE.BufferGeometry {
  const pieces: { g: THREE.BufferGeometry; c: THREE.Color }[] = [];
  let total = 0;
  for (const p of parts) {
    const g = p.geo.index ? p.geo.toNonIndexed() : p.geo.clone();
    g.applyMatrix4(p.matrix);
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    total += g.getAttribute('position').count;
    pieces.push({ g, c: tmpColor.set(p.color).clone() });
  }
  const pos = new Float32Array(total * 3);
  const nor = new Float32Array(total * 3);
  const col = new Float32Array(total * 3);
  let o = 0;
  for (const { g, c } of pieces) {
    const pa = g.getAttribute('position');
    const na = g.getAttribute('normal');
    for (let i = 0; i < pa.count; i++, o++) {
      pos[o * 3] = pa.getX(i); pos[o * 3 + 1] = pa.getY(i); pos[o * 3 + 2] = pa.getZ(i);
      nor[o * 3] = na.getX(i); nor[o * 3 + 1] = na.getY(i); nor[o * 3 + 2] = na.getZ(i);
      col[o * 3] = c.r; col[o * 3 + 1] = c.g; col[o * 3 + 2] = c.b;
    }
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.computeBoundingSphere();
  return out;
}

/** Shared vertex-colour materials: lit (flat Lambert) and unlit (glowing bits). */
export const VC_LAMBERT = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
export const VC_BASIC = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
