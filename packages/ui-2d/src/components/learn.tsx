import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { Search } from 'lucide-react';
import { STEP_CATEGORIES, redactSecrets } from '@agent-city/spec';
import {
  PLAYBACK_SPEEDS, createReplayPlayer, formatDuration, formatUsd, getCurrentClient, lessonDraftProblems, memoryMetrics,
  openReplay, refreshLessons, refreshSessions, selectAllSelectedEvents, selectReplay, selectSelectedSession,
  sessionCardMarkdown, sessionsOf, shareSessionGithub, submitLesson, summarizeSession, integrationActive,
  refreshIntegrations, type LessonDraft, sessionLabel,
  type LessonProposal, type MemoryImpact, savings, sessionsOf as sessionsList,
} from '@agent-city/ui-core';
import type { Lesson } from '@agent-city/spec';
import { useCtx, useSel, useT } from '../context.js';
import { sessionCardPng } from '../card-image.js';
import { AgentList, CheckpointTicks, IntentMap, Timeline } from './parts.js';
import { Icon } from './icons.js';
import { CheckpointStrip } from './timetravel.js';
import { OtelExportButton } from './settings.js';
import { UiCheckbox, UiFader, UiInputField, UiTextareaField } from '../ui/primitives.js';

/** How many past sessions the memory panel loads to estimate "repeated errors avoided". */
const METRIC_SESSIONS = 20;

function useDeps() {
  const { store, client } = useCtx();
  return { store, client: client ?? getCurrentClient() };
}

export function MemoryMetricsPanel() {
  const tr = useT();
  const lessons = useSel((s) => s.lessons);
  const events = useSel((s) => s.events);
  const m = useMemo(() => memoryMetrics(lessons, events), [lessons, events]);
  const items: [string, string, string?][] = [
    [tr('memory.count'), String(m.lessonCount)],
    [tr('memory.avgScore'), m.avgScore.toFixed(1)],
    [tr('memory.totalUses'), String(m.totalUses)],
    [tr('memory.avoided'), String(m.repeatedErrorsAvoided), tr('memory.avoidedHelp')],
  ];
  return (
    <section className="ac-panel" aria-labelledby="ac-metrics-h">
      <h2 id="ac-metrics-h">{tr('memory.metrics')}</h2>
      <dl className="ac-stats">
        {items.map(([k, v, help]) => (
          <div key={k} className="ac-stat" data-testid={`metric-${k}`}>
            <dt>{k}</dt>
            <dd>{v}</dd>
            {help ? <p className="ac-muted ac-help">{help}</p> : null}
          </div>
        ))}
      </dl>
    </section>
  );
}

export function SavingsPanel() {
  const tr = useT();
  const sessions = useSel(sessionsList);
  const session = useSel(selectSelectedSession);
  const all = useMemo(() => savings(sessions.map((s) => s.usage)), [sessions]);
  const one = session?.usage ? savings([session.usage]) : undefined;
  const row = (label: string, s: ReturnType<typeof savings>) => (
    <div className="ac-stat">
      <dt>{label}</dt>
      <dd>{s.savedUsd > 0 ? `${s.savedPct} %` : '—'}</dd>
      <p className="ac-muted ac-help">{s.savedUsd > 0
        ? `${tr('savings.line', { actual: formatUsd(s.actualUsd), opus: formatUsd(s.allOpusUsd), saved: formatUsd(s.savedUsd), pct: s.savedPct })}. ${tr('savings.delegated', { pct: s.delegatedPct })}.`
        : tr('savings.none')}</p>
    </div>
  );
  return (
    <section className="ac-panel" aria-labelledby="ac-savings-h">
      <h2 id="ac-savings-h">{tr('savings.title')}</h2>
      <dl className="ac-stats">{one ? row(tr('savings.session'), one) : null}{row(tr('savings.all'), all)}</dl>
      <p className="ac-muted ac-help">{tr('savings.help')}</p>
    </section>
  );
}

