import { useEffect, useMemo, useRef, useState } from 'react';
import { STEP_CATEGORIES, type StepCategory } from '@agent-city/spec';
import {
  CATEGORY_TEXT_COLORS, checkpointsByEvent, filterTimeline, groupTimeline, narrate, selectAgents, selectSelectedSession, selectTimeline,
  type TimelineEntry, type TimelineFilter, type TimelineStatus,
} from '@agent-city/ui-core';
import { useSel, useT } from '../context.js';
import { Avatar, moodOf } from './avatar.js';
import { CategoryIcon, Icon, type UiIconName } from './icons.js';
import { CheckpointActions, useCheckpoints, useObservatory } from './timetravel.js';
import { UiSelectField } from '../ui/primitives.js';

export function formatMs(ms: number): string {
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`;
}

const STATUSES: TimelineStatus[] = ['running', 'ok', 'error', 'blocked', 'cancelled'];
const STATUS_ICON: Record<TimelineStatus, UiIconName> = { ok: 'check', error: 'x', blocked: 'lock', cancelled: 'x', running: 'clock' };

export function StatusBadge({ status }: { status: TimelineStatus }) {
  const tr = useT();
  return (
    <span className={`ac-badge ac-st-${status}`}>
      <Icon name={STATUS_ICON[status]} size={12} /> {tr(`status.${status}`)}
    </span>
  );
}

function EntryCard({ e, sessionId, checkpoint }: { e: TimelineEntry; sessionId?: string; checkpoint?: ReturnType<typeof useCheckpoints>[number] }) {
  const tr = useT();
  const lang = useSel((s) => s.lang);
  const [open, setOpen] = useState(false);
  const n = narrate(e, lang);
  const cat = e.category;
  const detailsId = `ac-tl-d-${e.id}`;
  return (
    <li className={`ac-entry ac-st-${e.status ?? 'none'}`} style={cat ? { ['--c' as string]: CATEGORY_TEXT_COLORS[cat] } : undefined} data-testid={`entry-${e.id}`}>
      {checkpoint && sessionId ? (
        <div className="ac-cp-marker" data-testid={`cp-marker-${checkpoint.id}`}>
          <Icon name="flag" size={14} /> <span className="ac-eyebrow">{tr('timeline.checkpoint')}</span>
          <span className="ac-grow" />
          <CheckpointActions sessionId={sessionId} checkpoint={checkpoint} />
        </div>
      ) : null}
      <div className="ac-entry-main">
        <span className="ac-entry-icon" aria-hidden="true">{cat ? <CategoryIcon category={cat} size={16} /> : <Icon name="live" size={16} />}</span>
        <p className="ac-entry-text">
          <strong>{n.agent}</strong> {n.verb}{n.object ? <> {e.kind.startsWith('lesson.') ? <q className="ac-quote">{n.object}</q> : <code className="ac-target">{n.object}</code>}</> : null}
          {cat ? <span className="ac-sr"> ({tr(`cat.${cat}`)})</span> : null}
        </p>
        <span className="ac-entry-meta">
          {e.action ? <span className="ac-tag">{e.action}</span> : null}
          {e.status ? <StatusBadge status={e.status} /> : null}
          {e.durationMs !== undefined ? <span className="ac-muted ac-mono">{formatMs(e.durationMs)}</span> : null}
          <button type="button" className="ac-iconbtn" aria-expanded={open} aria-controls={detailsId} onClick={() => setOpen((o) => !o)}
            title={tr('timeline.details')}>
            <span className="ac-sr">{tr('timeline.details')}: {n.sentence}</span>
            <Icon name="chevron" size={14} className={open ? 'ac-rot' : undefined} />
          </button>
        </span>
      </div>
      {e.summary && !e.kind.startsWith('lesson.') ? <p className="ac-entry-summary">{e.summary}</p> : null}
      {open ? (
        <dl id={detailsId} className="ac-dl ac-tech">
          <dt>{tr('timeline.kind')}</dt><dd><code>{e.kind}</code></dd>
          {e.action ? <><dt>{tr('approval.action')}</dt><dd><code>{e.action}</code></dd></> : null}
          {cat ? <><dt>{tr('timeline.filterCategory')}</dt><dd>{tr(`cat.${cat}`)}</dd></> : null}
          {e.target ? <><dt>{tr('approval.target')}</dt><dd><code>{e.target}</code></dd></> : null}
          <dt>{tr('timeline.time')}</dt><dd><time dateTime={e.ts}>{e.ts}</time></dd>
          {e.durationMs !== undefined ? <><dt>{tr('timeline.duration')}</dt><dd>{formatMs(e.durationMs)}</dd></> : null}
          <dt>{tr('timeline.event')}</dt><dd><code>{e.id}</code></dd>
        </dl>
      ) : null}
    </li>
  );
}

/** Narrative timeline: cards grouped by agent turn, expandable to the technical detail, with checkpoints. */
export function Timeline() {
  const tr = useT();
  const entries = useSel(selectTimeline);
  const agents = useSel(selectAgents);
  const session = useSel(selectSelectedSession);
  const sid = session?.id;
  useObservatory(sid);
  const cps = useCheckpoints(sid);
  const cpMap = useMemo(() => checkpointsByEvent(cps), [cps]);
  const [f, setF] = useState<TimelineFilter>({ category: 'all', agentId: 'all', status: 'all' });
  const shown = useMemo(() => filterTimeline(entries, f), [entries, f]);
  const groups = useMemo(() => groupTimeline(shown), [shown]);
  const byId = useMemo(() => new Map(agents.map((a) => [a.id, a])), [agents]);
  const listRef = useRef<HTMLOListElement>(null);
  useEffect(() => { const el = listRef.current; if (el && typeof el.scrollTo === 'function') el.scrollTo({ top: el.scrollHeight }); }, [shown.length]);
  const agentIds = useMemo(() => [...new Set(entries.map((e) => e.agentId))], [entries]);
  return (
    <section className="ac-panel ac-timeline" aria-labelledby="ac-tl-h">
      <div className="ac-row ac-panel-head">
        <h2 id="ac-tl-h">{tr('timeline.title')}</h2>
        <span className="ac-pill">{tr('timeline.count', { n: shown.length, t: entries.length })}</span>
      </div>
      <div className="ac-filters" role="group" aria-label={tr('timeline.filter')}>
        <UiSelectField
          label={tr('timeline.filterCategory')}
          aria-label={tr('timeline.filter')}
          value={f.category}
          onChange={(e) => setF({ ...f, category: e.target.value as StepCategory | 'all' })}
        >
          <option value="all">{tr('timeline.filterAll')}</option>
          {STEP_CATEGORIES.map((c) => <option key={c} value={c}>{tr(`cat.${c}`)}</option>)}
        </UiSelectField>
        <UiSelectField
          label={tr('timeline.filterAgent')}
          value={f.agentId}
          onChange={(e) => setF({ ...f, agentId: e.target.value })}
        >
          <option value="all">{tr('timeline.allAgents')}</option>
          {agentIds.map((a) => <option key={a} value={a}>{a}</option>)}
        </UiSelectField>
        <UiSelectField
          label={tr('timeline.filterStatus')}
          value={f.status}
          onChange={(e) => setF({ ...f, status: e.target.value as TimelineStatus | 'all' })}
        >
          <option value="all">{tr('timeline.allStatus')}</option>
          {STATUSES.map((s) => <option key={s} value={s}>{tr(`status.${s}`)}</option>)}
        </UiSelectField>
      </div>
      {groups.length === 0 ? <p className="ac-muted ac-empty">{tr('timeline.empty')}</p> : (
        <ol className="ac-turns" ref={listRef} aria-label={tr('timeline.title')}>
          {groups.map((g) => {
            const a = byId.get(g.agentId);
            return (
              <li key={g.id} className={`ac-turn ac-st-${g.status ?? 'none'}`}>
                <div className="ac-turn-head">
                  <Avatar size={30} role={a?.role} tool={session?.tool} mood={a ? moodOf(a.activity, a.lastStatus) : 'idle'} />
                  <span className="ac-turn-title">{tr('timeline.turn', { agent: g.agentId, n: g.entries.length })}</span>
                  {a?.role ? <span className="ac-tag">{a.role}</span> : null}
                  <span className="ac-grow" />
                  <time className="ac-muted ac-mono" dateTime={g.startTs}>{g.startTs.slice(11, 19)}</time>
                </div>
                <ol className="ac-entries">
                  {g.entries.map((e) => <EntryCard key={e.id} e={e} sessionId={sid} checkpoint={cpMap.get(e.id)} />)}
                </ol>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
