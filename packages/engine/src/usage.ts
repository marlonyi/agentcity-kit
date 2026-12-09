import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AgentEvent, AgentUsage, SessionUsage } from '@agent-city/spec';

/**
 * Token usage per agent and model, read from Claude Code's own transcripts:
 *   ~/.claude/projects/<proj>/<session>.jsonl                      (main agent)
 *   ~/.claude/projects/<proj>/<session>/subagents/agent-<id>.jsonl (each subagent)
 * Each assistant reply carries message.model and message.usage. A reply with several content blocks is written
 * once per block with the same message.id, so usage is counted once per id (the last line wins).
 * Only files inside ~/.claude are ever read (principle 1: local; nothing else on disk is touched).
 */

type Counts = { input: number; output: number; cacheWrite: number; cacheRead: number };
type RawUsage = { input_tokens?: number; output_tokens?: number; cache_creation_input_tokens?: number; cache_read_input_tokens?: number };
const MAX_FILE = 50 * 1024 * 1024;

/** Only transcripts inside ~/.claude (Claude Code) or ~/.gemini (Antigravity). */
export function safeTranscriptPath(p: unknown, home = os.homedir()): string | undefined {
  if (typeof p !== 'string' || !p.endsWith('.jsonl')) return undefined;
  const abs = path.resolve(p);
  const claudeRoot = path.resolve(home, '.claude') + path.sep;
  const geminiRoot = path.resolve(home, '.gemini') + path.sep;
  return abs.startsWith(claudeRoot) || abs.startsWith(geminiRoot) ? abs : undefined;
}

/** Usage by model in one transcript's text (supports both Claude Code and Antigravity JSONL formats). */
export function parseUsage(text: string): Map<string, Counts> {
  const byMsg = new Map<string, { model: string; u: RawUsage }>();
  let anon = 0;
  for (const line of text.split('\n')) {
    if (!line.includes('"usage"') && !line.includes('"input_tokens"')) continue;
    try {
      const row = JSON.parse(line) as {
        message?: { id?: string; model?: string; usage?: RawUsage };
        step_index?: number;
        model?: string;
        input_tokens?: number;
        output_tokens?: number;
        cache_read_tokens?: number;
        cache_creation_input_tokens?: number;
      };
      // Claude Code format
      const m = row.message;
      if (m?.usage && m.model !== '<synthetic>') {
        byMsg.set(m.id ?? `anon-${anon++}`, { model: m.model ?? 'unknown', u: m.usage });
        continue;
      }
      // Antigravity format (top-level input_tokens / output_tokens / cache_read_tokens / model)
      if (typeof row.input_tokens === 'number' || typeof row.output_tokens === 'number') {
        const key = row.step_index !== undefined ? `ag-step-${row.step_index}` : `ag-${anon++}`;
        byMsg.set(key, {
          model: row.model ?? 'gemini-4-neon',
          u: {
            input_tokens: row.input_tokens,
            output_tokens: row.output_tokens,
            cache_read_input_tokens: row.cache_read_tokens,
            cache_creation_input_tokens: row.cache_creation_input_tokens,
          },
        });
      }
    } catch { /* partial line while writing */ }
  }
  const out = new Map<string, Counts>();
  for (const { model, u } of byMsg.values()) {
    const c = out.get(model) ?? { input: 0, output: 0, cacheWrite: 0, cacheRead: 0 };
    c.input += u.input_tokens ?? 0;
    c.output += u.output_tokens ?? 0;
    c.cacheWrite += u.cache_creation_input_tokens ?? 0;
    c.cacheRead += u.cache_read_input_tokens ?? 0;
    out.set(model, c);
  }
  return out;
}

/** Billed tokens that matter for limits: input + output + cache writes (cache reads are ~10x cheaper; shown apart). */
export const billed = (c: Counts): number => c.input + c.output + c.cacheWrite;

/** Frontier ('opus'), Balanced ('sonnet'), Fast ('haiku') or 'other' across Anthropic, OpenAI, and Google Gemini. */
export function modelTier(model: string): AgentUsage['tier'] {
  const m = model.toLowerCase();
  // Fast / low-cost band
  if (
    m.includes('haiku') ||
    m.includes('luna') ||
    m.includes('terra') ||
    m.includes('hydrogen') ||
    m.includes('flash-lite') ||
    m.includes('-mini') ||
    m.includes('-nano')
  ) return 'haiku';
  // Balanced band
  if (
    m.includes('sonnet') ||
    m.includes('sol') ||
    m.includes('neon') ||
    m.includes('flash') ||
    m.includes('gpt-4.1')
  ) return 'sonnet';
  // Frontier band
  if (
    m.includes('opus') ||
    m.includes('fable') ||
    m.includes('astra') ||
    m.includes('carbon') ||
    m.includes('argon') ||
    m.includes('gemini-3') ||
    m.includes('gemini-4') ||
    m.includes('gemini-2.5-pro') ||
    m.includes('gpt-5') ||
    m.includes('gpt-4o') ||
    /\bo[13]\b/.test(m)
  ) return 'opus';
  return 'other';
}

