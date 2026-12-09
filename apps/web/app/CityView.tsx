'use client';

import { useState } from 'react';
import { RetroWorld } from '@agent-city/world-retro';
import {
  agentUsage,
  classifyModel,
  formatTokens,
  mainAgentId,
  selectAgents,
  selectCityOverview,
  selectSelectedSession,
  selectSessionApprovals,
  toCityAgents,
} from '@agent-city/ui-core';
import { useAgentCity } from '@agent-city/ui-core/react';
import { LiveActivityStrip, useUiTheme, type MonitorFilter } from '@agent-city/ui-2d';

const FILTERS: { id: MonitorFilter; es: string; en: string }[] = [
  { id: 'amber', es: 'Ámbar', en: 'Amber' },
  { id: 'graphite', es: 'Grafito', en: 'Graphite' },
  { id: 'ceramic', es: 'Cerámica', en: 'Ceramic' },
  { id: 'classic', es: 'Clásico', en: 'Classic' },
];

/**
 * Hardware Field Monitor wrapping the retro town canvas with:
 * - "Live only" filter in City mode (hides old ended sessions when live ones exist)
 * - Optical phosphor filters & CRT scanlines synced with Settings > Appearance
 * - Live HUD showing focused agent's model, tokens, and current action
 * - Docked LiveActivityStrip ticker beneath the monitor
 */
