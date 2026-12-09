import { useEffect, useRef, useState } from 'react';
import type { Checkpoint } from '@agent-city/spec';
import {
  checkpointLabel, filesAffectedByRewind, forkSession, refreshCheckpoints, refreshFiles, rewindSession, selectAllSelectedEvents,
} from '@agent-city/ui-core';
import { useActions, useCtx, useSel, useT } from '../context.js';
import { Icon } from './icons.js';
import { UiInputField } from '../ui/primitives.js';

const NO_CPS: Checkpoint[] = [];

/** Loads files and checkpoints for a session, and reloads them whenever a new write step finishes. */
export function useObservatory(sessionId: string | undefined): void {
  const { store, client } = useCtx();
  const writes = useSel((s) => {
    const evs = sessionId ? s.events[sessionId] : undefined;
    let n = 0;
    if (evs) for (const e of evs) if (e.kind === 'step.end' && e.step?.category === 'write') n++;
    return n;
  });
  useEffect(() => {
    if (!sessionId) return;
    const d = { store, client };
    void refreshFiles(sessionId, d);
    void refreshCheckpoints(sessionId, d);
  }, [sessionId, writes, store, client]);
}

export function useCheckpoints(sessionId: string | undefined): Checkpoint[] {
  return useSel((s) => (sessionId ? s.checkpoints[sessionId] : undefined) ?? NO_CPS);
}

export type TimeTravelMode = 'rewind' | 'fork';
type Msg = { ok: boolean; text: string };

/** Confirmation dialog for "Rewind here" / "Fork from here". */
export function TimeTravelDialog({ sessionId, checkpoint, mode, onClose }: {
  sessionId: string; checkpoint: Checkpoint; mode: TimeTravelMode; onClose: () => void;
}) {
  const tr = useT();
  const lang = useSel((s) => s.lang);
  const { store, client } = useCtx();
  const { control } = useActions();
  const session = useSel((s) => s.sessions[sessionId]);
  const all = useCheckpoints(sessionId);
  const files = useSel((s) => s.files[sessionId]);
  const [msg, setMsg] = useState<Msg | undefined>();
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  const paused = !!session?.paused || !!session?.endedAt;
  const affected = filesAffectedByRewind(checkpoint, all, files);

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>('button, input')?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); onClose(); } };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); prev?.focus?.(); };
  }, []);

  const d = { store, client };
  const doRewind = async () => {
    setBusy(true);
    const r = await rewindSession(sessionId, checkpoint.id, d);
    setBusy(false);
    if (r.ok) setMsg({ ok: true, text: tr('tt.rewound', { r: r.value.restored.length, d: r.value.deleted.length, s: r.value.skipped.length }) });
    else setMsg({ ok: false, text: r.status === 409 ? tr('tt.needsPause') : r.unavailable ? tr('tt.unavailable') : tr('tt.error', { error: r.error }) });
  };
  const doFork = async () => {
    setBusy(true);
    const r = await forkSession(sessionId, checkpoint.id, name.trim() || undefined, d);
    setBusy(false);
    if (r.ok) setMsg({ ok: true, text: tr('tt.forked', { branch: r.value.branch, worktree: r.value.worktree }) });
    else setMsg({ ok: false, text: r.status === 409 ? tr('tt.notGit') : r.unavailable ? tr('tt.unavailable') : tr('tt.error', { error: r.error }) });
  };
  const title = mode === 'rewind' ? tr('tt.rewindTitle', { label: checkpointLabel(checkpoint, lang) }) : tr('tt.forkTitle', { label: checkpointLabel(checkpoint, lang) });
  return (
    <div className="ac-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={ref} className="ac-dialog" role="dialog" aria-modal="true" aria-labelledby="ac-tt-h" aria-describedby="ac-tt-d" data-testid={`tt-dialog-${mode}`}>
        <h2 id="ac-tt-h" className="ac-dialog-title"><Icon name={mode === 'rewind' ? 'rewind' : 'fork'} size={20} /> {title}</h2>
        <p className="ac-muted ac-small"><time dateTime={checkpoint.ts}>{new Date(checkpoint.ts).toLocaleTimeString()}</time></p>
        <div id="ac-tt-d">
          {mode === 'rewind' ? (
            <>
              {!paused ? (
                <div className="ac-callout ac-callout-warn">
                  <p>{tr('tt.needsPause')}</p>
                  <button type="button" className="ac-btn" onClick={() => void control(sessionId, { type: 'pause' })}>
                    <Icon name="pause" /> {tr('tt.pauseFirst')}
                  </button>
                </div>
              ) : null}
              <p>{affected.length ? tr('tt.willChange') : tr('tt.noFiles')}</p>
              {affected.length ? <ul className="ac-filelist">{affected.map((f) => <li key={f}><code>{f}</code></li>)}</ul> : null}
            </>
          ) : (
            <>
              <p>{tr('tt.forkHelp')}</p>
              <UiInputField
                label={tr('tt.forkName')}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="agentcity/try-again"
              />
            </>
          )}
        </div>
        <p role="status" aria-live="polite" className={msg ? (msg.ok ? 'ac-ok-text' : 'ac-err') : 'ac-muted'}>{msg?.text ?? ''}</p>
        <div className="ac-row ac-dialog-actions">
          <button type="button" className="ac-btn" onClick={onClose}>{tr('tt.cancel')}</button>
          {mode === 'rewind'
            ? <button type="button" className="ac-btn ac-btn-danger" disabled={!paused || busy || !!msg?.ok} onClick={() => void doRewind()}>{tr('tt.confirmRewind')}</button>
            : <button type="button" className="ac-btn ac-btn-primary" disabled={busy || !!msg?.ok} onClick={() => void doFork()}>{tr('tt.confirmFork')}</button>}
        </div>
      </div>
    </div>
  );
}

