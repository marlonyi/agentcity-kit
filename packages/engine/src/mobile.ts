import http from 'node:http';
import { randomBytes } from 'node:crypto';
import { redactSecrets, type ApprovalDecision, type PendingApproval } from '@agent-city/spec';
import { MOBILE_PAGE } from './mobile-page.js';
import {
  closeServer, createLanGuard, hardenServer, lanAddresses, listenOn, newLanToken, readSmallJson, sendJson, setSafeHeaders,
} from './lan.js';

export { lanAddresses };

/**
 * Opt-in approval page for a phone on the same network.
 *
 * A separate listener from the engine (which stays on 127.0.0.1). It exposes ONLY the list of pending
 * approvals (reduced and redacted) and the allow/deny decision: no events, memory, policies or hooks.
 * Every API call needs the per-start token, which travels in the QR link's #fragment (never in a URL
 * the server logs or a Referer). Repeated bad tokens lock out the offending client for a while.
 */
export type MobileOptions = {
  /** Port for the phone page. Default 0 (any free port). */
  port?: number;
  /** Interface to bind. Default 0.0.0.0 (all; the token protects every API call). */
  host?: string;
  /** Fixed token (tests). Default: 32 random bytes, new on every start. */
  token?: string;
};
export type MobileApproval = {
  requestId: string; createdAt: string; tool: string; action?: string; target?: string;
  category?: string; project?: string; reason?: string;
};
export type MobileHandle = { port: number; token: string; urls: string[]; close(): Promise<void> };

export function toMobileApproval(a: PendingApproval): MobileApproval {
  const ev = a.event;
  const clip = (s: string | undefined, n: number): string | undefined => (s ? redactSecrets(s).slice(0, n) : undefined);
  return {
    requestId: a.requestId,
    createdAt: a.createdAt,
    tool: clip(ev.source.tool, 40) ?? '?',
    ...(ev.step?.action ? { action: clip(ev.step.action, 80) } : {}),
    ...(ev.step?.target ? { target: clip(ev.step.target, 500) } : {}),
    ...(ev.step?.category ? { category: ev.step.category } : {}),
    ...(ev.session.project ? { project: clip(ev.session.project, 80) } : {}),
    ...(a.reason ? { reason: clip(a.reason, 200) } : {}),
  };
}

export async function startMobileApprovals(
  deps: { list: () => PendingApproval[]; decide: (requestId: string, d: ApprovalDecision) => boolean },
  opts: MobileOptions = {},
): Promise<MobileHandle> {
  const token = opts.token ?? newLanToken();
  const guard = createLanGuard(token);

  const server = http.createServer((req, res) => {
    void (async () => {
      setSafeHeaders(res);
      const p = new URL(req.url ?? '/', 'http://x').pathname;
      const m = req.method ?? 'GET';

      if (m === 'GET' && p === '/') {
        const nonce = randomBytes(16).toString('base64');
        res.writeHead(200, {
          'content-type': 'text/html; charset=utf-8',
          'cache-control': 'no-store',
          'content-security-policy': `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
        });
        return res.end(MOBILE_PAGE.replaceAll('__NONCE__', nonce));
      }
      if (!p.startsWith('/api/')) return sendJson(res, 404, { error: 'not found' });

      const denied = guard.check(req);
      if (denied) return sendJson(res, denied, { error: denied === 429 ? 'too many attempts' : 'unauthorized' });

      if (m === 'GET' && p === '/api/approvals') return sendJson(res, 200, deps.list().map(toMobileApproval));
      const mm = p.match(/^\/api\/approvals\/([A-Za-z0-9_.:-]{1,128})$/);
      if (m === 'POST' && mm) {
        const body = (await readSmallJson(req)) as { decision?: unknown } | undefined;
        const decision = body?.decision;
        if (decision !== 'allow' && decision !== 'deny') return sendJson(res, 400, { error: 'invalid decision' });
        if (!deps.decide(mm[1]!, { decision, by: 'mobile' })) return sendJson(res, 404, { error: 'approval not found' });
        return sendJson(res, 200, { ok: true });
      }
      return sendJson(res, 404, { error: 'not found' });
    })().catch(() => { if (!res.headersSent) sendJson(res, 500, { error: 'internal error' }); else res.end(); });
  });
  hardenServer(server);

  const host = opts.host ?? '0.0.0.0';
  const port = await listenOn(server, opts.port ?? 0, host);
  const hosts = host === '0.0.0.0' ? lanAddresses() : [host];
  return { port, token, urls: hosts.map((h) => `http://${h}:${port}/#t=${token}`), close: () => closeServer(server) };
}
