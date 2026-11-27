import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeParts, VC_BASIC, VC_LAMBERT, type Part } from './merge.js';

const noRaycast = (): void => {};

/**
 * Collects the static meshes under `root` that can be merged. Named objects (animated parts) and nested bake roots
 * are skipped with their whole subtree; hidden meshes are skipped too.
 */
export function collectBakeable(root: THREE.Object3D): Map<string, { material: THREE.Material; parts: Part[]; sources: THREE.Mesh[] }> {
  root.updateWorldMatrix(true, true);
  const inv = root.matrixWorld.clone().invert();
  const groups = new Map<string, { material: THREE.Material; parts: Part[]; sources: THREE.Mesh[] }>();
  const visit = (obj: THREE.Object3D): void => {
    for (const child of obj.children) {
      if (child.userData.baked || !child.visible || child.name || child.userData.bakeRoot) continue;
      const mesh = child as THREE.Mesh;
      if (mesh.isMesh && !(child as THREE.InstancedMesh).isInstancedMesh && !Array.isArray(mesh.material)) {
        const m = mesh.material as THREE.MeshBasicMaterial;
        const kind = m.userData.vc as string | undefined;
        const key = kind ?? (m.userData.mergeSame ? `same:${m.uuid}` : '');
        if (key) {
          let g = groups.get(key);
          if (!g) {
            g = { material: kind === 'lambert' ? VC_LAMBERT : kind === 'basic' ? VC_BASIC : m, parts: [], sources: [] };
            groups.set(key, g);
          }
          g.parts.push({ geo: mesh.geometry, color: m.color, matrix: inv.clone().multiply(mesh.matrixWorld) });
          g.sources.push(mesh);
        }
      }
      visit(child);
    }
  };
  visit(root);
  return groups;
}

/**
 * Merges the static meshes of its children into one draw call per material kind (vertex colours), hiding the
 * originals. Re-bakes when `deps` changes (e.g. lit windows). Named children stay live so they can be animated.
 */
export function Bake({ children, deps }: { children: ReactNode; deps?: unknown }): ReactNode {
  const ref = useRef<THREE.Group>(null);
  const invalidate = useThree((s) => s.invalidate);
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return undefined;
    const made: THREE.Mesh[] = [];
    const hidden: THREE.Mesh[] = [];
    for (const g of collectBakeable(root).values()) {
      if (g.sources.length < 2 && g.material !== VC_LAMBERT && g.material !== VC_BASIC) continue;
      const mesh = new THREE.Mesh(mergeParts(g.parts), g.material);
      mesh.userData.baked = true;
      mesh.raycast = noRaycast;
      root.add(mesh);
      made.push(mesh);
      for (const s of g.sources) { s.visible = false; hidden.push(s); }
    }
    invalidate();
    return () => {
      for (const m of made) { root.remove(m); m.geometry.dispose(); }
      for (const s of hidden) s.visible = true;
    };
  }, [deps, invalidate]);
  return <group ref={ref} userData={{ bakeRoot: true }}>{children}</group>;
}
