import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, expect, it } from 'vitest';
import type { AgentEvent } from '@agent-city/spec';
import {
  decideRoute,
  estimateCost,
  extractGeminiModel,
  parseJsonResponse,
  parseSse,
  providerFor,
  rewriteRequestForRoute,
  startProxy,
} from '../src/index.js';

describe('Gemini API parsing and detection', () => {
  it('detects google provider and extracts model id from Gemini URLs', () => {
    expect(providerFor('/v1beta/models/gemini-2.5-pro:generateContent')).toBe('google');
    expect(providerFor('/v1/models/gemini-2.5-flash:streamGenerateContent')).toBe('google');
    expect(extractGeminiModel('/v1beta/models/gemini-2.5-pro:generateContent')).toBe('gemini-2.5-pro');
  });

  it('parses Gemini JSON usageMetadata and functionCall', () => {
    const json = JSON.stringify({
      modelVersion: 'gemini-2.5-pro',
      candidates: [
        { content: { parts: [{ functionCall: { name: 'Read', args: { path: 'src/a.ts' } } }] } },
      ],
      usageMetadata: { promptTokenCount: 1200, candidatesTokenCount: 300 },
    });
    const info = parseJsonResponse(json);
    expect(info.model).toBe('gemini-2.5-pro');
    expect(info.usage).toEqual({ inputTokens: 1200, outputTokens: 300 });
    expect(info.tools).toEqual(['Read']);
    expect(estimateCost('gemini-2.5-pro', info.usage)).toBeGreaterThan(0);
  });

  it('parses Gemini SSE chunks', () => {
    const sse = [
      'data: {"candidates":[{"content":{"parts":[{"functionCall":{"name":"Grep"}}]}}]}',
      'data: {"usageMetadata":{"promptTokenCount":500,"candidatesTokenCount":100},"modelVersion":"gemini-2.5-flash"}',
    ].join('\n');
    const info = parseSse(sse);
    expect(info.tools).toEqual(['Grep']);
    expect(info.usage).toEqual({ inputTokens: 500, outputTokens: 100 });
    expect(info.model).toBe('gemini-2.5-flash');
  });
});