export function CityView({ height = '62vh', showChrome = true }: { height?: string; showChrome?: boolean }) {
  const mode = useAgentCity((s) => s.viewMode);
  const agents = useAgentCity(selectAgents);
  const session = useAgentCity(selectSelectedSession);
  const approvals = useAgentCity(selectSessionApprovals);
  const overview = useAgentCity(selectCityOverview);
  const lang = useAgentCity((s) => s.lang);
  const picked = useAgentCity((s) => s.focusAgentId);
  const setFocus = useAgentCity((s) => s.setFocusAgent);
  const timeOfDay = useAgentCity((s) => s.timeOfDay);

  const { monitorFilter, setMonitorFilter, crtScanlines, setCrtScanlines } = useUiTheme();
  const [liveOnly, setLiveOnly] = useState(true);

  const city = mode === 'city';
  const liveOverview = overview.filter((c) => !c.session.endedAt);
  const hasLive = liveOverview.length > 0;
  const shownOverview = city && liveOnly && hasLive ? liveOverview : overview;

  const worldAgents = city
    ? shownOverview.flatMap((c) => toCityAgents(c.agents, c.session))
    : toCityAgents(agents, session);
  const pending = city
    ? shownOverview.reduce((n, c) => n + c.approvals.length, 0)
    : approvals.length;

  const focusAgentId = city
    ? picked
    : (picked && agents.some((a) => a.id === picked) ? picked : mainAgentId(agents));
  const focusCityEntry = city && focusAgentId
    ? shownOverview.find((c) => c.agents.some((a) => a.id === focusAgentId))
    : undefined;
  const focusedAgent = focusCityEntry
    ? focusCityEntry.agents.find((a) => a.id === focusAgentId)
    : (agents.find((a) => a.id === focusAgentId) ?? agents[0]);
  const focusedSession = focusCityEntry ? focusCityEntry.session : session;
  const focusedUsage = focusedAgent ? agentUsage(focusedSession?.usage, focusedAgent.id) : undefined;
  const focusedModel = focusedUsage?.model ?? focusedAgent?.model;
  const focusedLabel = focusedModel ? classifyModel(focusedModel, focusedUsage?.tier).label : undefined;
  const tokens = focusedUsage?.tokens ?? focusedSession?.usage?.total ?? 0;

  return (
    <div className="ac-field-mon">
      {showChrome ? (
        <div className="ac-field-head">
          <div className="ac-row">
            <span className="ac-rf-led ac-rf-led-ok" />
            <span className="ac-field-code">FIELD-MON // CH-01</span>
            <span className="ac-pill">{worldAgents.length} {lang === 'es' ? 'agentes' : 'agents'}</span>
            {focusedLabel ? <span className="ac-pill">{focusedLabel}</span> : null}
            {tokens > 0 ? <span className="ac-pill">Σ {formatTokens(tokens)} tok</span> : null}
            {pending > 0 ? <span className="ac-pill ac-pill-signal">{pending} {lang === 'es' ? 'pend.' : 'pending'}</span> : null}
          </div>
          <div className="ac-row">
            {city && overview.length > 1 ? (
              <div className="ac-seg" role="radiogroup" aria-label={lang === 'es' ? 'Filtro de sesiones' : 'Session filter'}>
                <button
                  type="button"
                  role="radio"
                  aria-checked={liveOnly && hasLive}
                  disabled={!hasLive}
                  className="ac-seg-btn"
                  onClick={() => setLiveOnly(true)}
                >
                  {lang === 'es' ? 'Solo en vivo' : 'Live only'}
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={!liveOnly || !hasLive}
                  className="ac-seg-btn"
                  onClick={() => setLiveOnly(false)}
                >
                  {lang === 'es' ? `Todas (${overview.length})` : `All (${overview.length})`}
                </button>
              </div>
            ) : null}
            <div className="ac-seg" role="radiogroup" aria-label={lang === 'es' ? 'Filtro de pantalla' : 'Display filter'}>
              {FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  role="radio"
                  aria-checked={monitorFilter === f.id}
                  className="ac-seg-btn"
                  onClick={() => setMonitorFilter(f.id)}
                >
                  {lang === 'es' ? f.es : f.en}
                </button>
              ))}
            </div>
            <button
              type="button"
              className={crtScanlines ? 'ac-btn ac-btn-small ac-sel' : 'ac-btn ac-btn-small'}
              aria-pressed={crtScanlines}
              onClick={() => setCrtScanlines(!crtScanlines)}
            >
              CRT
            </button>
          </div>
        </div>
      ) : null}

      <div
        className={`ac-world ac-mon-screen ac-mon-${monitorFilter}${crtScanlines ? ' ac-mon-crt' : ''}`}
        style={{ height, minHeight: 380 }}
      >
        <div className="ac-mon-canvas">
          <RetroWorld
            agents={worldAgents}
            pendingApprovals={pending}
            lang={lang}
            selectedAgentId={picked}
            onSelectAgent={setFocus}
            focusAgentId={focusAgentId}
            timeOfDay={timeOfDay}
          />
        </div>
        <div className="ac-mon-hud-tl" aria-hidden="true">
          <span>
            {city
              ? (liveOnly && hasLive ? (lang === 'es' ? 'CIUDAD EN VIVO' : 'CITY LIVE') : (lang === 'es' ? 'CIUDAD TODAS' : 'CITY ALL'))
              : (lang === 'es' ? 'CÁM. ENFOQUE' : 'FOCUS CAM')}
          </span>
          <span>·</span>
          <span>{timeOfDay.toUpperCase()}</span>
        </div>
        <div className="ac-mon-hud-tr" aria-hidden="true">
          <span className={pending > 0 ? 'ac-mon-lamp-hot' : 'ac-mon-lamp-ok'} />
          <span>{pending > 0 ? (lang === 'es' ? 'APROBACIÓN' : 'APPROVAL REQ') : (lang === 'es' ? 'EN VIVO' : 'LIVE FEED')}</span>
        </div>
        {focusedAgent ? (
          <div className="ac-mon-hud-bl" aria-hidden="true">
            <span>{focusedAgent.id}</span>
            {focusedLabel ? <><span>·</span><span>{focusedLabel}</span></> : null}
            {tokens > 0 ? <><span>·</span><span>{formatTokens(tokens)} tok</span></> : null}
          </div>
        ) : null}
      </div>

      {showChrome ? <LiveActivityStrip limit={4} /> : null}
    </div>
  );
}
