import { useEffect, useRef } from 'react';
import type { StepCategory } from '@agent-city/spec';
import {
  CATEGORY_TEXT_COLORS, LANGS, safeCategory, selectAgents, selectAllSelectedEvents, selectPlanTree, selectReplay, selectSelectedSession,
  selectSessionApprovals, sessionsOf, type AgentView, type PlanTreeNode,
  checkpointLabel, sessionLabel, agentDisplayId,
  agentUsage, formatTokens, tierSummary, TIER_LABEL,
} from '@agent-city/ui-core';
import { useActions, useCtx, useSel, useT } from '../context.js';
import { Avatar, moodOf } from './avatar.js';
import { CategoryIcon, Icon, Logo, ToolIcon } from './icons.js';
import { useCheckpoints } from './timetravel.js';

export { Timeline, formatMs } from './timeline.js';

/** Text glyphs per category (kept for the TUI, which cannot draw SVG). */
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
      <Logo />
      <div className="ac-brand">
        <h1 className="ac-title">AgentCity</h1>
        <p className="ac-tagline">{tr('app.tagline')}</p>
      </div>
      <span className="ac-grow" />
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
      <div className="ac-row ac-panel-head"><h2 id="ac-sessions-h">{tr('sessions.title')}</h2><span className="ac-pill">{sessions.length}</span></div>
      {following
        ? <p className="ac-following"><Icon name="live" size={14} /> {tr('sessions.following')}</p>
        : <button type="button" className="ac-btn ac-btn-block" onClick={() => store.getState().followLiveSessions()}><Icon name="live" size={14} /> {tr('sessions.followLive')}</button>}
      {sessions.length === 0 ? <p className="ac-muted ac-empty">{tr('sessions.empty')}</p> : (
        <ul className="ac-list" role="listbox" aria-labelledby="ac-sessions-h">
          {sessions.map((s) => (
            <li key={s.id} role="option" aria-selected={s.id === selected} tabIndex={0}
              className={s.id === selected ? 'ac-item ac-session ac-sel' : 'ac-item ac-session'}
              onClick={() => store.getState().selectSession(s.id)}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); store.getState().selectSession(s.id); } }}>
              <span className="ac-tool-dot"><ToolIcon tool={s.tool} size={16} /></span>
              <span className="ac-session-body">
                <strong>{sessionLabel(s)}</strong>
                <span className="ac-muted ac-small">{s.tool} · {tr('sessions.events', { n: s.eventCount })}</span>
              </span>
              {s.paused ? <span className="ac-badge ac-st-blocked">{tr('sessions.paused')}</span> : null}
              {s.endedAt ? <span className="ac-badge">{tr('sessions.ended')}</span> : !s.paused ? <span className="ac-live-dot" aria-hidden="true" /> : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function agentLabel(a: AgentView, tr: ReturnType<typeof useT>): string {
  switch (a.activity.kind) {
    case 'step': return tr('agent.step', { category: tr(`cat.${a.activity.category}`) });
    default: return tr(`agent.${a.activity.kind}`);
  }
}

export function AgentList() {
  const tr = useT();
  const agents = useSel(selectAgents);
  const session = useSel(selectSelectedSession);
  const focus = useSel((s) => s.focusAgentId);
  const { store } = useCtx();
  return (
    <section className="ac-panel" aria-labelledby="ac-agents-h">
      <div className="ac-row ac-panel-head"><h2 id="ac-agents-h">{tr('agents.title')}</h2><span className="ac-pill">{agents.length}</span></div>
      {session?.usage ? <p className="ac-muted" data-testid="usage-total">Σ {formatTokens(session.usage.total)} tokens · {tierSummary(session.usage)}
        {session.usage.budget ? ` · ${tr('budget.line', { pct: Math.round(((session.usage.budgetUsed ?? session.usage.total) / session.usage.budget) * 100), budget: formatTokens(session.usage.budget) })}` : ''}</p> : null}
      {agents.length === 0 ? <p className="ac-muted ac-empty">{tr('agents.empty')}</p> : (
        <ul className="ac-list">
          {agents.map((a) => {
            const cat = a.activity.kind === 'step' ? a.activity.category : undefined;
            return (
              <li key={a.id} className={`ac-item ac-agent ac-agent-${a.activity.kind}${focus === a.id ? ' ac-sel' : ''}`} data-testid={`agent-${a.id}`}
                style={cat ? { ['--c' as string]: CATEGORY_TEXT_COLORS[cat] } : undefined}>
                <button type="button" className="ac-agent-btn" aria-pressed={focus === a.id} onClick={() => store.getState().setFocusAgent(focus === a.id ? undefined : a.id)}>
                  <Avatar size={34} role={a.role} tool={session?.tool} mood={moodOf(a.activity, a.lastStatus)} category={cat} />
                  <span className="ac-agent-body">
                    <span><strong>{agentDisplayId(a.id)}</strong>{a.role ? <span className="ac-muted"> · {a.role}</span> : null}
                      {(() => { const u = agentUsage(session?.usage, a.id); return u ? <span className="ac-pill" title={u.model}>{TIER_LABEL[u.tier]} · {formatTokens(u.tokens)}</span> : null; })()}</span>
                    <span className="ac-agent-doing">
                      {cat ? <CategoryIcon category={cat} size={13} /> : null} {agentLabel(a, tr)}
                      {a.activity.kind === 'step' ? <span className="ac-muted"> · {a.activity.action}{a.activity.target ? ` ${a.activity.target}` : ''}</span> : null}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function PlanItem({ node, onPrune, live }: { node: PlanTreeNode; onPrune: (id: string) => void; live: boolean }) {
  const tr = useT();
  const canPrune = live && (node.state === 'pending' || node.state === 'active');
  const p = node.confidence !== undefined ? Math.round(node.confidence * 100) : undefined;
  return (
    <li role="treeitem" aria-expanded={node.children.length ? true : undefined} aria-selected={false} className={`ac-plan ac-plan-${node.state}`}>
      <div className="ac-plan-row">
        <span className="ac-plan-dot" aria-hidden="true" />
        <span className="ac-plan-label">{node.label}</span>
        <span className="ac-badge">{node.state}</span>
        {p !== undefined ? (
          <span className={`ac-conf ${p < 50 ? 'ac-conf-low' : ''}`} title={tr('plan.confidence', { p })}>
            <meter min={0} max={1} value={node.confidence} aria-label={tr('plan.confidence', { p })} />
            <span className="ac-mono ac-small">{p}%</span>
          </span>
        ) : null}
        {canPrune ? (
          <button type="button" className="ac-btn ac-btn-small" aria-label={tr('plan.pruneLabel', { label: node.label })} onClick={() => onPrune(node.id)}>
            {tr('plan.prune')}
          </button>
        ) : null}
      </div>
      {node.children.length ? <ul role="group">{node.children.map((c) => <PlanItem key={c.id} node={c} onPrune={onPrune} live={live} />)}</ul> : null}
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
    <section className="ac-panel ac-intent" aria-labelledby="ac-plan-h">
      <div className="ac-row ac-panel-head"><h2 id="ac-plan-h"><CategoryIcon category="plan" /> {tr('plan.title')}</h2></div>
      {tree.length === 0 ? <p className="ac-muted ac-empty">{tr('plan.empty')}</p> : (
        <ul role="tree" aria-labelledby="ac-plan-h" className="ac-tree">
          {tree.map((n) => <PlanItem key={n.id} node={n} onPrune={onPrune} live={live} />)}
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
      <section className="ac-panel ac-gate-idle" aria-labelledby="ac-gate-h">
        <div className="ac-row ac-panel-head"><h2 id="ac-gate-h"><Icon name="lock" /> {tr('approval.title')}</h2></div>
        <p className="ac-muted"><Icon name="check" size={14} /> {tr('approval.none')}</p>
      </section>
    );
  }
  const st = first.event.step;
  return (
    <section className="ac-panel ac-gate" role="alertdialog" aria-labelledby="ac-gate-h" aria-describedby="ac-gate-d">
      <p className="ac-gate-eyebrow"><Icon name="alert" size={14} /> {tr('gate.waiting')}</p>
      <h2 id="ac-gate-h">{tr('approval.title')} {approvals.length > 1 ? <span className="ac-pill">{approvals.length}</span> : null}</h2>
      <dl id="ac-gate-d" className="ac-dl">
        <dt>{tr('approval.agent')}</dt><dd>{first.event.agent.id}</dd>
        <dt>{tr('approval.action')}</dt><dd><CategoryIcon category={st?.category} size={14} /> {st?.action ?? first.event.kind}</dd>
        {st?.target ? <><dt>{tr('approval.target')}</dt><dd><code className="ac-gate-target">{st.target}</code></dd></> : null}
        {first.event.approval?.reason || first.policyId ? (
          <><dt>{tr('approval.reason')}</dt><dd>{first.event.approval?.reason ?? ''}{first.policyId ? <span className="ac-muted"> [{first.policyId}]</span> : null}</dd></>
        ) : null}
      </dl>
      <div className="ac-row ac-gate-actions">
        <button ref={allowRef} type="button" className="ac-btn ac-allow" aria-keyshortcuts="A" onClick={() => void decide(first.requestId, 'allow')}>
          <Icon name="check" /> {tr('approval.allow')} <kbd aria-hidden="true">A</kbd>
        </button>
        <button type="button" className="ac-btn ac-deny" aria-keyshortcuts="D" onClick={() => void decide(first.requestId, 'deny')}>
          <Icon name="x" /> {tr('approval.deny')} <kbd aria-hidden="true">D</kbd>
        </button>
      </div>
      <p className="ac-muted ac-small">{tr('approval.shortcuts')}</p>
    </section>
  );
}

export function Controls() {
  const tr = useT();
  const session = useSel(selectSelectedSession);
  const { control } = useActions();
  if (!session) return null;
  // A teammate's session (team city) can be watched but never controlled from here.
  if (session.peer) return <p className="ac-muted ac-small" role="note">{tr('control.peerReadOnly', { peer: session.peer })}</p>;
  const paused = !!session.paused;
  return (
    <div className="ac-row" role="toolbar" aria-label="controls">
      <button type="button" className={paused ? 'ac-btn ac-btn-primary' : 'ac-btn'} aria-pressed={paused} disabled={!!session.endedAt}
        onClick={() => void control(session.id, { type: paused ? 'resume' : 'pause' })}>
        <Icon name={paused ? 'play' : 'pause'} /> {paused ? tr('control.resume') : tr('control.pause')}
      </button>
    </div>
  );
}

/** Ticks under a replay range for each checkpoint (time machine marks). */
export function CheckpointTicks({ max }: { max: number }) {
  const tr = useT();
  const lang = useSel((s) => s.lang);
  const sid = useSel((s) => s.selectedSessionId);
  const events = useSel(selectAllSelectedEvents);
  const cps = useCheckpoints(sid);
  if (!cps.length || max <= 0) return null;
  return (
    <div className="ac-ticks" aria-hidden="true">
      {cps.map((c) => {
        const i = events.findIndex((e) => e.id === c.eventId);
        return i < 0 ? null : <span key={c.id} className="ac-tick" style={{ left: `${(i / max) * 100}%` }} title={`${tr('timeline.checkpoint')}: ${checkpointLabel(c, lang)}`} />;
      })}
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
      <div className="ac-row ac-panel-head">
        <h2 id="ac-replay-h"><Icon name="replay" /> {tr('replay.title')}</h2>
        <span className={r.live ? 'ac-badge ac-live' : 'ac-badge'}>{r.live ? tr('replay.live') : tr('replay.position', { i: r.index + 1, n: r.max + 1 })}</span>
        {!r.live ? <button type="button" className="ac-btn ac-btn-small" onClick={() => store.getState().setCursor(null)}>{tr('replay.goLive')}</button> : null}
      </div>
      <div className="ac-range-wrap">
        <input type="range" min={0} max={r.max} value={r.index} aria-labelledby="ac-replay-h"
          aria-valuetext={r.live ? tr('replay.live') : tr('replay.position', { i: r.index + 1, n: r.max + 1 })}
          onChange={(e) => { const v = Number(e.target.value); store.getState().setCursor(v >= r.max ? null : v); }} />
        <CheckpointTicks max={r.max} />
      </div>
    </section>
  );
}
