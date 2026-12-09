import { useMemo } from 'react';
import NumberFlow from '@number-flow/react';
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Activity, Cpu, Layers, TrendingDown } from 'lucide-react';
import {
  CATEGORY_COLORS,
  PROVIDER_LABEL,
  TIER_LABEL,
  TIER_ORDER,
  classifyModel,
  formatTokens,
  formatUsd,
  savings,
  selectAgents,
  selectSelectedSession,
  selectTimeline,
  sessionsOf,
} from '@agent-city/ui-core';
import { useSel, useT } from '../context.js';

const TIER_COLORS: Record<string, string> = {
  opus: '#FF4F00',
  sonnet: '#0B69A3',
  haiku: '#0E7C47',
  other: '#7F7B72',
};

const CAN_ANIMATE =
  typeof window !== 'undefined' &&
  typeof navigator !== 'undefined' &&
  !/jsdom/i.test(navigator.userAgent);

function LiveNumber({ value, suffix = '' }: { value: number; suffix?: string }) {
  if (!CAN_ANIMATE) return <span>{value.toLocaleString()}{suffix}</span>;
  return <NumberFlow value={value} suffix={suffix} />;
}

/**
 * Architectural top-of-stage Telemetry Deck:
 * - Animated KPI counters powered by @number-flow/react
 * - Live Recharts bar visualization (Token distribution by model tier, or live step activity by category)
 */
