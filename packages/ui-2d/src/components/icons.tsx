import type { ReactNode, SVGProps } from 'react';
import type { StepCategory } from '@agent-city/spec';
import { safeCategory } from '@agent-city/ui-core';

type IconProps = { size?: number; title?: string; className?: string } & Omit<SVGProps<SVGSVGElement>, 'children'>;

/** Base 24x24 stroke icon. Decorative unless a title is given. */
function Svg({ size = 18, title, className, children, ...rest }: IconProps & { children: ReactNode }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}
      strokeLinecap="round" strokeLinejoin="round" className={className ? `ac-svg ${className}` : 'ac-svg'}
      role={title ? 'img' : undefined} aria-hidden={title ? undefined : true} aria-label={title} focusable="false" {...rest}>
      {children}
    </svg>
  );
}

const CATEGORY_PATHS: Record<StepCategory, ReactNode> = {
  search: <><circle cx="10.5" cy="10.5" r="5.5" /><path d="m15 15 5 5" /><path d="M8 10.5a2.5 2.5 0 0 1 2.5-2.5" /></>,
  read: <><path d="M3 5.5c3-1.5 6-1.5 9 .5v13c-3-2-6-2-9-.5z" /><path d="M21 5.5c-3-1.5-6-1.5-9 .5v13c3-2 6-2 9-.5z" /></>,
  write: <><path d="M4 20h4L19.5 8.5a2.1 2.1 0 0 0-4-4L4 16z" /><path d="m13.5 6.5 4 4" /></>,
  execute: <><rect x="3" y="4.5" width="18" height="15" rx="2.5" /><path d="m7 10 3 2.5L7 15" /><path d="M12.5 15H17" /></>,
  test: <><path d="M9.5 3.5h5" /><path d="M10.5 3.5v5.5L5 18.5a1.5 1.5 0 0 0 1.3 2h11.4a1.5 1.5 0 0 0 1.3-2L13.5 9V3.5" /><path d="M7.5 14.5h9" /></>,
  plan: <><circle cx="6" cy="6" r="2.2" /><circle cx="18" cy="12" r="2.2" /><circle cx="6" cy="18" r="2.2" /><path d="M8.2 6.5c5 .5 7 2 7.6 4.2M8.2 17.5c5-.5 7-2 7.6-4.2" /></>,
  communicate: <><path d="M4 5.5h16v10H10l-4.5 3.5v-3.5H4z" /><path d="M8 10.5h.01M12 10.5h.01M16 10.5h.01" /></>,
  other: <><path d="M12 3 20 7.5v9L12 21l-8-4.5v-9z" /><path d="M12 12v9M12 12l8-4.5M12 12 4 7.5" /></>,
};

export function CategoryIcon({ category, ...p }: IconProps & { category: string | undefined }) {
  return <Svg {...p}>{CATEGORY_PATHS[safeCategory(category)]}</Svg>;
}

const TOOL_PATHS: Record<string, ReactNode> = {
  'claude-code': <><path d="M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6 5.6 18.4" /></>,
  cursor: <><path d="M5 3.5 19 11l-6 1.8L10.8 19z" /></>,
  codex: <><path d="M12 3 19.8 7.5v9L12 21l-7.8-4.5v-9z" /><path d="m9 10-2 2 2 2M15 10l2 2-2 2" /></>,
  gemini: <><path d="M12 2.5c.8 5 4.5 8.7 9.5 9.5-5 .8-8.7 4.5-9.5 9.5-.8-5-4.5-8.7-9.5-9.5 5-.8 8.7-4.5 9.5-9.5z" /></>,
  chatgpt: <><circle cx="12" cy="12" r="8.5" /><path d="M8 12a4 4 0 0 1 8 0 4 4 0 0 1-8 0z" /></>,
  proxy: <><path d="M4 8h13l-3-3M20 16H7l3 3" /></>,
  sdk: <><path d="M8 4c-2 0-2.5 1-2.5 3v2c0 1.5-.8 2.5-2 3 1.2.5 2 1.5 2 3v2c0 2 .5 3 2.5 3M16 4c2 0 2.5 1 2.5 3v2c0 1.5.8 2.5 2 3-1.2.5-2 1.5-2 3v2c0 2-.5 3-2.5 3" /></>,
};
TOOL_PATHS['gemini-cli'] = TOOL_PATHS.gemini;

export function ToolIcon({ tool, ...p }: IconProps & { tool: string | undefined }) {
  const path = TOOL_PATHS[(tool ?? '').toLowerCase()] ?? <><rect x="5" y="5" width="14" height="14" rx="3" /><path d="M9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3" /></>;
  return <Svg {...p}>{path}</Svg>;
}

