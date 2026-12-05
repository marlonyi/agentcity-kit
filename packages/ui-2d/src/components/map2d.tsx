import { STEP_CATEGORIES } from '@agent-city/spec';
import {
  CATEGORY_COLORS, MAP_SIZE, MAP_STATIONS, mapSlot, mapStationFor, selectCityOverview, selectAgents, selectSelectedSession,
  selectSessionApprovals, type AgentView, type MapStationId, sessionLabel,
} from '@agent-city/ui-core';
import { useCtx, useSel, useT } from '../context.js';
import { AvatarShape, moodOf } from './avatar.js';
import { CategoryIcon } from './icons.js';

type Placed = { key: string; agent: AgentView; tool: string; sessionLabel?: string; station: MapStationId; x: number; y: number };

const short = (s: string | undefined, max = 22) => {
  if (!s) return '';
  const last = s.replace(/\\/g, '/').split('/').filter(Boolean).pop() ?? s;
  return last.length > max ? last.slice(0, max - 1) + '…' : last;
};

function bubbleText(a: AgentView, tr: ReturnType<typeof useT>): string | undefined {
  const act = a.activity;
  if (act.kind === 'step') return `${act.action}${act.target ? ' ' + short(act.target) : ''}`;
  if (act.kind === 'waiting') return `? ${act.action ?? ''}`.trim();
  if (act.kind === 'blocked') return tr('map.blockedAt');
  return undefined;
}

export function placeLabel(station: MapStationId, tr: ReturnType<typeof useT>): string {
  return station === 'tower' ? tr('map.tower') : station === 'plaza' ? tr('map.plaza') : tr(`cat.${station}`);
}

export function doingLabel(a: AgentView, tr: ReturnType<typeof useT>): string {
  const act = a.activity;
  if (act.kind === 'step') return `${act.action}${act.target ? ` ${act.target}` : ''}`;
  if (act.kind === 'waiting') return tr('map.waitingAt', { action: act.action ?? '' });
  if (act.kind === 'blocked') return tr('map.blockedAt');
  if (act.kind === 'done') return tr('map.done');
  return tr('map.resting');
}

function useMapAgents(): { placed: Placed[]; pending: number } {
  const mode = useSel((s) => s.viewMode);
  const agents = useSel(selectAgents);
  const session = useSel(selectSelectedSession);
  const approvals = useSel(selectSessionApprovals);
  const overview = useSel(selectCityOverview);
  const groups = mode === 'city'
    ? overview.map((c) => ({ sid: c.session.id, tool: c.session.tool, label: sessionLabel(c.session), agents: c.agents }))
    : [{ sid: session?.id ?? '', tool: session?.tool ?? 'unknown', label: undefined as string | undefined, agents }];
  const counts = new Map<MapStationId, number>();
  const placed: Placed[] = [];
  for (const g of groups) {
    for (const a of g.agents) {
      const station = mapStationFor(a.activity);
      const n = counts.get(station) ?? 0;
      counts.set(station, n + 1);
      const p = mapSlot(station, n);
      placed.push({ key: `${g.sid}:${a.id}`, agent: a, tool: g.tool, sessionLabel: mode === 'city' ? g.label : undefined, station, x: p.x, y: p.y });
    }
  }
  const pending = mode === 'city' ? overview.reduce((n, c) => n + c.approvals.length, 0) : approvals.length;
  return { placed, pending };
}

