import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Box, Text, useApp, useInput, useStdin, useStdout } from 'ink';
import type { PlanNode } from '@agent-city/spec';
import {
  CATEGORY_TEXT_COLORS, PLAYBACK_SPEEDS, createReplayPlayer, diffHunks, diffLines, diffStats, formatDuration, formatUsd, narrate,
  openReplay, refreshFiles, refreshLessons, refreshSessions, safeCategory, selectAgents, selectAllSelectedEvents, selectPendingApprovals,
  selectPlan, selectReplay, selectSelectedSession, selectTimeline, sendLessonFeedback, sessionCardMarkdown, sessionsOf, summarizeSession,
  t, toolColor, agentUsage, formatTokens, tierSummary, TIER_LABEL, savings, type AgentCityStore, type AgentView, type EngineClient, type ReplayPlayer, sessionLabel, agentDisplayId,
} from '@agent-city/ui-core';
import { useAgentCity } from '@agent-city/ui-core/react';
import { CATEGORY_ICON } from '../components/parts.js';

export const TABS = ['control', 'plan', 'diff', 'memory', 'replay', 'help'] as const;
export type TuiTab = (typeof TABS)[number];

export type TuiProps = {
  store: AgentCityStore;
  client: EngineClient;
  initialTab?: TuiTab;
  /** Force read-only (no keyboard). Defaults to "stdin is not a TTY". */
  readOnly?: boolean;
  /** Writes the session card Markdown; returns the path. Injected in tests. */
  saveMarkdown?: (sessionId: string, md: string) => Promise<string>;
};

const STATUS_COLOR: Record<string, string> = { ok: 'green', error: 'red', blocked: 'yellow', cancelled: 'gray', running: 'cyan' };
const PLAN_COLOR: Record<string, string> = { pending: 'gray', active: 'cyan', done: 'green', failed: 'red', pruned: 'gray' };
const PLAN_ICON: Record<string, string> = { pending: '○', active: '◉', done: '✓', failed: '✗', pruned: '✂' };
const catColor = (c: string | undefined) => CATEGORY_TEXT_COLORS[safeCategory(c)];
const catIcon = (c: string | undefined) => CATEGORY_ICON[safeCategory(c)];
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

function agentIcon(a: AgentView): { icon: string; color: string } {
  switch (a.activity.kind) {
    case 'step': return { icon: catIcon(a.activity.category), color: catColor(a.activity.category) };
    case 'waiting': return { icon: '⏸', color: 'yellow' };
    case 'blocked': return { icon: '⛔', color: 'red' };
    case 'done': return { icon: '✓', color: 'green' };
    default: return { icon: '●', color: 'gray' };
  }
}

/** Plan nodes in depth-first order with their depth. */
function flattenPlan(nodes: PlanNode[]): { node: PlanNode; depth: number }[] {
  const ids = new Set(nodes.map((n) => n.id));
  const kids = new Map<string | undefined, PlanNode[]>();
  for (const n of nodes) {
    const p = n.parentId && ids.has(n.parentId) && n.parentId !== n.id ? n.parentId : undefined;
    kids.set(p, [...(kids.get(p) ?? []), n]);
  }
  const out: { node: PlanNode; depth: number }[] = [];
  const seen = new Set<string>();
  const walk = (p: string | undefined, depth: number) => {
    for (const n of kids.get(p) ?? []) {
      if (seen.has(n.id)) continue;
      seen.add(n.id);
      out.push({ node: n, depth });
      walk(n.id, depth + 1);
    }
  };
  walk(undefined, 0);
  return out;
}

