'use client';

import { useState } from 'react';
import { City, type CityAgent } from '@agentcity/city-3d';
import { selectAgents, selectSelectedSession, selectSessionApprovals, type AgentView } from '@agentcity/ui-core';
import { useAgentCity } from '@agentcity/ui-core/react';

function toCityAgent(a: AgentView, sessionId: string, tool: string): CityAgent {
  const act = a.activity;
  const status: CityAgent['status'] =
    act.kind === 'step' ? 'working' : act.kind === 'waiting' ? 'waiting' : act.kind === 'blocked' ? 'blocked' : 'idle';
  return {
    id: a.id, role: a.role, parentId: a.parentId, tool, sessionId, status,
    category: act.kind === 'step' ? act.category : undefined,
    target: act.kind === 'step' || act.kind === 'waiting' ? act.target : undefined,
  };
}

const cache = new WeakMap<AgentView[], CityAgent[]>();

/** Renders the 3D city from ui-core state (respects the replay cursor). */
export function CityView() {
  const agents = useAgentCity(selectAgents);
  const session = useAgentCity(selectSelectedSession);
  const approvals = useAgentCity(selectSessionApprovals);
  const lang = useAgentCity((s) => s.lang);
  const [selected, setSelected] = useState<string | undefined>();
  let cityAgents = cache.get(agents);
  if (!cityAgents) {
    cityAgents = agents.map((a) => toCityAgent(a, session?.id ?? '', session?.tool ?? 'unknown'));
    cache.set(agents, cityAgents);
  }
  return (
    <div style={{ height: '60vh', minHeight: 360, borderRadius: 8, overflow: 'hidden', border: '1px solid #30363d' }}>
      <City agents={cityAgents} pendingApprovals={approvals.length} lang={lang} selectedAgentId={selected} onSelectAgent={setSelected} />
    </div>
  );
}
