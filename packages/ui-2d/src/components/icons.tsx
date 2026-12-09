import type { ComponentType, ReactNode, SVGProps } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  BookOpen,
  Box,
  Braces,
  Brain,
  Building2,
  Check,
  ChevronRight,
  Clapperboard,
  Clock,
  Cpu,
  Crosshair,
  FileDiff,
  Flag,
  FlaskConical,
  GitBranch,
  GitFork,
  Lock,
  Map as MapIcon,
  MessageSquare,
  Pause,
  PenLine,
  Play,
  Radio,
  RotateCcw,
  Search,
  Settings,
  Share2,
  SlidersHorizontal,
  Terminal,
  X,
  type LucideProps,
} from 'lucide-react';
import type { StepCategory } from '@agent-city/spec';
import { classifyModel, safeCategory, type ModelProvider } from '@agent-city/ui-core';

type IconProps = { size?: number; title?: string; className?: string } & Omit<SVGProps<SVGSVGElement>, 'children' | 'ref'>;
type LucideComp = ComponentType<LucideProps>;

function renderLucide(Comp: LucideComp, { size = 16, title, className, ...rest }: IconProps) {
  return (
    <Comp
      size={size}
      strokeWidth={1.85}
      className={className ? `ac-svg ${className}` : 'ac-svg'}
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
      focusable="false"
      {...(rest as LucideProps)}
    />
  );
}

const CATEGORY_ICONS: Record<StepCategory, LucideComp> = {
  search: Search,
  read: BookOpen,
  write: PenLine,
  execute: Terminal,
  test: FlaskConical,
  plan: GitBranch,
  communicate: MessageSquare,
  other: Box,
};

export function CategoryIcon({ category, ...p }: IconProps & { category: string | undefined }) {
  return renderLucide(CATEGORY_ICONS[safeCategory(category)], p);
}

/* ============================================================================
   DISTINCTIVE BRAND VECTOR MARKS FOR TOOLS & MODEL PROVIDERS
   ============================================================================ */

function BrandSvg({
  size = 16,
  title,
  className,
  color,
  children,
  ...rest
}: IconProps & { color?: string; children: ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      className={className ? `ac-svg ${className}` : 'ac-svg'}
      style={color ? { color, ...rest.style } : rest.style}
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
      focusable="false"
      {...rest}
    >
      {children}
    </svg>
  );
}

/** Anthropic / Claude sunburst mark (#D97757) */
function ClaudeMark(p: IconProps) {
  return (
    <BrandSvg {...p} color="#D97757">
      <g stroke="currentColor" strokeWidth="2.1" strokeLinecap="round">
        <path d="M12 2.5v5.5M12 16v5.5M2.5 12H8M16 12h5.5" />
        <path d="m5.2 5.2 3.9 3.9M14.9 14.9l3.9 3.9M18.8 5.2l-3.9 3.9M9.1 14.9l-3.9 3.9" />
      </g>
      <circle cx="12" cy="12" r="2.2" fill="currentColor" />
    </BrandSvg>
  );
}

/** Google Gemini 4-point star mark (#3B82F6) */
function GeminiMark(p: IconProps) {
  return (
    <BrandSvg {...p} color="#3B82F6">
      <path
        d="M12 2C13.1 7.6 16.4 10.9 22 12c-5.6 1.1-8.9 4.4-10 10-1.1-5.6-4.4-8.9-10-10 5.6-1.1 8.9-4.4 10-10Z"
        fill="currentColor"
      />
    </BrandSvg>
  );
}

/** OpenAI / Codex hexagonal knot mark (#10A37F) */
function OpenAiMark(p: IconProps) {
  return (
    <BrandSvg {...p} color="#10A37F">
      <polygon points="12,2.5 20,7 20,17 12,21.5 4,17 4,7" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" />
      <circle cx="12" cy="12" r="3.2" stroke="currentColor" strokeWidth="1.9" />
      <path d="M12 2.5V8.8M20 7l-5.2 3M20 17l-5.2-3M12 21.5v-6.3M4 17l5.2-3M4 7l5.2 3" stroke="currentColor" strokeWidth="1.4" opacity="0.7" />
    </BrandSvg>
  );
}

/** Cursor isometric pointer-cube mark */
function CursorMark(p: IconProps) {
  return (
    <BrandSvg {...p} color="#6366F1">
      <path d="M12 2.5 20.5 7.4v9.2L12 21.5 3.5 16.6V7.4L12 2.5Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M12 2.5 20.5 7.4 12 12.2 3.5 7.4 12 2.5Z" fill="currentColor" opacity="0.28" />
      <path d="M12 12.2v9.3M12 12.2l8.5-4.8" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    </BrandSvg>
  );
}