export function MemoryImpactPanel() {
  const tr = useT();
  const { client } = useDeps();
  const [impact, setImpact] = useState<MemoryImpact | undefined>();
  useEffect(() => { void client?.memoryImpact?.().then(setImpact).catch(() => undefined); }, [client]);
  if (!impact) return null;
  const row = (label: string, g: MemoryImpact['withMemory']) => (
    <div className="ac-stat">
      <dt>{label}</dt>
      <dd>{g.avgTokens !== undefined ? g.avgTokens.toLocaleString() : '—'}</dd>
      <p className="ac-muted ac-help">{`${tr('memory.avgTokens')} · ${g.avgFailedTests} ${tr('memory.avgFails')} · ${g.sessions} ${tr('memory.sessions')}`}</p>
    </div>
  );
  return (
    <section className="ac-panel" aria-labelledby="ac-impact-h">
      <h2 id="ac-impact-h">{tr('memory.impact')}</h2>
      <p className="ac-muted ac-help">{tr('memory.impactHelp')}</p>
      <dl className="ac-stats">{row(tr('memory.with'), impact.withMemory)}{row(tr('memory.without'), impact.withoutMemory)}</dl>
      <p role="status">{impact.enough && impact.tokenSavingPct !== undefined
        ? tr('memory.saving', { 0: impact.tokenSavingPct }) : tr('memory.notEnough', { 0: 5 })}</p>
    </section>
  );
}

export function ProposalsPanel() {
  const tr = useT();
  const deps = useDeps();
  const [list, setList] = useState<LessonProposal[]>([]);
  const [texts, setTexts] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState('');
  const load = () => { void deps.client?.listProposals?.().then(setList).catch(() => undefined); };
  useEffect(load, [deps.client]);
  if (list.length === 0) return null;
  const accept = async (p: LessonProposal) => {
    try {
      await deps.client?.acceptProposal?.(p.id, (texts[p.id] ?? p.text).trim());
      setMsg(tr('memory.accepted'));
      load(); void refreshLessons(undefined, undefined, deps);
    } catch (e) { setMsg((e as Error).message); }
  };
  const discard = async (p: LessonProposal) => { await deps.client?.discardProposal?.(p.id).catch(() => undefined); load(); };
  return (
    <section className="ac-panel" aria-labelledby="ac-proposals-h">
      <h2 id="ac-proposals-h">{tr('memory.proposals')}</h2>
      <p className="ac-muted ac-help">{tr('memory.proposalsHelp')}</p>
      <ul className="ac-list">
        {list.map((p) => (
          <li key={p.id} className="ac-card">
            <label className="ac-sr" htmlFor={`prop-${p.id}`}>{tr('memory.proposals')}</label>
            <textarea id={`prop-${p.id}`} className="ac-input" rows={3} value={texts[p.id] ?? p.text}
              onChange={(e) => setTexts({ ...texts, [p.id]: e.target.value })} />
            <p className="ac-muted ac-help">{redactSecrets(p.evidence)}</p>
            <div className="ac-row">
              <button type="button" className="ac-btn" onClick={() => void accept(p)}>{tr('memory.accept')}</button>
              <button type="button" className="ac-btn ac-btn-ghost" onClick={() => void discard(p)}>{tr('memory.discard')}</button>
            </div>
          </li>
        ))}
      </ul>
      {msg ? <p role="status" className="ac-muted">{msg}</p> : null}
    </section>
  );
}

