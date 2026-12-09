import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import type { FileChange } from '@agent-city/spec';
import { diffHunks, diffLines, diffStats, sessionLabel, sessionsOf, toSplitRows, type DiffLine } from '@agent-city/ui-core';
import { useCtx, useSel, useT } from '../context.js';
import { Icon } from './icons.js';
import { CheckpointActions, useCheckpoints, useObservatory } from './timetravel.js';
import { UiInputField, UiSelectField } from '../ui/primitives.js';

const NO_FILES: FileChange[] = [];
type Layout = 'split' | 'unified';

function Num({ n }: { n?: number }) {
  return <span className="ac-ln" aria-hidden="true">{n ?? ''}</span>;
}

const sign = (l?: DiffLine) => (l?.op === 'add' ? '+' : l?.op === 'del' ? '−' : ' ');

function UnifiedDiff({ lines }: { lines: DiffLine[] }) {
  const tr = useT();
  const chunks = useMemo(() => diffHunks(lines), [lines]);
  return (
    <div className="ac-diff ac-diff-unified" role="table" aria-label={tr('diff.unified')}>
      {chunks.map((c, i) => c.kind === 'gap'
        ? <div key={i} className="ac-diff-gap" role="row"><span role="cell">{tr('diff.gap', { n: c.count })}</span></div>
        : c.lines.map((l, j) => (
          <div key={`${i}-${j}`} className={`ac-dl-row ac-op-${l.op}`} role="row">
            <Num n={l.a} /><Num n={l.b} />
            <span className="ac-diff-code" role="cell"><span className="ac-sign" aria-hidden="true">{sign(l)}</span>
              <span className="ac-sr">{l.op === 'add' ? '+' : l.op === 'del' ? '-' : ''}</span>{l.text}</span>
          </div>
        )))}
    </div>
  );
}

function SplitDiff({ lines }: { lines: DiffLine[] }) {
  const tr = useT();
  const chunks = useMemo(() => diffHunks(lines), [lines]);
  return (
    <div className="ac-diff ac-diff-split" role="table" aria-label={tr('diff.split')}>
      <div className="ac-split-row ac-split-head" role="row">
        <span role="columnheader">{tr('diff.before')}</span><span role="columnheader">{tr('diff.after')}</span>
      </div>
      {chunks.map((c, i) => c.kind === 'gap'
        ? <div key={i} className="ac-diff-gap" role="row"><span role="cell">{tr('diff.gap', { n: c.count })}</span></div>
        : toSplitRows(c.lines).map((r, j) => (
          <div key={`${i}-${j}`} className="ac-split-row" role="row">
            <span className={`ac-split-cell ac-op-${r.left?.op === 'same' ? 'same' : r.left ? 'del' : 'none'}`} role="cell">
              <Num n={r.left?.a} /><span className="ac-diff-code">{r.left?.text ?? ''}</span>
            </span>
            <span className={`ac-split-cell ac-op-${r.right?.op === 'same' ? 'same' : r.right ? 'add' : 'none'}`} role="cell">
              <Num n={r.right?.b} /><span className="ac-diff-code">{r.right?.text ?? ''}</span>
            </span>
          </div>
        )))}
    </div>
  );
}

function FileDiff({ file, layout }: { file: FileChange; layout: Layout }) {
  const tr = useT();
  const lines = useMemo(() => (file.skipped ? [] : diffLines(file.before, file.after)), [file]);
  if (file.skipped || (file.before === null && file.after === null && !file.deleted)) {
    const key = file.skipped ? `diff.skipped.${file.skipped}` : 'diff.skipped.unknown';
    return (
      <div className="ac-callout ac-callout-info" data-testid="diff-skipped">
        <Icon name={file.skipped === 'secret' ? 'lock' : 'alert'} /> <span>{tr(key) === key ? tr('diff.skipped.unknown') : tr(key)}</span>
      </div>
    );
  }
  if (!lines.some((l) => l.op !== 'same')) return <p className="ac-muted">{tr('diff.noChange')}</p>;
  return layout === 'split' ? <SplitDiff lines={lines} /> : <UnifiedDiff lines={lines} />;
}

