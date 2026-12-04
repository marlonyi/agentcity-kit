import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createEvent, newId, type AgentEvent, type Lesson } from '@agentcity/spec';
import type { Store } from './store.js';
import { isTestRun } from './verify.js';
import { rankLessons, terms } from './search.js';

/**
 * The memory as an apprentice (principle 5): it learns from results, not from what agents claim.
 * 1. Scoring: a lesson an agent recalled goes up when that project's next test run passes, down after repeated fails.
 * 2. Proposals: "test failed -> files changed -> test passed" becomes a lesson proposal a person accepts or discards.
 * 3. Brief: at session start the agent gets the best lessons of its project in a few lines (fewer tokens than exploring).
 * 4. Maintenance: duplicates and lessons that never help are archived (tag), never deleted: memory belongs to the user.
 * 5. Impact: sessions that used memory vs sessions that did not (tokens from the agent's own transcript, failed tests).
 */

export const ARCHIVED = 'archived';
/** A recall counts towards scoring for this long. */
export const RECALL_WINDOW_MS = 2 * 60 * 60 * 1000;
/** Failed test runs after a recall (without a pass) that make the recalled lessons lose a point. */
export const FAILS_TO_PENALISE = 3;
export const BRIEF_MAX = 5;
const MAX_PROPOSALS = 50;
const DAY = 24 * 60 * 60 * 1000;

export type Proposal = {
  id: string;
  project?: string;
  sessionId: string;
  text: string;
  evidence: string;
  command: string;
  files: string[];
  createdAt: string;
};

export type ImpactGroup = { sessions: number; avgTokens?: number; avgFailedTests: number; avgSteps: number };
export type MemoryImpact = {
  withMemory: ImpactGroup;
  withoutMemory: ImpactGroup;
  /** Enough sessions on both sides (MIN_SAMPLE) to compare. */
  enough: boolean;
  /** Token saving of sessions with memory, in %, when both sides have token data. Negative = it cost more. */
  tokenSavingPct?: number;
};
export const MIN_SAMPLE = 5;

const projectKey = (ev: AgentEvent): string => ev.session.project ?? '';
const isArchived = (l: Lesson): boolean => l.tags.includes(ARCHIVED);

/* ------------------------------------------------------------------ transcripts (token usage) */

type Usage = { input_tokens?: number; output_tokens?: number; cache_creation_input_tokens?: number; cache_read_input_tokens?: number };

/** Only transcripts inside ~/.claude (where Claude Code writes them) are ever read. */
export function safeTranscriptPath(p: unknown, home = os.homedir()): string | undefined {
  if (typeof p !== 'string' || !p.endsWith('.jsonl')) return undefined;
  const abs = path.resolve(p);
  const root = path.resolve(home, '.claude') + path.sep;
  return abs.startsWith(root) ? abs : undefined;
}

/** Tokens billed in a Claude Code transcript: input + output + cache writes (cache reads are cheap and excluded). */
export function transcriptTokens(text: string): number {
  let total = 0;
  for (const line of text.split('\n')) {
    if (!line.includes('"usage"')) continue;
    try {
      const u = (JSON.parse(line) as { message?: { usage?: Usage } }).message?.usage;
      if (u) total += (u.input_tokens ?? 0) + (u.output_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0);
    } catch { /* partial line */ }
  }
  return total;
}

/* ------------------------------------------------------------------ the learner */

export type LearnerOptions = {
  home: string;
  store: Store;
  /** Records engine-made events (lesson.recall for briefs, lesson.write for accepted proposals). */
  emit?: (ev: AgentEvent) => void;
  now?: () => number;
  /** Home directory used to validate transcript paths (tests). */
  userHome?: string;
};

type Pending = { ids: Set<string>; at: number; fails: number };
type SessionTrail = { failed?: { command: string; ts: string }; files: Set<string> };

