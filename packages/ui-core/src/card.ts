import type { AgentEvent, SessionSummary, StepCategory } from '@agent-city/spec';
import { STEP_CATEGORIES, isSecretPath, redactSecrets } from '@agent-city/spec';
import { deriveTimeline } from './derive.js';
import { t } from './i18n.js';
import type { Lang } from './state.js';

/** Deciders the engine uses for automatic (non-human) approval results. */
const AUTOMATIC_DECIDERS = new Set(['agentcity', 'policy']);

export type CardLesson = { id: string; text: string };

export type SessionCard = {
  sessionId: string;
  project?: string;
  tool: string;
  agents: string[];
  startedAt?: string;
  endedAt?: string;
  durationMs: number;
  totalSteps: number;
  steps: Record<StepCategory, number>;
  errors: number;
  /** Undefined when no event reported costUsd. */
  costUsd?: number;
  approvals: { allow: number; deny: number };
  lessonsWritten: CardLesson[];
  lessonsRecalled: CardLesson[];
  /** Files read or written; secret paths (.env, keys...) are removed and strings redacted. */
  files: string[];
};

const FILE_CATS = new Set<StepCategory>(['read', 'write']);
/** Looks like a path, not a shell command or a URL. */
const looksLikePath = (s: string) => !/\s/.test(s) && !/^[a-z]+:\/\//i.test(s) && /[./\\]/.test(s);

const HOME_RE = /^(?:[a-z]:\/users\/[^/]+|\/home\/[^/]+|\/users\/[^/]+|\/root)(?=\/|$)/i;

/**
 * Makes a path safe to share: relative to cwd when inside it, otherwise with the home prefix
 * replaced by `~`. Separator-agnostic and free of node:path (runs in the browser).
 */
export function shareablePath(p: string, cwd?: string): string {
  const norm = (x: string) => x.replace(/\\/g, '/').replace(/\/+$/, '');
  const f = p.replace(/\\/g, '/');
  if (cwd) {
    const c = norm(cwd);
    const win = /^[a-z]:\//i.test(c);
    const fc = win ? f.toLowerCase() : f;
    const cc = win ? c.toLowerCase() : c;
    if (cc && fc.startsWith(cc + '/')) return f.slice(c.length + 1) || '.';
    if (cc && fc === cc) return '.';
  }
  const m = HOME_RE.exec(f);
  if (m) return '~' + f.slice(m[0].length);
  return f;
}

/** Builds the shareable summary from a session's events. Pure; tolerant of unknown kinds/categories. */
export function summarizeSession(events: AgentEvent[], summary?: SessionSummary): SessionCard {
  const first = events[0];
  const steps = Object.fromEntries(STEP_CATEGORIES.map((c) => [c, 0])) as Record<StepCategory, number>;
  const tl = deriveTimeline(events);
  let totalSteps = 0;
  let errors = 0;
  const files = new Set<string>();
  const cwd = events.find((e) => e.session.cwd)?.session.cwd;
  for (const e of tl) {
    if (e.kind !== 'step.start' && e.kind !== 'step.end') continue;
    totalSteps++;
    steps[e.category ?? 'other']++;
    if (e.status === 'error') errors++;
    if (e.target && e.category && FILE_CATS.has(e.category) && looksLikePath(e.target) && !isSecretPath(e.target)) {
      files.add(redactSecrets(shareablePath(e.target, cwd)));
    }
  }
  let cost = 0;
  let hasCost = false;
  const approvals = { allow: 0, deny: 0 };
  const written = new Map<string, CardLesson>();
  const recalled = new Map<string, CardLesson>();
  for (const ev of events) {
    const c = ev.step?.costUsd;
    if (typeof c === 'number' && Number.isFinite(c)) { cost += c; hasCost = true; }
    // Only human decisions count: the engine marks automatic ones (timeouts, policies, prunes) with by 'agentcity' | 'policy'.
    if (ev.kind === 'approval.result' && ev.approval?.decision && !AUTOMATIC_DECIDERS.has(ev.approval.by ?? '')) {
      approvals[ev.approval.decision]++;
    }
    if (ev.lesson && (ev.kind === 'lesson.write' || ev.kind === 'lesson.recall')) {
      const l = { id: ev.lesson.id, text: redactSecrets(ev.lesson.text) };
      (ev.kind === 'lesson.write' ? written : recalled).set(l.id, l);
    }
  }
  const startedAt = summary?.startedAt ?? first?.ts;
  const endedAt = summary?.endedAt ?? [...events].reverse().find((e) => e.kind === 'session.end')?.ts;
  const lastTs = endedAt ?? summary?.lastEventAt ?? events.at(-1)?.ts;
  const d = startedAt && lastTs ? Date.parse(lastTs) - Date.parse(startedAt) : 0;
  const agents = (summary?.agents ?? [...new Set(events.map((e) => e.agent?.id).filter((x): x is string => !!x))]).map(redactSecrets);
  const project = summary?.project ?? first?.session.project;
  return {
    sessionId: redactSecrets(summary?.id ?? first?.session.id ?? 'unknown'),
    project: project === undefined ? undefined : redactSecrets(shareablePath(project)),
    tool: summary?.tool ?? first?.source.tool ?? 'unknown',
    agents, startedAt, endedAt,
    durationMs: Number.isFinite(d) && d > 0 ? d : 0,
    totalSteps, steps, errors,
    costUsd: hasCost ? Math.round(cost * 10000) / 10000 : undefined,
    approvals,
    lessonsWritten: [...written.values()],
    lessonsRecalled: [...recalled.values()],
    files: [...files].sort(),
  };
}

