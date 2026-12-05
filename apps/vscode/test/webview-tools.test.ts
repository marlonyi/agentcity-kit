import { describe, expect, it, vi } from 'vitest';

vi.mock('vscode', async () => ({ ...(await import('./vscode-mock.js')), env: {}, lm: undefined, workspace: {} }));

const { renderHtml, originOf } = await import('../src/webview.js');
const { buildApprovalEvent, formatDecision, formatLessons } = await import('../src/tools.js');
const { AgentEventSchema } = await import('@agent-city/spec');

const strings = { title: 'T', down: 'Engine <down>', start: 'Start', retry: 'Retry' };

describe('webview html', () => {
  it('only allows the engine origin in frames and a nonce script', () => {
    const html = renderHtml({ cspSource: 'vscode-resource:', frameUrl: 'http://127.0.0.1:4317/', connected: true, nonce: 'abc', strings });
    expect(html).toContain("default-src 'none'; frame-src http://127.0.0.1:4317; style-src vscode-resource: 'unsafe-inline'; script-src 'nonce-abc'");
    expect(html).toContain('<iframe src="http://127.0.0.1:4317/"');
    expect(originOf('http://127.0.0.1:9000/x?y')).toBe('http://127.0.0.1:9000');
  });

  it('shows the start button (escaped) when disconnected', () => {
    const html = renderHtml({ cspSource: 'x', frameUrl: 'http://127.0.0.1:4317/', connected: false, nonce: 'n', strings });
    expect(html).not.toContain('<iframe');
    expect(html).toContain('id="start"');
    expect(html).toContain('Engine &lt;down&gt;');
  });
});

describe('language model tools', () => {
  it('builds a spec-valid step.start event', () => {
    const e = buildApprovalEvent({ action: 'Bash', category: 'weird', target: 'rm -rf /', summary: 'x'.repeat(300) }, { sessionId: 'vs-1', cwd: '/repo' });
    const parsed = AgentEventSchema.safeParse(e);
    expect(parsed.success).toBe(true);
    expect(e.step?.category).toBe('other');
    expect(e.step?.summary).toHaveLength(200);
  });

  it('formats decisions and only verified lessons', () => {
    expect(formatDecision({ decision: 'deny', reason: 'no' })).toContain('Do NOT');
    expect(formatDecision({ decision: 'allow' })).toBe('allow');
    const base = { id: '1', tags: [], source: { tool: 'cc' }, evidence: 'vitest ok', score: 1, uses: 0, createdAt: '', updatedAt: '' };
    expect(formatLessons([{ ...base, text: 'A', verified: true }, { ...base, text: 'B', verified: false }])).toBe('1. A (score 1, source cc; evidence: vitest ok)');
    expect(formatLessons([])).toBe('No verified lessons found.');
  });
});