export function TuiApp({ store, client, initialTab = 'control', readOnly, saveMarkdown }: TuiProps) {
  const { exit } = useApp();
  const { isRawModeSupported } = useStdin();
  const interactive = readOnly === undefined ? Boolean(isRawModeSupported) : !readOnly;
  const d = useMemo(() => ({ store, client }), [store, client]);

  const lang = useAgentCity((s) => s.lang, store);
  const conn = useAgentCity((s) => s.connection, store);
  const sessions = useAgentCity(sessionsOf, store);
  const selected = useAgentCity((s) => s.selectedSessionId, store);
  const usage = sessions.find((s) => s.id === selected)?.usage;
  // Ink must never draw more lines than the terminal has, or each update is printed again below the last one
  const { stdout } = useStdout();
  const [termRows, setTermRows] = useState(() => Math.max(12, (stdout?.rows ?? 30) - 1));
  useEffect(() => {
    if (!stdout?.on) return;
    const onResize = () => setTermRows(Math.max(12, (stdout.rows ?? 30) - 1));
    stdout.on('resize', onResize);
    return () => { stdout.off('resize', onResize); };
  }, [stdout]);
  const timelineRows = Math.max(3, Math.min(12, termRows - 14));
  const sessionRows = Math.max(2, Math.min(8, termRows - 18));
  const session = useAgentCity(selectSelectedSession, store);
  const followLive = useAgentCity((s) => s.followLive, store);
  const timeline = useAgentCity(selectTimeline, store);
  const agents = useAgentCity(selectAgents, store);
  const approvals = useAgentCity(selectPendingApprovals, store);
  const plan = useAgentCity(selectPlan, store);
  const filesMap = useAgentCity((s) => s.files, store);
  const filesStatus = useAgentCity((s) => s.filesStatus, store);
  const lessons = useAgentCity((s) => s.lessons, store);
  const lessonsStatus = useAgentCity((s) => s.lessonsStatus, store);
  const playback = useAgentCity((s) => s.playback, store);
  const replay = useAgentCity(selectReplay, store);
  const allEvents = useAgentCity(selectAllSelectedEvents, store);
  const tr = (k: string, v?: Record<string, string | number>) => t(k, lang, v);

  const [tab, setTab] = useState<TuiTab>(initialTab);
  const [planIdx, setPlanIdx] = useState(0);
  const [fileIdx, setFileIdx] = useState(0);
  const [diffScroll, setDiffScroll] = useState(0);
  const [lessonIdx, setLessonIdx] = useState(0);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [replayIdx, setReplayIdx] = useState(0);
  const [notice, setNotice] = useState<string>();

  const playerRef = useRef<ReplayPlayer | undefined>(undefined);
  useEffect(() => {
    const p = createReplayPlayer({ store });
    playerRef.current = p;
    return () => p.dispose();
  }, [store]);

  useEffect(() => { if (tab === 'diff' && selected) void refreshFiles(selected, d); }, [tab, selected, d]);
  useEffect(() => { if (tab === 'memory') void refreshLessons(undefined, undefined, d); }, [tab, d]);
  useEffect(() => { if (tab === 'replay') void refreshSessions(d); }, [tab, d]);

  const flatPlan = useMemo(() => flattenPlan(plan), [plan]);
  const files = selected ? filesMap[selected] ?? [] : [];
  const file = files[clamp(fileIdx, 0, Math.max(0, files.length - 1))];
  const diffRows = useMemo(() => {
    if (!file || file.skipped) return [];
    const lines = diffLines(file.before, file.after);
    const rows: { op: 'same' | 'add' | 'del' | 'gap'; text: string }[] = [];
    for (const c of diffHunks(lines)) {
      if (c.kind === 'gap') rows.push({ op: 'gap', text: tr('diff.gap', { n: c.count }) });
      else for (const l of c.lines) rows.push({ op: l.op, text: l.text });
    }
    return rows;
  }, [file, lang]);
  const card = useMemo(() => (selected && allEvents.length ? summarizeSession(allEvents, session) : undefined), [selected, allEvents, session]);
  const first = approvals[0];

  const flash = (m: string) => setNotice(m);
  const pickSession = (delta: number) => {
    const idx = sessions.findIndex((s) => s.id === selected);
    const next = sessions[clamp(idx + delta, 0, sessions.length - 1)];
    if (next) store.getState().selectSession(next.id);
  };

  useInput((input, key) => {
    if (searching) {
      if (key.return || key.escape) { setSearching(false); if (key.return) void refreshLessons(query || undefined, undefined, d); return; }
      if (key.backspace || key.delete) { setQuery((q) => q.slice(0, -1)); return; }
      if (input && !key.ctrl && !key.meta) setQuery((q) => q + input);
      return;
    }
    if (input === 'q' || (key.ctrl && input === 'c')) { playerRef.current?.dispose(); client.close(); exit(); return; }
    const n = Number(input);
    if (Number.isInteger(n) && n >= 1 && n <= TABS.length) { setTab(TABS[n - 1]!); setNotice(undefined); return; }
    if (first && input === 'a') { void client.decideApproval(first.requestId, { decision: 'allow', by: 'tui' }); return; }
    if (first && input === 'd') { void client.decideApproval(first.requestId, { decision: 'deny', by: 'tui' }); return; }
    const up = key.upArrow ? -1 : key.downArrow ? 1 : 0;
    switch (tab) {
      case 'control':
        if (up) pickSession(up);
        if (input === 'f') store.getState().followLiveSessions();
        if (input === ' ' && session) void client.sendControl(session.id, { type: session.paused ? 'resume' : 'pause' });
        break;
      case 'plan': {
        if (up) setPlanIdx((i) => clamp(i + up, 0, Math.max(0, flatPlan.length - 1)));
        const node = flatPlan[clamp(planIdx, 0, flatPlan.length - 1)]?.node;
        if (input === 'p' && node && selected && node.state !== 'pruned') {
          void client.sendControl(selected, { type: 'prune', nodeId: node.id });
          flash(tr('tui.pruned', { label: node.label }));
        }
        break;
      }
      case 'diff':
        if (up) { setFileIdx((i) => clamp(i + up, 0, Math.max(0, files.length - 1))); setDiffScroll(0); }
        if (key.leftArrow) setDiffScroll((s) => Math.max(0, s - 10));
        if (key.rightArrow) setDiffScroll((s) => clamp(s + 10, 0, Math.max(0, diffRows.length - 1)));
        break;
      case 'memory': {
        if (up) setLessonIdx((i) => clamp(i + up, 0, Math.max(0, lessons.length - 1)));
        if (input === '/') { setSearching(true); setQuery(''); }
        const l = lessons[clamp(lessonIdx, 0, lessons.length - 1)];
        if (l && (input === '+' || input === '-')) { void sendLessonFeedback(l.id, input === '+', d); flash(tr('tui.feedbackSent')); }
        break;
      }
      case 'replay': {
        if (up) setReplayIdx((i) => clamp(i + up, 0, Math.max(0, sessions.length - 1)));
        const target = sessions[clamp(replayIdx, 0, sessions.length - 1)];
        if (key.return && target) void openReplay(target.id, d);
        if (input === ' ') playerRef.current?.toggle();
        if (input === 's') {
          const i = PLAYBACK_SPEEDS.indexOf(playback.speed);
          playerRef.current?.setSpeed(PLAYBACK_SPEEDS[(i + 1) % PLAYBACK_SPEEDS.length]!);
        }
        if (key.leftArrow || key.rightArrow) playerRef.current?.seek(replay.index + (key.leftArrow ? -1 : 1));
        if (input === 'm' && card && saveMarkdown) {
          saveMarkdown(card.sessionId, sessionCardMarkdown(card, lang))
            .then((p) => flash(tr('tui.mdSaved', { path: p })))
            .catch((e: unknown) => flash(tr('tui.mdFail', { error: e instanceof Error ? e.message : String(e) })));
        }
        break;
      }
      default: break;
    }
  }, { isActive: interactive });

  const tabBar = (
    <Box gap={1}>
      {TABS.map((id, i) => (
        <Text key={id} inverse={id === tab} bold={id === tab}>{` ${i + 1} ${tr(`tui.tab.${id}`)} `}</Text>
      ))}
    </Box>
  );

  const header = (
    <Box gap={1} flexWrap="wrap">
      <Text bold>{tr('app.title')}</Text>
      <Text>·</Text>
      <Text color={conn.demo || conn.status === 'open' ? 'green' : conn.status === 'connecting' ? 'yellow' : 'red'}>
        {conn.demo ? tr('conn.demo') : tr(`conn.${conn.status}`)}
      </Text>
      {session ? <Text>· <Text color={toolColor(session.tool)}>{session.tool}</Text> {sessionLabel(session)}{session.paused ? <Text color="yellow"> [{tr('tui.paused')}]</Text> : null}</Text> : null}
      {!interactive ? <Text color="yellow">· {tr('tui.readOnly')}</Text> : null}
    </Box>
  );

  const approvalBox = (
    <Box marginTop={1} borderStyle="round" borderColor={first ? 'yellow' : 'gray'} flexDirection="column" paddingX={1}>
      <Text bold>{tr('approval.title')}{approvals.length > 1 ? ` (${approvals.length})` : ''}</Text>
      {first ? (
        <>
          <Text>{tr('approval.agent')}: {first.event.agent.id} · {tr('approval.action')}: {first.event.step?.action ?? first.event.kind}</Text>
          {first.event.step?.target ? <Text>{tr('approval.target')}: {first.event.step.target}</Text> : null}
          {first.event.approval?.reason ? <Text>{tr('approval.reason')}: {first.event.approval.reason}</Text> : null}
          <Text color="yellow">[a] {tr('approval.allow')}  [d] {tr('approval.deny')}</Text>
        </>
      ) : <Text dimColor>{tr('approval.none')}</Text>}
    </Box>
  );

  let body: ReactNode;
  if (tab === 'control') {
    body = (
      <>
        <Box flexDirection="row" gap={2}>
          <Box flexDirection="column" width={36}>
            <Text underline>{tr('sessions.title')}{followLive ? <Text color="cyan"> ({tr('tui.following')})</Text> : null}</Text>
            {sessions.length === 0 ? <Text dimColor>{tr('sessions.empty')}</Text> : sessions.slice(0, sessionRows).map((s) => (
              <Text key={s.id} inverse={s.id === selected} wrap="truncate">
                <Text color={toolColor(s.tool)}>■</Text> {sessionLabel(s)} · {s.tool} · {s.eventCount}{s.paused ? ' ⏸' : ''}
              </Text>
            ))}
            <Box marginTop={1} flexDirection="column">
              <Text underline>{tr('agents.title')}</Text>
              {usage ? <Text color="magenta" wrap="truncate">Σ {formatTokens(usage.total)} tokens · {tierSummary(usage)}</Text> : null}
              {usage?.budget ? (() => {
                const pct = Math.round(((usage.budgetUsed ?? usage.total) / usage.budget) * 100);
                return <Text color={pct >= 100 ? 'red' : pct >= 80 ? 'yellow' : 'gray'} wrap="truncate">{tr('budget.line', { pct, budget: formatTokens(usage.budget) })}</Text>;
              })() : null}
              {usage ? (() => {
                const s = savings([usage]);
                return s.savedUsd > 0
                  ? <Text color="green" wrap="truncate">{tr('savings.line', { actual: formatUsd(s.actualUsd), opus: formatUsd(s.allOpusUsd), saved: formatUsd(s.savedUsd), pct: s.savedPct })}</Text>
                  : <Text dimColor wrap="truncate">{tr('savings.none')}</Text>;
              })() : null}
              {agents.map((a) => {
                const ic = agentIcon(a);
                const u = agentUsage(usage, a.id);
                return (
                  <Text key={a.id} wrap="truncate">
                    <Text color={ic.color}>{ic.icon}</Text> {agentDisplayId(a.id)}: {a.activity.kind === 'step' ? tr('agent.step', { category: tr(`cat.${safeCategory(a.activity.category)}`) }) : tr(`agent.${a.activity.kind}`)}
                    {u ? <Text color="magenta"> · {TIER_LABEL[u.tier]} {formatTokens(u.tokens)}</Text> : null}
                  </Text>
                );
              })}
            </Box>
          </Box>
          <Box flexDirection="column" flexGrow={1}>
            <Text underline>{tr('timeline.title')}</Text>
            {timeline.slice(-timelineRows).map((e) => (
              <Text key={e.id} wrap="truncate">
                <Text dimColor>{e.ts.slice(11, 19)} </Text>
                <Text color={e.category ? catColor(e.category) : undefined}>{e.category ? catIcon(e.category) : '·'}</Text> {narrate(e, lang).sentence}
                {e.status ? <Text color={STATUS_COLOR[e.status] ?? 'gray'}> {tr(`status.${e.status}`)}</Text> : null}
              </Text>
            ))}
          </Box>
        </Box>
        {approvalBox}
      </>
    );
  } else if (tab === 'plan') {
    body = (
      <Box flexDirection="column">
        <Text underline>{tr('plan.title')}</Text>
        {flatPlan.length === 0 ? <Text dimColor>{tr('plan.empty')}</Text> : flatPlan.map(({ node, depth }, i) => (
          <Text key={node.id} inverse={i === clamp(planIdx, 0, flatPlan.length - 1)} wrap="truncate" strikethrough={node.state === 'pruned'}>
            {'  '.repeat(depth)}<Text color={PLAN_COLOR[node.state] ?? 'gray'}>{PLAN_ICON[node.state] ?? '?'}</Text> {node.label}
            {node.confidence !== undefined ? <Text dimColor> · {tr('plan.confidence', { p: Math.round(node.confidence * 100) })}</Text> : null}
          </Text>
        ))}
        {approvalBox}
      </Box>
    );
  } else if (tab === 'diff') {
    const st = selected ? filesStatus[selected] : undefined;
    body = (
      <Box flexDirection="row" gap={2}>
        <Box flexDirection="column" width={34}>
          <Text underline>{tr('diff.files')}</Text>
          {st === 'loading' && !files.length ? <Text dimColor>{tr('diff.loading')}</Text>
            : st === 'error' && !files.length ? <Text color="red">{tr('diff.error')}</Text>
              : !files.length ? <Text dimColor>{tr('diff.empty')}</Text>
                : files.map((f) => {
                  const s = f.skipped ? undefined : diffStats(diffLines(f.before, f.after));
                  return (
                    <Text key={`${f.eventId}:${f.path}`} inverse={f === file} wrap="truncate">
                      {f.path}{f.created ? ` (${tr('diff.created')})` : f.deleted ? ` (${tr('diff.deleted')})` : ''}
                      {s ? <Text><Text color="green"> +{s.added}</Text><Text color="red"> -{s.removed}</Text></Text> : null}
                    </Text>
                  );
                })}
        </Box>
        <Box flexDirection="column" flexGrow={1}>
          {!file ? <Text dimColor>{tr('diff.pick')}</Text> : (
            <>
              <Text bold>{file.path} <Text dimColor>{tr('diff.by', { agent: file.agentId, action: file.action, time: file.ts.slice(11, 19) })}</Text></Text>
              {file.skipped ? <Text color="yellow">{tr(`diff.skipped.${file.skipped}`)}</Text>
                : diffRows.length === 0 ? <Text dimColor>{tr('diff.noChange')}</Text>
                  : diffRows.slice(diffScroll, diffScroll + 20).map((r, i) => (
                    <Text key={diffScroll + i} wrap="truncate" color={r.op === 'add' ? 'green' : r.op === 'del' ? 'red' : r.op === 'gap' ? 'cyan' : undefined} dimColor={r.op === 'same'}>
                      {r.op === 'add' ? '+ ' : r.op === 'del' ? '- ' : r.op === 'gap' ? '@@ ' : '  '}{r.text}
                    </Text>
                  ))}
            </>
          )}
        </Box>
      </Box>
    );
  } else if (tab === 'memory') {
    body = (
      <Box flexDirection="column">
        <Text underline>{tr('memory.title')}</Text>
        {searching || query ? <Text>{tr('tui.searchPrompt')}<Text color="cyan">{query}</Text>{searching ? '▌' : ''}</Text> : null}
        {lessonsStatus === 'loading' && !lessons.length ? <Text dimColor>{tr('memory.loading')}</Text>
          : lessonsStatus === 'error' ? <Text color="red">{tr('memory.error')}</Text>
            : !lessons.length ? <Text dimColor>{tr('memory.empty')}</Text>
              : lessons.map((l, i) => {
                const on = i === clamp(lessonIdx, 0, lessons.length - 1);
                return (
                  <Box key={l.id} flexDirection="column">
                    <Text inverse={on} wrap="truncate">{l.verified ? <Text color="green">✓</Text> : '·'} {l.text}</Text>
                    {on ? (
                      <Text dimColor wrap="truncate">  {tr('memory.evidence')}: {l.evidence} · {tr('memory.score')}: {l.score.toFixed(2)} · {tr('memory.uses')}: {l.uses} · {tr('memory.source')}: {l.source.tool}</Text>
                    ) : null}
                  </Box>
                );
              })}
      </Box>
    );
  } else if (tab === 'replay') {
    const width = 40;
    const pos = replay.max ? Math.round((replay.index / replay.max) * width) : width;
    body = (
      <Box flexDirection="row" gap={2}>
        <Box flexDirection="column" width={34}>
          <Text underline>{tr('replay.sessions')}</Text>
          {sessions.length === 0 ? <Text dimColor>{tr('sessions.empty')}</Text> : sessions.map((s, i) => (
            <Text key={s.id} inverse={i === clamp(replayIdx, 0, sessions.length - 1)} wrap="truncate">
              {s.id === selected ? '▸' : ' '} <Text color={toolColor(s.tool)}>■</Text> {sessionLabel(s)} · {s.eventCount}
            </Text>
          ))}
        </Box>
        <Box flexDirection="column" flexGrow={1}>
          {!selected ? <Text dimColor>{tr('replay.pick')}</Text> : (
            <>
              <Text>
                {playback.playing ? '▶' : '⏸'} {replay.live ? <Text color="green">{tr('replay.live')}</Text> : tr('replay.position', { i: replay.index + 1, n: replay.max + 1 })}
                {' · '}{tr('replay.speed')}: {playback.speed}x
              </Text>
              <Text><Text color="cyan">{'━'.repeat(pos)}</Text><Text dimColor>{'─'.repeat(width - pos)}</Text></Text>
              {card ? (
                <Box marginTop={1} flexDirection="column" borderStyle="round" paddingX={1}>
                  <Text bold>{tr('card.title')}</Text>
                  <Text>{tr('card.tool')}: <Text color={toolColor(card.tool)}>{card.tool}</Text> · {tr('card.duration')}: {formatDuration(card.durationMs)}</Text>
                  <Text>{tr('card.steps')}: {card.totalSteps} · {tr('card.errors')}: {card.errors} · {tr('card.cost')}: {card.costUsd === undefined ? tr('card.noCost') : formatUsd(card.costUsd)}</Text>
                  <Text>{tr('card.approvals')}: {tr('card.approvalsValue', { a: card.approvals.allow, d: card.approvals.deny })}</Text>
                  <Text>{tr('card.lessons')}: {tr('card.lessonsValue', { w: card.lessonsWritten.length, r: card.lessonsRecalled.length })}</Text>
                  <Text wrap="truncate">{tr('card.files')}: {card.files.length ? card.files.join(', ') : tr('card.noFiles')}</Text>
                </Box>
              ) : <Text dimColor>{tr('card.empty')}</Text>}
            </>
          )}
        </Box>
      </Box>
    );
  } else {
    body = (
      <Box flexDirection="column">
        {TABS.filter((x) => x !== 'help').map((x, i) => (
          <Text key={x}><Text bold>{i + 1} {tr(`tui.tab.${x}`)}</Text>: {tr(`tui.keys.${x}`)}</Text>
        ))}
        <Text>{tr('tui.keys.global')}</Text>
      </Box>
    );
  }

  return (
    <Box flexDirection="column" height={termRows} overflow="hidden">
      {header}
      {tabBar}
      <Box marginTop={1} flexDirection="column">{body}</Box>
      {notice ? <Text color="cyan">{notice}</Text> : null}
      <Text dimColor>{tab === 'help' ? tr('tui.keys.global') : `${tr(`tui.keys.${tab}`)} · ${tr('tui.keys.global')}`}</Text>
    </Box>
  );
}
