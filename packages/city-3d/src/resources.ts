import * as THREE from 'three';

/**
 * One geometry per primitive and one material per colour, shared by the whole scene (and by every avatar).
 * Geometries are unit-sized; meshes scale them. Nothing here is ever disposed: it is a few KB for the page lifetime.
 */
export const GEO = {
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 8),
  cyl6: new THREE.CylinderGeometry(0.5, 0.5, 1, 6),
  cone: new THREE.ConeGeometry(0.5, 1, 6),
  ico: new THREE.IcosahedronGeometry(0.5, 0),
  ball: new THREE.IcosahedronGeometry(0.5, 1),
  dome: new THREE.SphereGeometry(0.5, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2),
  torus: new THREE.TorusGeometry(0.5, 0.12, 4, 12),
  halfTorus: new THREE.TorusGeometry(0.5, 0.08, 4, 10, Math.PI),
  disc: new THREE.CircleGeometry(0.5, 12).rotateX(-Math.PI / 2),
  ring: new THREE.RingGeometry(0.42, 0.5, 20).rotateX(-Math.PI / 2),
  plane: new THREE.PlaneGeometry(1, 1),
  // limbs pivot at the top: the geometry hangs down from the origin
  limb: new THREE.BoxGeometry(1, 1, 1).translate(0, -0.5, 0),
  gear: new THREE.CylinderGeometry(0.5, 0.5, 1, 8, 1),
};

const matCache = new Map<string, THREE.MeshLambertMaterial>();
/** Shared flat-shaded Lambert material per colour. */
export function mat(color: string): THREE.MeshLambertMaterial {
  let m = matCache.get(color);
  if (!m) {
    m = new THREE.MeshLambertMaterial({ color, flatShading: true });
    m.userData.vc = 'lambert';
    matCache.set(color, m);
  }
  return m;
}

const basicCache = new Map<string, THREE.MeshBasicMaterial>();
/** Shared unlit material (glows at night, ignores lights). */
export function glow(color: string, opacity = 1): THREE.MeshBasicMaterial {
  const key = `${color}|${opacity}`;
  let m = basicCache.get(key);
  if (!m) {
    m = new THREE.MeshBasicMaterial({ color, toneMapped: false, transparent: opacity < 1, opacity, depthWrite: opacity >= 1 });
    if (opacity >= 1) m.userData.vc = 'basic';
    basicCache.set(key, m);
  }
  return m;
}

/** Cheap blob shadow: a dark translucent disc instead of real shadow maps. */
export const SHADOW_MAT = new THREE.MeshBasicMaterial({ color: '#0b1220', transparent: true, opacity: 0.28, depthWrite: false });
export const SELECT_MAT = new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false, transparent: true, opacity: 0.9, depthWrite: false });
