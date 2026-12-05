import { DEFAULT_HOST, DEFAULT_PORT, type ControlCommand, type HealthResponse, type SessionSummary } from '@agent-city/spec';
import { parseApprovals, type ApprovalSummary } from './approvals.js';

export type FetchLike = (
  url: string,
  init?: { method?: string; headers?: Record<string, string>; body?: string; signal?: AbortSignal },
) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

export function resolvePort(env: Record<string, string | undefined>): number {
  const n = Number(env.AGENTCITY_PORT);
  return Number.isInteger(n) && n > 0 && n < 65536 ? n : DEFAULT_PORT;
}

export function engineBase(port: number): string {
  return `http://${DEFAULT_HOST}:${port}`;
}

/** Only loopback is accepted: the desktop app never talks to a remote host (local first). */
export function isLoopbackUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return (u.protocol === 'http:' || u.protocol === 'ws:') && (u.hostname === '127.0.0.1' || u.hostname === 'localhost');
  } catch {
    return false;
  }
}

export class EngineClient {
  constructor(
    private readonly base: string,
    private readonly fetchFn: FetchLike = fetch as unknown as FetchLike,
    private readonly timeoutMs = 1500,
  ) {
    if (!isLoopbackUrl(base)) throw new Error(`engine URL must be loopback: ${base}`);
  }

  private async call(path: string, init?: { method?: string; body?: unknown }): Promise<unknown> {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), this.timeoutMs);
    try {
      const req: { method: string; signal: AbortSignal; headers?: Record<string, string>; body?: string } = { method: init?.method ?? 'GET', signal: ctrl.signal };
      if (init?.body !== undefined) {
        req.headers = { 'content-type': 'application/json' };
        req.body = JSON.stringify(init.body);
      }
      const res = await this.fetchFn(`${this.base}${path}`, req);
      if (!res.ok) throw new Error(`HTTP ${res.status} on ${path}`);
      return await res.json();
    } finally {
      clearTimeout(timer);
    }
  }

  /** true when an AgentCity engine answers on this port (then it is reused instead of spawning another). */
  async isRunning(): Promise<boolean> {
    try {
      const h = (await this.call('/health')) as Partial<HealthResponse> | null;
      return h?.ok === true && h.name === 'agentcity-engine';
    } catch {
      return false;
    }
  }

  async approvals(): Promise<ApprovalSummary[]> {
    return parseApprovals(await this.call('/approvals'));
  }

  async sessions(): Promise<SessionSummary[]> {
    const s = await this.call('/sessions');
    return Array.isArray(s) ? (s as SessionSummary[]) : [];
  }

  /** Pauses every session that has not ended and is not already paused. Returns the ids paused. */
  async pauseAll(): Promise<string[]> {
    const targets = (await this.sessions()).filter((s) => !s.endedAt && !s.paused);
    const cmd: ControlCommand = { type: 'pause' };
    const done: string[] = [];
    for (const s of targets) {
      try {
        await this.call(`/sessions/${encodeURIComponent(s.id)}/control`, { method: 'POST', body: cmd });
        done.push(s.id);
      } catch {
        // keep going: one failing session must not block pausing the rest
      }
    }
    return done;
  }
}
