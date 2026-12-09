export type Provider = 'openai' | 'anthropic' | 'google';
export type Usage = { inputTokens?: number; outputTokens?: number };
export type ResponseInfo = { usage: Usage; tools: string[]; model?: string };

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj | undefined => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : undefined);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const n = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const s = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined);

function empty(): ResponseInfo {
  return { usage: {}, tools: [] };
}

/** Collects metadata from a non-streamed JSON body or a single SSE data object (OpenAI, Anthropic, and Google Gemini). */
function absorb(info: ResponseInfo, data: Obj): void {
  info.model ??= s(data.model) ?? s(data.modelVersion);

  // OpenAI / Anthropic usage
  const u = obj(data.usage);
  if (u) {
    info.usage.inputTokens = n(u.input_tokens) ?? n(u.prompt_tokens) ?? info.usage.inputTokens;
    info.usage.outputTokens = n(u.output_tokens) ?? n(u.completion_tokens) ?? info.usage.outputTokens;
  }

  // Google Gemini usageMetadata
  const gm = obj(data.usageMetadata);
  if (gm) {
    info.usage.inputTokens = n(gm.promptTokenCount) ?? info.usage.inputTokens;
    info.usage.outputTokens = n(gm.candidatesTokenCount) ?? info.usage.outputTokens;
  }

  // OpenAI chat completions (message or streaming delta)
  for (const c of arr(data.choices)) {
    const choice = obj(c);
    for (const tc of arr(obj(choice?.message)?.tool_calls ?? obj(choice?.delta)?.tool_calls)) {
      const name = s(obj(obj(tc)?.function)?.name);
      if (name) info.tools.push(name);
    }
  }
  // OpenAI responses API
  for (const o of arr(data.output)) {
    const item = obj(o);
    if (item?.type === 'function_call' || item?.type === 'custom_tool_call') {
      const name = s(item.name);
      if (name) info.tools.push(name);
    }
  }
  // Anthropic messages
  for (const c of arr(data.content)) {
    const block = obj(c);
    if (block?.type === 'tool_use' || block?.type === 'server_tool_use') {
      const name = s(block.name);
      if (name) info.tools.push(name);
    }
  }
  // Google Gemini candidates -> content.parts[].functionCall
  for (const c of arr(data.candidates)) {
    const cand = obj(c);
    for (const part of arr(obj(cand?.content)?.parts)) {
      const fc = obj(obj(part)?.functionCall);
      const name = s(fc?.name);
      if (name) info.tools.push(name);
    }
  }
}

export function parseJsonResponse(text: string): ResponseInfo {
  const info = empty();
  try {
    const d = obj(JSON.parse(text));
    if (d) absorb(info, d);
  } catch {
    /* not JSON */
  }
  return info;
}

/** Parses an SSE stream (accumulated text) from OpenAI, Anthropic, or Google Gemini. */
export function parseSse(text: string): ResponseInfo {
  const info = empty();
  for (const line of text.split(/\r?\n/)) {
    if (!line.startsWith('data:')) continue;
    const payload = line.slice(5).trim();
    if (!payload || payload === '[DONE]') continue;
    let d: Obj | undefined;
    try {
      d = obj(JSON.parse(payload));
    } catch {
      continue;
    }
    if (!d) continue;
    switch (d.type) {
      case 'message_start': // anthropic
        absorb(info, obj(d.message) ?? {});
        break;
      case 'content_block_start': {
        const b = obj(d.content_block);
        if (b?.type === 'tool_use' || b?.type === 'server_tool_use') {
          const name = s(b.name);
          if (name) info.tools.push(name);
        }
        break;
      }
      case 'message_delta':
        absorb(info, { usage: d.usage });
        break;
      case 'response.completed': // openai responses
        absorb(info, obj(d.response) ?? {});
        break;
      default:
        if (typeof d.type !== 'string' || !d.type.startsWith('response.')) absorb(info, d);
    }
  }
  return info;
}

/** Rough USD per 1M tokens [input, output] — Dec 2026 current lineups + legacy fallbacks. */
const PRICES: [RegExp, number, number][] = [
  // Anthropic 5.x & legacy
  [/fable/i, 8, 40],
  [/opus-5/i, 4, 20],
  [/sonnet-5/i, 2, 10],
  [/haiku-5/i, 0.1, 0.5],
  [/opus/i, 15, 75],
  [/sonnet/i, 3, 15],
  [/haiku/i, 0.8, 4],
  // OpenAI GPT-6 & legacy
  [/gpt-6.*astra/i, 8, 40],
  [/gpt-6.*sol/i, 2, 10],
  [/gpt-6.*terra/i, 1, 5],
  [/gpt-6.*luna/i, 0.1, 0.5],
  [/gpt-4o-mini/i, 0.15, 0.6],
  [/gpt-4o/i, 2.5, 10],
  [/gpt-4\.1-mini/i, 0.4, 1.6],
  [/gpt-4\.1/i, 2, 8],
  [/gpt-5-(mini|nano)/i, 0.25, 2],
  [/gpt-5/i, 1.25, 10],
  [/o[134]-mini/i, 1.1, 4.4],
  [/\bo[13]\b|^o[13]-/i, 10, 40],
  // Google Gemini 4 / 3.x / 2.5
  [/gemini-4/i, 4, 20],
  [/gemini-3\.5-flash-lite/i, 0.3, 2.5],
  [/gemini-3.*flash/i, 0.75, 3.75],
  [/gemini-3.*pro/i, 2, 12],
  [/gemini-2\.5-flash-lite/i, 0.1, 0.4],
  [/gemini-2\.5-flash/i, 0.3, 2.5],
  [/gemini-2\.5-pro|gemini/i, 1.25, 10],
];

export function estimateCost(model: string | undefined, u: Usage): number | undefined {
  if (!model || (u.inputTokens === undefined && u.outputTokens === undefined)) return undefined;
  const p = PRICES.find(([re]) => re.test(model));
  if (!p) return undefined;
  return ((u.inputTokens ?? 0) * p[1] + (u.outputTokens ?? 0) * p[2]) / 1_000_000;
}
