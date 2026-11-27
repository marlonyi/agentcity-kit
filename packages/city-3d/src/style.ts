import { colorForTool, hash } from './stations.js';

/** Avatar archetype, chosen from the agent's free-form role. Drives the accessory. */
export type RoleKind = 'director' | 'coder' | 'tester' | 'reviewer' | 'researcher';

/** Maps any role string to an archetype. Top-level agents without a known role are directors. Never throws. */
export function roleKind(role: string | undefined, isSubagent: boolean): RoleKind {
  const r = (role ?? '').toLowerCase();
  if (/(test|qa|verif)/.test(r)) return 'tester';
  if (/(review|audit|critic|lint)/.test(r)) return 'reviewer';
  if (/(research|explor|search|investig|scout)/.test(r)) return 'researcher';
  if (/(cod|dev|engineer|implement|build|program|fix)/.test(r)) return 'coder';
  if (/(main|lead|director|orchestr|manager|plan|root)/.test(r)) return 'director';
  return isSubagent ? 'coder' : 'director';
}

/** "Uniform" per tool: shirt, trousers, trim (collar/stripe) and skin/hair tone. */
export type Uniform = { shirt: string; pants: string; trim: string; hair: string };

const UNIFORMS: Record<string, Uniform> = {
  'claude-code': { shirt: '#d97757', pants: '#f1e3d3', trim: '#7a3b22', hair: '#4a2e22' },
  cursor: { shirt: '#3a3a48', pants: '#1f1f27', trim: '#f2f2f2', hair: '#20202a' },
  codex: { shirt: '#10a37f', pants: '#24423a', trim: '#e9fff7', hair: '#2b2b2b' },
  'gemini-cli': { shirt: '#4285f4', pants: '#1f3b73', trim: '#fbbc04', hair: '#3b2a1f' },
  gemini: { shirt: '#4285f4', pants: '#1f3b73', trim: '#fbbc04', hair: '#3b2a1f' },
  chatgpt: { shirt: '#74aa9c', pants: '#30463f', trim: '#ffffff', hair: '#2b2b2b' },
  proxy: { shirt: '#8e6cd8', pants: '#3b2d5e', trim: '#e6dcff', hair: '#2d2238' },
  sdk: { shirt: '#e2b93b', pants: '#5b4a1a', trim: '#2b2b2b', hair: '#5b3b1a' },
};

const HAIRS = ['#2b2b2b', '#4a2e22', '#8a5a2b', '#c9a227', '#6b3b6b', '#d7d0c8'];
const SKINS = ['#f1c9a5', '#e0ac85', '#c68c63', '#9c6b4a', '#f6d7bd', '#7a4f36'];

/** Uniform for any tool name; unknown tools get a stable colour derived from the name and grey trousers. */
export function uniformForTool(tool: string): Uniform {
  const u = UNIFORMS[tool.toLowerCase()];
  if (u) return u;
  return { shirt: colorForTool(tool), pants: '#4b505a', trim: '#e8e8e8', hair: HAIRS[hash(tool) % HAIRS.length]! };
}

/** Stable skin tone per agent id (variety in the crowd, no meaning attached). */
export function skinForAgent(id: string): string {
  return SKINS[hash(id + 'skin') % SKINS.length]!;
}