export function TokenTelemetryDeck() {
  const tr = useT();
  const lang = useSel((s) => s.lang);
  const session = useSel(selectSelectedSession);
  const sessions = useSel(sessionsOf);
  const agents = useSel(selectAgents);
  const timeline = useSel(selectTimeline);

  const usage = session?.usage;
  const saved = useMemo(
    () => savings(usage ? [usage] : sessions.map((s) => s.usage)),
    [usage, sessions],
  );

  const activeAgents = useMemo(
    () => agents.filter((a) => a.activity.kind === 'step' || a.activity.kind === 'waiting').length,
    [agents],
  );
  const totalErrors = useMemo(
    () => agents.reduce((acc, a) => acc + a.errorCount, 0),
    [agents],
  );

  const sessionModels = useMemo(() => {
    const counts = new Map<string, { value: number; color: string; provider: string }>();
    const provColor: Record<string, string> = {
      anthropic: '#D97757',
      openai: '#10A37F',
      google: '#3B82F6',
      other: '#FF4F00',
    };
    for (const a of agents) {
      if (!a.model) continue;
      const profile = classifyModel(a.model);
      const prev = counts.get(profile.label);
      const steps = Math.max(1, a.stepCount);
      counts.set(profile.label, {
        value: (prev?.value ?? 0) + steps,
        color: provColor[profile.provider] ?? '#FF4F00',
        provider: PROVIDER_LABEL[profile.provider],
      });
    }
    return counts;
  }, [agents]);

  const chartData = useMemo(() => {
    if (usage && usage.total > 0) {
      // Group by classified model label (supports Anthropic, OpenAI, and Google Gemini cleanly)
      if (usage.agents.length > 0) {
        const byLabel = new Map<string, { value: number; color: string }>();
        const bandColor = { frontier: '#FF4F00', balanced: '#0B69A3', fast: '#0E7C47' } as const;
        for (const a of usage.agents) {
          if (a.tokens <= 0) continue;
          const profile = classifyModel(a.model, a.tier);
          const prev = byLabel.get(profile.label);
          byLabel.set(profile.label, {
            value: (prev?.value ?? 0) + a.tokens,
            color: bandColor[profile.band],
          });
        }
        if (byLabel.size > 0) {
          return [...byLabel.entries()].map(([name, d]) => ({
            name,
            value: d.value,
            display: formatTokens(d.value),
            color: d.color,
          }));
        }
      }
      return TIER_ORDER
        .filter((t) => (usage.byTier[t] ?? 0) > 0)
        .map((t) => ({
          name: TIER_LABEL[t],
          value: usage.byTier[t] ?? 0,
          display: formatTokens(usage.byTier[t] ?? 0),
          color: TIER_COLORS[t] ?? '#7F7B72',
        }));
    }
    if (sessionModels.size > 0) {
      return [...sessionModels.entries()].map(([name, d]) => ({
        name,
        value: d.value,
        display: String(d.value),
        color: d.color,
      }));
    }
    const counts = new Map<string, number>();
    for (const e of timeline) {
      if (!e.category) continue;
      counts.set(e.category, (counts.get(e.category) ?? 0) + 1);
    }
    return [...counts.entries()].map(([cat, count]) => ({
      name: tr(`cat.${cat}`),
      value: count,
      display: String(count),
      color: CATEGORY_COLORS[cat as keyof typeof CATEGORY_COLORS] ?? '#FF4F00',
    }));
  }, [usage, sessionModels, timeline, tr]);

  const hasUsage = !!usage && usage.total > 0;
  const chartTitle = hasUsage
    ? (lang === 'es' ? 'TOKENS POR MODELO' : 'TOKENS BY MODEL')
    : sessionModels.size > 0
      ? (lang === 'es' ? 'MODELOS EN ESTA SESIÓN' : 'MODELS IN THIS SESSION')
      : (lang === 'es' ? 'ACTIVIDAD POR CATEGORÍA' : 'ACTIVITY BY CATEGORY');

  const baselineLabel =
    saved.providers.length === 1 && saved.providers[0] === 'openai'
      ? (lang === 'es' ? 'AHORRO VS FRONTIER' : 'SAVED VS FRONTIER')
      : saved.providers.length === 1 && saved.providers[0] === 'google'
        ? (lang === 'es' ? 'AHORRO VS PRO' : 'SAVED VS PRO')
        : saved.providers.length > 1
          ? (lang === 'es' ? 'AHORRO MULTIMODELO' : 'MULTI-MODEL SAVED')
          : (lang === 'es' ? 'AHORRO VS OPUS' : 'SAVED VS OPUS');

  const activeProviders = [...new Set([...sessionModels.values()].map((m) => m.provider))];
  const providerTag = activeProviders.length > 0
    ? activeProviders.join(' + ')
    : saved.providers.length > 0
      ? saved.providers.map((p) => PROVIDER_LABEL[p]).join(' + ')
      : undefined;

  return (
    <section className="ac-deck" aria-label={lang === 'es' ? 'Telemetría en vivo' : 'Live telemetry'}>
      <div className="ac-deck-kpis">
        <div className="ac-kpi">
          <span className="ac-kpi-label">
            <Cpu size={12} aria-hidden="true" />
            {lang === 'es' ? 'TOKENS SESIÓN' : 'SESSION TOKENS'}
          </span>
          <div className="ac-kpi-val">
            {hasUsage ? formatTokens(usage.total) : <LiveNumber value={0} />}
          </div>
          <span className="ac-kpi-sub">
            {usage?.budget
              ? `${Math.round(((usage.budgetUsed ?? usage.total) / usage.budget) * 100)}% / ${formatTokens(usage.budget)}`
              : (providerTag ?? (lang === 'es' ? 'Sin límite fijo' : 'No budget cap'))}
          </span>
          {usage?.budget ? (() => {
            const pct = Math.min(100, Math.round(((usage.budgetUsed ?? usage.total) / usage.budget) * 100));
            const tone = pct >= 100 ? 'var(--err)' : pct >= 80 ? 'var(--signal)' : 'var(--ok)';
            return (
              <div className="ac-budget-bar" aria-hidden="true">
                <span style={{ width: `${pct}%`, background: tone }} />
              </div>
            );
          })() : null}
        </div>

        <div className="ac-kpi">
          <span className="ac-kpi-label">
            <TrendingDown size={12} aria-hidden="true" />
            {baselineLabel}
          </span>
          <div className={saved.savedPct > 0 ? 'ac-kpi-val ac-ok-text' : 'ac-kpi-val'}>
            <LiveNumber value={saved.savedPct} suffix="%" />
          </div>
          <span className="ac-kpi-sub">
            {saved.savedUsd > 0
              ? `${formatUsd(saved.savedUsd)} · ${saved.delegatedPct}% ${lang === 'es' ? 'delegado' : 'delegated'}`
              : (lang === 'es' ? 'Coste base' : 'Baseline cost')}
          </span>
        </div>

        <div className="ac-kpi">
          <span className="ac-kpi-label">
            <Activity size={12} aria-hidden="true" />
            {lang === 'es' ? 'AGENTES ACTIVOS' : 'ACTIVE CREW'}
          </span>
          <div className="ac-kpi-val">
            <LiveNumber value={activeAgents} />
            <span className="ac-kpi-denom">/{agents.length}</span>
          </div>
          <span className="ac-kpi-sub">
            {sessions.length} {lang === 'es' ? (sessions.length === 1 ? 'sesión' : 'sesiones') : (sessions.length === 1 ? 'session' : 'sessions')}
          </span>
        </div>

        <div className="ac-kpi">
          <span className="ac-kpi-label">
            <Layers size={12} aria-hidden="true" />
            {lang === 'es' ? 'EVENTOS' : 'EVENTS'}
          </span>
          <div className="ac-kpi-val">
            <LiveNumber value={timeline.length} />
          </div>
          <span className={totalErrors > 0 ? 'ac-kpi-sub ac-err' : 'ac-kpi-sub'}>
            {totalErrors > 0
              ? `${totalErrors} ${lang === 'es' ? 'errores' : 'errors'}`
              : (lang === 'es' ? '0 errores' : '0 errors')}
          </span>
        </div>
      </div>

      <div className="ac-deck-chart">
        <div className="ac-deck-chart-head">
          <span className="ac-kpi-label">{chartTitle}</span>
          <span className="ac-mono ac-small ac-muted">
            {chartData.length > 0 ? chartData.map((d) => `${d.name} ${d.display}`).slice(0, 3).join(' · ') : '—'}
          </span>
        </div>
        <div className="ac-deck-chart-body">
          {chartData.length > 0 ? (
            <ResponsiveContainer width="100%" height={78}>
              <BarChart data={chartData} margin={{ top: 4, right: 6, left: -24, bottom: 0 }} barCategoryGap="24%">
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 10, fill: 'var(--muted)', fontFamily: 'var(--mono)' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 9, fill: 'var(--muted2)', fontFamily: 'var(--mono)' }}
                  axisLine={false}
                  tickLine={false}
                  width={42}
                />
                <Tooltip
                  cursor={{ fill: 'var(--signal-soft)' }}
                  contentStyle={{
                    background: 'var(--panel2)',
                    border: '1px solid var(--line2)',
                    borderRadius: 6,
                    fontFamily: 'var(--mono)',
                    fontSize: 11,
                    color: 'var(--fg-strong)',
                    padding: '6px 10px',
                    boxShadow: '0 8px 20px rgba(0,0,0,0.18)',
                  }}
                  formatter={(val: unknown) => [hasUsage ? `${formatTokens(Number(val))} tokens` : `${val} steps`, '']}
                />
                <Bar dataKey="value" radius={[4, 4, 0, 0]} maxBarSize={36}>
                  {chartData.map((entry, idx) => (
                    <Cell key={`cell-${idx}`} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div className="ac-deck-chart-empty">
              {lang === 'es' ? 'Esperando telemetría en vivo…' : 'Awaiting live telemetry…'}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
