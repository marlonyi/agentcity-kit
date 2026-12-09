import { motion } from 'motion/react';
import { CATEGORY_TEXT_COLORS, mainAgentId, selectAgents, selectCityOverview, selectSelectedSession, type ViewMode, sessionLabel, agentDisplayId } from '@agent-city/ui-core';
import { useCtx, useSel, useT } from '../context.js';
import { Avatar, moodOf } from './avatar.js';
import { CategoryIcon, Icon, ModelBadge, ToolIcon } from './icons.js';
import { AgentList, ApprovalGate, agentLabel } from './parts.js';
import { AgentInspector } from './AgentInspector.js';
import { CityMap2D, doingLabel } from './map2d.js';

/** Focus (one session, main agent large) vs City (every agent and session). */
export function ModeSwitch() {
  const tr = useT();
  const mode = useSel((s) => s.viewMode);
  const { store } = useCtx();
  const opt = (m: ViewMode, icon: 'focus' | 'city') => (
    <button type="button" role="radio" aria-checked={mode === m} className="ac-seg-btn" title={tr(`mode.${m}Help`)}
      onClick={() => store.getState().setViewMode(m)}>
      <Icon name={icon} size={15} /> {tr(`mode.${m}`)}
    </button>
  );
  return (
    <div role="radiogroup" aria-label={tr('mode.label')} className="ac-seg ac-seg-lg">
      {opt('focus', 'focus')}{opt('city', 'city')}
    </div>
  );
}

/** Focus mode hero: the main (or picked) agent large, with its crew. */
export function FocusStage() {
  const tr = useT();
  const { store } = useCtx();
  const agents = useSel(selectAgents);
  const session = useSel(selectSelectedSession);
  const picked = useSel((s) => s.focusAgentId);
  if (!session) return <section className="ac-panel ac-hero"><p className="ac-muted ac-empty">{tr('focus.noSession')}</p></section>;
  const mainId = picked && agents.some((a) => a.id === picked) ? picked : mainAgentId(agents);
  const main = agents.find((a) => a.id === mainId);
  const crew = agents.filter((a) => a.id !== mainId);
  const cat = main?.activity.kind === 'step' ? main.activity.category : undefined;
  return (
    <motion.section
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: 'easeOut' }}
      className="ac-panel ac-hero"
      aria-labelledby="ac-hero-h"
      style={cat ? { ['--c' as string]: CATEGORY_TEXT_COLORS[cat] } : undefined}
    >
      <div className="ac-hero-stage">
        <div className={`ac-hero-avatar${main?.activity.kind === 'step' ? ' ac-hero-busy' : ''}`}>
          {main ? <Avatar size={112} role={main.role} tool={session.tool} mood={moodOf(main.activity, main.lastStatus)} category={cat} /> : null}
        </div>
        <div className="ac-hero-body">
          <p className="ac-eyebrow"><ToolIcon tool={session.tool} size={13} /> {session.tool} · {sessionLabel(session)} · {tr('focus.main')}</p>
          <h2 id="ac-hero-h" className="ac-display">{main?.id ?? '—'}{main?.role ? <span className="ac-hero-role"> {main.role}</span> : null}</h2>
          {main ? (
            <>
              <p className="ac-hero-doing">
                {cat ? <span className="ac-chip" style={{ ['--c' as string]: CATEGORY_TEXT_COLORS[cat] }}><CategoryIcon category={cat} size={14} /> {tr(`cat.${cat}`)}</span>
                  : <span className="ac-chip">{agentLabel(main, tr)}</span>}
                <span>{doingLabel(main, tr)}</span>
              </p>
              <ul className="ac-hero-stats">
                <li><strong>{main.stepCount}</strong> <span className="ac-muted">{tr('card.steps')}</span></li>
                <li><strong className={main.errorCount ? 'ac-err' : undefined}>{main.errorCount}</strong> <span className="ac-muted">{tr('card.errors')}</span></li>
                {main.model ? <li><ModelBadge model={main.model} /></li> : null}
              </ul>
            </>
          ) : null}
        </div>
      </div>
      {crew.length ? (
        <div className="ac-crew">
          <p className="ac-eyebrow">{tr('focus.crew')}</p>
          <ul className="ac-crew-list">
            {crew.map((a) => (
              <li key={a.id}>
                <button type="button" className="ac-crew-btn" onClick={() => store.getState().setFocusAgent(a.id)} aria-label={tr('focus.follow', { id: agentDisplayId(a.id) })}>
                  <Avatar size={36} role={a.role} tool={session.tool} mood={moodOf(a.activity, a.lastStatus)} category={a.activity.kind === 'step' ? a.activity.category : undefined} />
                  <span><strong>{agentDisplayId(a.id)}</strong><span className="ac-muted ac-small">{agentLabel(a, tr)}</span></span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </motion.section>
  );
}

/** City mode: every session and its agents at a glance. */
export function CityOverview() {
  const tr = useT();
  const { store } = useCtx();
  const overview = useSel(selectCityOverview);
  const total = overview.reduce((n, c) => n + c.agents.length, 0);
  return (
    <motion.section
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: 'easeOut' }}
      className="ac-panel ac-overview"
      aria-labelledby="ac-ov-h"
    >
      <div className="ac-row ac-panel-head">
        <h2 id="ac-ov-h"><Icon name="city" /> {tr('mode.city')}</h2>
        <span className="ac-pill">{tr('city.summary', { s: overview.length, a: total })}</span>
      </div>
      {overview.length === 0 ? <p className="ac-muted ac-empty">{tr('sessions.empty')}</p> : (
        <ul className="ac-ov-grid">
          {overview.map(({ session, agents, approvals }) => (
            <li key={session.id} className={approvals.length ? 'ac-ov-card ac-ov-wait' : 'ac-ov-card'} data-testid={`ov-${session.id}`}>
              <div className="ac-row">
                <ToolIcon tool={session.tool} />
                <strong>{sessionLabel(session)}</strong>
                <span className="ac-grow" />
                {approvals.length ? <span className="ac-badge ac-st-blocked">{tr('city.waiting', { n: approvals.length })}</span> : null}
                {session.endedAt ? <span className="ac-badge">{tr('sessions.ended')}</span> : null}
              </div>
              <ul className="ac-ov-agents">
                {agents.map((a) => (
                  <li key={a.id} title={`${agentDisplayId(a.id)}: ${doingLabel(a, tr)}`}>
                    <Avatar size={30} role={a.role} tool={session.tool} mood={moodOf(a.activity, a.lastStatus)} category={a.activity.kind === 'step' ? a.activity.category : undefined} />
                    <span className="ac-small">{agentDisplayId(a.id)}</span>
                  </li>
                ))}
              </ul>
              <button type="button" className="ac-btn ac-btn-small" onClick={() => { store.getState().selectSession(session.id); store.getState().setViewMode('focus'); }}>
                <Icon name="focus" size={13} /> {tr('city.open')}
              </button>
            </li>
          ))}
        </ul>
      )}
    </motion.section>
  );
}

/** "2D map" tab: full-bleed React Flow topology with the gate and crew inspector docked on the right. */
export function MapView() {
  return (
    <main className="ac-split ac-split-map">
      <div className="ac-pane ac-pane-stage">
        <div className="ac-stage-bar"><ModeSwitch /></div>
        <CityMap2D />
      </div>
      <aside className="ac-pane ac-pane-inspector">
        <ApprovalGate />
        <AgentInspector />
        <AgentList />
      </aside>
    </main>
  );
}
