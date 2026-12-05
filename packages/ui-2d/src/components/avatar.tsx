import type { ReactNode } from 'react';
import { CATEGORY_COLORS, toolColor, type AgentActivity } from '@agent-city/ui-core';

export type AvatarMood = 'idle' | 'working' | 'waiting' | 'blocked' | 'done' | 'error';

export function moodOf(activity: AgentActivity, lastStatus?: string): AvatarMood {
  if (activity.kind === 'step') return 'working';
  if (activity.kind === 'waiting') return 'waiting';
  if (activity.kind === 'blocked') return 'blocked';
  if (activity.kind === 'done') return 'done';
  return lastStatus === 'error' ? 'error' : 'idle';
}

const ACCESSORIES: Record<string, ReactNode> = {
  // Headset with microphone: runs the crew.
  director: (
    <g fill="none" stroke="#1b2240" strokeWidth="3" strokeLinecap="round">
      <path d="M13 22a19 19 0 0 1 38 0" />
      <path d="M50 26c0 6-4 9-10 9" strokeWidth="2" />
      <circle cx="39" cy="35" r="2" fill="#f5b84a" stroke="none" />
      <rect x="9" y="19" width="6" height="10" rx="3" fill="#f5b84a" stroke="none" />
      <rect x="49" y="19" width="6" height="10" rx="3" fill="#f5b84a" stroke="none" />
    </g>
  ),
  // Square glasses over the visor: writes code.
  coder: (
    <g fill="none" stroke="#ffd27a" strokeWidth="2">
      <rect x="18" y="15" width="12" height="10" rx="2" />
      <rect x="34" y="15" width="12" height="10" rx="2" />
      <path d="M30 19h4" />
    </g>
  ),
  // Hard hat: checks that nothing breaks.
  tester: (
    <g>
      <path d="M14 13a18 12 0 0 1 36 0z" fill="#3fb68b" />
      <rect x="11" y="12" width="42" height="4" rx="2" fill="#2c8c69" />
      <rect x="30" y="3" width="4" height="7" rx="2" fill="#6fdcb0" />
    </g>
  ),
  // Monocle with chain.
  reviewer: (
    <g fill="none" stroke="#d79cf0" strokeWidth="2">
      <circle cx="39" cy="21" r="7" />
      <path d="M45 26c3 6 2 10-2 12" />
    </g>
  ),
  // Beret: draws the plan.
  planner: <path d="M16 12c4-8 28-8 32 0-10 3-22 3-32 0z" fill="#4aa3c7" />,
};

/** Accessory per role; unknown roles get the antenna. */
function accessory(role: string | undefined): ReactNode {
  const r = (role ?? '').toLowerCase();
  const key = Object.keys(ACCESSORIES).find((k) => r.includes(k));
  if (key) return ACCESSORIES[key];
  return (
    <g>
      <path d="M32 6V1" stroke="#9aa6c4" strokeWidth="2" strokeLinecap="round" />
      <circle cx="32" cy="1.5" r="2.5" fill="#6fd3ff" />
    </g>
  );
}

function eyes(mood: AvatarMood): ReactNode {
  const c = mood === 'blocked' || mood === 'error' ? '#ff8b7e' : mood === 'waiting' ? '#ffd27a' : '#6fd3ff';
  switch (mood) {
    case 'blocked':
      return <g stroke={c} strokeWidth="2.2" strokeLinecap="round"><path d="m23 17 5 5m0-5-5 5M36 17l5 5m0-5-5 5" /></g>;
    case 'done':
      return <g stroke={c} strokeWidth="2.2" fill="none" strokeLinecap="round"><path d="M23 21q2.5-3 5 0M36 21q2.5-3 5 0" /></g>;
    case 'waiting':
      return <g fill={c}><circle cx="25.5" cy="18" r="2.6" /><circle cx="38.5" cy="18" r="2.6" /></g>;
    case 'error':
      return <g fill={c}><circle cx="25.5" cy="21" r="2.4" /><circle cx="38.5" cy="21" r="2.4" /><path d="M22 16.5l6-1.5M42 16.5l-6-1.5" stroke={c} strokeWidth="1.6" /></g>;
    default:
      return <g fill={c} className="ac-av-eyes"><rect x="23" y="17" width="5" height="6" rx="2.5" /><rect x="36" y="17" width="5" height="6" rx="2.5" /></g>;
  }
}

export type AvatarProps = { role?: string; tool?: string; mood: AvatarMood; category?: string };

/** The avatar drawn in a 64x72 box, for embedding inside another SVG. */
export function AvatarShape({ role, tool, mood, category }: AvatarProps) {
  const body = toolColor(tool);
  const badge = category ? CATEGORY_COLORS[category as keyof typeof CATEGORY_COLORS] ?? CATEGORY_COLORS.other : '#2a3558';
  return (
    <g className={`ac-av ac-av-${mood}`}>
      <ellipse cx="32" cy="69" rx="17" ry="3" fill="#000" opacity=".35" />
      {mood === 'waiting' || mood === 'blocked' ? <circle className="ac-av-ring" cx="32" cy="38" r="31" fill="none" stroke={mood === 'waiting' ? '#f5b84a' : '#ff7b72'} strokeWidth="2.5" /> : null}
      <g className="ac-av-body">
        <rect x="9" y="42" width="7" height="15" rx="3.5" fill={body} opacity=".85" />
        <rect x="48" y="42" width="7" height="15" rx="3.5" fill={body} opacity=".85" />
        <rect x="16" y="38" width="32" height="27" rx="11" fill={body} />
        <circle cx="32" cy="51" r="6" fill={badge} stroke="#0b1020" strokeWidth="1.5" />
        <rect x="14" y="6" width="36" height="30" rx="13" fill="#e8edf9" />
        <rect x="19" y="12" width="26" height="16" rx="8" fill="#0f1730" />
        {eyes(mood)}
        {accessory(role)}
      </g>
    </g>
  );
}

/** Standalone avatar (inline SVG). Decorative: the surrounding text names the agent. */
export function Avatar({ size = 40, ...p }: AvatarProps & { size?: number }) {
  return (
    <svg width={size} height={size * 72 / 64} viewBox="-2 -2 68 76" aria-hidden="true" focusable="false" className="ac-avatar">
      <AvatarShape {...p} />
    </svg>
  );
}
