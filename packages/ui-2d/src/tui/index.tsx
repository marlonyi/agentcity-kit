import { Box, Text, render, useApp, useInput, useStdin } from 'ink';
import {
  connectEngine, createAgentCityStore, detectLang, runDemo, selectAgents, selectPendingApprovals, selectTimeline,
  sessionsOf, t, type AgentCityStore, type EngineClient, type Lang,
} from '@agentcity/ui-core';
import { useAgentCity } from '@agentcity/ui-core/react';
import { CATEGORY_ICON, formatMs } from '../components/parts.js';

export type TuiProps = { store: AgentCityStore; client: EngineClient };

const STATUS_COLOR: Record<string, string> = { ok: 'green', error: 'red', blocked: 'yellow', cancelled: 'gray', running: 'cyan' };

export function TuiApp({ store, client }: TuiProps) {
  const { exit } = useApp();
  const { isRawModeSupported } = useStdin();
  const lang = useAgentCity((s) => s.lang, store);
  const conn = useAgentCity((s) => s.connection, store);
  const sessions = useAgentCity(sessionsOf, store);
  const selected = useAgentCity((s) => s.selectedSessionId, store);
  const timeline = useAgentCity(selectTimeline, store);
  const agents = useAgentCity(selectAgents, store);
  const approvals = useAgentCity(selectPendingApprovals, store);
  const tr = (k: string, v?: Record<string, string | number>) => t(k, lang, v);
  const first = approvals[0];

  useInput((input, key) => {
    if (input === 'q' || (key.ctrl && input === 'c')) { client.close(); exit(); return; }
    if (first && input === 'a') void client.decideApproval(first.requestId, { decision: 'allow', by: 'tui' });
    if (first && input === 'd') void client.decideApproval(first.requestId, { decision: 'deny', by: 'tui' });
    if (key.upArrow || key.downArrow) {
      const idx = sessions.findIndex((s) => s.id === selected);
      const next = sessions[Math.min(sessions.length - 1, Math.max(0, idx + (key.upArrow ? -1 : 1)))];
      if (next) store.getState().selectSession(next.id);
    }
  }, { isActive: Boolean(isRawModeSupported) });

  return (
    <Box flexDirection="column">
      <Box>
        <Text bold>{tr('app.title')}</Text>
        <Text> · </Text>
        <Text color={conn.demo || conn.status === 'open' ? 'green' : conn.status === 'connecting' ? 'yellow' : 'red'}>
          {conn.demo ? tr('conn.demo') : tr(`conn.${conn.status}`)}
        </Text>
      </Box>
      <Box marginTop={1} flexDirection="row" gap={2}>
        <Box flexDirection="column" width={34}>
          <Text underline>{tr('sessions.title')}</Text>
          {sessions.length === 0 ? <Text dimColor>{tr('sessions.empty')}</Text> : sessions.slice(0, 8).map((s) => (
            <Text key={s.id} inverse={s.id === selected} wrap="truncate">{s.project ?? s.id} · {s.tool} · {s.eventCount}</Text>
          ))}
          <Box marginTop={1} flexDirection="column">
            <Text underline>{tr('agents.title')}</Text>
            {agents.map((a) => (
              <Text key={a.id} wrap="truncate">
                {a.activity.kind === 'step' ? CATEGORY_ICON[a.activity.category] : '●'} {a.id}: {a.activity.kind === 'step' ? tr('agent.step', { category: tr(`cat.${a.activity.category}`) }) : tr(`agent.${a.activity.kind}`)}
              </Text>
            ))}
          </Box>
        </Box>
        <Box flexDirection="column" flexGrow={1}>
          <Text underline>{tr('timeline.title')}</Text>
          {timeline.slice(-12).map((e) => (
            <Text key={e.id} wrap="truncate">
              <Text dimColor>{e.ts.slice(11, 19)} </Text>
              {e.category ? CATEGORY_ICON[e.category] : '·'} {e.agentId} <Text bold>{e.action ?? e.kind}</Text>
              {e.target ? ` ${e.target}` : ''}
              {e.status ? <Text color={STATUS_COLOR[e.status]}> {tr(`status.${e.status}`)}</Text> : null}
              {e.durationMs !== undefined ? <Text dimColor> {formatMs(e.durationMs)}</Text> : null}
            </Text>
          ))}
        </Box>
      </Box>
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
      <Text dimColor>{tr('tui.help')}</Text>
    </Box>
  );
}

export type RunTuiOptions = { url?: string; demo?: boolean; lang?: Lang };

/** Starts the terminal UI. Resolves when the user quits. */
export async function runTui(opts: RunTuiOptions | string = {}): Promise<void> {
  const o = typeof opts === 'string' ? { url: opts } : opts;
  const store = createAgentCityStore({ lang: o.lang ?? detectLang(process.env.LANG) });
  const client = o.demo ? runDemo({ store, loop: true }) : connectEngine(o.url, { store });
  const app = render(<TuiApp store={store} client={client} />);
  await app.waitUntilExit();
  client.close();
}