/** Files the selected session touched, with session picker, file filter, side-by-side/unified diffs, and direct Rewind/Fork. */
export function DiffObservatory() {
  const tr = useT();
  const lang = useSel((s) => s.lang);
  const { store } = useCtx();
  const sessions = useSel(sessionsOf);
  const sid = useSel((s) => s.selectedSessionId);
  useObservatory(sid);
  const cps = useCheckpoints(sid);
  const files = useSel((s) => (sid ? s.files[sid] : undefined) ?? NO_FILES);
  const status = useSel((s) => (sid ? s.filesStatus[sid] : undefined) ?? 'idle');
  const [pick, setPick] = useState<number>(-1);
  const [layout, setLayout] = useState<Layout>('split');
  const [filter, setFilter] = useState('');

  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return q ? files.filter((f) => f.path.toLowerCase().includes(q) || f.agentId.toLowerCase().includes(q)) : files;
  }, [files, filter]);

  const sel = pick >= 0 && pick < filtered.length ? pick : filtered.length - 1;
  const file = filtered[sel];
  const stats = useMemo(() => filtered.map((f) => (f.skipped ? undefined : diffStats(diffLines(f.before, f.after)))), [filtered]);
  const fileCheckpoint = useMemo(
    () => (file ? cps.find((c) => c.eventId === file.eventId) : undefined),
    [cps, file],
  );

  return (
    <main className="ac-grid ac-grid-diff">
      <section className="ac-panel" aria-labelledby="ac-files-h">
        <div className="ac-row ac-panel-head"><h2 id="ac-files-h"><Icon name="diff" /> {tr('diff.files')}</h2><span className="ac-pill">{filtered.length}</span></div>
        {sessions.length > 1 ? (
          <div style={{ marginBottom: 8 }}>
            <UiSelectField
              label={tr('sessions.title')}
              value={sid ?? ''}
              onChange={(e) => { setPick(-1); store.getState().selectSession(e.target.value); }}
            >
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {sessionLabel(s)} · {s.tool} ({s.eventCount})
                </option>
              ))}
            </UiSelectField>
          </div>
        ) : null}
        {files.length > 2 ? (
          <div style={{ marginBottom: 8 }}>
            <UiInputField
              icon={<Search size={13} />}
              type="search"
              placeholder={lang === 'es' ? 'Filtrar archivo o agente…' : 'Filter file or agent…'}
              aria-label={lang === 'es' ? 'Filtrar archivo' : 'Filter file'}
              value={filter}
              onChange={(e) => { setFilter(e.target.value); setPick(-1); }}
            />
          </div>
        ) : null}
        <div aria-live="polite">
          {status === 'loading' ? <p className="ac-muted">{tr('diff.loading')}</p> : null}
          {status === 'error' ? <p className="ac-err">{tr('diff.error')}</p> : null}
          {status !== 'loading' && status !== 'error' && filtered.length === 0 ? <p className="ac-muted ac-empty">{tr('diff.empty')}</p> : null}
        </div>
        <ul className="ac-list ac-files" role="listbox" aria-labelledby="ac-files-h">
          {filtered.map((f, i) => (
            <li key={`${f.eventId}-${f.path}`} role="option" aria-selected={i === sel} tabIndex={0}
              className={i === sel ? 'ac-item ac-sel' : 'ac-item'} onClick={() => setPick(i)}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setPick(i); } }}>
              <code className="ac-file-path">{f.path}</code>
              <div className="ac-row ac-small">
                {f.created ? <span className="ac-badge ac-st-ok">{tr('diff.created')}</span> : null}
                {f.deleted ? <span className="ac-badge ac-st-error">{tr('diff.deleted')}</span> : null}
                {f.skipped ? <span className="ac-badge ac-st-blocked"><Icon name="lock" size={11} /> {f.skipped}</span> : null}
                {stats[i] ? <span className="ac-mono"><span className="ac-add-text">+{stats[i]!.added}</span> <span className="ac-del-text">−{stats[i]!.removed}</span></span> : null}
                <span className="ac-muted">{f.agentId}</span>
              </div>
            </li>
          ))}
        </ul>
      </section>
      <section className="ac-panel ac-diff-panel" aria-labelledby="ac-diff-h">
        <div className="ac-row ac-panel-head">
          <h2 id="ac-diff-h">{tr('diff.title')}</h2>
          <div className="ac-row" style={{ gap: 8 }}>
            {sid && fileCheckpoint ? <CheckpointActions sessionId={sid} checkpoint={fileCheckpoint} /> : null}
            <div role="radiogroup" aria-label={tr('diff.layout')} className="ac-seg">
              {(['split', 'unified'] as const).map((l) => (
                <button key={l} type="button" role="radio" aria-checked={layout === l} className="ac-seg-btn" onClick={() => setLayout(l)}>{tr(`diff.${l}`)}</button>
              ))}
            </div>
          </div>
        </div>
        {file ? (
          <>
            <p className="ac-diff-file"><code>{file.path}</code> <span className="ac-muted">{tr('diff.by', { agent: file.agentId, action: file.action, time: new Date(file.ts).toLocaleTimeString() })}</span></p>
            <FileDiff file={file} layout={layout} />
          </>
        ) : <p className="ac-muted ac-empty">{filtered.length ? tr('diff.pick') : tr('diff.empty')}</p>}
      </section>
    </main>
  );
}
