import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import { useThree } from '@react-three/fiber';
import type { RenderQuality } from './theme.js';

export type CityQuality = 'auto' | RenderQuality;

/** What the browser tells us about the device (all optional: unknown = not weak). */
export type DeviceProbe = {
  /** WEBGL_debug_renderer_info UNMASKED_RENDERER_WEBGL. */
  renderer?: string;
  cores?: number;
  /** navigator.deviceMemory (GB, rounded down by the browser). */
  memoryGb?: number;
  battery?: { level: number; charging: boolean };
  saveData?: boolean;
};

/** Software rasterisers and old/mobile GPUs that struggle with the full city. */
const WEAK_GPU = /swiftshader|llvmpipe|softpipe|software|basic render|mali-[2-4t]|adreno[^0-9]*[1-5]\d\d\b|powervr|intel\(r\) hd graphics( [1-5]\d{2,3})?\b|\bgma\b|mesa offscreen/i;

/** Pure: picks the effective quality. `auto` chooses `saver` on weak GPUs, few cores/little memory, low battery or Save-Data. */
export function chooseQuality(pref: CityQuality | undefined, probe: DeviceProbe): RenderQuality {
  if (pref === 'high' || pref === 'saver') return pref;
  if (probe.saveData) return 'saver';
  if (probe.renderer && WEAK_GPU.test(probe.renderer)) return 'saver';
  if (probe.cores !== undefined && probe.cores <= 2) return 'saver';
  if (probe.memoryGb !== undefined && probe.memoryGb <= 2) return 'saver';
  if (probe.cores !== undefined && probe.memoryGb !== undefined && probe.cores <= 4 && probe.memoryGb <= 4) return 'saver';
  if (probe.battery && !probe.battery.charging && probe.battery.level < 0.2) return 'saver';
  return 'high';
}

let cachedRenderer: string | undefined | null = null;
function rendererName(): string | undefined {
  if (cachedRenderer !== null) return cachedRenderer;
  cachedRenderer = undefined;
  try {
    const c = document.createElement('canvas');
    const gl = (c.getContext('webgl') ?? c.getContext('experimental-webgl')) as WebGLRenderingContext | null;
    if (gl) {
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      cachedRenderer = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? '') || undefined;
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  } catch { /* no WebGL info: treat as unknown */ }
  return cachedRenderer;
}

type Nav = Navigator & {
  deviceMemory?: number;
  connection?: { saveData?: boolean };
  getBattery?: () => Promise<{ level: number; charging: boolean; addEventListener?(t: string, f: () => void): void; removeEventListener?(t: string, f: () => void): void }>;
};

function probeSync(): DeviceProbe {
  if (typeof navigator === 'undefined') return {};
  const n = navigator as Nav;
  const r = rendererName();
  return {
    ...(r ? { renderer: r } : {}),
    ...(n.hardwareConcurrency ? { cores: n.hardwareConcurrency } : {}),
    ...(n.deviceMemory ? { memoryGb: n.deviceMemory } : {}),
    ...(n.connection?.saveData ? { saveData: true } : {}),
  };
}

/** Effective quality for the `quality` prop; `auto` probes the device once and follows the battery. */
export function useQuality(pref: CityQuality | undefined): RenderQuality {
  const auto = pref !== 'high' && pref !== 'saver';
  const [probe, setProbe] = useState<DeviceProbe>(() => (auto ? probeSync() : {}));
  useEffect(() => {
    if (!auto || typeof navigator === 'undefined') return undefined;
    setProbe(probeSync());
    const n = navigator as Nav;
    let off = (): void => {};
    let alive = true;
    n.getBattery?.().then((b) => {
      if (!alive) return;
      const upd = () => setProbe((p) => ({ ...p, battery: { level: b.level, charging: b.charging } }));
      upd();
      b.addEventListener?.('levelchange', upd);
      b.addEventListener?.('chargingchange', upd);
      off = () => { b.removeEventListener?.('levelchange', upd); b.removeEventListener?.('chargingchange', upd); };
    }).catch(() => {});
    return () => { alive = false; off(); };
  }, [auto]);
  return chooseQuality(pref, probe);
}

/**
 * Caps rendering at `fps` while animations keep requesting frames (render-on-demand still draws 0 frames when idle).
 * Wraps the store's `invalidate` so every caller (useFrame, props, controls) is throttled.
 */
export function FrameCap({ fps }: { fps: number }): ReactNode {
  const get = useThree((s) => s.get);
  const set = useThree((s) => s.set);
  useLayoutEffect(() => {
    const original = get().invalidate;
    const gap = 1000 / fps;
    let last = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const capped = (frames?: number): void => {
      const now = performance.now();
      if (now - last >= gap) { last = now; original(frames); return; }
      if (timer) return;
      timer = setTimeout(() => { timer = undefined; last = performance.now(); original(frames); }, gap - (now - last));
    };
    set({ invalidate: capped });
    return () => { if (timer) clearTimeout(timer); set({ invalidate: original }); };
  }, [fps, get, set]);
  return null;
}
