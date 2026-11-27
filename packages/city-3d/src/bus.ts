import { createContext, useContext, type ComponentProps, type ReactNode, type RefObject } from 'react';
import { createElement } from 'react';
import { Html as DreiHtml } from '@react-three/drei';
import type * as THREE from 'three';
import type { Vec3 } from './stations.js';

/**
 * Mutable per-scene registry shared by the 3D components without re-rendering React:
 * live avatar positions (camera follow, handoffs), footprint and envelope emitters.
 */
export type SceneBus = {
  positions: Map<string, THREE.Vector3>;
  emitFootprint: (x: number, z: number, heading: number, side: number) => void;
  sendEnvelope: (from: Vec3, to: Vec3) => void;
};

export function createBus(): SceneBus {
  return { positions: new Map(), emitFootprint: () => {}, sendEnvelope: () => {} };
}

export const BusContext = createContext<SceneBus | null>(null);
export function useBus(): SceneBus {
  const b = useContext(BusContext);
  if (!b) throw new Error('SceneBus missing');
  return b;
}

/**
 * Labels are portalled into an overlay div we own instead of the canvas' parent. With drei's default target,
 * unmounting the city (e.g. switching tabs) makes each label's cleanup call removeChild on a node React already
 * detached, which throws NotFoundError.
 */
export const LabelLayer = createContext<RefObject<HTMLDivElement | null> | null>(null);
export function Html(props: ComponentProps<typeof DreiHtml>): ReactNode {
  const layer = useContext(LabelLayer);
  return createElement(DreiHtml, { ...props, ...(layer ? { portal: layer as RefObject<HTMLElement> } : {}) });
}
