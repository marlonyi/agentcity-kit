import { useMemo } from 'react';
import {
  CATEGORY_TEXT_COLORS,
  agentDisplayId,
  agentUsage,
  classifyModel,
  costAt,
  formatTokens,
  formatUsd,
  mainAgentId,
  narrate,
  selectAgents,
  selectSelectedSession,
  selectTimeline,
} from '@agent-city/ui-core';
import { useSel, useT } from '../context.js';
import { CategoryIcon, Icon, ModelBadge, ToolIcon } from './icons.js';
import { Controls } from './parts.js';
import { StatusBadge, formatMs } from './timeline.js';
import { doingLabel } from './map2d.js';

/**
 * Synchronized live agent inspector docked alongside the 2D Topology Map and Pueblo Field Monitor.
 * Clicking any agent in the 2D graph or in the Town immediately focuses it here with its
 * model, real tokens/cost, controls, and its last 5 filtered actions.
 */
export function AgentInspector() {
  const tr = useT();
  const lang = useSel((s) => s.lang);
  const session = useSel(selectSelectedSession);
  const agents = useSel(selectAgents);
  const timeline = useSel(selectTimeline);
  const picked = useSel((s) => s.focusAgentId);

  const targetId = picked && agents.some((a) => a.id === picked) ? picked : mainAgentId(agents);
  const agent = agents.find((a) => a.id === targetId);
  const usage = agent ? agentUsage(session?.usage, agent.id) : undefined;

  const recentSteps = useMemo(() => {
    if (!agent) return [];
    return timeline.filter((e) => e.agentId === agent.id).slice(-5).reverse();
  }, [timeline, agent]);

  if (!agent) {
    return (
      <section className="ac-panel ac-inspector-card" aria-label={lang === 'es' ? 'Inspector de agente' : 'Agent inspector'}>
        <div className="ac-row ac-panel-head">
          <h2><Icon name="focus" size={14} /> {lang === 'es' ? 'Inspector en vivo' : 'Live inspector'}</h2>
        </div>
        <p className="ac-muted ac-small">{tr('agents.empty')}</p>
      </section>
    );
  }

  const modelId = usage?.model ?? agent.model;
  const profile = modelId ? classifyModel(modelId, usage?.tier) : undefined;
  const estCost = usage && profile ? costAt(usage, profile.price) : undefined;
  const ledClass =
    agent.activity.kind === 'step'
      ? 'ac-rf-led ac-rf-led-ok'
      : agent.activity.kind === 'waiting'
        ? 'ac-rf-led ac-rf-led-warn'
        : agent.activity.kind === 'blocked'
          ? 'ac-rf-led ac-rf-led-err'
          : 'ac-rf-led';

  return (
    <section className="ac-panel ac-inspector-card" aria-label={lang === 'es' ? 'Inspector de agente' : 'Agent inspector'}>
      <div className="ac-row ac-panel-head">
        <h2><Icon name="focus" size={14} /> {lang === 'es' ? 'Inspector en vivo' : 'Live inspector'}</h2>
        <Controls />
      </div>

      <div className="ac-insp-head">
        <span className={ledClass} />
        <ToolIcon tool={session?.tool} size={15} />
        <strong className="ac-insp-name">{agentDisplayId(agent.id)}</strong>
        {agent.role ? <span className="ac-tag">{agent.role}</span> : null}
      </div>

      <div className="ac-row" style={{ marginTop: 8 }}>
        {modelId ? (
          <ModelBadge model={modelId} tier={usage?.tier} tokens={usage ? formatTokens(usage.tokens) : undefined} />
        ) : null}
        {estCost !== undefined && estCost > 0 ? <span className="ac-pill">{formatUsd(estCost)}</span> : null}
        <span className="ac-pill">{agent.stepCount} {tr('card.steps')}</span>
        {agent.errorCount > 0 ? <span className="ac-badge ac-st-error">{agent.errorCount} err</span> : null}
      </div>

      <p className="ac-insp-doing">{doingLabel(agent, tr)}</p>

      <h3 className="ac-eyebrow" style={{ marginTop: 12 }}>
        {lang === 'es' ? 'Últimas acciones del agente' : 'Recent agent actions'}
      </h3>
      {recentSteps.length === 0 ? (
        <p className="ac-muted ac-small">{tr('timeline.empty')}</p>
      ) : (
        <ul className="ac-insp-feed">
          {recentSteps.map((e) => {
            const n = narrate(e, lang);
            return (
              <li
                key={e.id}
                className="ac-insp-item"
                style={e.category ? { ['--c' as string]: CATEGORY_TEXT_COLORS[e.category] } : undefined}
              >
                <span className="ac-insp-ico">
                  {e.category ? <CategoryIcon category={e.category} size={13} /> : <Icon name="live" size={13} />}
                </span>
                <span className="ac-insp-txt">
                  <strong>{e.action ?? n.verb}</strong>
                  {n.object ? <code className="ac-insp-obj">{n.object}</code> : null}
                </span>
                {e.status ? <StatusBadge status={e.status} /> : null}
                {e.durationMs !== undefined ? <span className="ac-mono ac-small ac-muted">{formatMs(e.durationMs)}</span> : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** Compact real-time activity ticker docked beneath the Pueblo Field Monitor. */
export function LiveActivityStrip({ limit = 5 }: { limit?: number }) {
  const tr = useT();
  const lang = useSel((s) => s.lang);
  const timeline = useSel(selectTimeline);
  const recent = useMemo(() => timeline.slice(-limit).reverse(), [timeline, limit]);

  return (
    <section className="ac-ticker" aria-label={lang === 'es' ? 'Actividad en tiempo real' : 'Live activity stream'}>
      <div className="ac-ticker-head">
        <span className="ac-rf-led ac-rf-led-ok" />
        <span className="ac-eyebrow" style={{ margin: 0 }}>
          {lang === 'es' ? 'FLUJO EN TIEMPO REAL' : 'LIVE ACTIVITY STREAM'}
        </span>
        <span className="ac-grow" />
        <span className="ac-mono ac-small ac-muted">{timeline.length} {lang === 'es' ? 'eventos' : 'events'}</span>
      </div>
      {recent.length === 0 ? (
        <p className="ac-muted ac-small" style={{ padding: '8px 0 2px' }}>{tr('timeline.empty')}</p>
      ) : (
        <ul className="ac-ticker-list">
          {recent.map((e) => {
            const n = narrate(e, lang);
            return (
              <li
                key={e.id}
                className="ac-ticker-row"
                style={e.category ? { ['--c' as string]: CATEGORY_TEXT_COLORS[e.category] } : undefined}
              >
                <span className="ac-insp-ico">
                  {e.category ? <CategoryIcon category={e.category} size={13} /> : <Icon name="live" size={13} />}
                </span>
                <strong className="ac-ticker-agent">{n.agent}</strong>
                <span className="ac-ticker-verb">{n.verb}</span>
                {n.object ? <code className="ac-ticker-obj">{n.object}</code> : null}
                <span className="ac-grow" />
                {e.status ? <StatusBadge status={e.status} /> : null}
                <time className="ac-mono ac-small ac-muted" dateTime={e.ts}>{e.ts.slice(11, 19)}</time>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