export function createLearner(opts: LearnerOptions) {
  const now = opts.now ?? Date.now;
  const file = path.join(opts.home, 'proposals.json');
  const pending = new Map<string, Pending>(); // by project
  const trails = new Map<string, SessionTrail>(); // by session
  const transcripts = new Map<string, string>(); // session -> transcript path
  const tokenCache = new Map<string, { mtime: number; size: number; tokens: number }>();

  const readProposals = (): Proposal[] => {
    try { const v = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown; return Array.isArray(v) ? (v as Proposal[]) : []; } catch { return []; }
  };
  const writeProposals = (list: Proposal[]): void => {
    try { fs.mkdirSync(opts.home, { recursive: true }); fs.writeFileSync(file, JSON.stringify(list.slice(-MAX_PROPOSALS), null, 2) + '\n'); } catch { /* best effort */ }
  };

  const adjust = (id: string, delta: number): void => {
    const l = opts.store.getLesson(id);
    if (!l) return;
    opts.store.updateLesson({ ...l, score: Math.max(0, l.score + delta), uses: l.uses + 1, updatedAt: new Date(now()).toISOString() });
  };

  const onTestRun = (ev: AgentEvent): void => {
    const ok = ev.step?.status === 'ok';
    // 1. scoring of recalled lessons
    const key = projectKey(ev);
    const p = pending.get(key);
    if (p && now() - p.at <= RECALL_WINDOW_MS) {
      if (ok) { for (const id of p.ids) adjust(id, +1); pending.delete(key); }
      else if (++p.fails >= FAILS_TO_PENALISE) { for (const id of p.ids) adjust(id, -1); pending.delete(key); }
    } else if (p) pending.delete(key);
    // 2. proposals: failed -> edited -> passed, in one session
    const trail = trails.get(ev.session.id) ?? { files: new Set<string>() };
    trails.set(ev.session.id, trail);
    const command = (ev.step?.target ?? ev.step?.action ?? 'tests').slice(0, 160);
    if (!ok) { trail.failed = { command, ts: ev.ts }; trail.files.clear(); return; }
    if (trail.failed && trail.files.size > 0) {
      const files = [...trail.files].slice(0, 5);
      const list = readProposals();
      const dup = list.some((x) => x.command === trail.failed!.command && x.files.join() === files.join());
      if (!dup) {
        const where = ev.session.project ? `En ${ev.session.project}: ` : '';
        list.push({
          id: newId(), sessionId: ev.session.id, command: trail.failed.command, files, createdAt: new Date(now()).toISOString(),
          ...(ev.session.project ? { project: ev.session.project } : {}),
          text: `${where}\`${trail.failed.command}\` fallaba y pasó tras cambiar ${files.map((f) => path.basename(f)).join(', ')}. (Describe la causa en una frase.)`,
          evidence: `\`${trail.failed.command}\` falló (${trail.failed.ts}) y pasó (${ev.ts}) en la sesión ${ev.session.id}`,
        });
        writeProposals(list);
      }
    }
    trail.failed = undefined;
    trail.files.clear();
  };

  return {
    /** Feed every stored local event (after redaction). Never throws. */
    onEvent(ev: AgentEvent): void {
      try {
        const tp = safeTranscriptPath((ev as { transcriptPath?: unknown }).transcriptPath, opts.userHome);
        if (tp) transcripts.set(ev.session.id, tp);
        if (ev.kind === 'lesson.recall' && ev.lesson?.id) {
          const key = projectKey(ev);
          const p = pending.get(key) ?? { ids: new Set<string>(), at: now(), fails: 0 };
          p.ids.add(ev.lesson.id); p.at = now();
          pending.set(key, p);
        } else if (isTestRun(ev)) {
          onTestRun(ev);
        } else if (ev.kind === 'step.end' && ev.step?.category === 'write' && ev.step.status === 'ok' && ev.step.target) {
          const trail = trails.get(ev.session.id);
          if (trail?.failed) trail.files.add(ev.step.target);
        }
      } catch { /* learning is best effort; never break ingest */ }
    },

    /** Best lessons of a project in a few lines, and the recall events that let them be scored. */
    brief(project: string | undefined, sessionId: string, tool = 'agentcity'): { text: string; ids: string[] } {
      const pool = opts.store.searchLessons(undefined, project).filter((l) => !isArchived(l) && l.score > 0);
      const best = rankLessons(pool).slice(0, BRIEF_MAX);
      if (!best.length) return { text: '', ids: [] };
      const cut = (s: string) => (s.length > 220 ? `${s.slice(0, 219)}…` : s);
      const text = `AgentCity memory (verified lessons${project ? ` for ${project}` : ''}; use them, skip re-discovering):\n` +
        best.map((l) => `- ${cut(l.text)}`).join('\n');
      for (const l of best) {
        opts.emit?.(createEvent({
          kind: 'lesson.recall', source: { tool }, session: { id: sessionId, ...(project ? { project } : {}) }, agent: { id: 'main' },
          lesson: { id: l.id, text: l.text, score: l.score },
        }));
      }
      return { text, ids: best.map((l) => l.id) };
    },

    proposals: (): Proposal[] => readProposals(),
    takeProposal(id: string): Proposal | undefined {
      const list = readProposals();
      const p = list.find((x) => x.id === id);
      if (p) writeProposals(list.filter((x) => x.id !== id));
      return p;
    },

    /** Archives duplicates (same project, ≥ 80 % shared words), lessons that keep failing and stale unused ones. */
    maintain(): { merged: number; archived: number } {
      const all = opts.store.searchLessons().filter((l) => !isArchived(l));
      const stamp = new Date(now()).toISOString();
      const archive = (l: Lesson, why: string) => opts.store.updateLesson({ ...l, tags: [...new Set([...l.tags, ARCHIVED, why])], updatedAt: stamp });
      let merged = 0; let archived = 0;
      const gone = new Set<string>();
      const words = new Map(all.map((l) => [l.id, new Set(terms(l.text))]));
      for (let i = 0; i < all.length; i++) {
        const a = all[i]!;
        if (gone.has(a.id)) continue;
        for (let j = i + 1; j < all.length; j++) {
          const b = all[j]!;
          if (gone.has(b.id) || (a.project ?? '') !== (b.project ?? '')) continue;
          const wa = words.get(a.id)!; const wb = words.get(b.id)!;
          const shared = [...wa].filter((w) => wb.has(w)).length;
          const union = new Set([...wa, ...wb]).size;
          if (!union || shared / union < 0.8) continue;
          const [keep, drop] = b.score > a.score || (b.score === a.score && b.uses > a.uses) ? [b, a] : [a, b];
          const fresh = opts.store.getLesson(keep.id) ?? keep;
          opts.store.updateLesson({ ...fresh, uses: fresh.uses + drop.uses, updatedAt: stamp });
          archive(drop, 'duplicate');
          gone.add(drop.id); merged++;
          if (drop.id === a.id) break;
        }
      }
      for (const l of all) {
        if (gone.has(l.id)) continue;
        const idle = now() - Date.parse(l.updatedAt) > 90 * DAY;
        if ((l.score === 0 && l.uses >= 3) || (idle && l.uses === 0 && l.score <= 1)) { archive(l, l.score === 0 ? 'low-score' : 'stale'); archived++; }
      }
      return { merged, archived };
    },

    /** Sessions that used memory vs sessions that did not, over the latest `limit` local sessions. */
    impact(limit = 100): MemoryImpact {
      const groups = { withMemory: [] as { tokens?: number; fails: number; steps: number }[], withoutMemory: [] as { tokens?: number; fails: number; steps: number }[] };
      const sessions = opts.store.sessions().sort((a, b) => (a.lastEventAt < b.lastEventAt ? 1 : -1)).slice(0, limit);
      for (const s of sessions) {
        const evs = opts.store.sessionEvents(s.id);
        let fails = 0; let steps = 0; let used = false; let tp = transcripts.get(s.id);
        for (const ev of evs) {
          if (ev.kind === 'lesson.recall') used = true;
          if (ev.kind === 'step.start') steps++;
          if (isTestRun(ev) && ev.step?.status === 'error') fails++;
          tp ??= safeTranscriptPath((ev as { transcriptPath?: unknown }).transcriptPath, opts.userHome);
        }
        if (steps === 0) continue;
        (used ? groups.withMemory : groups.withoutMemory).push({ fails, steps, ...(tp ? { tokens: tokensOf(tp) } : {}) });
      }
      const summarise = (g: { tokens?: number; fails: number; steps: number }[]): ImpactGroup => {
        const withTokens = g.filter((x) => typeof x.tokens === 'number' && x.tokens > 0);
        const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : 0);
        return {
          sessions: g.length, avgFailedTests: avg(g.map((x) => x.fails)), avgSteps: avg(g.map((x) => x.steps)),
          ...(withTokens.length ? { avgTokens: Math.round(avg(withTokens.map((x) => x.tokens!))) } : {}),
        };
      };
      const withMemory = summarise(groups.withMemory);
      const withoutMemory = summarise(groups.withoutMemory);
      const enough = withMemory.sessions >= MIN_SAMPLE && withoutMemory.sessions >= MIN_SAMPLE;
      const out: MemoryImpact = { withMemory, withoutMemory, enough };
      if (enough && withMemory.avgTokens && withoutMemory.avgTokens) {
        out.tokenSavingPct = Math.round((1 - withMemory.avgTokens / withoutMemory.avgTokens) * 100);
      }
      return out;
    },
  };

  function tokensOf(p: string): number | undefined {
    try {
      const st = fs.statSync(p);
      const c = tokenCache.get(p);
      if (c && c.mtime === st.mtimeMs && c.size === st.size) return c.tokens;
      if (st.size > 50 * 1024 * 1024) return undefined;
      const tokens = transcriptTokens(fs.readFileSync(p, 'utf8'));
      tokenCache.set(p, { mtime: st.mtimeMs, size: st.size, tokens });
      return tokens;
    } catch { return undefined; }
  }
}

export type Learner = ReturnType<typeof createLearner>;
