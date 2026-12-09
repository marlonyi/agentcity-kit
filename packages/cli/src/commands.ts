import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { engineUrl } from '@agent-city/spec';
import { disablePlanMode, uninstallModelTeam } from '@agent-city/adapter-claude-code';
import type { HealthResponse, Lesson, PendingApproval, Policy, PolicyAction, SessionSummary } from '@agent-city/spec';
import { coveredFiles, createBackup, pendingBackups, recordWritten, restoreBackup } from './backup.js';
import type { Context } from './context.js';
import { adapterBackups, integrations } from './integrations.js';
import { defaultHandle, teamPeers } from './teamcity.js';
import { slackForStart } from './slack.js';
import { syncSettings } from './sync.js';
import { startDaemon } from './autostart.js';
import { TEAM_FILE, TEAM_TAG, findRepoRoot, missingLocally, readTeamFile, toTeamLesson, writeTeamFile } from './team.js';

export type Flags = Record<string, string | boolean | string[]>;

const flag = (f: Flags, k: string): string | undefined => {
  const v = f[k];
  return typeof v === 'string' ? v : Array.isArray(v) ? v.at(-1) : undefined;
};

export async function init(ctx: Context): Promise<number> {
  const found = integrations().filter((i) => {
    const ok = i.detect(ctx);
    ctx.log(ok ? ctx.t('detected', i.name, i.configFiles(ctx)[0] ?? '') : ctx.t('notDetected', i.name));
    return ok;
  });
  fs.mkdirSync(ctx.home, { recursive: true });
  if (found.length === 0) ctx.log(ctx.t('nothingDetected'));
  const covered = coveredFiles(ctx.home);
  const toBackup = found.flatMap((i) => i.configFiles(ctx)).filter((f) => !covered.has(f));
  if (toBackup.length) ctx.log(ctx.t('backupDone', createBackup(ctx.home, toBackup)));
  const installed: string[] = [];
  const failed: string[] = [];
  for (const i of found) {
    if (!(await i.install(ctx))) { if (i.id === 'cursor') ctx.log(ctx.t('cursorPending')); continue; }
    installed.push(i.id);
    if (i.id === 'claude-code') ctx.log(ctx.t('hooksInstalled', ctx.claudeSettingsPath));
    else ctx.log(ctx.t('integrationInstalled', i.name));
    if (!(await i.verify(ctx))) failed.push(i.name);
  }
  recordWritten(ctx.home, found.flatMap((i) => i.configFiles(ctx)));
  const cfgPath = path.join(ctx.home, 'config.json');
  let cfg: Record<string, unknown> = {};
  try { cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as Record<string, unknown>; } catch { /* new */ }
  cfg = { ...cfg, version: 1, port: ctx.port, integrations: installed, updatedAt: new Date().toISOString() };
  fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2) + '\n');
  ctx.log(ctx.t('configWritten', cfgPath));
  if (failed.length) { ctx.error(ctx.t('verifyFail', failed.join(', '))); return 1; }
  ctx.log(ctx.t('verifyOk'));
  ctx.log(ctx.t('initDone'));
  return 0;
}

export async function uninstall(ctx: Context): Promise<number> {
  // the model team subagents are AgentCity's own files: always removed (user files with the same name are kept)
  uninstallModelTeam(path.dirname(ctx.claudeSettingsPath), ctx.home);
  disablePlanMode(ctx.claudeSettingsPath, ctx.home);
  const dirs = pendingBackups(ctx.home);
  if (dirs.length === 0) {
    ctx.log(ctx.t('noBackup'));
    for (const i of integrations()) if (i.detect(ctx)) await i.uninstall?.(ctx);
    return 0;
  }
  const edited = new Set<string>();
  for (const d of dirs) {
    const r = restoreBackup(d);
    r.restored.forEach((f) => ctx.log(ctx.t('restored', f)));
    r.removed.forEach((f) => ctx.log(ctx.t('removed', f)));
    r.edited.forEach((f) => edited.add(f));
  }
  // Files edited after init are not restored: the owning adapter removes only AgentCity entries.
  // Files the CLI already restored now match the adapter backup, so the adapter leaves them alone.
  for (const i of integrations()) {
    const mine = i.configFiles(ctx).filter((f) => edited.has(f));
    if (mine.length === 0) continue;
    await i.uninstall?.(ctx);
    mine.forEach((f) => { ctx.log(ctx.t('editedKept', f)); edited.delete(f); });
  }
  edited.forEach((f) => ctx.log(ctx.t('editedKept', f)));
  // Drop adapter-level backups so a later init starts fresh (the CLI's own backups stay, marked as restored).
  fs.rmSync(adapterBackups(ctx), { recursive: true, force: true });
  ctx.log(ctx.t('uninstallDone'));
  return 0;
}

