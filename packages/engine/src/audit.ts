import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { redactSecrets, type AgentEvent, type AuditActor, type AuditFormat, type AuditRow, type AuditVerifyResult } from '@agent-city/spec';

export const AUDIT_FILE = 'audit.jsonl';
/** Anchor {seq, head} kept outside the log, rewritten atomically (tmp + rename) on every append. */
export const AUDIT_ANCHOR_FILE = 'audit.head';
export const AUDIT_TAMPER_FILE = 'audit.tamper';
export type AuditAnchor = { seq: number; head: string };

export function readAnchor(home: string): AuditAnchor | null {
  try {
    const a = JSON.parse(fs.readFileSync(path.join(home, AUDIT_ANCHOR_FILE), 'utf8')) as AuditAnchor;
    return typeof a.seq === 'number' && typeof a.head === 'string' ? a : null;
  } catch {
    return null;
  }
}

function writeAnchor(home: string, a: AuditAnchor): void {
  const f = path.join(home, AUDIT_ANCHOR_FILE);
  const tmp = `${f}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(a));
  fs.renameSync(tmp, f);
}
export const GENESIS_HASH = '0'.repeat(64);
const MAX_TARGET = 300;

/** Fixed column order: also the canonical key order hashed for each row. */
export const AUDIT_COLUMNS = [
  'seq', 'ts', 'eventId', 'sessionId', 'tool', 'agentId', 'kind', 'action', 'category', 'target', 'status',
  'decision', 'decidedBy', 'actor', 'reason', 'costUsd', 'prevHash', 'hash',
] as const satisfies readonly (keyof AuditRow)[];

/** 'policy' -> policy; 'agentcity' (timeout, pause, prune, shutdown) -> auto; anyone else (ui, cli, a name) -> human. */
export function actorOf(by: string | undefined): AuditActor | undefined {
  if (!by) return undefined;
  if (by === 'policy') return 'policy';
  if (by === 'agentcity' || by === 'demo-auto') return 'auto';
  return 'human';
}

const clean = (s: string | undefined, max = MAX_TARGET): string | undefined => {
  if (typeof s !== 'string' || !s) return undefined;
  const r = redactSecrets(s);
  return r.length > max ? r.slice(0, max - 1) + '…' : r;
};

type RowBody = Omit<AuditRow, 'hash'>;

/** Canonical JSON: fixed key order, undefined fields omitted. */
export function canonical(row: RowBody): string {
  const o: Record<string, unknown> = {};
  for (const k of AUDIT_COLUMNS) {
    if (k === 'hash') continue;
    const v = (row as Record<string, unknown>)[k];
    if (v !== undefined) o[k] = v;
  }
  return JSON.stringify(o);
}

export const hashRow = (row: RowBody): string => crypto.createHash('sha256').update(row.prevHash + canonical(row)).digest('hex');

/** Derives the audit fields of an event (no seq/hash). */
export function auditFields(ev: AgentEvent): Omit<RowBody, 'seq' | 'prevHash'> {
  const step = ev.step;
  const ap = ev.approval;
  const rawLessonId = (ev as Record<string, unknown>).lessonId;
  const lessonId = typeof rawLessonId === 'string' ? rawLessonId : undefined;
  const row: Omit<RowBody, 'seq' | 'prevHash'> = {
    ts: ev.ts, eventId: ev.id, sessionId: ev.session.id, tool: ev.source.tool, agentId: ev.agent.id, kind: ev.kind,
  };
  if (step?.action) row.action = clean(step.action, 120);
  if (step?.category) row.category = step.category;
  const target = step?.target ?? (ev.lesson ? `lesson:${ev.lesson.id}` : lessonId ? `lesson:${lessonId}` : undefined);
  const t = clean(target);
  if (t) row.target = t;
  if (step?.status) row.status = step.status;
  if (ap?.decision) row.decision = ap.decision;
  if (ap?.by) {
    row.decidedBy = clean(ap.by, 80);
    row.actor = actorOf(ap.by);
  }
  if (ap?.reason) row.reason = clean(ap.reason, 200);
  if (typeof step?.costUsd === 'number' && Number.isFinite(step.costUsd)) row.costUsd = step.costUsd;
  return row;
}

export type AuditQuery = { from?: string; to?: string; session?: string };

export type AuditLog = {
  /** Appends one row for the event. Never throws. */
  append(ev: AgentEvent): void;
  rows(q?: AuditQuery): AuditRow[];
  verify(): AuditVerifyResult;
  readonly file: string;
};

function readLines(file: string): string[] {
  try {
    return fs.readFileSync(file, 'utf8').split('\n').filter((l) => l.trim());
  } catch {
    return [];
  }
}

/**
 * Append-only, hash-chained audit log. Each row stores the sha256 of the previous row, so editing, deleting or reordering
 * a row breaks the chain from that point on. `backfill` seeds a missing log from events stored before audit existed.
 */
export function createAuditLog(home: string, backfill: () => AgentEvent[] = () => []): AuditLog {
  const file = path.join(home, AUDIT_FILE);
  let seq = 0;
  let head = GENESIS_HASH;
  const lines = readLines(file);
  const anchor = readAnchor(home);
  const last = lines.at(-1);
  if (last) {
    try {
      const r = JSON.parse(last) as AuditRow;
      seq = r.seq;
      head = r.hash;
    } catch {
      seq = lines.length; // a corrupt tail is reported by verify(); keep appending after it
    }
  }
  const write = (evs: AgentEvent[]): void => {
    if (!evs.length) return;
    let out = '';
    for (const ev of evs) {
      const body: RowBody = { seq: seq + 1, ...auditFields(ev), prevHash: head };
      const row: AuditRow = { ...body, hash: hashRow(body) };
      out += canonicalWithHash(row) + '\n';
      seq = row.seq;
      head = row.hash;
    }
    fs.mkdirSync(home, { recursive: true });
    fs.appendFileSync(file, out);
    writeAnchor(home, { seq, head });
  };
  // Anchor checks are sticky: once truncation/mismatch is seen it is recorded in audit.tamper, so later appends
  // (which rewrite the anchor) cannot hide it.
  const tamperFile = path.join(home, AUDIT_TAMPER_FILE);
  if (anchor) {
    const r = verifyAuditLines(lines, anchor);
    if (!r.ok && (r.reason === 'log truncated' || r.reason === 'anchor mismatch')) {
      try {
        fs.writeFileSync(tamperFile, JSON.stringify({ ...r, detectedAt: new Date().toISOString(), anchor }));
      } catch {
        // best effort
      }
      if (seq < anchor.seq) {
        seq = anchor.seq; // keep numbering after the anchor: the gap stays visible
        head = anchor.head;
      }
    }
  }
  const tamper = (): AuditVerifyResult | null => {
    try {
      const t = JSON.parse(fs.readFileSync(tamperFile, 'utf8')) as AuditVerifyResult;
      return { ok: false, rows: 0, ...(t.brokenAt ? { brokenAt: t.brokenAt } : {}), ...(t.reason ? { reason: t.reason } : {}) };
    } catch {
      return null;
    }
  };
  // Backfill only the very first time (no anchor). With an anchor, a missing/empty log is truncation, not a fresh start.
  if (!lines.length && !anchor) {
    try {
      write(backfill());
    } catch {
      // best effort
    }
  }
  return {
    file,
    append(ev) {
      try {
        write([ev]);
      } catch {
        // never break ingestion because of the audit log
      }
    },
    rows(q = {}) {
      const from = q.from ? Date.parse(q.from) : NaN;
      const to = q.to ? Date.parse(q.to) : NaN;
      const out: AuditRow[] = [];
      for (const l of readLines(file)) {
        let r: AuditRow;
        try {
          r = JSON.parse(l) as AuditRow;
        } catch {
          continue;
        }
        if (q.session && r.sessionId !== q.session) continue;
        const t = Date.parse(r.ts);
        if (!Number.isNaN(from) && t < from) continue;
        if (!Number.isNaN(to) && t > to) continue;
        out.push(r);
      }
      return out;
    },
    verify: () => {
      const ls = readLines(file);
      const r = verifyAuditLines(ls, readAnchor(home));
      if (!r.ok) return r;
      const t = tamper();
      return t ? { ...t, rows: ls.length } : r;
    },
  };
}

const canonicalWithHash = (row: AuditRow): string => JSON.stringify({ ...(JSON.parse(canonical(row)) as object), hash: row.hash });

/** Checks every row: valid JSON, consecutive seq, prevHash = previous hash, and hash = sha256(prevHash + content). */
export function verifyAuditLines(lines: string[], anchor?: AuditAnchor | null): AuditVerifyResult {
  let prev = GENESIS_HASH;
  let lastSeq = 0;
  for (let i = 0; i < lines.length; i++) {
    let r: AuditRow;
    try {
      r = JSON.parse(lines[i]!) as AuditRow;
    } catch {
      return { ok: false, rows: lines.length, brokenAt: i + 1, reason: 'invalid JSON' };
    }
    if (i === 0 && typeof r.seq === 'number' && r.seq > 1) return { ok: false, rows: lines.length, brokenAt: 1, reason: 'log truncated' };
    if (r.seq !== i + 1) return { ok: false, rows: lines.length, brokenAt: i + 1, reason: 'sequence gap or reorder' };
    if (r.prevHash !== prev) return { ok: false, rows: lines.length, brokenAt: r.seq, reason: 'prevHash mismatch' };
    if (hashRow(r) !== r.hash) return { ok: false, rows: lines.length, brokenAt: r.seq, reason: 'content hash mismatch' };
    prev = r.hash;
    lastSeq = r.seq;
  }
  if (anchor) {
    if (lastSeq < anchor.seq) return { ok: false, rows: lines.length, brokenAt: lastSeq + 1, reason: 'log truncated' };
    const at = lines[anchor.seq - 1];
    if (anchor.seq > 0 && at && (JSON.parse(at) as AuditRow).hash !== anchor.head) {
      return { ok: false, rows: lines.length, brokenAt: anchor.seq, reason: 'anchor mismatch' };
    }
  }
  return { ok: true, rows: lines.length, ...(lines.length ? { head: prev } : {}) };
}

export const csvCell = (v: unknown): string => {
  if (v === undefined || v === null) return '';
  let s = String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // spreadsheet formula injection
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function formatAudit(rows: AuditRow[], format: AuditFormat): { contentType: string; body: string } {
  if (format === 'csv') {
    const body = [AUDIT_COLUMNS.join(','), ...rows.map((r) => AUDIT_COLUMNS.map((k) => csvCell(r[k])).join(','))].join('\r\n') + '\r\n';
    return { contentType: 'text/csv; charset=utf-8', body };
  }
  if (format === 'jsonl') return { contentType: 'application/x-ndjson; charset=utf-8', body: rows.map((r) => JSON.stringify(r)).join('\n') + (rows.length ? '\n' : '') };
  return { contentType: 'application/json; charset=utf-8', body: JSON.stringify(rows) };
}

export const isAuditFormat = (x: unknown): x is AuditFormat => x === 'json' || x === 'jsonl' || x === 'csv';

export type AuditRouteResult = { status: number; contentType: string; body: string };
const jsonResult = (status: number, data: unknown): AuditRouteResult => ({ status, contentType: 'application/json; charset=utf-8', body: JSON.stringify(data) });

/** GET /audit?from=&to=&session=&format= and GET /audit/verify. Returns null for other routes. */
export function auditRoute(log: AuditLog, method: string, p: string, params: URLSearchParams): AuditRouteResult | null {
  if (method !== 'GET' || (p !== '/audit' && p !== '/audit/verify')) return null;
  if (p === '/audit/verify') return jsonResult(200, log.verify());
  const format = params.get('format') || 'json';
  if (!isAuditFormat(format)) return jsonResult(400, { error: 'format must be json, jsonl or csv' });
  const q: AuditQuery = {};
  for (const k of ['from', 'to'] as const) {
    const v = params.get(k);
    if (!v) continue;
    if (Number.isNaN(Date.parse(v))) return jsonResult(400, { error: `${k} must be an ISO date` });
    q[k] = v;
  }
  const session = params.get('session');
  if (session) q.session = session;
  const { contentType, body } = formatAudit(log.rows(q), format);
  return { status: 200, contentType, body };
}
