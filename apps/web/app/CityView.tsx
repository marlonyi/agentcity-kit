'use client';

import { RetroWorld } from '@agent-city/world-retro';
import {
  mainAgentId, selectAgents, selectAllCityAgents, selectCityOverview, selectSelectedSession, selectSessionApprovals, toCityAgents,
} from '@agent-city/ui-core';
import { useAgentCity } from '@agent-city/ui-core/react';

/**
 * Renders the retro town from ui-core state only (respects the replay cursor). Focus mode: the selected session,
 * dialogue of the main (or picked) agent. City mode: every session at once.
 */
export function CityView({ height = '62vh' }: { height?: string }) {
  const mode = useAgentCity((s) => s.viewMode);
  const agents = useAgentCity(selectAgents);
  const session = useAgentCity(selectSelectedSession);
  const approvals = useAgentCity(selectSessionApprovals);
  const all = useAgentCity(selectAllCityAgents);
  const overview = useAgentCity(selectCityOverview);
  const lang = useAgentCity((s) => s.lang);
  const picked = useAgentCity((s) => s.focusAgentId);
  const setFocus = useAgentCity((s) => s.setFocusAgent);
  const timeOfDay = useAgentCity((s) => s.timeOfDay);
  const city = mode === 'city';
  const worldAgents = city ? all : toCityAgents(agents, session);
  const pending = city ? overview.reduce((n, c) => n + c.approvals.length, 0) : approvals.length;
  const focusAgentId = city ? picked : (picked && agents.some((a) => a.id === picked) ? picked : mainAgentId(agents));
  return (
    <div className="ac-world" style={{ height, minHeight: 420, borderRadius: 14, overflow: 'hidden', border: '1px solid #25335c' }}>
      <RetroWorld agents={worldAgents} pendingApprovals={pending} lang={lang} selectedAgentId={picked} onSelectAgent={setFocus}
        focusAgentId={focusAgentId} timeOfDay={timeOfDay} />
    </div>
  );
}
