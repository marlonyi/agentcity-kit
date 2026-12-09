import type { AgentEvent } from '@agent-city/spec';

/**
 * Real verification of lessons (principle 5). An agent saying `verified: true` is not enough: the engine looks in the
 * events it recorded itself for a passing test run, and refuses the lesson if there is none or if a later run failed.
 */

/** How far back a passing test run counts as proof for a new lesson. */
export const PROOF_WINDOW_MS = 60 * 60 * 1000;

/** Runner at the start of a command segment, optionally behind env assignments or a launcher (npx, uv run...). */
const TEST_SEGMENT = new RegExp(
  String.raw`^(?:[A-Za-z_][A-Za-z0-9_]*=\S*\s+)*(?:(?:npx|bunx|pnpm\s+exec|pnpm\s+dlx|yarn\s+dlx|uv\s+run|poetry\s+run|pipenv\s+run)\s+)?` +
    '(?:' + [
      String.raw`(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?test\b`, String.raw`(?:vitest|jest|mocha|ava|cypress\s+run|playwright\s+test)\b`,
      String.raw`(?:pytest|tox|nox)\b`, String.raw`python3?\s+-m\s+(?:pytest|unittest)\b`,
      String.raw`(?:cargo|go|dotnet|mix|deno|swift|flutter)\s+test\b`, String.raw`(?:mvn|gradle|\.?/?gradlew)\b.*\btest\b`,
      String.raw`(?:rspec|phpunit|pest)\b`, String.raw`make\s+(?:test|check)\b`, String.raw`turbo\s+(?:run\s+)?test\b`,
    ].join('|') + ')',
  'i',
);

/** A failure would be hidden: `|| true`, `|| exit 0`, `; exit 0`, `|| :`. */
const MASKED = /\|\|\s*(?:true|:|exit\s+0)\b|;\s*exit\s+0\b/i;

/**
 * True when the shell command really runs a test suite: some segment (split on && ; || | and new lines) starts with
 * a test runner, and the exit code is not masked. `grep pytest .` or `echo pnpm test` do not count.
 */
export function isTestCommand(target: string | undefined): boolean {
  if (typeof target !== 'string' || MASKED.test(target)) return false;
  return target
    .split(/&&|\|\||;|\||\n/)
    .map((seg) => seg.trim().replace(/^cd\s+\S+\s*$/, ''))
    .some((seg) => TEST_SEGMENT.test(seg));
}

const SHELL_ACTIONS = /^(?:bash|shell|powershell|exec|run|terminal|command|run_terminal_cmd|run_shell_command|local_shell)/i;

/** Build, typecheck, and lint runners whose pass/fail also yields verified engineering lessons. */
const CHECK_SEGMENT = new RegExp(
  String.raw`^(?:[A-Za-z_][A-Za-z0-9_]*=\S*\s+)*(?:(?:npx|bunx|pnpm\s+exec|pnpm\s+dlx|yarn\s+dlx)\s+)?` +
    '(?:' + [
      String.raw`(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?(?:build|typecheck|check|lint)\b`,
      String.raw`(?:tsc|tsc\.cmd|next|next\.cmd|vite|eslint|eslint\.cmd|biome|ruff|mypy|flake8)\b`,
      String.raw`(?:cargo|go|dotnet)\s+(?:build|check|vet|clippy)\b`,
      String.raw`(?:turbo)\s+(?:run\s+)?(?:build|typecheck|lint)\b`,
    ].join('|') + ')',
  'i',
);

/** True when the command runs tests OR a build/typecheck/lint verifier (unmasked exit code). */
export function isVerificationCommand(target: string | undefined): boolean {
  if (isTestCommand(target)) return true;
  if (typeof target !== 'string' || MASKED.test(target)) return false;
  return target
    .split(/&&|\|\||;|\||\n/)
    .map((seg) => seg.trim().replace(/^(?:cd|Push-Location|Pop-Location)\s+\S+\s*$/i, ''))
    .some((seg) => CHECK_SEGMENT.test(seg) || /node_modules[\\/]\.bin[\\/](?:tsc|next|eslint|vitest)/i.test(seg));
}

/**
 * A finished step, observed by a hook or an instrumented agent, that ran tests. Steps the model reports about itself
 * through the MCP server (`source.channel: 'mcp'`) never count: an agent must not be able to vouch for itself.
 */
export function isTestRun(ev: AgentEvent): boolean {
  if (ev.kind !== 'step.end' || !ev.step) return false;
  if ((ev.source as { channel?: unknown }).channel === 'mcp') return false;
  if (ev.step.category === 'test') return true;
  return ev.step.category === 'execute' && SHELL_ACTIONS.test(ev.step.action) && isTestCommand(ev.step.target);
}

/** True for test runs OR build/typecheck/lint checks observed by a hook (never self-reported over MCP). */
export function isVerificationRun(ev: AgentEvent): boolean {
  if (isTestRun(ev)) return true;
  if (ev.kind !== 'step.end' || !ev.step) return false;
  if ((ev.source as { channel?: unknown }).channel === 'mcp') return false;
  return ev.step.category === 'execute' && SHELL_ACTIONS.test(ev.step.action) && isVerificationCommand(ev.step.target);
}

export type Proof = { eventId: string; ts: string; sessionId: string; command: string };
export type Verification = { ok: true; proof: Proof } | { ok: false; reason: 'no-test-run' | 'last-test-failed' };

/**
 * Looks for proof among recorded events: the latest test run of the same project (or the same session) within the
 * window must have passed. Sessions are matched by project because an MCP server and the hooks of one agent may carry
 * different session ids.
 */
export function verifyFromEvents(
  events: readonly AgentEvent[],
  scope: { sessionId?: string; project?: string },
  now = Date.now(),
): Verification {
  const relevant = events.filter((ev) => {
    if (!isTestRun(ev)) return false;
    const t = Date.parse(ev.ts);
    if (!Number.isFinite(t) || now - t > PROOF_WINDOW_MS || t - now > 60_000) return false;
    if (scope.sessionId && ev.session.id === scope.sessionId) return true;
    return !!scope.project && ev.session.project === scope.project;
  });
  if (relevant.length === 0) return { ok: false, reason: 'no-test-run' };
  const last = relevant.reduce((a, b) => (Date.parse(b.ts) >= Date.parse(a.ts) ? b : a));
  if (last.step?.status !== 'ok') return { ok: false, reason: 'last-test-failed' };
  return {
    ok: true,
    proof: { eventId: last.id, ts: last.ts, sessionId: last.session.id, command: (last.step.target ?? last.step.action).slice(0, 160) },
  };
}

/** Evidence text with the engine's own seal appended. */
export function sealEvidence(evidence: string, proof: Proof): string {
  return `${evidence.trim()}\n— verificado por AgentCity: \`${proof.command}\` ok (${proof.ts}, evento ${proof.eventId})`;
}
