import { useEffect, useMemo, useRef, useState } from 'react';
import { STEP_CATEGORIES, type StepCategory } from '@agentcity/spec';
import {
  LANGS, safeCategory, selectAgents, selectPlanTree, selectReplay, selectSelectedSession, selectSessionApprovals,
  selectTimeline, sessionsOf, type AgentView, type PlanTreeNode,
} from '@agentcity/ui-core';
import { useActions, useCtx, useSel, useT } from '../context.js';

export const CATEGORY_ICON: Record<StepCategory, string> = {
  search: '⌕', read: '▤', write: '✎', execute: '▶', test: '✓', plan: '◇', communicate: '✉', other: '•',
};
export const categoryIcon = (c: string | undefined) => CATEGORY_ICON[safeCategory(c)];

export function ConnectionBar() {
  const tr = useT();
  const conn = useSel((s) => s.connection);
  const lang = useSel((s) => s.lang);
  const { store } = useCtx();
  const label = conn.demo ? tr('conn.demo') : tr(`conn.${conn.status}`);
  return (
    <header className="ac-bar" role="banner">
      <h1 className="ac-title">{tr('app.title')}</h1>
      <div role="status" aria-live="polite" className={`ac-conn ac-conn-${conn.demo ? 'demo' : conn.status}`}>
        <span className="ac-dot" aria-hidden="true" />
        {label}
        {conn.status === 'closed' && conn.retryInMs ? <span className="ac-muted"> · {tr('conn.retry', { s: Math.ceil(conn.retryInMs / 1000) })}</span> : null}
      </div>
      <label className="ac-lang">
        <span className="ac-sr">{tr('lang.switch')}</span>
        <select value={lang} onChange={(e) => store.getState().setLang(e.target.value as 'es' | 'en')} aria-label={tr('lang.switch')}>
          {LANGS.map((l) => <option key={l} value={l}>{l.toUpperCase()}</option>)}
        </select>
      </label>
    </header>
  );
}