/** MCP / Antigravity bridge mark (#8B5CF6) */
function McpMark(p: IconProps) {
  return (
    <BrandSvg {...p} color="#8B5CF6">
      <circle cx="6.5" cy="12" r="2.8" stroke="currentColor" strokeWidth="1.9" />
      <circle cx="17.5" cy="6.5" r="2.5" fill="currentColor" />
      <circle cx="17.5" cy="17.5" r="2.5" stroke="currentColor" strokeWidth="1.9" />
      <path d="M9.1 10.7 15.2 7.6M9.1 13.3l6.1 3.1" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
    </BrandSvg>
  );
}

/** Renders the brand mark for a model provider ('anthropic' | 'openai' | 'google' | 'other'). */
export function ProviderIcon({ provider, ...p }: IconProps & { provider: ModelProvider }) {
  switch (provider) {
    case 'anthropic':
      return <ClaudeMark {...p} />;
    case 'openai':
      return <OpenAiMark {...p} />;
    case 'google':
      return <GeminiMark {...p} />;
    default:
      return renderLucide(Cpu, p);
  }
}

/** Renders the brand mark for a client tool ('claude-code', 'cursor', 'gemini-cli', 'codex', 'mcp', 'proxy', 'sdk'). */
export function ToolIcon({ tool, ...p }: IconProps & { tool: string | undefined }) {
  const key = (tool ?? '').toLowerCase();
  if (key.includes('claude')) return <ClaudeMark {...p} />;
  if (key.includes('gemini') || key.includes('antigravity')) return <GeminiMark {...p} />;
  if (key.includes('codex') || key.includes('openai') || key.includes('chatgpt')) return <OpenAiMark {...p} />;
  if (key.includes('cursor')) return <CursorMark {...p} />;
  if (key.includes('mcp')) return <McpMark {...p} />;
  if (key.includes('proxy')) return renderLucide(ArrowLeftRight, p);
  if (key.includes('sdk')) return renderLucide(Braces, p);
  return renderLucide(Cpu, p);
}

/** Compact model pill with its provider's distinctive colored logo (Anthropic, OpenAI, Google Gemini). */
export function ModelBadge({
  model,
  tier,
  tokens,
}: {
  model: string | undefined;
  tier?: 'opus' | 'sonnet' | 'haiku' | 'other';
  tokens?: string;
}) {
  if (!model && !tier) return null;
  const profile = classifyModel(model, tier);
  return (
    <span className={`ac-model-badge ac-prov-${profile.provider}`} title={model ?? profile.label}>
      <ProviderIcon provider={profile.provider} size={12} />
      <span>{profile.label}</span>
      {tokens ? <span className="ac-model-tok">· {tokens}</span> : null}
    </span>
  );
}

const UI_ICONS = {
  pause: Pause,
  play: Play,
  rewind: RotateCcw,
  fork: GitFork,
  diff: FileDiff,
  gear: Settings,
  map: MapIcon,
  city: Building2,
  memory: Brain,
  replay: Clapperboard,
  control: SlidersHorizontal,
  check: Check,
  x: X,
  alert: AlertTriangle,
  chevron: ChevronRight,
  clock: Clock,
  flag: Flag,
  share: Share2,
  lock: Lock,
  live: Radio,
  focus: Crosshair,
} satisfies Record<string, LucideComp>;

export type UiIconName = keyof typeof UI_ICONS;

export function Icon({ name, ...p }: IconProps & { name: UiIconName }) {
  return renderLucide(UI_ICONS[name], p);
}

/** Precision Braun/TE hardware mark: machined chassis tile with signal-orange LED and tower grid. */
export function Logo({ size = 34, title = 'AgentCity' }: { size?: number; title?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" role="img" aria-label={title} className="ac-logo" focusable="false">
      <rect x="1.5" y="1.5" width="37" height="37" rx="8" fill="#181A18" stroke="#3D413B" strokeWidth="1.5" />
      <circle cx="6.5" cy="6.5" r="1.1" fill="#5F635C" />
      <circle cx="33.5" cy="6.5" r="1.1" fill="#5F635C" />
      <circle cx="6.5" cy="33.5" r="1.1" fill="#5F635C" />
      <circle cx="33.5" cy="33.5" r="1.1" fill="#5F635C" />
      <circle cx="20" cy="11" r="3" fill="#FF4F00" />
      <rect x="10" y="21" width="4.5" height="9" rx="1" fill="#93958D" />
      <rect x="17.75" y="17" width="4.5" height="13" rx="1" fill="#EFECE6" />
      <rect x="25.5" y="23" width="4.5" height="7" rx="1" fill="#93958D" />
      <path d="M9 31.5h22" stroke="#5F635C" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  );
}
