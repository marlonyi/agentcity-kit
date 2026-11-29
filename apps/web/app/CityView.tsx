'use client';

import { useEffect, useState } from 'react';
import { City, registerCityTheme, type CityThemeInput } from '@agentcity/city-3d';
import {
  mainAgentId, selectAgents, selectAllCityAgents, selectCityOverview, selectSelectedSession, selectSessionApprovals, toCityAgents,
} from '@agentcity/ui-core';
import { useAgentCity } from '@agentcity/ui-core/react';

/**
 * Renders the 3D city from ui-core state only (respects the replay cursor). Focus mode: the selected session, camera
 * on the main (or picked) agent. City mode: every session at once.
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
  const theme = useAgentCity((s) => s.cityTheme);
  const custom = useAgentCity((s) => s.customThemes);
  // Installed theme packs: registered only if the 3D validator accepts them (otherwise the city keeps its default).
  const [, setRegistered] = useState(0);
  useEffect(() => {
    for (const t of custom) {
      try { registerCityTheme(t as unknown as CityThemeInput); } catch (e) { console.warn(`[agentcity] theme pack ${t.id} skipped: ${(e as Error).message}`); }
    }
    setRegistered((n) => n + 1); // re-render so a selected pack theme is resolved now that it exists
  }, [custom]);
  const quality = useAgentCity((s) => s.cityQuality);
  const timeOfDay = useAgentCity((s) => s.timeOfDay);
  const city = mode === 'city';
  const cityAgents = city ? all : toCityAgents(agents, session);
  const pending = city ? overview.reduce((n, c) => n + c.approvals.length, 0) : approvals.length;
  const focusAgentId = city ? picked : (picked && agents.some((a) => a.id === picked) ? picked : mainAgentId(agents));
  return (
    <div className="ac-city3d" style={{ height, minHeight: 380, borderRadius: 14, overflow: 'hidden', border: '1px solid #25335c' }}>
      <City agents={cityAgents} pendingApprovals={pending} lang={lang} selectedAgentId={picked} onSelectAgent={setFocus}
        focusAgentId={focusAgentId} timeOfDay={timeOfDay} theme={theme} quality={quality} />
    </div>
  );
}
