import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { STEP_CATEGORIES, redactSecrets } from '@agent-city/spec';
import {
  PLAYBACK_SPEEDS, createReplayPlayer, formatDuration, formatUsd, getCurrentClient, lessonDraftProblems, memoryMetrics,
  openReplay, refreshLessons, refreshSessions, selectAllSelectedEvents, selectReplay, selectSelectedSession,
  sendLessonFeedback, sessionCardMarkdown, sessionsOf, shareSessionGithub, submitLesson, summarizeSession, integrationActive,
  refreshIntegrations, deleteLesson, editDraftToPatch, editLesson, lessonToEditDraft, type LessonDraft, type LessonEditDraft, sessionLabel,
  type LessonProposal, type MemoryImpact, savings, sessionsOf as sessionsList,
} from '@agent-city/ui-core';
import type { Lesson } from '@agent-city/spec';
import { useCtx, useSel, useT } from '../context.js';
import { sessionCardPng } from '../card-image.js';
import { AgentList, CheckpointTicks, IntentMap, Timeline } from './parts.js';
import { Icon } from './icons.js';
import { CheckpointStrip } from './timetravel.js';
import { OtelExportButton } from './settings.js';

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
      {list.length === 0 ? <p className="ac-muted">{tr('memory.noProposals')}</p> : null}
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
  const deps = useDeps();
  const lessons = useSel((s) => s.lessons);
  const status = useSel((s) => s.lessonsStatus);
  const [q, setQ] = useState('');
  const search = (e?: FormEvent) => { e?.preventDefault(); void refreshLessons(q.trim() || undefined, undefined, deps); };
  return (
    <section className="ac-panel" aria-labelledby="ac-lessons-h">
      <h2 id="ac-lessons-h">{tr('memory.title')}</h2>
      <form role="search" className="ac-row" onSubmit={search}>
        <label className="ac-grow">
          <span className="ac-sr">{tr('memory.search')}</span>
          <input type="search" className="ac-input" value={q} placeholder={tr('memory.search')} aria-label={tr('memory.search')}
            onChange={(e) => setQ(e.target.value)} />
        </label>
        <button type="submit" className="ac-btn">{tr('memory.searchBtn')}</button>
      </form>
      <p className="ac-muted ac-help">{tr('memory.editHelp')}</p>
      <div aria-live="polite">
        {status === 'loading' ? <p className="ac-muted">{tr('memory.loading')}</p> : null}
        {status === 'error' ? <p className="ac-err">{tr('memory.error')}</p> : null}
        {status !== 'loading' && lessons.length === 0 ? <p className="ac-muted">{tr('memory.empty')}</p> : null}
      </div>
      <ul className="ac-list ac-lessons">
        {lessons.map((l) => <LessonItem key={l.id} lesson={l} />)}
      </ul>
    </section>
  );
}

type ItemMode = 'view' | 'edit' | 'confirm-delete';

