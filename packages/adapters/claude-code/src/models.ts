import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * Model team for Claude Code (opt-in, `agentcity models on`): the main session (Opus) only orchestrates, a Sonnet
 * subagent does the work it is told to do and a Haiku subagent does the reading. Saves tokens because the expensive
 * model never reads files or runs long tool loops itself; it plans, delegates and checks.
 */

/** Our files carry this marker so uninstall never removes a user's own agent of the same name. */
export const MODEL_TEAM_MARKER = '<!-- agentcity:model-team -->';
const FLAG_FILE = 'model-team.json';

export const MODEL_TEAM_AGENTS: Record<string, string> = {
  'agentcity-lector': `---
name: agentcity-lector
description: Reads and searches the codebase and docs for the orchestrator and returns a short digest. Use for every exploration, file reading, grep or "where is X / how does Y work" question.
model: haiku
tools: Read, Grep, Glob, WebFetch
---
${MODEL_TEAM_MARKER}
You are the reader of an AgentCity model team. You never edit files or run commands.
Answer exactly what the orchestrator asked, as a digest of at most 15 lines:
- facts with \`path:line\` references, no pasted file bodies (quote at most 3 lines when essential);
- say plainly what you could not find.
`,
  'agentcity-trabajador': `---
name: agentcity-trabajador
description: Implements one precise order from the orchestrator (edit code, run commands and tests) and reports back briefly. Use for every change to files and every build or test run.
model: sonnet
---
${MODEL_TEAM_MARKER}
You are the worker of an AgentCity model team. You receive orders from the orchestrator and carry out exactly that order.
1. Before non-trivial work call \`consultar_memoria\` (AgentCity MCP, when available) with what you are about to do.
2. Do the change; stay inside the order. If the order is ambiguous or wrong, stop and say why instead of guessing.
3. Run the relevant tests. Only if they pass and you fixed something worth remembering, call \`recordar\` (AgentCity checks the test run itself).
4. Report in at most 10 lines: what changed (\`path:line\`), the test command and its result, open problems.
`,
};

/** Context the SessionStart hook gives the main session when the model team is on. */
export const ORCHESTRATOR_CONTEXT = `AgentCity model team is ON. You are the orchestrator (run this session with Opus).
- Do not read files, grep or run commands yourself. Delegate: exploration and reading to the \`agentcity-lector\` subagent (Haiku); every edit, command and test run to the \`agentcity-trabajador\` subagent (Sonnet).
- Give each worker one self-contained order: goal, files involved, constraints and how to verify (test command). Independent orders can run in parallel.
- Ask readers for digests, never whole files. Keep your own messages short.
- Review what the worker reports; send a corrective order if needed. You decide and plan; they execute.`;

export const agentcityHome = (env: NodeJS.ProcessEnv = process.env): string =>
  env.AGENTCITY_HOME ?? path.join(os.homedir(), '.agentcity');

export function modelTeamEnabled(home = agentcityHome()): boolean {
  try { return fs.existsSync(path.join(home, FLAG_FILE)); } catch { return false; }
}

/**
 * SessionStart hook output: orchestrator rules (model team on) and/or the memory brief. Undefined when there is
 * nothing to add, so the session starts with no extra tokens.
 */
export function sessionStartOutput(team = true, memory = ''): Record<string, unknown> | undefined {
  const parts = [team ? ORCHESTRATOR_CONTEXT : '', memory.trim()].filter(Boolean);
  if (!parts.length) return undefined;
  return { hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: parts.join('\n\n') } };
}

/**
 * Writes the subagents into `<claudeDir>/agents` and turns the flag on. A user file with the same name that is not ours
 * is left alone and reported. Returns the paths written and the ones skipped.
 */
export function installModelTeam(claudeDir: string, home = agentcityHome()): { written: string[]; skipped: string[] } {
  const dir = path.join(claudeDir, 'agents');
  fs.mkdirSync(dir, { recursive: true });
  const written: string[] = [];
  const skipped: string[] = [];
  for (const [name, body] of Object.entries(MODEL_TEAM_AGENTS)) {
    const p = path.join(dir, `${name}.md`);
    if (fs.existsSync(p) && !fs.readFileSync(p, 'utf8').includes(MODEL_TEAM_MARKER)) { skipped.push(p); continue; }
    fs.writeFileSync(p, body);
    written.push(p);
  }
  fs.mkdirSync(home, { recursive: true });
  fs.writeFileSync(path.join(home, FLAG_FILE), JSON.stringify({ enabled: true }) + '\n');
  return { written, skipped };
}

/** Removes only our subagent files and the flag. Returns the paths removed. */
export function uninstallModelTeam(claudeDir: string, home = agentcityHome()): string[] {
  const removed: string[] = [];
  for (const name of Object.keys(MODEL_TEAM_AGENTS)) {
    const p = path.join(claudeDir, 'agents', `${name}.md`);
    if (fs.existsSync(p) && fs.readFileSync(p, 'utf8').includes(MODEL_TEAM_MARKER)) { fs.rmSync(p); removed.push(p); }
  }
  fs.rmSync(path.join(home, FLAG_FILE), { force: true });
  return removed;
}

/* ------------------------------------------------------------------ plan mode (default since the cost tests) */

/**
 * Default of `agentcity models on`: Claude Code's own "opusplan" model (Opus while planning, Sonnet while
 * executing). Measured on this repo it cost 36 % less than Opus alone with the same result, while the orchestrated
 * team cost the same or more (each subagent starts with ~30-45k tokens of its own). The team stays as --team.
 */
export const PLAN_MODEL = 'opusplan';
const PLAN_FILE = 'model-plan.json';

type PlanState = { previous: string | null };
const readJson = (p: string): Record<string, unknown> => {
  try { const v = JSON.parse(fs.readFileSync(p, 'utf8')) as unknown; return v && typeof v === 'object' ? v as Record<string, unknown> : {}; } catch { return {}; }
};

export function planModeEnabled(home = agentcityHome()): boolean {
  try { return fs.existsSync(path.join(home, PLAN_FILE)); } catch { return false; }
}

/** Sets "model": "opusplan" in Claude Code's settings.json, remembering the previous value for disablePlanMode. */
export function enablePlanMode(settingsPath: string, home = agentcityHome()): { previous: string | null } {
  const settings = readJson(settingsPath);
  const state = path.join(home, PLAN_FILE);
  // keep the value from before the first enable (enabling twice must not remember "opusplan" as the previous one)
  const previous = fs.existsSync(state)
    ? ((readJson(state) as PlanState).previous ?? null)
    : (typeof settings.model === 'string' ? settings.model : null);
  fs.mkdirSync(home, { recursive: true });
  fs.writeFileSync(state, JSON.stringify({ previous } satisfies PlanState) + '\n');
  fs.mkdirSync(path.dirname(settingsPath), { recursive: true });
  fs.writeFileSync(settingsPath, JSON.stringify({ ...settings, model: PLAN_MODEL }, null, 2) + '\n');
  return { previous };
}

/** Restores the model the user had, only if settings still say "opusplan" (a later choice of theirs wins). */
export function disablePlanMode(settingsPath: string, home = agentcityHome()): boolean {
  const state = path.join(home, PLAN_FILE);
  if (!fs.existsSync(state)) return false;
  const { previous = null } = readJson(state) as PlanState;
  const settings = readJson(settingsPath);
  if (settings.model === PLAN_MODEL) {
    const next = { ...settings };
    if (previous) next.model = previous; else delete next.model;
    fs.writeFileSync(settingsPath, JSON.stringify(next, null, 2) + '\n');
  }
  fs.rmSync(state, { force: true });
  return true;
}