/** Top-down illustrated map of the city (same stations as the 3D view), with one avatar per agent. */
export function CityMap2D({ compact = false }: { compact?: boolean }) {
  const tr = useT();
  const { store } = useCtx();
  const focus = useSel((s) => s.focusAgentId);
  const { placed, pending } = useMapAgents();
  const { width: W, height: H } = MAP_SIZE;
  const t = MAP_STATIONS.tower;
  const pick = (id: string) => store.getState().setFocusAgent(focus === id ? undefined : id);
  return (
    <section className={compact ? 'ac-panel ac-map ac-map-compact' : 'ac-panel ac-map'} aria-labelledby="ac-map-h">
      <div className="ac-row ac-panel-head">
        <h2 id="ac-map-h">{tr('map.title')}</h2>
        <span className="ac-muted ac-small">{tr('map.desc')}</span>
      </div>
      <div className="ac-map-frame">
        <svg viewBox={`0 0 ${W} ${H}`} className="ac-map-svg" role="group" aria-labelledby="ac-map-h">
          <defs>
            <pattern id="ac-grid" width="40" height="40" patternUnits="userSpaceOnUse">
              <path d="M40 0H0V40" fill="none" stroke="#1a2647" strokeWidth="1" />
            </pattern>
            <radialGradient id="ac-glow" cx="50%" cy="45%" r="60%">
              <stop offset="0" stopColor="#1b2a55" stopOpacity=".9" />
              <stop offset="1" stopColor="#0b1020" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="ac-sweep" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stopColor="#6fd3ff" stopOpacity="0" />
              <stop offset="1" stopColor="#6fd3ff" stopOpacity=".45" />
            </linearGradient>
          </defs>
          <rect width={W} height={H} fill="#0d1428" />
          <rect width={W} height={H} fill="url(#ac-grid)" />
          <rect width={W} height={H} fill="url(#ac-glow)" />
          {/* ring road and spokes */}
          <ellipse cx={t.x} cy={t.y + 20} rx="380" ry="215" fill="none" stroke="#1f2c52" strokeWidth="34" />
          <ellipse cx={t.x} cy={t.y + 20} rx="380" ry="215" fill="none" stroke="#3b4f86" strokeWidth="1.5" strokeDasharray="10 14" />
          {STEP_CATEGORIES.map((c) => (
            <line key={c} x1={t.x} y1={t.y} x2={MAP_STATIONS[c].x} y2={MAP_STATIONS[c].y} stroke="#1a2547" strokeWidth="14" strokeLinecap="round" />
          ))}
          {/* plaza */}
          <g transform={`translate(${MAP_STATIONS.plaza.x} ${MAP_STATIONS.plaza.y})`}>
            <ellipse rx="92" ry="34" fill="#16213f" stroke="#2c3c6b" />
            <ellipse rx="60" ry="20" fill="none" stroke="#2c3c6b" strokeDasharray="4 6" />
            <text x="-100" y="6" textAnchor="end" className="ac-map-label">{tr('map.plaza')}</text>
          </g>
          {/* control tower with radar sweep */}
          <g transform={`translate(${t.x} ${t.y})`}>
            <circle r="56" fill="#111b38" stroke="#2c3c6b" />
            <circle r="40" fill="none" stroke="#24345f" />
            <g className="ac-radar"><path d="M0 0 L56 0 A56 56 0 0 0 39.6 -39.6 Z" fill="url(#ac-sweep)" /></g>
            <rect x="-12" y="-30" width="24" height="44" rx="4" fill="#22305a" stroke="#5f74ad" />
            <rect x="-18" y="-40" width="36" height="14" rx="4" fill={pending ? '#f5b84a' : '#ffd27a'} className={pending ? 'ac-beacon' : undefined} />
            <text y="-66" textAnchor="middle" className="ac-map-label">{tr('map.tower')}</text>
            {pending ? (
              <g transform="translate(30 -44)">
                <circle r="13" fill="#f5b84a" />
                <text y="5" textAnchor="middle" className="ac-map-count">{pending}</text>
              </g>
            ) : null}
          </g>
          {/* stations */}
          {STEP_CATEGORIES.map((c) => {
            const p = MAP_STATIONS[c];
            const busy = placed.some((x) => x.station === c);
            return (
              <g key={c} transform={`translate(${p.x} ${p.y})`} className={busy ? 'ac-station ac-station-busy' : 'ac-station'}>
                <rect x="-76" y="-34" width="152" height="62" rx="14" fill="#141e3b" stroke={CATEGORY_COLORS[c]} strokeOpacity={busy ? 1 : 0.45} strokeWidth={busy ? 2.5 : 1.5} />
                <rect x="-68" y="-26" width="34" height="34" rx="9" fill={CATEGORY_COLORS[c]} opacity=".9" />
                <g color="#0b1020"><CategoryIcon category={c} x={-63} y={-21} size={24} /></g>
                <text x="-26" y="-3" className="ac-map-station">{tr(`cat.${c}`)}</text>
                <rect x="-26" y="6" width="92" height="4" rx="2" fill={CATEGORY_COLORS[c]} opacity={busy ? 0.9 : 0.25} />
              </g>
            );
          })}
          {/* agents */}
          {placed.map((p) => {
            const bubble = bubbleText(p.agent, tr);
            const mood = moodOf(p.agent.activity, p.agent.lastStatus);
            const cat = p.agent.activity.kind === 'step' ? p.agent.activity.category : undefined;
            const name = p.agent.id.length > 14 ? p.agent.id.slice(0, 13) + '…' : p.agent.id;
            const bw = bubble ? Math.min(220, 18 + bubble.length * 7.4) : 0;
            const label = tr('map.at', { agent: p.agent.id, place: placeLabel(p.station, tr), doing: doingLabel(p.agent, tr) });
            return (
              <g key={p.key} className={focus === p.agent.id ? 'ac-map-agent ac-map-focus' : 'ac-map-agent'} data-testid={`map-agent-${p.agent.id}`}
                style={{ transform: `translate(${p.x}px, ${p.y}px)` }} role="button" tabIndex={0} aria-label={label} aria-pressed={focus === p.agent.id}
                onClick={() => pick(p.agent.id)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(p.agent.id); } }}>
                <g transform="translate(-32 -72)"><AvatarShape role={p.agent.role} tool={p.tool} mood={mood} category={cat} /></g>
                <rect x={-name.length * 3.6 - 8} y="4" width={name.length * 7.2 + 16} height="20" rx="10" className="ac-map-name-bg" />
                <text y="18" textAnchor="middle" className="ac-map-name">{name}</text>
                {p.sessionLabel ? <text y="38" textAnchor="middle" className="ac-map-sub">{short(p.sessionLabel, 16)}</text> : null}
                {bubble ? (
                  <g transform="translate(0 -80)" className="ac-bubble">
                    <rect x={-bw / 2} y="-26" width={bw} height="26" rx="13" fill="#f2f5ff" stroke={cat ? CATEGORY_COLORS[cat] : '#f5b84a'} strokeWidth="2" />
                    <path d="M-6 -1 0 8 6 -1z" fill="#f2f5ff" />
                    <text y="-8.5" textAnchor="middle" className="ac-bubble-text">{bubble}</text>
                  </g>
                ) : null}
              </g>
            );
          })}
        </svg>
      </div>
      <h3 className="ac-eyebrow" id="ac-map-legend">{tr('map.legend')}</h3>
      {placed.length === 0 ? <p className="ac-muted">{tr('agents.empty')}</p> : (
        <ul className="ac-legend" aria-labelledby="ac-map-legend">
          {placed.map((p) => (
            <li key={p.key}>
              <span className="ac-chip" style={{ ['--c' as string]: p.station === 'tower' ? '#f5b84a' : p.station === 'plaza' ? '#6fd3ff' : CATEGORY_COLORS[p.station] }}>
                {placeLabel(p.station, tr)}
              </span>
              <strong>{p.agent.id}</strong>
              {p.sessionLabel ? <span className="ac-muted"> · {p.sessionLabel}</span> : null}
              <span className="ac-muted"> — {doingLabel(p.agent, tr)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
