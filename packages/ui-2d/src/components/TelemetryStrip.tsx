import { formatTokens, modelSummary, savings, selectSelectedSession } from '@agent-city/ui-core';
import { useT } from '../context.js';

const LED_SEGMENTS = 20;

type SelectedSession = ReturnType<typeof selectSelectedSession>;

/**
 * Hardware-style 20-segment LED VU meter for live session token consumption,
 * budget headroom, and estimated savings vs all-Opus.
 */
export function TelemetryStrip({ session }: { session: SelectedSession }) {
  const tr = useT();
  const usage = session?.usage;
  if (!usage) return null;

  const budgetUsed = usage.budgetUsed ?? usage.total;
  const pct = usage.budget ? Math.min(100, Math.round((budgetUsed / usage.budget) * 100)) : undefined;
  // When no budget is set, render a calibrated logarithmic activity fill up to 200k tokens
  const fillRatio = usage.budget
    ? Math.min(1, budgetUsed / usage.budget)
    : Math.min(1, Math.log10(Math.max(1, usage.total) + 1) / 5.5);
  const lit = Math.max(usage.total > 0 ? 1 : 0, Math.round(fillRatio * LED_SEGMENTS));
  const saved = savings([usage]);

  return (
    <div className="ac-telemetry" data-testid="usage-total">
      <div className="ac-tel-top">
        <div>
          <span className="ac-tel-value">Σ {formatTokens(usage.total)}</span>
          <span className="ac-tel-unit">tokens</span>
        </div>
        {saved.savedUsd > 0 ? (
          <span className="ac-pill ac-pill-on">
            −{saved.savedPct}% {saved.providers.length === 1 && saved.providers[0] === 'google' ? 'vs Pro' : saved.providers.length === 1 && saved.providers[0] === 'openai' ? 'vs Frontier' : 'vs Opus'}
          </span>
        ) : pct !== undefined ? (
          <span className={pct >= 80 ? 'ac-pill ac-pill-signal' : 'ac-pill'}>
            {tr('budget.line', { pct, budget: formatTokens(usage.budget!) })}
          </span>
        ) : null}
      </div>

      <div className="ac-led-meter" aria-hidden="true">
        {Array.from({ length: LED_SEGMENTS }, (_, i) => {
          const on = i < lit;
          const level = !on ? '' : i >= 16 ? ' ac-led-hot' : i >= 12 ? ' ac-led-warn' : ' ac-led-ok';
          return <span key={i} className={`ac-led-seg${level}`} />;
        })}
      </div>

      <div className="ac-tel-meta">
        <span>{modelSummary(usage)}</span>
        {pct !== undefined && saved.savedUsd > 0 ? (
          <span>{tr('budget.line', { pct, budget: formatTokens(usage.budget!) })}</span>
        ) : null}
      </div>
    </div>
  );
}
