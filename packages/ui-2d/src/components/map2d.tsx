import { useMemo, useState } from 'react';
import {
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  MiniMap,
  Position,
  ReactFlow,
  type Edge,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import { STEP_CATEGORIES } from '@agent-city/spec';
import {
  CATEGORY_COLORS,
  agentUsage,
  classifyModel,
  costAt,
  formatTokens,
  formatUsd,
  mapStationFor,
  selectAgents,
  selectCityOverview,
  selectSelectedSession,
  selectSessionApprovals,
  sessionLabel,
  type AgentView,
  type MapStationId,
} from '@agent-city/ui-core';
import { useActions, useCtx, useSel, useT } from '../context.js';
import { CategoryIcon, Icon, ModelBadge, ToolIcon } from './icons.js';

type Placed = {
  key: string;
  sid: string;
  agent: AgentView;
  tool: string;
  sessionLabel?: string;
  station: MapStationId;
  tokens?: number;
  costUsd?: number;
  tier?: 'opus' | 'sonnet' | 'haiku' | 'other';
  model?: string;
  pendingApprovalId?: string;
};

const short = (s: string | undefined, max = 28) => {
  if (!s) return '';
  const last = s.replace(/\\/g, '/').split('/').filter(Boolean).pop() ?? s;
  return last.length > max ? `${last.slice(0, max - 1)}…` : last;
};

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

function useMapAgents(liveOnly: boolean): { placed: Placed[]; pending: number; hasLiveSessions: boolean; totalSessions: number } {
  const mode = useSel((s) => s.viewMode);
  const agents = useSel(selectAgents);
  const session = useSel(selectSelectedSession);
  const approvals = useSel(selectSessionApprovals);
  const overview = useSel(selectCityOverview);

  const liveGroups = overview.filter((c) => !c.session.endedAt);
  const hasLiveSessions = liveGroups.length > 0;
  const activeOverview = mode === 'city' && liveOnly && hasLiveSessions ? liveGroups : overview;

  const groups = mode === 'city'
    ? activeOverview.map((c) => ({
        sid: c.session.id,
        tool: c.session.tool,
        label: sessionLabel(c.session),
        agents: c.agents,
        usage: c.session.usage,
        approvals: c.approvals,
      }))
    : [{
        sid: session?.id ?? '',
        tool: session?.tool ?? 'unknown',
        label: undefined as string | undefined,
        agents,
        usage: session?.usage,
        approvals,
      }];

  const placed: Placed[] = [];
  for (const g of groups) {
    for (const a of g.agents) {
      const station = mapStationFor(a.activity);
      const u = agentUsage(g.usage, a.id);
      const model = u?.model ?? a.model;
      const profile = model ? classifyModel(model, u?.tier) : undefined;
      const costUsd = u && profile ? costAt(u, profile.price) : undefined;
      const waitingApproval = g.approvals.find((ap) => ap.event.agent.id === a.id);
      placed.push({
        key: `${g.sid}:${a.id}`,
        sid: g.sid,
        agent: a,
        tool: g.tool,
        sessionLabel: mode === 'city' ? g.label : undefined,
        station,
        tokens: u?.tokens,
        costUsd,
        tier: u?.tier,
        model,
        pendingApprovalId: waitingApproval?.requestId,
      });
    }
  }
  const pending = mode === 'city'
    ? activeOverview.reduce((n, c) => n + c.approvals.length, 0)
    : approvals.length;
  return { placed, pending, hasLiveSessions, totalSessions: overview.length };
}

/* ============================================================================
   CUSTOM REACT FLOW HARDWARE TOPOLOGY NODES
   ============================================================================ */

type TowerNodeData = { title: string; pending: number; agentCount: number; totalTokens: number };
function TowerNode({ data }: NodeProps<Node<TowerNodeData>>) {
  return (
    <div className={data.pending > 0 ? 'ac-rf-node ac-rf-tower ac-rf-tower-alert' : 'ac-rf-node ac-rf-tower'}>
      <div className="ac-rf-node-head">
        <span className={data.pending > 0 ? 'ac-rf-led ac-rf-led-signal' : 'ac-rf-led ac-rf-led-ok'} />
        <span className="ac-rf-node-code">AC-01 // ROUTER</span>
        {data.pending > 0 ? <span className="ac-pill ac-pill-signal">{data.pending}</span> : null}
      </div>
      <div className="ac-rf-tower-title">
        <Icon name="control" size={16} />
        <strong>{data.title}</strong>
      </div>
      <div className="ac-rf-node-meta">
        <span>{data.agentCount} crew</span>
        <span>{data.totalTokens > 0 ? `Σ ${formatTokens(data.totalTokens)} tok` : (data.pending > 0 ? 'INTERLOCK' : 'NOMINAL')}</span>
      </div>
      <Handle type="source" position={Position.Bottom} className="ac-rf-handle" />
    </div>
  );
}

type StationNodeData = { station: MapStationId; label: string; color: string; count: number };
function StationNode({ data }: NodeProps<Node<StationNodeData>>) {
  const busy = data.count > 0;
  return (
    <div
      className={busy ? 'ac-rf-node ac-rf-station ac-rf-station-busy' : 'ac-rf-node ac-rf-station'}
      style={{ ['--st-c' as string]: data.color }}
    >
      <Handle type="target" position={Position.Top} className="ac-rf-handle" />
      <div className="ac-rf-station-row">
        <span className="ac-rf-station-ico">
          {data.station === 'plaza' ? <Icon name="city" size={14} /> : data.station === 'tower' ? <Icon name="lock" size={14} /> : <CategoryIcon category={data.station} size={14} />}
        </span>
        <span className="ac-rf-station-name">{data.label}</span>
        {busy ? <span className="ac-pill ac-pill-signal">{data.count}</span> : <span className="ac-rf-idle-dot" />}
      </div>
      <Handle type="source" position={Position.Bottom} className="ac-rf-handle" />
    </div>
  );
}

type AgentNodeData = {
  id: string;
  role?: string;
  model?: string;
  tier?: 'opus' | 'sonnet' | 'haiku' | 'other';
  tokens?: number;
  costUsd?: number;
  tool: string;
  sessionLabel?: string;
  doing: string;
  kind: AgentView['activity']['kind'];
  color: string;
  focused: boolean;
  ariaLabel: string;
  pendingApprovalId?: string;
  onPick: (id: string) => void;
  onDecide?: (requestId: string, decision: 'allow' | 'deny') => void;
};
function AgentNode({ data }: NodeProps<Node<AgentNodeData>>) {
  const ledClass =
    data.kind === 'step'
      ? 'ac-rf-led ac-rf-led-ok'
      : data.kind === 'waiting'
        ? 'ac-rf-led ac-rf-led-warn'
        : data.kind === 'blocked'
          ? 'ac-rf-led ac-rf-led-err'
          : 'ac-rf-led';
  return (
    <div
      role="button"
      tabIndex={0}
      data-testid={`map-agent-${data.id}`}
      aria-label={data.ariaLabel}
      aria-pressed={data.focused}
      className={`ac-rf-node ac-rf-agent${data.focused ? ' ac-rf-agent-focus' : ''}${data.pendingApprovalId ? ' ac-rf-agent-alert' : ''}`}
      style={{ ['--st-c' as string]: data.color }}
      onClick={() => data.onPick(data.id)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          data.onPick(data.id);
        }
      }}
    >
      <Handle type="target" position={Position.Top} className="ac-rf-handle" />
      <div className="ac-rf-node-head">
        <span className={ledClass} />
        <ToolIcon tool={data.tool} size={13} />
        <strong className="ac-rf-agent-id">{data.id}</strong>
        {data.role ? <span className="ac-tag">{data.role}</span> : null}
      </div>
      {(data.model || data.tier) ? (
        <div className="ac-rf-agent-metrics">
          <ModelBadge
            model={data.model}
            tier={data.tier}
            tokens={data.tokens ? formatTokens(data.tokens) : undefined}
          />
          {data.costUsd !== undefined && data.costUsd > 0 ? (
            <span className="ac-mono ac-small ac-muted">{formatUsd(data.costUsd)}</span>
          ) : null}
        </div>
      ) : null}
      <p className="ac-rf-agent-doing">{short(data.doing, 34)}</p>
      {data.sessionLabel ? <span className="ac-rf-agent-sess">{short(data.sessionLabel, 24)}</span> : null}
      {data.pendingApprovalId && data.onDecide ? (
        <div className="ac-rf-node-actions" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            className="ac-btn ac-btn-small ac-allow"
            onClick={() => data.onDecide!(data.pendingApprovalId!, 'allow')}
          >
            <Icon name="check" size={12} /> OK
          </button>
          <button
            type="button"
            className="ac-btn ac-btn-small ac-deny"
            onClick={() => data.onDecide!(data.pendingApprovalId!, 'deny')}
          >
            <Icon name="x" size={12} /> Deny
          </button>
        </div>
      ) : null}
      <Handle type="source" position={Position.Bottom} className="ac-rf-handle" />
    </div>
  );
}