/** Extracts `in <N>` / `out <N>` token counts emitted by the multi-provider proxy, SDK, or MCP. */
export function extractEventTokens(ev: AgentEvent): { input: number; output: number } | undefined {
  const summary = ev.step?.summary;
  if (!summary) return undefined;
  const mIn = summary.match(/\bin\s+(\d+)\b/i);
  const mOut = summary.match(/\bout\s+(\d+)\b/i);
  if (!mIn && !mOut) return undefined;
  const input = mIn ? Number(mIn[1]) : 0;
  const output = mOut ? Number(mOut[1]) : 0;
  if (!Number.isFinite(input) || !Number.isFinite(output) || input + output <= 0) return undefined;
  return { input, output };
}

/**
 * Universal in-memory token usage tracker for non-Claude-transcript sessions
 * (Proxy for OpenAI/Anthropic/Gemini, MCP, SDK, Cursor, Codex, Gemini CLI).
 */
export function createEventUsageTracker() {
  const bySession = new Map<string, Map<string, { model: string; counts: Counts }>>();

  return {
    record(ev: AgentEvent): SessionUsage | undefined {
      const tok = extractEventTokens(ev);
      if (!tok) return undefined;
      let agents = bySession.get(ev.session.id);
      if (!agents) {
        agents = new Map();
        bySession.set(ev.session.id, agents);
      }
      const key = ev.agent.id;
      const model = ev.agent.model ?? ev.source.tool ?? 'unknown';
      const prev = agents.get(key) ?? { model, counts: { input: 0, output: 0, cacheWrite: 0, cacheRead: 0 } };
      prev.model = ev.agent.model ?? prev.model;
      prev.counts.input += tok.input;
      prev.counts.output += tok.output;
      agents.set(key, prev);

      const list: AgentUsage[] = [];
      const byTier: SessionUsage['byTier'] = {};
      let total = 0;
      for (const [agentId, entry] of agents.entries()) {
        const t = billed(entry.counts);
        const tier = modelTier(entry.model);
        list.push({ agentId, model: entry.model, tier, tokens: t, ...entry.counts });
        byTier[tier] = (byTier[tier] ?? 0) + t;
        total += t;
      }
      return { total, byTier, agents: list, updatedAt: new Date().toISOString() };
    },
  };
}

export function createUsageReader() {
  const cache = new Map<string, { mtime: number; size: number; usage: Map<string, Counts> }>();
  const read = (file: string): Map<string, Counts> | undefined => {
    try {
      const st = fs.statSync(file);
      const c = cache.get(file);
      if (c && c.mtime === st.mtimeMs && c.size === st.size) return c.usage;
      if (st.size > MAX_FILE) return undefined;
      const usage = parseUsage(fs.readFileSync(file, 'utf8'));
      cache.set(file, { mtime: st.mtimeMs, size: st.size, usage });
      return usage;
    } catch { return undefined; }
  };

  const toAgent = (agentId: string, usage: Map<string, Counts>): AgentUsage | undefined => {
    let best: [string, Counts] | undefined;
    const sum: Counts = { input: 0, output: 0, cacheWrite: 0, cacheRead: 0 };
    for (const [model, c] of usage) {
      if (!best || billed(c) > billed(best[1])) best = [model, c];
      sum.input += c.input; sum.output += c.output; sum.cacheWrite += c.cacheWrite; sum.cacheRead += c.cacheRead;
    }
    if (!best) return undefined;
    return { agentId, model: best[0], tier: modelTier(best[0]), tokens: billed(sum), ...sum };
  };

  return {
    /** Usage of a Claude Code session: the main agent plus one entry per subagent. Undefined when unreadable. */
    session(transcriptPath: string): SessionUsage | undefined {
      const main = read(transcriptPath);
      if (!main) return undefined;
      const agents: AgentUsage[] = [];
      const m = toAgent('main', main);
      if (m) agents.push(m);
      const dir = path.join(transcriptPath.slice(0, -'.jsonl'.length), 'subagents');
      let files: string[] = [];
      try { files = fs.readdirSync(dir).filter((f) => /^agent-[\w-]+\.jsonl$/.test(f)).slice(0, 200); } catch { /* no subagents */ }
      for (const f of files) {
        const u = read(path.join(dir, f));
        const a = u && toAgent(f.slice('agent-'.length, -'.jsonl'.length), u);
        if (a) agents.push(a);
      }
      const byTier: SessionUsage['byTier'] = {};
      for (const a of agents) byTier[a.tier] = (byTier[a.tier] ?? 0) + a.tokens;
      return { total: agents.reduce((s, a) => s + a.tokens, 0), byTier, agents, updatedAt: new Date().toISOString() };
    },
  };
}
