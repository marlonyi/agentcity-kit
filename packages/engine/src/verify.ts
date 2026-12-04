import type { AgentEvent } from '@agentcity/spec';

/**
 * Real verification of lessons (principle 5). An agent saying `verified: true` is not enough: the engine looks in the
 * events it recorded itself for a passing test run, and refuses the lesson if there is none or if a later run failed.
 */

/** How far back a passing test run counts as proof for a new lesson. */
export const PROOF_WINDOW_MS = 60 * 60 * 1000;

/** Commands that run a test suite, for any language. Matched against the step target (the shell command). */
const TEST_COMMAND = new RegExp(
  [
    String.raw`\b(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?test`, String.raw`\b(?:vitest|jest|mocha|ava|playwright\s+test|cypress\s+run)\b`,
    String.raw`\b(?:pytest|tox|nox)\b`, String.raw`python3?\s+-m\s+(?:pytest|unittest)`, String.raw`\b(?:cargo|go|dotnet|mix|deno|swift)\s+test\b`,
    String.raw`\b(?:mvn|gradle|gradlew|\./gradlew)\b[^\n]*\btest\b`, String.raw`\b(?:rspec|phpunit|pest)\b`, String.raw`\bflutter\s+test\b`,
    String.raw`\bmake\s+(?:test|check)\b`, String.raw`\bturbo\s+(?:run\s+)?test\b`,
  ].join('|'),
  'i',
);

export function isTestCommand(target: string | undefined): boolean {
  return typeof target === 'string' && TEST_COMMAND.test(target);
}

/** A finished step that ran tests (category `test`, or a shell command that runs a test suite). */
export function isTestRun(ev: AgentEvent): boolean {
  if (ev.kind !== 'step.end' || !ev.step) return false;
  return ev.step.category === 'test' || (ev.step.category === 'execute' && isTestCommand(ev.step.target));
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
    if (scope.project) return ev.session.project === scope.project;
    return !scope.sessionId || ev.session.id === scope.sessionId || !ev.session.project;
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