const UI_PATHS = {
  pause: <><path d="M9 5v14M15 5v14" /></>,
  play: <><path d="M7 4.5v15l12-7.5z" /></>,
  rewind: <><path d="M3.5 12a8.5 8.5 0 1 0 2.5-6" /><path d="M3 3.5V8h4.5" /><path d="M12 8v4.5l3 2" /></>,
  fork: <><circle cx="6" cy="5" r="2" /><circle cx="6" cy="19" r="2" /><circle cx="18" cy="7" r="2" /><path d="M6 7v10M18 9c0 5-5 4-11 8" /></>,
  diff: <><path d="M6 3v8M2 7h8M14 17h8" /><rect x="13" y="3" width="8" height="8" rx="2" opacity=".5" /><rect x="3" y="13" width="8" height="8" rx="2" opacity=".5" /></>,
  gear: <><circle cx="12" cy="12" r="3" /><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1" /></>,
  map: <><path d="M3 6.5 9 4l6 2.5L21 4v13.5L15 20l-6-2.5L3 20z" /><path d="M9 4v13.5M15 6.5V20" /></>,
  city: <><path d="M3 21h18M5 21V10l5-3v14M10 21V4l6 3v14M16 21v-9l3 1.5V21" /></>,
  memory: <><path d="M12 4.5c-3-2-7.5-.5-7.5 3.5 0 1.2.4 2 1 2.6-1.4.8-2 2.2-1.6 3.8.4 1.6 1.8 2.6 3.3 2.6.3 2 2 3.5 4.8 3.5V4.5z" /><path d="M12 4.5c3-2 7.5-.5 7.5 3.5 0 1.2-.4 2-1 2.6 1.4.8 2 2.2 1.6 3.8-.4 1.6-1.8 2.6-3.3 2.6-.3 2-2 3.5-4.8 3.5" /></>,
  replay: <><rect x="3" y="5" width="18" height="14" rx="2.5" /><path d="m10 9 5 3-5 3z" /></>,
  control: <><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="4.5" /><path d="M12 12 18 6" /></>,
  check: <><path d="m5 12.5 4.5 4.5L19 7.5" /></>,
  x: <><path d="M6 6l12 12M18 6 6 18" /></>,
  alert: <><path d="M12 3.5 21.5 20h-19z" /><path d="M12 10v4.5M12 17.5h.01" /></>,
  chevron: <><path d="m9 6 6 6-6 6" /></>,
  clock: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>,
  flag: <><path d="M5 21V4M5 4h11l-2 4 2 4H5" /></>,
  share: <><circle cx="6" cy="12" r="2.2" /><circle cx="18" cy="6" r="2.2" /><circle cx="18" cy="18" r="2.2" /><path d="m8 11 8-4M8 13l8 4" /></>,
  lock: <><rect x="5" y="10.5" width="14" height="10" rx="2" /><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" /></>,
  live: <><circle cx="12" cy="12" r="2.5" /><path d="M7.5 7.5a6.4 6.4 0 0 0 0 9M16.5 7.5a6.4 6.4 0 0 1 0 9M4.6 4.6a10.5 10.5 0 0 0 0 14.8M19.4 4.6a10.5 10.5 0 0 1 0 14.8" /></>,
  focus: <><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3" /><circle cx="12" cy="12" r="3" /></>,
} satisfies Record<string, ReactNode>;

export type UiIconName = keyof typeof UI_PATHS;

export function Icon({ name, ...p }: IconProps & { name: UiIconName }) {
  return <Svg {...p}>{UI_PATHS[name]}</Svg>;
}

/** AgentCity mark: a control tower with radar arcs inside a rounded tile. */
export function Logo({ size = 34, title = 'AgentCity' }: { size?: number; title?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" role="img" aria-label={title} className="ac-logo" focusable="false">
      <defs>
        <linearGradient id="ac-logo-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#1d2b52" />
          <stop offset="1" stopColor="#0f1730" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="38" height="38" rx="10" fill="url(#ac-logo-g)" stroke="#33467a" />
      <path d="M8 31h24" stroke="#5f74ad" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M11 31v-6h4v6M25 31v-8h4v8" fill="#22305a" stroke="#5f74ad" strokeWidth="1.4" />
      <path d="M18 31 18.8 17h2.4L22 31z" fill="#f5b84a" />
      <rect x="16.5" y="13" width="7" height="4.5" rx="1.2" fill="#ffd27a" />
      <circle cx="20" cy="10" r="1.6" fill="#6fd3ff" />
      <path d="M14.5 8.5a7.5 7.5 0 0 1 11 0M12 5.8a11 11 0 0 1 16 0" fill="none" stroke="#6fd3ff" strokeWidth="1.5" strokeLinecap="round" opacity=".85" />
    </svg>
  );
}