/** "Rewind here" + "Fork from here" buttons for one checkpoint; owns the dialog. */
export function CheckpointActions({ sessionId, checkpoint }: { sessionId: string; checkpoint: Checkpoint }) {
  const tr = useT();
  const lang = useSel((s) => s.lang);
  const [mode, setMode] = useState<TimeTravelMode | undefined>();
  return (
    <>
      <button type="button" className="ac-btn ac-btn-small" onClick={() => setMode('rewind')} aria-label={`${tr('tt.rewind')}: ${checkpointLabel(checkpoint, lang)}`}>
        <Icon name="rewind" size={14} /> {tr('tt.rewind')}
      </button>
      <button type="button" className="ac-btn ac-btn-small" onClick={() => setMode('fork')} aria-label={`${tr('tt.fork')}: ${checkpointLabel(checkpoint, lang)}`}>
        <Icon name="fork" size={14} /> {tr('tt.fork')}
      </button>
      {mode ? <TimeTravelDialog sessionId={sessionId} checkpoint={checkpoint} mode={mode} onClose={() => setMode(undefined)} /> : null}
    </>
  );
}

/** Checkpoints of the selected session as a strip (replay mode): jump to it, rewind or fork. */
export function CheckpointStrip({ onSeek }: { onSeek?: (index: number) => void }) {
  const tr = useT();
  const lang = useSel((s) => s.lang);
  const sid = useSel((s) => s.selectedSessionId);
  const events = useSel(selectAllSelectedEvents);
  const cps = useCheckpoints(sid);
  useObservatory(sid);
  if (!sid || cps.length === 0) return null;
  return (
    <section className="ac-panel ac-cps" aria-labelledby="ac-cps-h">
      <div className="ac-row ac-panel-head">
        <h2 id="ac-cps-h"><Icon name="flag" /> {tr('timeline.checkpoint')}</h2>
        <span className="ac-pill">{tr('tt.checkpoints', { n: cps.length })}</span>
      </div>
      <ol className="ac-cp-list">
        {cps.map((c) => {
          const idx = events.findIndex((e) => e.id === c.eventId);
          return (
            <li key={c.id} className="ac-cp" data-testid={`cp-${c.id}`}>
              <button type="button" className="ac-linkbtn" disabled={idx < 0 || !onSeek} onClick={() => onSeek?.(idx)}>
                <time dateTime={c.ts}>{new Date(c.ts).toLocaleTimeString()}</time> <strong>{checkpointLabel(c, lang)}</strong>
              </button>
              <span className="ac-grow" />
              <CheckpointActions sessionId={sid} checkpoint={c} />
            </li>
          );
        })}
      </ol>
    </section>
  );
}