async function api<T>(ctx: Context, p: string, init?: { method: string; body?: unknown }): Promise<T> {
  const res = await ctx.fetch(engineUrl(ctx.port) + p, {
    method: init?.method ?? 'GET',
    headers: { 'content-type': 'application/json' },
    ...(init?.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
    signal: AbortSignal.timeout(5000),
  });
  const data = (await res.json()) as T & { error?: string };
  if (!res.ok) throw new Error(data?.error ?? `HTTP ${res.status}`);
  return data;
}

export async function withEngine(ctx: Context, fn: () => Promise<void>): Promise<number> {
  try {
    await fn();
    return 0;
  } catch (e) {
    const err = e as Error & { cause?: { code?: string } };
    if (err.cause?.code === 'ECONNREFUSED' || err.name === 'TimeoutError') ctx.error(ctx.t('engineDown', engineUrl(ctx.port)));
    else ctx.error(ctx.t('requestFailed', err.message));
    return 1;
  }
}

export const status = (ctx: Context): Promise<number> => withEngine(ctx, async () => {
  const h = await api<HealthResponse>(ctx, '/health');
  ctx.log(ctx.t('engineUp', engineUrl(ctx.port), h.version, h.specVersion));
  const sessions = await api<SessionSummary[]>(ctx, '/sessions');
  ctx.log(ctx.t('sessions', sessions.length));
  for (const s of sessions) ctx.log(`  ${s.id}  ${s.tool}  ${s.project ?? ''}  ${s.eventCount} ev  ${s.endedAt ? 'ended' : s.paused ? 'paused' : 'live'}`);
  const ap = await api<PendingApproval[]>(ctx, '/approvals');
  ctx.log(ctx.t('pending', ap.length));
  for (const a of ap) ctx.log(`  ${a.requestId}  ${a.event.step?.action ?? a.event.kind}  ${a.event.step?.target ?? ''}`);
});

export const memory = (ctx: Context, args: string[], f: Flags): Promise<number> => withEngine(ctx, async () => {
  const [sub, ...rest] = args;
  if (sub === 'add') {
    const text = rest.join(' ');
    const evidence = flag(f, 'evidence');
    if (!text) throw new Error(ctx.t('missingArg', 'text'));
    if (!evidence) throw new Error(ctx.t('missingArg', '--evidence'));
    const tags = f.tag === undefined ? [] : ([] as string[]).concat(f.tag as string | string[]).filter((x) => typeof x === 'string');
    const project = flag(f, 'project');
    const l = await api<Lesson>(ctx, '/lessons', {
      method: 'POST',
      body: { text, evidence, verified: true, tags, source: { tool: 'cli' }, ...(project ? { project } : {}) },
    });
    ctx.log(`${ctx.t('ok')} ${l.id}`);
    return;
  }
  if (sub === 'edit') {
    const [id] = rest;
    if (!id) throw new Error(ctx.t('missingArg', 'id'));
    const patch: { text?: string; tags?: string[]; project?: string | null } = {};
    const text = flag(f, 'text');
    if (text !== undefined) patch.text = text;
    const tags = flag(f, 'tags');
    if (tags !== undefined) patch.tags = tags.split(',').map((x) => x.trim()).filter(Boolean);
    const project = flag(f, 'project');
    if (project !== undefined) patch.project = project || null;
    if (f['no-project'] === true) patch.project = null;
    if (!Object.keys(patch).length) throw new Error(ctx.t('missingArg', '--text | --tags | --project'));
    const l = await api<Lesson>(ctx, `/lessons/${encodeURIComponent(id)}`, { method: 'PATCH', body: patch });
    ctx.log(`${ctx.t('ok')} ${l.id}  ${l.text}${l.tags.length ? `  [${l.tags.join(', ')}]` : ''}`);
    return;
  }
  if (sub === 'share') {
    const [id] = rest;
    if (!id) throw new Error(ctx.t('missingArg', 'id'));
    const local = await api<Lesson[]>(ctx, '/lessons');
    const lesson = local.find((l) => l.id === id);
    if (!lesson) throw new Error(ctx.t('lessonNotFound', id));
    const root = findRepoRoot(flag(f, 'dir'));
    const team = readTeamFile(root).lessons.filter((l) => l.id !== id);
    const file = writeTeamFile(root, [...team, toTeamLesson(lesson)]);
    ctx.log(ctx.t('teamShared', id, file));
    ctx.log(ctx.t('teamCommitHint', TEAM_FILE));
    return;
  }
  if (sub === 'pull') {
    const root = findRepoRoot(flag(f, 'dir'));
    const { lessons, invalid } = readTeamFile(root);
    if (invalid) ctx.log(ctx.t('teamInvalid', invalid));
    const todo = missingLocally(lessons, await api<Lesson[]>(ctx, '/lessons'));
    if (!todo.length) { ctx.log(ctx.t('teamUpToDate', lessons.length)); return; }
    // Lessons reach the agents' context: show every one before importing (they come from the repository).
    ctx.log(ctx.t('teamWillImport', todo.length, path.join(root, TEAM_FILE)));
    for (const l of todo) ctx.log(`  - ${l.text}${l.project ? `  (${l.project})` : ''}
    ${ctx.t('evidence')}: ${l.evidence}`);
    if (f.yes !== true && f.y !== true && !(await ctx.confirm(ctx.t('teamConfirm', todo.length)))) { ctx.log(ctx.t('cancelled')); return; }
    for (const l of todo) {
      await api<Lesson>(ctx, '/lessons', {
        method: 'POST',
        body: {
          text: l.text, evidence: l.evidence, verified: true, source: { tool: TEAM_TAG },
          tags: [...new Set([...l.tags, TEAM_TAG])], ...(l.project ? { project: l.project } : {}),
        },
      });
    }
    ctx.log(ctx.t('teamImported', todo.length));
    return;
  }
  if (sub === 'rm') {
    const [id] = rest;
    if (!id) throw new Error(ctx.t('missingArg', 'id'));
    if (f.yes !== true && f.y !== true && !(await ctx.confirm(ctx.t('confirmLessonRm', id)))) {
      ctx.log(ctx.t('cancelled'));
      return;
    }
    await api(ctx, `/lessons/${encodeURIComponent(id)}`, { method: 'DELETE' });
    ctx.log(ctx.t('lessonRemoved', id));
    return;
  }
  const q = sub === 'search' ? rest.join(' ') : '';
  if (sub === 'search' && !q) throw new Error(ctx.t('missingArg', 'query'));
  const project = flag(f, 'project');
  const qs = new URLSearchParams({ ...(q ? { q } : {}), ...(project ? { project } : {}) }).toString();
  const lessons = await api<Lesson[]>(ctx, '/lessons' + (qs ? `?${qs}` : ''));
  if (lessons.length === 0) ctx.log(ctx.t('noLessons'));
  for (const l of lessons) ctx.log(`  ${l.id}  [${l.score.toFixed(2)}] ${l.text}${l.project ? `  (${l.project})` : ''}`);
});

export const policy = (ctx: Context, args: string[], f: Flags): Promise<number> => withEngine(ctx, async () => {
  const [sub, id] = args;
  const list = await api<Policy[]>(ctx, '/policies');
  if (sub === 'add') {
    const decision = flag(f, 'decision') as PolicyAction | undefined;
    if (!decision || !['allow', 'deny', 'ask'].includes(decision)) throw new Error(ctx.t('missingArg', '--decision allow|deny|ask'));
    const p: Policy = { id: flag(f, 'id') ?? `p-${Date.now().toString(36)}`, decision, enabled: true };
    for (const k of ['action', 'category', 'target', 'description'] as const) {
      const v = flag(f, k);
      if (v) p[k] = v;
    }
    await api(ctx, '/policies', { method: 'PUT', body: [...list.filter((x) => x.id !== p.id), p] });
    ctx.log(`${ctx.t('ok')} ${p.id}`);
    return;
  }
  if (sub === 'rm') {
    if (!id) throw new Error(ctx.t('missingArg', 'id'));
    await api(ctx, '/policies', { method: 'PUT', body: list.filter((x) => x.id !== id) });
    ctx.log(ctx.t('ok'));
    return;
  }
  if (list.length === 0) ctx.log(ctx.t('noPolicies'));
  for (const p of list) {
    const m = [p.action && `action=${p.action}`, p.category && `category=${p.category}`, p.target && `target=${p.target}`].filter(Boolean).join(' ');
    ctx.log(`  ${p.id}  ${p.decision.toUpperCase()}  ${m}${p.enabled === false ? '  (disabled)' : ''}${p.description ? `  — ${p.description}` : ''}`);
  }
});

export const decide = (ctx: Context, decision: 'allow' | 'deny', id: string | undefined, f: Flags): Promise<number> =>
  withEngine(ctx, async () => {
    if (!id) throw new Error(ctx.t('missingArg', 'id'));
    const reason = flag(f, 'reason');
    await api(ctx, `/approvals/${encodeURIComponent(id)}`, { method: 'POST', body: { decision, by: 'cli', ...(reason ? { reason } : {}) } });
    ctx.log(ctx.t('ok'));
  });

/** Finds the static web build: packaged `web/` next to the cli, or apps/web/out in the monorepo. */
export function findStaticDir(from = path.dirname(fileURLToPath(import.meta.url))): string | undefined {
  const candidates = [path.join(from, '..', 'web'), path.join(from, '..', '..', '..', 'apps', 'web', 'out')];
  return candidates.find((c) => fs.existsSync(path.join(c, 'index.html')));
}

export type StartEngine = (o: {
  port?: number; home?: string; staticDir?: string; mobile?: { port?: number };
  team?: { share?: { port?: number; handle?: string }; peers?: { handle: string; url: string; token: string }[] };
  slack?: { appToken: string; botToken: string; channel: string; approvers: string[] };
  sync?: { url: string; token: string };
}) => Promise<{
  port: number; mobile?: { port: number; urls: string[] }; team?: { handle: string; urls: string[] }; close(): Promise<void> | void;
}>;

export async function loadEngine(): Promise<StartEngine> {
  const spec = '@agent-city/engine';
  const m = (await import(spec)) as { startEngine: StartEngine };
  return m.startEngine;
}

function openBrowser(url: string): void {
  const cmd = process.platform === 'win32' ? 'cmd' : process.platform === 'darwin' ? 'open' : 'xdg-open';
  const args = process.platform === 'win32' ? ['/c', 'start', '""', url] : [url];
  try { spawn(cmd, args, { stdio: 'ignore', detached: true }).unref(); } catch { /* ignore */ }
}

async function printMobile(ctx: Context, m: { port: number; urls: string[] }): Promise<void> {
  if (!m.urls.length) { ctx.log(ctx.t('mobileNoLan', m.port)); return; }
  ctx.log(ctx.t('mobileOn'));
  try {
    const { renderUnicodeCompact } = await import('uqr');
    ctx.log(renderUnicodeCompact(m.urls[0]!, { border: 2 }));
  } catch {
    // no QR renderer: the URLs below are enough
  }
  for (const u of m.urls) ctx.log(ctx.t('mobileUrl', u));
  ctx.log(ctx.t('mobileWarn'));
}

export async function start(ctx: Context, f: Flags, deps: { startEngine?: StartEngine; staticDir?: string | null; wait?: boolean } = {}): Promise<number> {
  const port = Number(flag(f, 'port')) || ctx.port;
  if (f.daemon === true || f.bg === true) {
    const code = await startDaemon(ctx, port);
    if (code === 0 && f.open) openBrowser(engineUrl(port) + '/');
    return code;
  }
  // The packaged engine runs in production mode: only its own origin may control it (no dev-server ports).
  process.env.NODE_ENV ??= 'production';
  let startEngine = deps.startEngine;
  if (!startEngine) {
    try { startEngine = await loadEngine(); } catch (e) { ctx.error(ctx.t('engineMissing', (e as Error).message)); return 1; }
  }
  const staticDir = deps.staticDir === null ? undefined : deps.staticDir ?? findStaticDir();
  let eng: Awaited<ReturnType<StartEngine>>;
  try {
    const rawPort = flag(f, 'mobile-port');
    const mobilePort = rawPort === undefined ? undefined : Number(rawPort);
    if (mobilePort !== undefined && !(Number.isInteger(mobilePort) && mobilePort >= 1 && mobilePort <= 65535)) {
      ctx.error(ctx.t('badMobilePort', String(rawPort)));
      return 1;
    }
    const rawTeamPort = flag(f, 'team-port');
    const teamPort = rawTeamPort === undefined ? undefined : Number(rawTeamPort);
    if (teamPort !== undefined && !(Number.isInteger(teamPort) && teamPort >= 1 && teamPort <= 65535)) {
      ctx.error(ctx.t('badMobilePort', String(rawTeamPort)).replace('--mobile-port', '--team-port'));
      return 1;
    }
    const sharing = f.team === true || flag(f, 'team-name') !== undefined || teamPort !== undefined;
    const peers = teamPeers(ctx);
    const slack = slackForStart(ctx);
    const syncTo = syncSettings(ctx);
    if (slack.warning) ctx.log(slack.warning);
    eng = await startEngine({
      port, home: ctx.home, ...(staticDir ? { staticDir } : {}),
      ...(f.mobile || mobilePort ? { mobile: mobilePort ? { port: mobilePort } : {} } : {}),
      ...(sharing || peers.length ? {
        team: {
          ...(sharing ? { share: { handle: flag(f, 'team-name') ?? defaultHandle(), ...(teamPort ? { port: teamPort } : {}) } } : {}),
          ...(peers.length ? { peers } : {}),
        },
      } : {}),
      ...(slack.options ? { slack: slack.options } : {}),
      ...(syncTo ? { sync: syncTo } : {}),
    });
    if (syncTo) ctx.log(ctx.t('syncOn', syncTo.url));
    if (slack.options) ctx.log(ctx.t('slackOn', slack.options.channel, slack.options.approvers.length));
  } catch (e) {
    const err = e as { code?: string; pid?: number; lockPort?: number };
    if (err?.code === 'ENGINE_LOCKED') { ctx.error(ctx.t('engineLocked', ctx.home, err.pid ?? '?', err.lockPort ?? '?')); return 1; }
    throw e;
  }
  const url = engineUrl(eng.port);
  ctx.log(ctx.t('started', url));
  if (staticDir) ctx.log(ctx.t('uiAt', url + '/')); else ctx.log(ctx.t('noUi'));
  if (eng.mobile) await printMobile(ctx, eng.mobile);
  if (eng.team) {
    ctx.log(ctx.t('teamShareOn', eng.team.handle));
    if (eng.team.urls.length) for (const u of eng.team.urls) ctx.log(ctx.t('mobileUrl', `agentcity team add "${u}"`));
    else ctx.log(ctx.t('mobileNoLan', '?'));
    ctx.log(ctx.t('teamShareWarn'));
  }
  const followed = teamPeers(ctx);
  if (followed.length) ctx.log(ctx.t('teamFollowing', followed.map((p) => p.handle).join(', ')));
  if (f.open && staticDir) openBrowser(url + '/');
  if (deps.wait === false) { await eng.close(); return 0; }
  ctx.log(ctx.t('stopHint'));
  await new Promise<void>((resolve) => {
    const stop = (): void => { void Promise.resolve(eng.close()).finally(resolve); };
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
  });
  return 0;
}
