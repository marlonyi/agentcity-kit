import os from 'node:os';
import { redactSecrets, type AgentEvent } from '@agent-city/spec';

/** Decisions taken by the engine itself, not by a human. */
const NON_HUMAN = new Set(['agentcity', 'policy']);
const MAX_FILES = 30;

export type SessionCard = {
  durationMs: number;
  steps: Record<string, number>;
  errors: number;
  costUsd: number;
  approvals: { allow: number; deny: number };
  lessons: number;
  files: string[];
};

const norm = (x: string): string => x.replace(/\\/g, '/').replace(/\/+$/, '');
const under = (p: string, dir: string): boolean => p.toLowerCase().startsWith(dir.toLowerCase() + '/');

/** Relative to cwd when inside it, otherwise ~ instead of the home dir: never leaks the user name. */
export function displayPath(p: string, cwd: string | undefined, home: string): string {
  const abs = norm(p);
  if (cwd && under(abs, norm(cwd))) return abs.slice(norm(cwd).length + 1);
  const h = norm(home);
  if (h && under(abs, h)) return '~/' + abs.slice(h.length + 1);
  return abs;
}

export function summarizeSession(events: AgentEvent[], home = os.homedir()): SessionCard {
  const ts = events.map((e) => Date.parse(e.ts)).filter((n) => !Number.isNaN(n));
  const cwd = [...events].reverse().find((e) => e.session.cwd)?.session.cwd;
  const ends = events.filter((e) => e.kind === 'step.end' && e.step);
  const stepEvents = ends.length ? ends : events.filter((e) => e.kind === 'step.start' && e.step);
  const steps: Record<string, number> = {};
  const files = new Set<string>();
  let errors = 0;
  let costUsd = 0;
  for (const e of stepEvents) {
    const s = e.step!;
    steps[s.category] = (steps[s.category] ?? 0) + 1;
    if (s.status === 'error') errors++;
    if (s.costUsd) costUsd += s.costUsd;
    if (s.category === 'write' && s.target) files.add(displayPath(s.target, cwd, home));
  }
  const approvals = { allow: 0, deny: 0 };
  for (const e of events) {
    if (e.kind !== 'approval.result' || !e.approval?.decision) continue;
    if (e.approval.by && NON_HUMAN.has(e.approval.by)) continue;
    approvals[e.approval.decision]++;
  }
  return {
    durationMs: ts.length ? Math.max(...ts) - Math.min(...ts) : 0,
    steps,
    errors,
    costUsd,
    approvals,
    lessons: events.filter((e) => e.kind === 'lesson.recall').length,
    files: [...files].sort(),
  };
}

function fmtDuration(ms: number): string {
  const s = Math.round(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}h ${m}m` : m ? `${m}m ${s % 60}s` : `${s}s`;
}

export type CardLang = 'es' | 'en';
const CARD_TEXT = {
  en: { duration: 'Duration', steps: 'Steps', errors: 'Errors', cost: 'Cost', approvals: 'Human approvals', lessons: 'Lessons applied',
    files: 'Files written', footer: (l: number, h: number) => `Built with AgentCity: ${l} lessons applied, ${h} human approvals` },
  es: { duration: 'Duración', steps: 'Pasos', errors: 'Errores', cost: 'Coste', approvals: 'Aprobaciones humanas', lessons: 'Lecciones aplicadas',
    files: 'Archivos escritos', footer: (l: number, h: number) => `Construido con AgentCity: ${l} lecciones aplicadas, ${h} aprobaciones humanas` },
};

const cell = (x: string): string => x.replace(/[|`\r\n]/g, ' ');

/** Markdown session card for a PR comment. The whole text passes through redactSecrets. */
export function sessionCardMarkdown(sessionId: string, events: AgentEvent[], home = os.homedir(), lang: CardLang = 'en'): string {
  const T = CARD_TEXT[lang] ?? CARD_TEXT.en;
  const c = summarizeSession(events, home);
  const tool = events[0]?.source.tool ?? 'agent';
  const steps = Object.entries(c.steps).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(' · ') || '-';
  const humans = c.approvals.allow + c.approvals.deny;
  const lines = [
    `### AgentCity · ${cell(tool)} · \`${cell(sessionId)}\``,
    '',
    '| | |',
    '|---|---|',
    `| ${T.duration} | ${fmtDuration(c.durationMs)} |`,
    `| ${T.steps} | ${steps} |`,
    `| ${T.errors} | ${c.errors} |`,
    `| ${T.cost} | $${c.costUsd.toFixed(4)} |`,
    `| ${T.approvals} | ${c.approvals.allow} allow / ${c.approvals.deny} deny |`,
    `| ${T.lessons} | ${c.lessons} |`,
    '',
  ];
  if (c.files.length) {
    lines.push(`<details><summary>${T.files} (${c.files.length})</summary>`, '');
    for (const f of c.files.slice(0, MAX_FILES)) lines.push(`- \`${cell(f)}\``);
    if (c.files.length > MAX_FILES) lines.push(`- ... +${c.files.length - MAX_FILES}`);
    lines.push('', '</details>', '');
  }
  lines.push(T.footer(c.lessons, humans));
  return redactSecrets(lines.join('\n'));
}