export function SessionList() {
  const tr = useT();
  const sessions = useSel(sessionsOf);
  const selected = useSel((s) => s.selectedSessionId);
  const following = useSel((s) => s.followLive);
  const { store } = useCtx();
  return (
    <section className="ac-panel" aria-labelledby="ac-sessions-h">
      <h2 id="ac-sessions-h">{tr('sessions.title')}</h2>
      {following
        ? <p className="ac-muted">{tr('sessions.following')}</p>
        : <button type="button" className="ac-btn" onClick={() => store.getState().followLiveSessions()}>{tr('sessions.followLive')}</button>}
      {sessions.length === 0 ? <p className="ac-muted">{tr('sessions.empty')}</p> : (
        <ul className="ac-list" role="listbox" aria-labelledby="ac-sessions-h">
          {sessions.map((s) => (
            <li key={s.id} role="option" aria-selected={s.id === selected} tabIndex={0}
              className={s.id === selected ? 'ac-item ac-sel' : 'ac-item'}
              onClick={() => store.getState().selectSession(s.id)}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); store.getState().selectSession(s.id); } }}>
              <strong>{s.project ?? s.id}</strong>
              <span className="ac-muted"> · {s.tool} · {tr('sessions.events', { n: s.eventCount })}</span>
              {s.paused ? <span className="ac-badge ac-warn"> {tr('sessions.paused')}</span> : null}
              {s.endedAt ? <span className="ac-badge"> {tr('sessions.ended')}</span> : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function agentLabel(a: AgentView, tr: ReturnType<typeof useT>): string {
  switch (a.activity.kind) {
    case 'step': return tr('agent.step', { category: tr(`cat.${a.activity.category}`) });
    default: return tr(`agent.${a.activity.kind}`);
  }
}

export function AgentList() {
  const tr = useT();
  const agents = useSel(selectAgents);
  return (
    <section className="ac-panel" aria-labelledby="ac-agents-h">
      <h2 id="ac-agents-h">{tr('agents.title')}</h2>
      {agents.length === 0 ? <p className="ac-muted">{tr('agents.empty')}</p> : (
        <ul className="ac-list">
          {agents.map((a) => (
            <li key={a.id} className={`ac-item ac-agent ac-agent-${a.activity.kind}`} data-testid={`agent-${a.id}`}>
              <span className="ac-icon" aria-hidden="true">{a.activity.kind === 'step' ? CATEGORY_ICON[a.activity.category] : '●'}</span>
              <strong>{a.id}</strong>{a.role ? <span className="ac-muted"> ({a.role})</span> : null}
              <div className="ac-sub">
                {agentLabel(a, tr)}
                {a.activity.kind === 'step' ? <span className="ac-muted"> · {a.activity.action}{a.activity.target ? ` ${a.activity.target}` : ''}</span> : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function Timeline() {
  const tr = useT();
  const entries = useSel(selectTimeline);
  const [filter, setFilter] = useState<string>('all');
  const shown = useMemo(() => (filter === 'all' ? entries : entries.filter((e) => e.category === filter)), [entries, filter]);
  const listRef = useRef<HTMLOListElement>(null);
  useEffect(() => { const el = listRef.current; if (el && typeof el.scrollTo === 'function') el.scrollTo({ top: el.scrollHeight }); }, [shown.length]);
  return (
    <section className="ac-panel ac-timeline" aria-labelledby="ac-tl-h">
      <div className="ac-row">
        <h2 id="ac-tl-h">{tr('timeline.title')}</h2>
        <label>
          <span className="ac-sr">{tr('timeline.filter')}</span>
          <select aria-label={tr('timeline.filter')} value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="all">{tr('timeline.filterAll')}</option>
            {STEP_CATEGORIES.map((c) => <option key={c} value={c}>{tr(`cat.${c}`)}</option>)}
          </select>
        </label>
      </div>
      {shown.length === 0 ? <p className="ac-muted">{tr('timeline.empty')}</p> : (
        <ol className="ac-list ac-tl" ref={listRef} aria-label={tr('timeline.title')}>
          {shown.map((e) => (
            <li key={e.id} className={`ac-item ac-st-${e.status ?? 'none'}`}>
              <span className="ac-icon" aria-hidden="true">{e.category ? CATEGORY_ICON[e.category] : '·'}</span>
              <time className="ac-muted" dateTime={e.ts}>{e.ts.slice(11, 19)}</time>{' '}
              <span className="ac-muted">{e.agentId}</span>{' '}
              <strong>{e.action ?? e.kind}</strong>
              {e.category ? <span className="ac-sr"> ({tr(`cat.${e.category}`)})</span> : null}
              {e.target ? <code className="ac-target"> {e.target}</code> : null}
              {e.status ? <span className={`ac-badge ac-st-${e.status}`}> {tr(`status.${e.status}`)}</span> : null}
              {e.durationMs !== undefined ? <span className="ac-muted"> {formatMs(e.durationMs)}</span> : null}
              {e.summary ? <div className="ac-sub">{e.summary}</div> : null}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

export function formatMs(ms: number): string {
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`;
}

function PlanItem({ node, onPrune }: { node: PlanTreeNode; onPrune: (id: string) => void }) {
  const tr = useT();
  const canPrune = node.state === 'pending' || node.state === 'active';
  return (
    <li role="treeitem" aria-expanded={node.children.length ? true : undefined} aria-selected={false} className={`ac-plan ac-plan-${node.state}`}>
      <div className="ac-row">
        <span>{node.label}</span>
        <span className="ac-badge">{node.state}</span>
        {node.confidence !== undefined ? (
          <span className="ac-conf" title={tr('plan.confidence', { p: Math.round(node.confidence * 100) })}>
            <meter min={0} max={1} value={node.confidence} aria-label={tr('plan.confidence', { p: Math.round(node.confidence * 100) })} />
          </span>
        ) : null}
        {canPrune ? (
          <button type="button" className="ac-btn ac-btn-small" aria-label={tr('plan.pruneLabel', { label: node.label })} onClick={() => onPrune(node.id)}>
            {tr('plan.prune')}
          </button>
        ) : null}
      </div>
      {node.children.length ? <ul role="group">{node.children.map((c) => <PlanItem key={c.id} node={c} onPrune={onPrune} />)}</ul> : null}
    </li>
  );
}

export function IntentMap() {
  const tr = useT();
  const tree = useSel(selectPlanTree);
  const sid = useSel((s) => s.selectedSessionId);
  const live = useSel((s) => s.cursor === null);
  const { control } = useActions();
  const onPrune = (nodeId: string) => { if (sid && live) void control(sid, { type: 'prune', nodeId }); };
  return (
    <section className="ac-panel" aria-labelledby="ac-plan-h">
      <h2 id="ac-plan-h">{tr('plan.title')}</h2>
      {tree.length === 0 ? <p className="ac-muted">{tr('plan.empty')}</p> : (
        <ul role="tree" aria-labelledby="ac-plan-h" className="ac-tree">
          {tree.map((n) => <PlanItem key={n.id} node={n} onPrune={onPrune} />)}
        </ul>
      )}
    </section>
  );
}

export function ApprovalGate() {
  const tr = useT();
  const approvals = useSel(selectSessionApprovals);
  const { decide } = useActions();
  const first = approvals[0];
  const allowRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!first) return;
    allowRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === 'a') { e.preventDefault(); void decide(first.requestId, 'allow'); }
      if (k === 'd') { e.preventDefault(); void decide(first.requestId, 'deny'); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [first?.requestId]); // decide is stable in behavior; re-bind only when the request changes
  if (!first) {
    return (
      <section className="ac-panel" aria-labelledby="ac-gate-h">
        <h2 id="ac-gate-h">{tr('approval.title')}</h2>
        <p className="ac-muted">{tr('approval.none')}</p>
      </section>
    );
  }
  const st = first.event.step;
  return (
    <section className="ac-panel ac-gate" role="alertdialog" aria-labelledby="ac-gate-h" aria-describedby="ac-gate-d">
      <h2 id="ac-gate-h">{tr('approval.title')} {approvals.length > 1 ? <span className="ac-badge">{approvals.length}</span> : null}</h2>
      <dl id="ac-gate-d" className="ac-dl">
        <dt>{tr('approval.agent')}</dt><dd>{first.event.agent.id}</dd>
        <dt>{tr('approval.action')}</dt><dd><span aria-hidden="true">{categoryIcon(st?.category)} </span>{st?.action ?? first.event.kind}</dd>
        {st?.target ? <><dt>{tr('approval.target')}</dt><dd><code>{st.target}</code></dd></> : null}
        {first.event.approval?.reason || first.policyId ? (
          <><dt>{tr('approval.reason')}</dt><dd>{first.event.approval?.reason ?? ''}{first.policyId ? <span className="ac-muted"> [{first.policyId}]</span> : null}</dd></>
        ) : null}
      </dl>
      <div className="ac-row">
        <button ref={allowRef} type="button" className="ac-btn ac-allow" aria-keyshortcuts="A" onClick={() => void decide(first.requestId, 'allow')}>{tr('approval.allow')}</button>
        <button type="button" className="ac-btn ac-deny" aria-keyshortcuts="D" onClick={() => void decide(first.requestId, 'deny')}>{tr('approval.deny')}</button>
      </div>
      <p className="ac-muted">{tr('approval.shortcuts')}</p>
    </section>
  );
}

export function Controls() {
  const tr = useT();
  const session = useSel(selectSelectedSession);
  const { control } = useActions();
  if (!session) return null;
  const paused = !!session.paused;
  return (
    <div className="ac-row" role="toolbar" aria-label="controls">
      <button type="button" className="ac-btn" aria-pressed={paused} disabled={!!session.endedAt}
        onClick={() => void control(session.id, { type: paused ? 'resume' : 'pause' })}>
        {paused ? tr('control.resume') : tr('control.pause')}
      </button>
    </div>
  );
}

export function ReplaySlider() {
  const tr = useT();
  const r = useSel(selectReplay);
  const { store } = useCtx();
  if (r.max === 0 && !r.ts) return null;
  return (
    <section className="ac-panel ac-replay" aria-labelledby="ac-replay-h">
      <div className="ac-row">
        <h2 id="ac-replay-h">{tr('replay.title')}</h2>
        <span className={r.live ? 'ac-badge ac-live' : 'ac-badge'}>{r.live ? tr('replay.live') : tr('replay.position', { i: r.index + 1, n: r.max + 1 })}</span>
        {!r.live ? <button type="button" className="ac-btn ac-btn-small" onClick={() => store.getState().setCursor(null)}>{tr('replay.goLive')}</button> : null}
      </div>
      <input type="range" min={0} max={r.max} value={r.index} aria-labelledby="ac-replay-h"
        aria-valuetext={r.live ? tr('replay.live') : tr('replay.position', { i: r.index + 1, n: r.max + 1 })}
        onChange={(e) => { const v = Number(e.target.value); store.getState().setCursor(v >= r.max ? null : v); }} />
    </section>
  );
}