export function formatDuration(ms: number): string {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min ${s % 60} s`;
  return `${Math.floor(m / 60)} h ${m % 60} min`;
}

export const formatUsd = (n: number) => `$${n < 1 ? n.toFixed(4) : n.toFixed(2)}`;

/** One-line footer for PRs: "Built with AgentCity: N lessons applied, M human approvals". */
export function builtWithLine(card: SessionCard, lang: Lang = 'es'): string {
  return t('card.builtWith', lang, { n: card.lessonsRecalled.length, m: card.approvals.allow + card.approvals.deny });
}

/** Markdown suitable for a PR description. */
export function sessionCardMarkdown(card: SessionCard, lang: Lang = 'es'): string {
  const tr = (k: string, v?: Record<string, string | number>) => t(k, lang, v);
  const cats = STEP_CATEGORIES.filter((c) => card.steps[c] > 0).map((c) => `${tr(`cat.${c}`)} ${card.steps[c]}`).join(' · ');
  const lines = [
    `### ${tr('card.title')}: ${card.project ?? card.sessionId}`,
    '',
    `| ${tr('card.field')} | ${tr('card.value')} |`,
    '|---|---|',
    `| ${tr('card.tool')} | ${card.tool} |`,
    `| ${tr('card.duration')} | ${formatDuration(card.durationMs)} |`,
    `| ${tr('card.steps')} | ${card.totalSteps}${cats ? ` (${cats})` : ''} |`,
    `| ${tr('card.errors')} | ${card.errors} |`,
    `| ${tr('card.cost')} | ${card.costUsd === undefined ? tr('card.noCost') : formatUsd(card.costUsd)} |`,
    `| ${tr('card.approvals')} | ${tr('card.approvalsValue', { a: card.approvals.allow, d: card.approvals.deny })} |`,
    `| ${tr('card.lessons')} | ${tr('card.lessonsValue', { w: card.lessonsWritten.length, r: card.lessonsRecalled.length })} |`,
  ];
  const esc = (s: string) => s.replace(/\|/g, '\\|').replace(/\n/g, ' ');
  if (card.lessonsWritten.length) lines.push('', `**${tr('card.learned')}**`, ...card.lessonsWritten.map((l) => `- ${esc(l.text)}`));
  if (card.lessonsRecalled.length) lines.push('', `**${tr('card.applied')}**`, ...card.lessonsRecalled.map((l) => `- ${esc(l.text)}`));
  if (card.files.length) lines.push('', `**${tr('card.files')}**`, ...card.files.map((f) => `- \`${f.replace(/`/g, '')}\``));
  lines.push('', `_${builtWithLine(card, lang)}_`);
  return lines.join('\n');
}
