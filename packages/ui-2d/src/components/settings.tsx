import { useEffect, useMemo, useState, type FormEvent } from 'react';
import type { IntegrationId, IntegrationStatus, Policy, PolicyAction } from '@agent-city/spec';
import {
  exportSessionOtel, formatTokens, getCurrentClient, integrationActive, refreshIntegrations, saveIntegration,
  selectSelectedSession, sessionsOf,
} from '@agent-city/ui-core';
import { useCtx, useSel, useT } from '../context.js';
import { Icon, ToolIcon, type UiIconName } from './icons.js';
import { AppearancePanel } from './appearance.js';
import { UiCheckbox, UiInputField, UiSelectField } from '../ui/primitives.js';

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
        <UiInputField
          id={inputId}
          label={tr(`settings.${id}.target`)}
          value={target}
          onChange={(e) => { setTarget(e.target.value); setMsg(undefined); }}
          placeholder={id === 'github' ? 'owner/repo' : id === 'slack' ? 'https://hooks.slack.com/services/…' : 'http://127.0.0.1:4318'}
        />
        {!status.enabled ? (
          <UiCheckbox checked={ack} onCheckedChange={setAck} label={tr('settings.confirm')} />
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

const BUDGET_PRESETS: { label: string; value: number | null }[] = [
  { label: 'Sin límite', value: null },
  { label: '500K', value: 500_000 },
  { label: '1M', value: 1_000_000 },
  { label: '2M', value: 2_000_000 },
  { label: '5M', value: 5_000_000 },
];

/** Per-session token budget control backed by GET/PUT /budget. */
function BudgetPanel() {
  const lang = useSel((s) => s.lang);
  const { client } = useDeps();
  const [limit, setLimit] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    void client?.getBudget?.().then((b) => setLimit(b.sessionTokens)).catch(() => undefined);
  }, [client]);

  const apply = async (value: number | null) => {
    if (!client?.setBudget || busy) return;
    setBusy(true);
    setMsg('');
    try {
      const saved = await client.setBudget(value);
      setLimit(saved.sessionTokens);
      setMsg(saved.sessionTokens
        ? (lang === 'es' ? `Presupuesto fijado en ${formatTokens(saved.sessionTokens)} tokens por sesión.` : `Budget set to ${formatTokens(saved.sessionTokens)} tokens per session.`)
        : (lang === 'es' ? 'Presupuesto desactivado (sin límite).' : 'Budget disabled (unlimited).'));
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="ac-panel" aria-labelledby="ac-budget-h">
      <div className="ac-row ac-panel-head">
        <h2 id="ac-budget-h">{lang === 'es' ? 'Presupuesto de tokens por sesión' : 'Per-session token budget'}</h2>
        <span className={limit ? 'ac-pill ac-pill-signal' : 'ac-pill'}>
          {limit ? formatTokens(limit) : (lang === 'es' ? 'Sin límite' : 'Unlimited')}
        </span>
      </div>
      <p className="ac-muted ac-help">
        {lang === 'es'
          ? 'Avisa al llegar al 80 % y frena nuevas llamadas al alcanzar el 100 % para evitar gastos inesperados.'
          : 'Warns at 80% and blocks further tool calls at 100% to prevent runaway token spend.'}
      </p>
      <div className="ac-row" style={{ flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
        {BUDGET_PRESETS.map((p) => {
          const active = limit === p.value;
          const lbl = p.value === null ? (lang === 'es' ? 'Sin límite' : 'Unlimited') : p.label;
          return (
            <button
              key={lbl}
              type="button"
              className={active ? 'ac-btn ac-btn-small ac-sel' : 'ac-btn ac-btn-small'}
              disabled={busy || !client?.setBudget}
              onClick={() => void apply(p.value)}
            >
              {lbl}
            </button>
          );
        })}
      </div>
      {msg ? <p role="status" className="ac-muted ac-small" style={{ marginTop: 8 }}>{msg}</p> : null}
    </section>
  );
}

/** Visual Policy Manager backed by GET/PUT /policies (allow / ask / deny). */
function PoliciesPanel() {
  const lang = useSel((s) => s.lang);
  const { client } = useDeps();
  const [list, setList] = useState<Policy[]>([]);
  const [decision, setDecision] = useState<PolicyAction>('ask');
  const [target, setTarget] = useState('');
  const [desc, setDesc] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    void client?.listPolicies?.().then(setList).catch(() => undefined);
  }, [client]);

  const persist = async (next: Policy[], note: string) => {
    if (!client?.savePolicies || busy) return;
    setBusy(true);
    try {
      await client.savePolicies(next);
      setList(next);
      setMsg(note);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (!target.trim()) return;
    const item: Policy = {
      id: `ui-${Date.now().toString(36)}`,
      decision,
      target: target.trim(),
      ...(desc.trim() ? { description: desc.trim() } : {}),
      enabled: true,
    };
    await persist([...list, item], lang === 'es' ? 'Política guardada.' : 'Policy saved.');
    setTarget('');
    setDesc('');
  };

  const toggle = (id: string) => {
    const next = list.map((p) => (p.id === id ? { ...p, enabled: p.enabled === false } : p));
    void persist(next, lang === 'es' ? 'Política actualizada.' : 'Policy updated.');
  };

  const remove = (id: string) => {
    const next = list.filter((p) => p.id !== id);
    void persist(next, lang === 'es' ? 'Política eliminada.' : 'Policy removed.');
  };

  const decisionLabel = (d: PolicyAction) =>
    lang === 'es'
      ? (d === 'deny' ? 'BLOQUEAR' : d === 'ask' ? 'PEDIR PERMISO' : 'PERMITIR')
      : d.toUpperCase();

  const friendlyTitle = (p: Policy): string => {
    const raw = (p.description ?? '').trim();
    if (lang === 'es') {
      if (/secret files/i.test(raw)) return 'Proteger archivos secretos (.env, claves, credenciales)';
      if (/destructive commands/i.test(raw)) return 'Proteger contra comandos destructivos (rm -rf, git push --force, drop table…)';
      if (/default|everything else|allow all/i.test(raw) || (!raw && p.decision === 'allow' && !p.target)) {
        return 'Permitir el resto de acciones normales';
      }
    }
    if (raw) return raw;
    if (p.target) return `${decisionLabel(p.decision)}: ${p.target}`;
    return lang === 'es' ? 'Regla general por defecto' : 'Default fallback rule';
  };

  return (
    <section className="ac-panel" aria-labelledby="ac-pol-h">
      <div className="ac-row ac-panel-head">
        <h2 id="ac-pol-h"><Icon name="lock" size={14} /> {lang === 'es' ? 'Políticas de seguridad (Pre-Tool)' : 'Security policies (Pre-Tool)'}</h2>
        <span className="ac-pill">{list.filter((p) => p.enabled !== false).length} {lang === 'es' ? 'activas' : 'active'}</span>
      </div>
      <p className="ac-muted ac-help">
        {lang === 'es'
          ? 'Reglas evaluadas antes de cada comando o edición de archivo: permitir, pedir aprobación o bloquear.'
          : 'Rules evaluated before every shell command or file edit: allow, ask for approval, or deny.'}
      </p>
      {list.length > 0 ? (
        <ul className="ac-list" style={{ marginTop: 8, marginBottom: 12 }}>
          {list.map((p) => (
            <li key={p.id} className="ac-item" style={{ opacity: p.enabled === false ? 0.55 : 1 }}>
              <div className="ac-row" style={{ justifyContent: 'space-between', gap: 10, alignItems: 'center' }}>
                <div className="ac-row" style={{ gap: 8, minWidth: 0, flexWrap: 'wrap' }}>
                  <span className={`ac-badge ${p.decision === 'deny' ? 'ac-st-error' : p.decision === 'ask' ? 'ac-st-waiting' : 'ac-st-ok'}`}>
                    {decisionLabel(p.decision)}
                  </span>
                  <strong style={{ fontSize: 13 }}>{friendlyTitle(p)}</strong>
                </div>
                <div className="ac-row" style={{ gap: 5, flexShrink: 0 }}>
                  <button type="button" className="ac-btn ac-btn-small" disabled={busy} onClick={() => toggle(p.id)}>
                    {p.enabled === false ? (lang === 'es' ? 'Activar' : 'Enable') : (lang === 'es' ? 'Pausar' : 'Disable')}
                  </button>
                  <button type="button" className="ac-btn ac-btn-small ac-deny" disabled={busy} onClick={() => remove(p.id)}>
                    <Icon name="x" size={11} />
                  </button>
                </div>
              </div>
              {(p.target || p.action || p.category) ? (
                <details style={{ marginTop: 6 }}>
                  <summary className="ac-muted ac-small" style={{ cursor: 'pointer' }}>
                    {lang === 'es' ? 'Ver patrón técnico' : 'Show technical pattern'}
                  </summary>
                  <div className="ac-row" style={{ gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                    {p.category ? <span className="ac-pill">{p.category}</span> : null}
                    {p.action ? <span className="ac-pill">{p.action}</span> : null}
                    {p.target ? <code style={{ wordBreak: 'break-all', fontSize: 11 }}>{p.target}</code> : null}
                  </div>
                </details>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      <form className="ac-row" style={{ flexWrap: 'wrap', gap: 8, alignItems: 'flex-end' }} onSubmit={(e) => void add(e)}>
        <UiSelectField
          label={lang === 'es' ? 'Decisión' : 'Decision'}
          value={decision}
          onChange={(e) => setDecision(e.target.value as PolicyAction)}
        >
          <option value="ask">{lang === 'es' ? 'Pedir aprobación (ask)' : 'Ask approval'}</option>
          <option value="deny">{lang === 'es' ? 'Bloquear (deny)' : 'Deny'}</option>
          <option value="allow">{lang === 'es' ? 'Permitir (allow)' : 'Allow'}</option>
        </UiSelectField>
        <UiInputField
          className="ac-grow"
          label={lang === 'es' ? 'Patrón objetivo (regex)' : 'Target pattern (regex)'}
          placeholder="git push --force|rm -rf"
          value={target}
          onChange={(e) => setTarget(e.target.value)}
        />
        <UiInputField
          className="ac-grow"
          label={lang === 'es' ? 'Descripción (opcional)' : 'Description (optional)'}
          placeholder={lang === 'es' ? 'Confirmar antes de borrar' : 'Confirm before deleting'}
          value={desc}
          onChange={(e) => setDesc(e.target.value)}
        />
        <button type="submit" className="ac-btn ac-allow" disabled={busy || !target.trim() || !client?.savePolicies}>
          {lang === 'es' ? 'Añadir regla' : 'Add rule'}
        </button>
      </form>
      {msg ? <p role="status" className="ac-muted ac-small" style={{ marginTop: 6 }}>{msg}</p> : null}
    </section>
  );
}

/** Shows connected AI ecosystems detected in sessions & the 3-tier orchestration lineup. */
function EcosystemPanel() {
  const lang = useSel((s) => s.lang);
  const sessions = useSel(sessionsOf);
  const tools = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of sessions) counts.set(s.tool, (counts.get(s.tool) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [sessions]);

  const matrix = [
    { name: 'Anthropic (Claude Code)', t1: 'Opus 5.5', t2: 'Sonnet 5.5', t3: 'Haiku 5.5' },
    { name: 'OpenAI (Codex / Cursor)', t1: 'GPT-6.2 Astra', t2: 'GPT-6.2 Sol', t3: 'GPT-6 Luna' },
    { name: 'Google (Antigravity / Gemini)', t1: 'Gemini 4 Carbon', t2: 'Gemini 4 Neon', t3: 'Gemini 4 Hydrogen' },
  ];

  return (
    <section className="ac-panel" aria-labelledby="ac-eco-h">
      <div className="ac-row ac-panel-head">
        <h2 id="ac-eco-h">{lang === 'es' ? 'Ecosistema conectado y Matriz 3-Tier' : 'Connected Ecosystem & 3-Tier Matrix'}</h2>
        <span className="ac-pill">{tools.length} {lang === 'es' ? 'entornos' : 'tools'}</span>
      </div>
      {tools.length > 0 ? (
        <div className="ac-row" style={{ flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
          {tools.map(([tool, n]) => (
            <span key={tool} className="ac-pill" style={{ gap: 6 }}>
              <ToolIcon tool={tool} size={13} />
              <strong>{tool}</strong>
              <span className="ac-muted">{n}</span>
            </span>
          ))}
        </div>
      ) : null}
      <div className="ac-eco-grid">
        {matrix.map((m) => (
          <div key={m.name} className="ac-eco-card">
            <span className="ac-eyebrow">{m.name}</span>
            <div className="ac-eco-tiers">
              <span><strong>1.</strong> {m.t1}</span>
              <span><strong>2.</strong> {m.t2}</span>
              <span><strong>3.</strong> {m.t3}</span>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

/** Settings: Appearance, Budget, Policies, Connected Ecosystem, and opt-in Integrations. */
export function SettingsView() {
  const tr = useT();
  const deps = useDeps();
  const list = useSel((s) => s.integrations);
  const status = useSel((s) => s.integrationsStatus);
  useEffect(() => { void refreshIntegrations(deps); }, []);
  return (
    <main className="ac-settings">
      <AppearancePanel />
      <BudgetPanel />
      <PoliciesPanel />
      <EcosystemPanel />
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
