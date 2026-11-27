import { useRef, type RefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import type { CityMessages } from './i18n.js';

/**
 * Debug overlay writer: draw calls and triangles of the last rendered frame (gl.info.render) and how many frames
 * were actually rendered in the last second (with frameloop="demand" an idle city shows 0 fps, which is the goal).
 * Writes straight into a DOM node a few times per second; never requests frames itself.
 */
export function DebugStats({ target, m }: { target: RefObject<HTMLDivElement | null>; m: CityMessages }): null {
  const gl = useThree((s) => s.gl);
  const frames = useRef<number[]>([]);
  const lastWrite = useRef(0);
  useFrame(() => {
    const now = performance.now();
    const f = frames.current;
    f.push(now);
    while (f.length && now - f[0]! > 1000) f.shift();
    if (now - lastWrite.current < 250 || !target.current) return;
    lastWrite.current = now;
    // read in useFrame = values of the previous frame (info is reset at the start of each render)
    const { calls, triangles } = gl.info.render;
    target.current.textContent = `${m.stats.calls}: ${calls}\n${m.stats.triangles}: ${triangles}\n${m.stats.fps}: ${f.length}`;
  });
  return null;
}
