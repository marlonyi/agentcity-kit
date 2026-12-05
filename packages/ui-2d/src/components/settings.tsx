import { useEffect, useState, type FormEvent } from 'react';
import type { IntegrationId, IntegrationStatus } from '@agent-city/spec';
import { exportSessionOtel, getCurrentClient, integrationActive, refreshIntegrations, saveIntegration, selectSelectedSession } from '@agent-city/ui-core';
import { useCtx, useSel, useT } from '../context.js';
import { Icon, type UiIconName } from './icons.js';
import { AppearancePanel } from './appearance.js';

const ICONS: Record<IntegrationId, UiIconName> = { github: 'fork', slack: 'share', otel: 'live' };

function useDeps() {
  const { store, client } = useCtx();
  return { store, client: client ?? getCurrentClient() };
}

function IntegrationCard({ status }: { status: IntegrationStatus }) {
  const tr = useT();
  const deps = useDeps();
  const id = status.id;
  const [target, setTarget] = useState(status.target ?? '');
  const [ack, setAck] = useState(status.enabled);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | undefined>();
  useEffect(() => { setTarget(status.target ?? ''); }, [status.target]);
  const save = async (enabled: boolean) => {
    const r = await saveIntegration(id, { enabled, ...(target.trim() ? { target: target.trim() } : {}) }, deps);
    setMsg(r.ok ? { ok: true, text: tr('settings.saved') } : { ok: false, text: tr('settings.error', { error: r.error }) });
  };
  const submit = (e: FormEvent) => { e.preventDefault(); void save(status.enabled); };
  const name = tr(`settings.${id}.name`);
  const inputId = `ac-int-${id}`;
  return (
    <section className={status.enabled ? 'ac-panel ac-int ac-int-on' : 'ac-panel ac-int'} aria-labelledby={`${inputId}-h`} data-testid={`integration-${id}`}>
      <div className="ac-row ac-panel-head">
        <h2 id={`${inputId}-h`}><Icon name={ICONS[id]} /> {name}</h2>
        <span className={status.enabled ? 'ac-pill ac-pill-on' : 'ac-pill'}>{status.enabled ? tr('settings.on') : tr('settings.off')}</span>
      </div>
      <div className="ac-callout ac-callout-info">
        <p className="ac-eyebrow">{tr('settings.leaves')}</p>
        <p>{tr(`settings.${id}.leaves`)}</p>
      </div>
      <form className="ac-form" onSubmit={submit}>
        <label htmlFor={inputId}>{tr(`settings.${id}.target`)}</label>
        <input id={inputId} className="ac-input" value={target} onChange={(e) => { setTarget(e.target.value); setMsg(undefined); }}
          placeholder={id === 'github' ? 'owner/repo' : id === 'slack' ? 'https://hooks.slack.com/services/…' : 'http://127.0.0.1:4318'} />
        {!status.enabled ? (
          <label className="ac-check">
            <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} /> {tr('settings.confirm')}
          </label>
        ) : null}
        <div className="ac-row">
          <button type="submit" className="ac-btn">{tr('settings.save')}</button>
          {status.enabled
            ? <button type="button" className="ac-btn" onClick={() => void save(false)}>{tr('settings.off')}</button>
            : <button type="button" className="ac-btn ac-btn-primary" disabled={!ack || !target.trim()} onClick={() => void save(true)}
              aria-describedby={!ack ? `${inputId}-why` : undefined}>{tr('settings.enable', { name })}</button>}
        </div>
        {!status.enabled && !ack ? <p id={`${inputId}-why`} className="ac-muted ac-small">{tr('settings.needConfirm')}</p> : null}
        {status.lastError ? <p className="ac-err">{status.lastError}</p> : null}
        <p role="status" className={msg?.ok === false ? 'ac-err' : 'ac-ok-text'}>{msg?.text ?? ''}</p>
      </form>
    </section>
  );
}

export function OtelExportButton() {
  const tr = useT();
  const deps = useDeps();
  const session = useSel(selectSelectedSession);
  const on = useSel((s) => integrationActive(s.integrations, 'otel'));
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | undefined>();
  const run = async () => {
    if (!session) return;
    const r = await exportSessionOtel(session.id, undefined, deps);
    setMsg(r.ok ? { ok: true, text: tr('settings.exported', { n: r.value.spans }) }
      : { ok: false, text: r.unavailable ? tr('tt.unavailable') : tr('tt.error', { error: r.error }) });
  };
  return (
    <div className="ac-row">
      <button type="button" className="ac-btn" disabled={!session || !on} onClick={() => void run()}><Icon name="share" /> {tr('settings.export')}</button>
      <span role="status" className={msg?.ok === false ? 'ac-err' : 'ac-muted'}>
        {msg?.text ?? (!session ? tr('settings.exportNone') : !on ? tr('settings.exportOff') : '')}
      </span>
    </div>
  );
}

/** Settings: opt-in integrations (all off by default) and explicit exports. */
export function SettingsView() {
  const tr = useT();
  const deps = useDeps();
  const list = useSel((s) => s.integrations);
  const status = useSel((s) => s.integrationsStatus);
  useEffect(() => { void refreshIntegrations(deps); }, []);
  return (
    <main className="ac-settings">
      <AppearancePanel />
      <header className="ac-settings-intro">
        <h2 className="ac-display"><Icon name="lock" size={22} /> {tr('settings.title')}</h2>
        <p>{tr('settings.intro')}</p>
        {status === 'error' ? <p className="ac-callout ac-callout-warn">{tr('settings.offline')}</p> : null}
      </header>
      <div className="ac-int-grid">
        {list.map((i) => <IntegrationCard key={i.id} status={i} />)}
      </div>
      <section className="ac-panel" aria-label={tr('settings.export')}>
        <OtelExportButton />
      </section>
    </main>
  );
}