describe('Active multi-provider model router', () => {
  it('downgrades simple frontier turns across Anthropic, OpenAI, and Google (Dec 2026 models)', () => {
    const a = decideRoute({
      provider: 'anthropic',
      model: 'claude-opus-5-5',
      bodyText: '{"model":"claude-opus-5-5","messages":[{"role":"user","content":"list files"}]}',
      sessionTokens: 0,
      config: { mode: 'auto' },
    });
    expect(a).toMatchObject({ routed: true, toModel: 'claude-sonnet-5-5', reason: 'simple' });

    const o = decideRoute({
      provider: 'openai',
      model: 'gpt-6.2-astra',
      bodyText: '{"model":"gpt-6.2-astra","input":"ping"}',
      sessionTokens: 0,
      config: { mode: 'auto' },
    });
    expect(o).toMatchObject({ routed: true, toModel: 'gpt-6.2-sol', reason: 'simple' });

    const g = decideRoute({
      provider: 'google',
      model: 'gemini-3-pro-preview',
      bodyText: '{"contents":[{"parts":[{"text":"hi"}]}]}',
      sessionTokens: 0,
      config: { mode: 'auto' },
    });
    expect(g).toMatchObject({ routed: true, toModel: 'gemini-3.8-flash', reason: 'simple' });
  });

  it('respects explicit thinking/reasoning flags and budget pressure', () => {
    const complex = decideRoute({
      provider: 'anthropic',
      model: 'claude-opus-5-5',
      bodyText: '{"model":"claude-opus-5-5","thinking":{"type":"enabled"}}',
      sessionTokens: 0,
      config: { mode: 'auto' },
    });
    expect(complex.routed).toBe(false);

    const budget = decideRoute({
      provider: 'anthropic',
      model: 'claude-sonnet-5-5',
      bodyText: '{"model":"claude-sonnet-5-5"}',
      sessionTokens: 85_000,
      config: { mode: 'budget', budgetTokens: 100_000 },
    });
    expect(budget).toMatchObject({ routed: true, toModel: 'claude-haiku-5-5', reason: 'budget' });
  });

  it('routes by 3-tier role (orchestrator / executor / reader) across Anthropic, OpenAI, and Google', () => {
    expect(decideRoute({
      provider: 'anthropic', model: 'claude-opus-5-5', bodyText: '{}', sessionTokens: 0, role: 'reader', config: { mode: 'orchestrate' },
    })).toMatchObject({ routed: true, toModel: 'claude-haiku-5-5', reason: 'role' });

    expect(decideRoute({
      provider: 'openai', model: 'gpt-6.2-astra', bodyText: '{}', sessionTokens: 0, role: 'executor', config: { mode: 'orchestrate' },
    })).toMatchObject({ routed: true, toModel: 'gpt-6.2-sol', reason: 'role' });

    expect(decideRoute({
      provider: 'openai', model: 'gpt-6.2-astra', bodyText: '{}', sessionTokens: 0, role: 'reader', config: { mode: 'orchestrate' },
    })).toMatchObject({ routed: true, toModel: 'gpt-6-luna', reason: 'role' });

    expect(decideRoute({
      provider: 'google', model: 'gemini-4-carbon', bodyText: '{}', sessionTokens: 0, role: 'executor', config: { mode: 'orchestrate' },
    })).toMatchObject({ routed: true, toModel: 'gemini-4-neon', reason: 'role' });

    expect(decideRoute({
      provider: 'google', model: 'gemini-4-carbon', bodyText: '{}', sessionTokens: 0, role: 'reader', config: { mode: 'orchestrate' },
    })).toMatchObject({ routed: true, toModel: 'gemini-4-hydrogen', reason: 'role' });
  });

  it('rewrites Gemini URLs and Anthropic JSON bodies safely', () => {
    const gDecision = { routed: true, fromModel: 'gemini-2.5-pro', toModel: 'gemini-2.5-flash', reason: 'simple' as const };
    const gOut = rewriteRequestForRoute('google', '/v1beta/models/gemini-2.5-pro:generateContent?key=abc', Buffer.from('{}'), gDecision);
    expect(gOut.url).toBe('/v1beta/models/gemini-2.5-flash:generateContent?key=abc');

    const aDecision = { routed: true, fromModel: 'claude-opus-4-6', toModel: 'claude-sonnet-4-6', reason: 'simple' as const };
    const aOut = rewriteRequestForRoute('anthropic', '/v1/messages', Buffer.from('{"model":"claude-opus-4-6"}'), aDecision);
    expect(JSON.parse(aOut.body.toString('utf8')).model).toBe('claude-sonnet-4-6');
  });

  it('routes a live Gemini request through startProxy and emits telemetry', async () => {
    let seenUrl = '';
    const upstream = http.createServer((req, res) => {
      seenUrl = req.url ?? '';
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({
        modelVersion: 'gemini-2.5-flash',
        candidates: [{ content: { parts: [{ text: 'ok' }] } }],
        usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 50 },
      }));
    });
    await new Promise<void>((r) => upstream.listen(0, '127.0.0.1', () => r()));
    const upPort = (upstream.address() as AddressInfo).port;

    const events: AgentEvent[] = [];
    const proxy = await startProxy({
      port: 0,
      geminiBaseUrl: `http://127.0.0.1:${upPort}`,
      route: { mode: 'auto' },
      emit: (evs) => events.push(...evs),
    });
    try {
      const res = await fetch(`${proxy.url}/v1beta/models/gemini-2.5-pro:generateContent`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ text: 'hello' }] }] }),
      });
      expect(res.status).toBe(200);
      expect(seenUrl).toBe('/v1beta/models/gemini-2.5-flash:generateContent');
      expect(res.headers.get('x-agentcity-routed-from')).toBe('gemini-2.5-pro');
      expect(res.headers.get('x-agentcity-routed-to')).toBe('gemini-2.5-flash');
      expect(events.some((e) => e.kind === 'step.end' && e.step?.summary?.includes('routed gemini-2.5-pro->gemini-2.5-flash'))).toBe(true);
    } finally {
      await proxy.close();
      await new Promise<void>((r) => upstream.close(() => r()));
    }
  });
});