const NODE_TYPES = {
  tower: TowerNode,
  station: StationNode,
  agent: AgentNode,
};

const ALL_STATIONS: MapStationId[] = ['plaza', ...STEP_CATEGORIES];

/** Interactive React Flow agent orchestration & cost topology (zoom, pan, minimap, delegation edges, inline approvals). */
export function CityMap2D({ compact = false }: { compact?: boolean }) {
  const tr = useT();
  const lang = useSel((s) => s.lang);
  const mode = useSel((s) => s.viewMode);
  const { store } = useCtx();
  const { decide } = useActions();
  const focus = useSel((s) => s.focusAgentId);
  const [liveOnly, setLiveOnly] = useState(true);
  const { placed, pending, hasLiveSessions, totalSessions } = useMapAgents(liveOnly);

  const { nodes, edges } = useMemo(() => {
    const pick = (id: string) => store.getState().setFocusAgent(focus === id ? undefined : id);
    const onDecide = (requestId: string, d: 'allow' | 'deny') => { void decide(requestId, d); };

    const byStation = new Map<MapStationId, Placed[]>();
    let totalTokens = 0;
    for (const p of placed) {
      totalTokens += p.tokens ?? 0;
      const list = byStation.get(p.station) ?? [];
      list.push(p);
      byStation.set(p.station, list);
    }

    const visibleStations = ALL_STATIONS.filter(
      (s) => byStation.has(s) || s === 'plaza' || s === 'read' || s === 'write' || s === 'execute' || s === 'test',
    );
    const stationGap = 196;
    const totalStationW = (visibleStations.length - 1) * stationGap;
    const startX = -totalStationW / 2;

    const builtNodes: Node[] = [
      {
        id: 'tower',
        type: 'tower',
        position: { x: -115, y: 0 },
        width: 230,
        height: 92,
        draggable: true,
        data: {
          title: tr('map.tower'),
          pending,
          agentCount: placed.length,
          totalTokens,
        },
      },
    ];

    const builtEdges: Edge[] = [];
    const nodeKeyBySessionAgent = new Map<string, string>();

    visibleStations.forEach((st, idx) => {
      const sx = startX + idx * stationGap - 80;
      const sy = 156;
      const occupants = byStation.get(st) ?? [];
      const color = st === 'tower' ? '#FF4F00' : st === 'plaza' ? '#0B69A3' : CATEGORY_COLORS[st];
      const stId = `st-${st}`;

      builtNodes.push({
        id: stId,
        type: 'station',
        position: { x: sx, y: sy },
        width: 160,
        height: 48,
        draggable: true,
        data: {
          station: st,
          label: placeLabel(st, tr),
          color,
          count: occupants.length,
        },
      });

      builtEdges.push({
        id: `e-tower-${stId}`,
        source: 'tower',
        target: stId,
        type: 'smoothstep',
        animated: occupants.length > 0,
        style: {
          stroke: occupants.length > 0 ? color : 'var(--line2)',
          strokeWidth: occupants.length > 0 ? 2 : 1,
          opacity: occupants.length > 0 ? 0.9 : 0.45,
        },
      });

      occupants.forEach((occ, aIdx) => {
        const ax = sx - 28 + (aIdx - (occupants.length - 1) / 2) * 236;
        const ay = 276 + (aIdx % 2) * 24;
        const nodeId = `ag-${occ.key}`;
        nodeKeyBySessionAgent.set(`${occ.sid}:${occ.agent.id}`, nodeId);
        const doing = doingLabel(occ.agent, tr);
        const ariaLabel = tr('map.at', {
          agent: occ.agent.id,
          place: placeLabel(occ.station, tr),
          doing,
        });

        builtNodes.push({
          id: nodeId,
          type: 'agent',
          position: { x: ax, y: ay },
          width: 224,
          height: occ.pendingApprovalId ? 132 : 104,
          draggable: true,
          data: {
            id: occ.agent.id,
            role: occ.agent.role,
            model: occ.model,
            tier: occ.tier,
            tokens: occ.tokens,
            costUsd: occ.costUsd,
            tool: occ.tool,
            sessionLabel: occ.sessionLabel,
            doing,
            kind: occ.agent.activity.kind,
            color,
            focused: focus === occ.agent.id,
            ariaLabel,
            pendingApprovalId: occ.pendingApprovalId,
            onPick: pick,
            onDecide,
          },
        });

        builtEdges.push({
          id: `e-${stId}-${nodeId}`,
          source: stId,
          target: nodeId,
          type: 'smoothstep',
          animated: occ.agent.activity.kind === 'step',
          style: {
            stroke: color,
            strokeWidth: 2,
          },
        });
      });
    });

    // Orchestrator -> Subagent delegation edges (parentId)
    for (const occ of placed) {
      if (!occ.agent.parentId) continue;
      const parentNode = nodeKeyBySessionAgent.get(`${occ.sid}:${occ.agent.parentId}`);
      const childNode = nodeKeyBySessionAgent.get(`${occ.sid}:${occ.agent.id}`);
      if (parentNode && childNode && parentNode !== childNode) {
        builtEdges.push({
          id: `e-del-${parentNode}-${childNode}`,
          source: parentNode,
          target: childNode,
          type: 'smoothstep',
          animated: true,
          style: {
            stroke: '#FF4F00',
            strokeWidth: 2,
            strokeDasharray: '5 4',
          },
        });
      }
    }

    return { nodes: builtNodes, edges: builtEdges };
  }, [placed, pending, focus, store, decide, tr]);

  return (
    <section className={compact ? 'ac-panel ac-map ac-map-compact' : 'ac-panel ac-map'} aria-labelledby="ac-map-h">
      <div className="ac-row ac-panel-head">
        <h2 id="ac-map-h"><Icon name="map" size={14} /> {tr('map.title')}</h2>
        <span className="ac-muted ac-small">{tr('map.desc')}</span>
        <span className="ac-grow" />
        {mode === 'city' && totalSessions > 1 ? (
          <div className="ac-seg" role="radiogroup" aria-label={lang === 'es' ? 'Filtro de sesiones' : 'Session filter'}>
            <button
              type="button"
              role="radio"
              aria-checked={liveOnly && hasLiveSessions}
              disabled={!hasLiveSessions}
              className="ac-seg-btn"
              onClick={() => setLiveOnly(true)}
            >
              {lang === 'es' ? 'Solo en vivo' : 'Live only'}
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={!liveOnly || !hasLiveSessions}
              className="ac-seg-btn"
              onClick={() => setLiveOnly(false)}
            >
              {lang === 'es' ? `Todas (${totalSessions})` : `All (${totalSessions})`}
            </button>
          </div>
        ) : null}
        <span className="ac-pill">REACT FLOW // LIVE</span>
      </div>

      <div className="ac-rf-wrap" role="group" aria-labelledby="ac-map-h">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={NODE_TYPES}
          fitView
          fitViewOptions={{ padding: 0.2 }}
          minZoom={0.35}
          maxZoom={1.6}
          onlyRenderVisibleElements={false}
          proOptions={{ hideAttribution: true }}
        >
          <Background variant={BackgroundVariant.Dots} gap={20} size={1.2} color="var(--line2)" />
          <Controls showInteractive={false} />
          <MiniMap
            pannable
            zoomable
            nodeColor={(n) => (n.type === 'tower' ? '#FF4F00' : n.type === 'agent' ? '#0E7C47' : '#7F7B72')}
            maskColor="rgba(17, 18, 17, 0.14)"
          />
        </ReactFlow>
      </div>

      <h3 className="ac-eyebrow" id="ac-map-legend">{tr('map.legend')}</h3>
      {placed.length === 0 ? (
        <p className="ac-muted">{tr('agents.empty')}</p>
      ) : (
        <ul className="ac-legend" aria-labelledby="ac-map-legend">
          {placed.map((p) => (
            <li key={p.key}>
              <span
                className="ac-chip"
                style={{ ['--c' as string]: p.station === 'tower' ? 'var(--signal)' : p.station === 'plaza' ? 'var(--cyan)' : CATEGORY_COLORS[p.station] }}
              >
                {placeLabel(p.station, tr)}
              </span>
              <strong>{p.agent.id}</strong>
              {p.model ? <ModelBadge model={p.model} tier={p.tier} tokens={p.tokens ? formatTokens(p.tokens) : undefined} /> : null}
              {p.sessionLabel ? <span className="ac-muted"> · {p.sessionLabel}</span> : null}
              <span className="ac-muted"> — {doingLabel(p.agent, tr)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