/** One lesson: view, inline edit form (text, tags, project) or explicit delete confirmation. */
export function LessonItem({ lesson: l }: { lesson: Lesson }) {
  const tr = useT();
  const deps = useDeps();
  const [mode, setMode] = useState<ItemMode>('view');
  const [draft, setDraft] = useState<LessonEditDraft>(() => lessonToEditDraft(l));
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | undefined>();
  const [busy, setBusy] = useState(false);
  // Defence in depth: the engine already filters, but never render a raw secret.
  const text = redactSecrets(l.text);
  const fid = `ac-edit-${l.id.replace(/[^\w-]/g, '_')}`;
  const startEdit = () => { setDraft(lessonToEditDraft(l)); setMsg(undefined); setMode('edit'); };
  const save = async (e: FormEvent) => {
    e.preventDefault();
    const patch = editDraftToPatch(l, draft);
    if (patch === 'text') { setMsg({ ok: false, text: tr('memory.why.text') }); return; }
    if (patch === null) { setMsg({ ok: true, text: tr('memory.editNoChanges') }); setMode('view'); return; }
    setBusy(true);
    try {
      await editLesson(l.id, patch, deps);
      setMsg({ ok: true, text: tr('memory.edited') });
      setMode('view');
    } catch (err) {
      setMsg({ ok: false, text: tr('memory.editFailed', { error: err instanceof Error ? err.message : String(err) }) });
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    setBusy(true);
    try {
      await deleteLesson(l.id, deps);
    } catch (err) {
      setBusy(false);
      setMode('view');
      setMsg({ ok: false, text: tr('memory.deleteFailed', { error: err instanceof Error ? err.message : String(err) }) });
    }
  };
  return (
    <li className="ac-item ac-lesson" data-testid={`lesson-${l.id}`}>
      {mode === 'edit' ? (
        <form className="ac-form" aria-label={tr('memory.editLabel', { text })} onSubmit={(e) => void save(e)}>
          <label htmlFor={`${fid}-text`}>{tr('memory.text')}</label>
          <textarea id={`${fid}-text`} className="ac-input" required rows={2} value={draft.text}
            onChange={(e) => setDraft((d) => ({ ...d, text: e.target.value }))} />
          <label htmlFor={`${fid}-tags`}>{tr('memory.tags')}</label>
          <input id={`${fid}-tags`} className="ac-input" value={draft.tags} onChange={(e) => setDraft((d) => ({ ...d, tags: e.target.value }))} />
          <label htmlFor={`${fid}-project`}>{tr('memory.project')}</label>
          <input id={`${fid}-project`} className="ac-input" value={draft.project} onChange={(e) => setDraft((d) => ({ ...d, project: e.target.value }))} />
          <p className="ac-muted ac-help">{tr('memory.evidenceLocked')} <code>{redactSecrets(l.evidence)}</code></p>
          <div className="ac-row">
            <button type="submit" className="ac-btn ac-allow" disabled={busy || !draft.text.trim()}>{tr('memory.editSave')}</button>
            <button type="button" className="ac-btn" onClick={() => { setMode('view'); setMsg(undefined); }}>{tr('memory.editCancel')}</button>
          </div>
        </form>
      ) : (
        <>
          <p className="ac-lesson-text">{text}</p>
          <dl className="ac-dl">
            <dt>{tr('memory.source')}</dt>
            <dd>{l.source.tool}{l.source.sessionId ? ` · ${tr('memory.session', { id: l.source.sessionId })}` : ''}{l.source.agentId ? ` · ${l.source.agentId}` : ''}</dd>
            <dt>{tr('memory.evidence')}</dt>
            <dd><code>{redactSecrets(l.evidence)}</code></dd>
            <dt>{tr('memory.score')}</dt>
            <dd>{l.score}</dd>
            <dt>{tr('memory.uses')}</dt>
            <dd>{l.uses}</dd>
          </dl>
          <div className="ac-row">
            {l.tags.map((tag) => <span key={tag} className="ac-badge">{tag}</span>)}
            <span className="ac-grow" />
            <button type="button" className="ac-btn ac-btn-small" aria-label={tr('memory.helpedLabel', { text })}
              onClick={() => void sendLessonFeedback(l.id, true, deps)}>{tr('memory.helped')}</button>
            <button type="button" className="ac-btn ac-btn-small" aria-label={tr('memory.notHelpedLabel', { text })}
              onClick={() => void sendLessonFeedback(l.id, false, deps)}>{tr('memory.notHelped')}</button>
            <button type="button" className="ac-btn ac-btn-small" aria-label={tr('memory.editLabel', { text })}
              onClick={startEdit} disabled={mode === 'confirm-delete'}>{tr('memory.edit')}</button>
            <button type="button" className="ac-btn ac-btn-small ac-deny" aria-label={tr('memory.deleteLabel', { text })}
              onClick={() => { setMsg(undefined); setMode('confirm-delete'); }} disabled={mode === 'confirm-delete'}>{tr('memory.delete')}</button>
          </div>
          {mode === 'confirm-delete' ? (
            <div role="alertdialog" aria-modal="false" aria-labelledby={`${fid}-del`} className="ac-row ac-confirm">
              <p id={`${fid}-del`}>{tr('memory.deleteConfirm')}</p>
              <button type="button" className="ac-btn ac-btn-small ac-deny" disabled={busy} onClick={() => void remove()}>{tr('memory.deleteYes')}</button>
              <button type="button" className="ac-btn ac-btn-small" autoFocus onClick={() => setMode('view')}>{tr('memory.deleteNo')}</button>
            </div>
          ) : null}
        </>
      )}
      <p role="status" className={msg?.ok === false ? 'ac-err' : 'ac-muted'}>{msg?.text ?? ''}</p>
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
        <label>{tr('memory.text')}
          <textarea className="ac-input" required rows={2} value={d.text} onChange={(e) => set({ text: e.target.value })} />
        </label>
        <label>{tr('memory.evidenceField')}
          <input className="ac-input" required value={d.evidence} placeholder={tr('memory.evidencePh')} onChange={(e) => set({ evidence: e.target.value })} />
        </label>
        <label>{tr('memory.project')}
          <input className="ac-input" value={d.project} onChange={(e) => set({ project: e.target.value })} />
        </label>
        <label>{tr('memory.tags')}
          <input className="ac-input" value={d.tags} onChange={(e) => set({ tags: e.target.value })} />
        </label>
        <label className="ac-check">
          <input type="checkbox" checked={d.verified} onChange={(e) => set({ verified: e.target.checked })} />
          {tr('memory.verified')}
        </label>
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

/** Lessons + metrics + form. Loads lessons and recent sessions (for metrics) on mount. */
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
    <main className="ac-grid ac-grid-2">
      <div className="ac-col"><LessonList /></div>
      <div className="ac-col"><SavingsPanel /><MemoryMetricsPanel /><MemoryImpactPanel /><ProposalsPanel /><AddLessonForm /></div>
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

/** Video-like controls over the shared replay cursor (the 2D panels and the 3D city follow it). */
export function ReplayPlayerControls() {
  const tr = useT();
  const { store } = useCtx();
  const r = useSel(selectReplay);
  const playback = useSel((s) => s.playback);
  const hasSession = useSel((s) => !!s.selectedSessionId);
  const player = useMemo(() => createReplayPlayer({ store }), [store]);
  useEffect(() => () => { player.pause(); player.dispose(); }, [player]);
  if (!hasSession) return <section className="ac-panel"><p className="ac-muted">{tr('replay.pick')}</p></section>;
  const pos = r.live ? tr('replay.live') : tr('replay.position', { i: r.index + 1, n: r.max + 1 });
  return (
    <section className="ac-panel ac-replay" aria-labelledby="ac-player-h">
      <div className="ac-row">
        <h2 id="ac-player-h">{tr('replay.title')}</h2>
        <span className={r.live ? 'ac-badge ac-live' : 'ac-badge'} aria-live="off">{pos}</span>
        {r.ts ? <span className="ac-muted">{new Date(r.ts).toLocaleTimeString()}</span> : null}
      </div>
      <div className="ac-row">
        <button type="button" className="ac-btn" onClick={() => player.seek(0)} disabled={r.max === 0}><Icon name="rewind" /> {tr('replay.restart')}</button>
        <button type="button" className="ac-btn ac-allow" onClick={() => player.toggle()} disabled={r.max === 0} aria-pressed={playback.playing}>
          {playback.playing ? <><Icon name="pause" /> {tr('replay.pause')}</> : <><Icon name="play" /> {tr('replay.play')}</>}
        </button>
        <div role="radiogroup" aria-label={tr('replay.speed')} className="ac-row">
          <span className="ac-muted">{tr('replay.speed')}</span>
          {PLAYBACK_SPEEDS.map((sp) => (
            <button key={sp} type="button" role="radio" aria-checked={playback.speed === sp}
              className={playback.speed === sp ? 'ac-btn ac-btn-small ac-sel' : 'ac-btn ac-btn-small'}
              onClick={() => player.setSpeed(sp)}>{sp}x</button>
          ))}
        </div>
        {!r.live ? <button type="button" className="ac-btn ac-btn-small" onClick={() => { player.pause(); store.getState().setCursor(null); }}>{tr('replay.goLive')}</button> : null}
      </div>
      <div className="ac-range-wrap">
        <input type="range" min={0} max={r.max} value={r.index} aria-label={tr('replay.scrub')} aria-valuetext={pos}
          onChange={(e) => player.seek(Number(e.target.value))} />
        <CheckpointTicks max={r.max} />
      </div>
    </section>
  );
}

function ReplayCheckpoints() {
  const { store } = useCtx();
  const player = useMemo(() => createReplayPlayer({ store }), [store]);
  useEffect(() => () => player.dispose(), [player]);
  return <CheckpointStrip onSeek={(i) => player.seek(i)} />;
}

/** Replay tab: pick a past session, play it like a video, share its card. `stage` defaults to the 2D timeline. */
export function ReplayView({ stage }: { stage?: ReactNode }) {
  return (
    <main className="ac-grid">
      <div className="ac-col"><ReplaySessionPicker /><AgentList /></div>
      <div className="ac-col"><ReplayPlayerControls />{stage ?? null}<Timeline /></div>
      <div className="ac-col"><ReplayCheckpoints /><SessionCardPanel /><section className="ac-panel"><OtelExportButton /></section><IntentMap /></div>
    </main>
  );
}