export function LessonList() {
  const tr = useT();
  const lang = useSel((s) => s.lang);
  const deps = useDeps();
  const lessons = useSel((s) => s.lessons);
  const status = useSel((s) => s.lessonsStatus);
  const [q, setQ] = useState('');
  const [projectFilter, setProjectFilter] = useState<string>('all');
  const [tagFilter, setTagFilter] = useState<string>('all');
  const [showArchived, setShowArchived] = useState(false);

  const projects = useMemo(() => {
    const set = new Set<string>();
    for (const l of lessons) if (l.project) set.add(l.project);
    return [...set].sort();
  }, [lessons]);

  const tags = useMemo(() => {
    const set = new Set<string>();
    for (const l of lessons) for (const tg of l.tags) if (tg !== 'archived') set.add(tg);
    return [...set].sort().slice(0, 8);
  }, [lessons]);

  const archivedCount = useMemo(() => lessons.filter((l) => l.tags.includes('archived')).length, [lessons]);

  const visible = useMemo(
    () =>
      lessons.filter((l) => {
        if (!showArchived && l.tags.includes('archived')) return false;
        if (projectFilter !== 'all' && l.project !== projectFilter) return false;
        if (tagFilter !== 'all' && !l.tags.includes(tagFilter)) return false;
        return true;
      }),
    [lessons, projectFilter, tagFilter, showArchived],
  );

  const search = (e?: FormEvent) => { e?.preventDefault(); void refreshLessons(q.trim() || undefined, undefined, deps); };
  return (
    <section className="ac-panel" aria-labelledby="ac-lessons-h">
      <div className="ac-row ac-mem-head">
        <h2 id="ac-lessons-h">{tr('memory.title')}</h2>
        <span className="ac-pill">{visible.length} / {lessons.length}</span>
      </div>
      <form role="search" className="ac-row" onSubmit={search} style={{ marginBottom: 8 }}>
        <UiInputField
          className="ac-grow"
          icon={<Search size={14} />}
          type="search"
          value={q}
          placeholder={tr('memory.search')}
          aria-label={tr('memory.search')}
          onChange={(e) => setQ(e.target.value)}
        />
        <button type="submit" className="ac-btn">{tr('memory.searchBtn')}</button>
      </form>
      {(projects.length > 0 || tags.length > 0 || archivedCount > 0) ? (
        <div className="ac-mem-filters">
          {projects.length > 0 ? (
            <div className="ac-row" style={{ flexWrap: 'wrap', gap: 5 }}>
              <button
                type="button"
                className={projectFilter === 'all' ? 'ac-btn ac-btn-small ac-sel' : 'ac-btn ac-btn-small'}
                onClick={() => setProjectFilter('all')}
              >
                {lang === 'es' ? 'Todos los proyectos' : 'All projects'}
              </button>
              {projects.map((p) => (
                <button
                  key={p}
                  type="button"
                  className={projectFilter === p ? 'ac-btn ac-btn-small ac-sel' : 'ac-btn ac-btn-small'}
                  onClick={() => setProjectFilter(projectFilter === p ? 'all' : p)}
                >
                  {p}
                </button>
              ))}
            </div>
          ) : null}
          {(tags.length > 0 || archivedCount > 0) ? (
            <div className="ac-row" style={{ flexWrap: 'wrap', gap: 5 }}>
              {tags.map((tg) => (
                <button
                  key={tg}
                  type="button"
                  className={tagFilter === tg ? 'ac-btn ac-btn-small ac-sel' : 'ac-btn ac-btn-small'}
                  onClick={() => setTagFilter(tagFilter === tg ? 'all' : tg)}
                >
                  #{tg}
                </button>
              ))}
              {archivedCount > 0 ? (
                <button
                  type="button"
                  className={showArchived ? 'ac-btn ac-btn-small ac-sel' : 'ac-btn ac-btn-small'}
                  onClick={() => setShowArchived((v) => !v)}
                >
                  {lang === 'es' ? `Archivadas (${archivedCount})` : `Archived (${archivedCount})`}
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
      <div aria-live="polite">
        {status === 'loading' ? <p className="ac-muted">{tr('memory.loading')}</p> : null}
        {status === 'error' ? <p className="ac-err">{tr('memory.error')}</p> : null}
        {status !== 'loading' && visible.length === 0 ? (
          <div className="ac-callout ac-callout-info">
            <p className="ac-muted" style={{ margin: 0 }}>{tr('memory.empty')}</p>
            <p className="ac-muted ac-help" style={{ margin: 0 }}>
              {lang === 'es'
                ? 'Cómo funciona: cuando un test falla, un agente edita archivos y el test pasa, AgentCity genera automáticamente una propuesta verificada para compartir con todos tus agentes.'
                : 'How it works: when a test fails, an agent edits files, and the test passes, AgentCity automatically proposes a verified lesson shared across all your agents.'}
            </p>
          </div>
        ) : null}
      </div>
      <ul className="ac-list ac-lessons">
        {visible.map((l) => <LessonItem key={l.id} lesson={l} />)}
      </ul>
    </section>
  );
}

/** One autonomous verified lesson card (auto-scored and auto-maintained by the engine). */
export function LessonItem({ lesson: l }: { lesson: Lesson }) {
  const tr = useT();
  const lang = useSel((s) => s.lang);
  // Defence in depth: the engine already filters, but never render a raw secret.
  const text = redactSecrets(l.text);
  return (
    <li className="ac-item ac-lesson" data-testid={`lesson-${l.id}`}>
      <div className="ac-row" style={{ justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
        <p className="ac-lesson-text" style={{ margin: 0 }}>{text}</p>
        <span className="ac-pill ac-mono" title={tr('memory.score')}>
          +{l.score} · {l.uses} {lang === 'es' ? 'usos' : 'uses'}
        </span>
      </div>
      <dl className="ac-dl">
        <dt>{tr('memory.source')}</dt>
        <dd>{l.source.tool}{l.source.sessionId ? ` · ${tr('memory.session', { id: l.source.sessionId })}` : ''}{l.source.agentId ? ` · ${l.source.agentId}` : ''}</dd>
        <dt>{tr('memory.evidence')}</dt>
        <dd><code>{redactSecrets(l.evidence)}</code></dd>
      </dl>
      {l.tags.length > 0 || l.project ? (
        <div className="ac-row" style={{ flexWrap: 'wrap', gap: 5 }}>
          {l.project ? <span className="ac-pill">{l.project}</span> : null}
          {l.tags.map((tag) => <span key={tag} className="ac-badge">#{tag}</span>)}
        </div>
      ) : null}
    </li>
  );
}

const EMPTY_DRAFT: LessonDraft = { text: '', evidence: '', verified: false, project: '', tags: '' };

export function AddLessonForm() {
  const tr = useT();
  const deps = useDeps();
  const [d, setD] = useState<LessonDraft>(EMPTY_DRAFT);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | undefined>();
  const problems = lessonDraftProblems(d);
  const set = (patch: Partial<LessonDraft>) => { setD((x) => ({ ...x, ...patch })); setMsg(undefined); };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (problems.length) return;
    try {
      await submitLesson(d, deps);
      setD(EMPTY_DRAFT);
      setMsg({ ok: true, text: tr('memory.saved') });
    } catch (err) {
      setMsg({ ok: false, text: tr('memory.rejected', { error: err instanceof Error ? err.message : String(err) }) });
    }
  };
  return (
    <section className="ac-panel" aria-labelledby="ac-add-h">
      <h2 id="ac-add-h">{tr('memory.add')}</h2>
      <form className="ac-form" onSubmit={(e) => void submit(e)}>
        <UiTextareaField label={tr('memory.text')} required rows={2} value={d.text} onChange={(e) => set({ text: e.target.value })} />
        <UiInputField label={tr('memory.evidenceField')} required value={d.evidence} placeholder={tr('memory.evidencePh')} onChange={(e) => set({ evidence: e.target.value })} />
        <UiInputField label={tr('memory.project')} value={d.project} onChange={(e) => set({ project: e.target.value })} />
        <UiInputField label={tr('memory.tags')} value={d.tags} onChange={(e) => set({ tags: e.target.value })} />
        <UiCheckbox checked={d.verified} onCheckedChange={(v) => set({ verified: v })} label={tr('memory.verified')} />
        {problems.length ? (
          <ul id="ac-add-why" className="ac-why">
            {problems.map((p) => <li key={p}>{tr(`memory.why.${p}`)}</li>)}
          </ul>
        ) : null}
        <button type="submit" className="ac-btn ac-allow" disabled={problems.length > 0}
          aria-describedby={problems.length ? 'ac-add-why' : undefined}>{tr('memory.save')}</button>
        <p role="status" className={msg?.ok === false ? 'ac-err' : 'ac-muted'}>{msg?.text ?? ''}</p>
      </form>
    </section>
  );
}

/** Preview of the top-5 verified brief AgentCity injects into new agent sessions. */
export function MemoryBriefPreview() {
  const lang = useSel((s) => s.lang);
  const lessons = useSel((s) => s.lessons);
  const session = useSel(selectSelectedSession);
  const [copied, setCopied] = useState(false);

  const project = session?.project;
  const top = useMemo(() => {
    const active = lessons.filter((l) => !l.tags.includes('archived'));
    const matching = project ? active.filter((l) => !l.project || l.project === project) : active;
    return [...matching].sort((a, b) => b.score - a.score || b.uses - a.uses).slice(0, 5);
  }, [lessons, project]);

  const briefText = useMemo(
    () => top.map((l, i) => `${i + 1}. ${redactSecrets(l.text)}`).join('\n'),
    [top],
  );

  const copy = async () => {
    if (!briefText) return;
    try {
      await navigator.clipboard.writeText(briefText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch { /* ignore */ }
  };

  return (
    <section className="ac-panel" aria-labelledby="ac-brief-h">
      <div className="ac-row ac-mem-head">
        <h2 id="ac-brief-h">{lang === 'es' ? 'Brief inyectado al agente' : 'Agent startup brief'}</h2>
        <div className="ac-row" style={{ gap: 6 }}>
          <span className="ac-pill" style={{ color: 'var(--ok)' }}>
            ● {lang === 'es' ? 'Sync automático' : 'Auto-synced'}
          </span>
          {project ? <span className="ac-pill">{project}</span> : null}
        </div>
      </div>
      <p className="ac-muted ac-help">
        {lang === 'es'
          ? 'Estas son las lecciones mejor puntuadas que tus agentes reciben al iniciar sesión para evitar repetir errores.'
          : 'Top-scored verified lessons automatically injected when an agent starts a session to avoid repeating mistakes.'}
      </p>
      {top.length === 0 ? (
        <p className="ac-muted ac-small">{lang === 'es' ? 'Sin lecciones activas todavía.' : 'No active lessons yet.'}</p>
      ) : (
        <>
          <ol className="ac-mem-brief-list">
            {top.map((l) => (
              <li key={l.id}>
                <span>{redactSecrets(l.text)}</span>
                <span className="ac-mono ac-small ac-muted">+{l.score}</span>
              </li>
            ))}
          </ol>
          <div className="ac-row" style={{ marginTop: 8 }}>
            <button type="button" className="ac-btn ac-btn-small" onClick={() => void copy()}>
              {copied ? (lang === 'es' ? 'Copiado' : 'Copied') : (lang === 'es' ? 'Copiar brief' : 'Copy brief')}
            </button>
          </div>
        </>
      )}
    </section>
  );
}

/** Compact top KPI strip giving an immediate overview of autonomous Memory health & multi-model savings. */
function MemoryKpiStrip() {
  const tr = useT();
  const lang = useSel((s) => s.lang);
  const lessons = useSel((s) => s.lessons);
  const events = useSel((s) => s.events);
  const sessions = useSel(sessionsList);

  const m = useMemo(() => memoryMetrics(lessons, events), [lessons, events]);
  const sav = useMemo(() => savings(sessions.map((s) => s.usage)), [sessions]);

  return (
    <div className="ac-mem-kpi-strip" role="region" aria-label={tr('memory.metrics')}>
      <div className="ac-mem-kpi">
        <span className="ac-mem-kpi-lbl">{tr('memory.count')}</span>
        <strong className="ac-mem-kpi-val">{m.lessonCount}</strong>
        <span className="ac-muted ac-small">
          {tr('memory.avgScore')}: {m.avgScore.toFixed(1)} · {m.totalUses} {lang === 'es' ? 'usos' : 'uses'}
        </span>
      </div>
      <div className="ac-mem-kpi ac-mem-kpi-hot">
        <div className="ac-row" style={{ justifyContent: 'space-between' }}>
          <span className="ac-mem-kpi-lbl">{lang === 'es' ? 'Auto-aprendizaje' : 'Auto-learning'}</span>
          <span className="ac-row" style={{ gap: 5 }}>
            <span className="ac-rf-led ac-rf-led-ok" />
            <span className="ac-mono ac-small" style={{ color: 'var(--ok)' }}>
              {lang === 'es' ? 'Activo' : 'Active'}
            </span>
          </span>
        </div>
        <strong className="ac-mem-kpi-val">{lang === 'es' ? 'Autónomo' : 'Autonomous'}</strong>
        <span className="ac-muted ac-small">
          {lang === 'es' ? 'Aprende fixes verificados, puntúa y limpia solo' : 'Learns verified fixes, scores & maintains automatically'}
        </span>
      </div>
      <div className="ac-mem-kpi">
        <span className="ac-mem-kpi-lbl">{tr('memory.avoided')}</span>
        <strong className="ac-mem-kpi-val">{m.repeatedErrorsAvoided}</strong>
        <span className="ac-muted ac-small">
          {lang === 'es' ? 'tests + tsc + build + lint' : 'tests + tsc + build + lint'}
        </span>
      </div>
      <div className="ac-mem-kpi">
        <span className="ac-mem-kpi-lbl">{tr('savings.title')}</span>
        <strong className="ac-mem-kpi-val">{sav.savedUsd > 0 ? `${sav.savedPct}%` : '—'}</strong>
        <span className="ac-muted ac-small">
          {sav.savedUsd > 0
            ? `${formatUsd(sav.savedUsd)} · ${sav.delegatedPct}% ${lang === 'es' ? 'delegado' : 'delegated'}`
            : (lang === 'es' ? 'Orquestación 3-tier' : '3-tier orchestration')}
        </span>
      </div>
    </div>
  );
}

/** Fully autonomous Memory view: KPI strip + verified lessons + startup brief + impact. */
export function MemoryPanel() {
  const deps = useDeps();
  useEffect(() => {
    let alive = true;
    void refreshLessons(undefined, undefined, deps);
    void refreshSessions(deps).then(async () => {
      const s = deps.store.getState();
      const missing = sessionsOf(s).filter((x) => !s.events[x.id]?.length).slice(0, METRIC_SESSIONS);
      for (const x of missing) {
        if (!alive) return;
        try { await deps.client?.loadSession(x.id); } catch { /* ignore */ }
      }
    });
    return () => { alive = false; };
  }, []);
  return (
    <main className="ac-mem-layout">
      <MemoryKpiStrip />
      <div className="ac-grid ac-grid-2">
        <div className="ac-col"><LessonList /></div>
        <div className="ac-col">
          <MemoryBriefPreview />
          <ProposalsPanel />
          <MemoryImpactPanel />
        </div>
      </div>
    </main>
  );
}

export function SessionCardPanel() {
  const tr = useT();
  const lang = useSel((s) => s.lang);
  const events = useSel(selectAllSelectedEvents);
  const session = useSel(selectSelectedSession);
  const card = useMemo(() => (events.length ? summarizeSession(events, session) : undefined), [events, session]);
  const md = useMemo(() => (card ? sessionCardMarkdown(card, lang) : ''), [card, lang]);
  const [msg, setMsg] = useState('');
  if (!card) return <section className="ac-panel"><h2>{tr('card.title')}</h2><p className="ac-muted">{tr('card.empty')}</p></section>;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(md);
      setMsg(tr('card.copied'));
    } catch {
      setMsg(tr('card.copyFail'));
    }
  };
  const png = async () => {
    const blob = await sessionCardPng(card, lang).catch(() => null);
    if (!blob) { setMsg(tr('card.pngFail')); return; }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `agentcity-${card.sessionId.replace(/[^\w.-]/g, '_')}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const cats = STEP_CATEGORIES.filter((c) => card.steps[c] > 0).map((c) => `${tr(`cat.${c}`)} ${card.steps[c]}`).join(' · ');
  return (
    <section className="ac-panel ac-card" aria-labelledby="ac-card-h" data-testid="session-card">
      <h2 id="ac-card-h">{tr('card.title')}: {card.project ?? card.sessionId}</h2>
      <dl className="ac-dl">
        <dt>{tr('card.tool')}</dt><dd>{card.tool}</dd>
        <dt>{tr('card.duration')}</dt><dd>{formatDuration(card.durationMs)}</dd>
        <dt>{tr('card.steps')}</dt><dd>{card.totalSteps}{cats ? ` (${cats})` : ''}</dd>
        <dt>{tr('card.errors')}</dt><dd>{card.errors}</dd>
        <dt>{tr('card.cost')}</dt><dd>{card.costUsd === undefined ? tr('card.noCost') : formatUsd(card.costUsd)}</dd>
        <dt>{tr('card.approvals')}</dt><dd>{tr('card.approvalsValue', { a: card.approvals.allow, d: card.approvals.deny })}</dd>
        <dt>{tr('card.lessons')}</dt><dd>{tr('card.lessonsValue', { w: card.lessonsWritten.length, r: card.lessonsRecalled.length })}</dd>
        <dt>{tr('card.files')}</dt><dd>{card.files.length ? card.files.join(', ') : tr('card.noFiles')}</dd>
      </dl>
      <div className="ac-row">
        <button type="button" className="ac-btn" onClick={() => void copy()}>{tr('card.copy')}</button>
        <button type="button" className="ac-btn" onClick={() => void png()}>{tr('card.png')}</button>
        <span role="status" className="ac-muted">{msg}</span>
      </div>
      <ShareOnPr sessionId={card.sessionId} />
      <details>
        <summary>{tr('card.markdown')}</summary>
        <pre className="ac-pre" data-testid="card-md">{md}</pre>
      </details>
    </section>
  );
}

/** "Comment on the PR": only when the GitHub integration is on. 404 from the engine = not available. */
export function ShareOnPr({ sessionId }: { sessionId: string }) {
  const tr = useT();
  const deps = useDeps();
  const on = useSel((s) => integrationActive(s.integrations, 'github'));
  const status = useSel((s) => s.integrationsStatus);
  const [pr, setPr] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | undefined>();
  useEffect(() => { if (status === 'idle') void refreshIntegrations(deps); }, [status]);
  if (!on) return null;
  const send = async (e: FormEvent) => {
    e.preventDefault();
    const r = await shareSessionGithub(sessionId, Number(pr), deps);
    setMsg(r.ok ? { ok: true, text: tr('share.done') } : { ok: false, text: r.unavailable ? tr('share.unavailable') : tr('share.error', { error: r.error }) });
  };
  return (
    <form className="ac-row ac-share" onSubmit={(e) => void send(e)} aria-label={tr('share.github')}>
      <Icon name="fork" /> <strong>{tr('share.github')}</strong>
      <label><span className="ac-sr">{tr('share.pr')}</span>
        <input className="ac-input ac-input-sm" inputMode="numeric" pattern="[0-9]*" placeholder="#" aria-label={tr('share.pr')} value={pr} onChange={(e) => setPr(e.target.value)} />
      </label>
      <button type="submit" className="ac-btn ac-btn-small" disabled={!/^\d+$/.test(pr)}>{tr('share.send')}</button>
      <span role="status" className={msg?.ok === false ? 'ac-err' : 'ac-ok-text'}>{msg?.text ?? ''}</span>
    </form>
  );
}

export function ReplaySessionPicker() {
  const tr = useT();
  const deps = useDeps();
  const sessions = useSel(sessionsOf);
  const selected = useSel((s) => s.selectedSessionId);
  useEffect(() => { void refreshSessions(deps); }, []);
  return (
    <section className="ac-panel" aria-labelledby="ac-rs-h">
      <div className="ac-row">
        <h2 id="ac-rs-h">{tr('replay.sessions')}</h2>
        <button type="button" className="ac-btn ac-btn-small" onClick={() => void refreshSessions(deps)}>{tr('replay.refresh')}</button>
      </div>
      {sessions.length === 0 ? <p className="ac-muted">{tr('sessions.empty')}</p> : (
        <ul className="ac-list" role="listbox" aria-labelledby="ac-rs-h">
          {sessions.map((s) => (
            <li key={s.id} role="option" aria-selected={s.id === selected} tabIndex={0}
              className={s.id === selected ? 'ac-item ac-sel' : 'ac-item'}
              onClick={() => void openReplay(s.id, deps)}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); void openReplay(s.id, deps); } }}>
              <strong>{sessionLabel(s)}</strong>
              <span className="ac-muted"> · {s.tool} · {new Date(s.startedAt).toLocaleString()} · {tr('sessions.events', { n: s.eventCount })}</span>
              {s.endedAt ? <span className="ac-badge">{tr('sessions.ended')}</span> : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Video-like controls over the shared replay cursor (Space: play/pause, Left/Right: step). */
export function ReplayPlayerControls() {
  const tr = useT();
  const lang = useSel((s) => s.lang);
  const { store } = useCtx();
  const r = useSel(selectReplay);
  const playback = useSel((s) => s.playback);
  const hasSession = useSel((s) => !!s.selectedSessionId);
  const player = useMemo(() => createReplayPlayer({ store }), [store]);
  useEffect(() => () => { player.pause(); player.dispose(); }, [player]);

  useEffect(() => {
    if (!hasSession || r.max === 0) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'Space') {
        e.preventDefault();
        player.toggle();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        player.pause();
        player.seek(Math.max(0, r.index - 1));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        player.pause();
        player.seek(Math.min(r.max, r.index + 1));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [hasSession, player, r.index, r.max]);

  if (!hasSession) return <section className="ac-panel"><p className="ac-muted">{tr('replay.pick')}</p></section>;
  const pos = r.live ? tr('replay.live') : tr('replay.position', { i: r.index + 1, n: r.max + 1 });
  return (
    <section className="ac-panel ac-replay" aria-labelledby="ac-player-h">
      <div className="ac-row" style={{ justifyContent: 'space-between' }}>
        <div className="ac-row">
          <h2 id="ac-player-h">{tr('replay.title')}</h2>
          <span className={r.live ? 'ac-badge ac-live' : 'ac-badge'} aria-live="off">{pos}</span>
          {r.ts ? <span className="ac-muted">{new Date(r.ts).toLocaleTimeString()}</span> : null}
        </div>
        <span className="ac-muted ac-small ac-mono">
          {lang === 'es' ? 'Espacio · ←/→' : 'Space · ←/→'}
        </span>
      </div>
      <div className="ac-row">
        <button type="button" className="ac-btn" onClick={() => player.seek(0)} disabled={r.max === 0}><Icon name="rewind" /> {tr('replay.restart')}</button>
        <button type="button" className="ac-btn ac-allow" onClick={() => player.toggle()} disabled={r.max === 0} aria-pressed={playback.playing}>
          {playback.playing ? <><Icon name="pause" /> {tr('replay.pause')}</> : <><Icon name="play" /> {tr('replay.play')}</>}
        </button>
        <div role="radiogroup" aria-label={tr('replay.speed')} className="ac-seg">
          {PLAYBACK_SPEEDS.map((sp) => (
            <button key={sp} type="button" role="radio" aria-checked={playback.speed === sp}
              className="ac-seg-btn"
              onClick={() => player.setSpeed(sp)}>{sp}x</button>
          ))}
        </div>
        {!r.live ? <button type="button" className="ac-btn ac-btn-small" onClick={() => { player.pause(); store.getState().setCursor(null); }}>{tr('replay.goLive')}</button> : null}
      </div>
      <UiFader
        min={0}
        max={r.max}
        value={r.index}
        ariaLabel={tr('replay.scrub')}
        ariaValueText={pos}
        onChange={(v) => player.seek(v)}
        ticks={<CheckpointTicks max={r.max} />}
      />
    </section>
  );
}

function ReplayCheckpoints() {
  const { store } = useCtx();
  const player = useMemo(() => createReplayPlayer({ store }), [store]);
  useEffect(() => () => player.dispose(), [player]);
  return <CheckpointStrip onSeek={(i) => player.seek(i)} />;
}

/** Streamlined 2-column Replay view: stage + player + timeline on left, sessions + checkpoints + export card on right. */
export function ReplayView({ stage }: { stage?: ReactNode }) {
  return (
    <main className="ac-grid ac-grid-2">
      <div className="ac-col">
        <ReplayPlayerControls />
        {stage ?? null}
        <Timeline />
      </div>
      <div className="ac-col">
        <ReplaySessionPicker />
        <ReplayCheckpoints />
        <SessionCardPanel />
        <section className="ac-panel"><OtelExportButton /></section>
      </div>
    </main>
  );
}
