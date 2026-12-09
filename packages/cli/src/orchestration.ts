import fs from 'node:fs';
import path from 'node:path';
import type { Context } from './context.js';

export const ORCHESTRATION_MARKER = '<!-- agentcity:orchestration -->';
const STATE_FILE = 'orchestration.json';

export type ProviderTiers = {
  provider: string;
  orchestrator: string;
  executor: string;
  reader: string;
};

export const MULTI_MODEL_MATRIX: ProviderTiers[] = [
  { provider: 'Anthropic (Claude Code)', orchestrator: 'claude-opus-5-5', executor: 'claude-sonnet-5-5', reader: 'claude-haiku-5-5' },
  { provider: 'OpenAI (Codex / Cursor)', orchestrator: 'gpt-6.2-astra', executor: 'gpt-6.2-sol', reader: 'gpt-6-luna' },
  { provider: 'Google (Gemini CLI / Antigravity)', orchestrator: 'gemini-4-carbon', executor: 'gemini-4-neon', reader: 'gemini-4-hydrogen' },
];

const ANTIGRAVITY_RULE = `---
trigger: always_on
---
${ORCHESTRATION_MARKER}
# AgentCity 3-Tier Model Orchestration (Google Gemini 4)

Follow AgentCity's 3-tier token-saving orchestration:
1. **Orchestrator / Architect (\`gemini-4-carbon\` / \`pro\`):** plan, design, review, and break down complex multi-file tasks.
2. **Executor / Builder (\`gemini-4-neon\` / \`inherit\`):** implement code changes, run builds, and execute tests.
3. **Reader / Researcher (\`gemini-4-hydrogen\` / \`flash_lite\`):** delegate codebase exploration, file reads, grep searches, and concise digests.

When the \`agentcity\` MCP server is available, report key steps with \`reportar_paso\` (including your active \`model\` id), consult verified lessons with \`consultar_memoria\`, and record test-verified fixes with \`recordar\`.
`;

const CURSOR_RULE = `---
description: AgentCity 3-Tier Multi-Model Orchestration (Frontier orchestrates, Balanced executes, Fast reads/searches)
alwaysApply: true
---
${ORCHESTRATION_MARKER}
# AgentCity 3-Tier Model Orchestration

Minimize token cost by matching task complexity to model tier:
- **Anthropic:** \`claude-opus-5-5\` (plan/orchestrate) -> \`claude-sonnet-5-5\` (code/test) -> \`claude-haiku-5-5\` (read/search/summarize)
- **OpenAI:** \`gpt-6.2-astra\` (plan/orchestrate) -> \`gpt-6.2-sol\` (code/test) -> \`gpt-6-luna\` (read/search/summarize)
- **Google:** \`gemini-4-carbon\` (plan/orchestrate) -> \`gemini-4-neon\` (code/test) -> \`gemini-4-hydrogen\` (read/search/summarize)

Keep diffs focused, request short digests instead of dumping full files, and use AgentCity MCP (\`consultar_memoria\` / \`recordar\`) for test-verified lessons.
`;

const GEMINI_CLI_RULE = `${ORCHESTRATION_MARKER}
# AgentCity 3-Tier Model Orchestration (Gemini CLI)

- **Orchestrate / Plan:** \`gemini-4-carbon\` (or \`gemini-3-pro-preview\`)
- **Execute / Code / Test:** \`gemini-4-neon\` (or \`gemini-3.8-flash\`)
- **Read / Search / Digest:** \`gemini-4-hydrogen\` (or \`gemini-3.5-flash-lite\`)

When routing through the AgentCity local proxy (\`:4318\`), set \`AGENTCITY_PROXY_ROUTE=orchestrate\` and send \`x-agentcity-role: orchestrator | executor | reader\` for automatic model switching and live token telemetry.
`;

const CODEX_RULE = `${ORCHESTRATION_MARKER}
# AgentCity 3-Tier Model Orchestration (OpenAI / Codex CLI)

- **Orchestrate / Plan:** \`gpt-6.2-astra\`
- **Execute / Code / Test:** \`gpt-6.2-sol\`
- **Read / Search / Digest:** \`gpt-6-luna\` (or \`gpt-6.1-terra\`)

When routing through the AgentCity local proxy (\`:4318\`), set \`AGENTCITY_PROXY_ROUTE=orchestrate\` and send \`x-agentcity-role: orchestrator | executor | reader\` for automatic model switching and live token telemetry.
`;

function targetsFor(ctx: Context): { id: string; file: string; content: string }[] {
  const out: { id: string; file: string; content: string }[] = [];
  if (fs.existsSync(path.join(ctx.geminiDir, 'antigravity')) || fs.existsSync(path.join(ctx.geminiDir, 'config'))) {
    out.push({ id: 'antigravity', file: path.join(ctx.geminiDir, 'config', 'rules', 'agentcity-orchestration.md'), content: ANTIGRAVITY_RULE });
  }
  if (fs.existsSync(ctx.geminiDir)) {
    out.push({ id: 'gemini-cli', file: path.join(ctx.geminiDir, 'agentcity-orchestration.md'), content: GEMINI_CLI_RULE });
  }
  if (fs.existsSync(ctx.cursorDir)) {
    out.push({ id: 'cursor', file: path.join(ctx.cursorDir, 'rules', 'agentcity-orchestration.mdc'), content: CURSOR_RULE });
  }
  if (fs.existsSync(ctx.codexDir)) {
    out.push({ id: 'codex', file: path.join(ctx.codexDir, 'agentcity-orchestration.md'), content: CODEX_RULE });
  }
  return out;
}

export function installMultiProviderOrchestration(ctx: Context): { written: string[]; skipped: string[] } {
  const written: string[] = [];
  const skipped: string[] = [];
  for (const t of targetsFor(ctx)) {
    if (fs.existsSync(t.file) && !fs.readFileSync(t.file, 'utf8').includes(ORCHESTRATION_MARKER)) {
      skipped.push(t.file);
      continue;
    }
    fs.mkdirSync(path.dirname(t.file), { recursive: true });
    fs.writeFileSync(t.file, t.content);
    written.push(t.file);
  }
  fs.mkdirSync(ctx.home, { recursive: true });
  fs.writeFileSync(
    path.join(ctx.home, STATE_FILE),
    JSON.stringify({ enabled: true, matrix: MULTI_MODEL_MATRIX, files: written, updatedAt: new Date().toISOString() }, null, 2) + '\n',
  );
  return { written, skipped };
}

export function uninstallMultiProviderOrchestration(ctx: Context): string[] {
  const removed: string[] = [];
  for (const t of targetsFor(ctx)) {
    if (fs.existsSync(t.file) && fs.readFileSync(t.file, 'utf8').includes(ORCHESTRATION_MARKER)) {
      fs.rmSync(t.file);
      removed.push(t.file);
    }
  }
  fs.rmSync(path.join(ctx.home, STATE_FILE), { force: true });
  return removed;
}

export function multiProviderOrchestrationEnabled(home: string): boolean {
  try {
    return fs.existsSync(path.join(home, STATE_FILE));
  } catch {
    return false;
  }
}
