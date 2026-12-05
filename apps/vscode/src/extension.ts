import * as vscode from 'vscode';
import * as path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { PendingApproval, SessionSummary } from '@agent-city/spec';
import { EngineClient } from './engineClient.js';
import { emptyState, reduce, summarize, describeApproval, isLive, normalizePath, resolveTarget, type EngineState } from './state.js';
import { DIFF_SCHEME, DiffContentProvider, buildDiffUri, netPerPath } from './diff.js';
import { ControlRoomView } from './webview.js';
import { registerTools } from './tools.js';
import { t } from './i18n.js';

const DEFAULT_PORT = 4317;

function cfg() {
  const c = vscode.workspace.getConfiguration('agentcity');
  return {
    port: c.get<number>('port', DEFAULT_PORT),
    notifications: c.get<boolean>('notifications', true),
    highlight: c.get<boolean>('highlightActiveFiles', true),
  };
}

export function activate(context: vscode.ExtensionContext): void {
  let client = new EngineClient({ port: cfg().port });
  const state: EngineState = emptyState();
  const notified = new Set<string>();

  // Status bar
  const status = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
  status.command = 'agentcity.openControlRoom';
  status.name = 'AgentCity';
  const renderStatus = () => {
    const s = summarize(state);
    if (s.level === 'off') {
      status.text = '$(circle-slash) AgentCity';
      status.tooltip = t('AgentCity engine not connected ({0}). Click to open.', client.baseUrl);
      status.backgroundColor = undefined;
    } else {
      status.text = `$(pulse) ${s.agents}${s.pending > 0 ? `  $(bell-dot) ${s.pending}` : ''}`;
      status.tooltip = t('AgentCity: {0} agents working, {1} approvals pending', s.agents, s.pending);
      status.backgroundColor = s.pending > 0 ? new vscode.ThemeColor('statusBarItem.warningBackground') : undefined;
    }
    status.show();
  };

  // Decorations: files an agent is touching right now
  const decoration = vscode.window.createTextEditorDecorationType({
    isWholeLine: true,
    overviewRulerColor: new vscode.ThemeColor('editorWarning.foreground'),
    overviewRulerLane: vscode.OverviewRulerLane.Full,
    backgroundColor: new vscode.ThemeColor('diffEditor.insertedLineBackground'),
    after: { contentText: '', color: new vscode.ThemeColor('editorCodeLens.foreground') },
  });
  const activeByPath = (): Map<string, string> => {
    const m = new Map<string, string>();
    for (const f of state.activeFiles.values()) {
      const cwd = state.sessions.get(f.sessionId)?.cwd;
      m.set(normalizePath(resolveTarget(f.target, cwd, path.join, path.isAbsolute)), f.agentId);
    }
    return m;
  };
  const renderDecorations = () => {
    const on = cfg().highlight;
    const active = on ? activeByPath() : new Map<string, string>();
    for (const ed of vscode.window.visibleTextEditors) {
      if (ed.document.uri.scheme !== 'file') continue;
      const agent = active.get(normalizePath(ed.document.uri.fsPath));
      if (agent) {
        const range = new vscode.Range(0, 0, 0, 0);
        ed.setDecorations(decoration, [{ range, renderOptions: { after: { contentText: `  ${t('AgentCity: {0} is working on this file', agent)}` } } }]);
      } else {
        ed.setDecorations(decoration, []);
      }
    }
  };

  // Side view
  const view = new ControlRoomView(() => client.baseUrl, () => client.isConnected, () => startEngine(), () => void reconnect());
  context.subscriptions.push(vscode.window.registerWebviewViewProvider(ControlRoomView.id, view, { webviewOptions: { retainContextWhenHidden: true } }));

  // Diff provider
  const diff = new DiffContentProvider((id) => client.sessionFiles(id));
  context.subscriptions.push(vscode.workspace.registerTextDocumentContentProvider(DIFF_SCHEME, diff), diff);

  const notify = (a: PendingApproval) => {
    if (!cfg().notifications || notified.has(a.requestId)) return;
    notified.add(a.requestId);
    const approve = t('Approve');
    const deny = t('Deny');
    const show = t('View');
    // Never auto-approves: only an explicit click decides. Dismissing leaves it pending in the engine.
    void vscode.window
      .showWarningMessage(t('AgentCity: {0} wants to run {1}', a.event.agent.id, describeApproval(a)), approve, deny, show)
      .then(async (choice) => {
        if (choice === approve) await decide(a, 'allow');
        else if (choice === deny) await decide(a, 'deny');
        else if (choice === show) await vscode.commands.executeCommand('agentcity.openControlRoom');
      });
  };

  const decide = async (a: PendingApproval, decision: 'allow' | 'deny') => {
    try {
      await client.decide(a.requestId, { decision, by: 'vscode' });
      state.approvals.delete(a.requestId);
      renderStatus();
    } catch (e) {
      void vscode.window.showErrorMessage(t('AgentCity: could not send the decision ({0}).', String((e as Error).message)));
    }
  };

  const wire = () => {
    client.onMessage((m) => {
      reduce(state, m);
      if (m.type === 'hello') m.approvals.forEach(notify);
      if (m.type === 'approval.pending') notify(m.approval);
      if (m.type === 'approval.resolved') notified.delete(m.requestId);
      renderStatus();
      renderDecorations();
    });
    client.onStatus((c) => {
      state.connected = c;
      if (!c) state.activeFiles.clear();
      renderStatus();
      renderDecorations();
      void view.refresh();
    });
    client.start();
  };

  const reconnect = async () => {
    client.stop();
    client = new EngineClient({ port: cfg().port });
    Object.assign(state, emptyState());
    wire();
    renderStatus();
    await view.refresh();
  };

  const startEngine = () => {
    const term = vscode.window.terminals.find((x) => x.name === 'AgentCity') ?? vscode.window.createTerminal({ name: 'AgentCity', env: { AGENTCITY_PORT: String(cfg().port) } });
    term.show();
    term.sendText('agentcity start');
  };

  const pickApproval = async (): Promise<PendingApproval | undefined> => {
    const list = state.connected ? await client.approvals().catch(() => [...state.approvals.values()]) : [];
    if (list.length === 0) {
      void vscode.window.showInformationMessage(t('AgentCity: no pending approvals.'));
      return undefined;
    }
    if (list.length === 1) return list[0];
    const pick = await vscode.window.showQuickPick(
      list.map((a) => ({ label: describeApproval(a), description: a.event.agent.id, detail: a.createdAt, a })),
      { placeHolder: t('Select a pending approval') },
    );
    return pick?.a;
  };

  const pickSession = async (filter: (s: SessionSummary) => boolean): Promise<SessionSummary | undefined> => {
    let list: SessionSummary[] = [];
    try {
      list = await client.sessions();
    } catch {
      void vscode.window.showWarningMessage(t('AgentCity engine is not running at {0}.', client.baseUrl));
      return undefined;
    }
    list = list.filter(filter).sort((a, b) => b.lastEventAt.localeCompare(a.lastEventAt));
    if (list.length === 0) {
      void vscode.window.showInformationMessage(t('AgentCity: no matching sessions.'));
      return undefined;
    }
    const pick = await vscode.window.showQuickPick(
      list.map((s) => ({ label: `${s.tool} ${s.project ?? ''}`.trim(), description: s.id, detail: `${s.lastEventAt} · ${s.eventCount}`, s })),
      { placeHolder: t('Select a session') },
    );
    return pick?.s;
  };

  const control = async (type: 'pause' | 'resume') => {
    const s = await pickSession((x) => isLive(x) && (type === 'pause' ? !x.paused : !!x.paused));
    if (!s) return;
    try {
      await client.control(s.id, { type });
    } catch (e) {
      void vscode.window.showErrorMessage(String((e as Error).message));
    }
  };

  const showDiff = async () => {
    const s = await pickSession(() => true);
    if (!s) return;
    const files = await client.sessionFiles(s.id).catch(() => undefined);
    if (!files || files.length === 0) {
      void vscode.window.showInformationMessage(t('AgentCity: this session did not change any file.'));
      return;
    }
    diff.prime(s.id, files);
    const net = netPerPath(files);
    const pick = net.length === 1
      ? { c: net[0]! }
      : await vscode.window.showQuickPick(net.map((c) => ({ label: c.path, description: c.created ? t('created') : c.deleted ? t('deleted') : c.action, c })), { placeHolder: t('Select a file') });
    if (!pick) return;
    const c = pick.c;
    const left = buildDiffUri({ sessionId: s.id, eventId: c.eventId, side: 'before', path: c.path });
    const right = buildDiffUri({ sessionId: s.id, eventId: c.eventId, side: 'after', path: c.path });
    await vscode.commands.executeCommand('vscode.diff', left, right, t('{0} (AgentCity: before ↔ after)', path.basename(c.path)));
  };

  context.subscriptions.push(
    status,
    decoration,
    vscode.commands.registerCommand('agentcity.openControlRoom', async () => {
      await vscode.commands.executeCommand('workbench.view.extension.agentcity');
      view.reveal();
    }),
    vscode.commands.registerCommand('agentcity.approvePending', async () => {
      const a = await pickApproval();
      if (a) await decide(a, 'allow');
    }),
    vscode.commands.registerCommand('agentcity.denyPending', async () => {
      const a = await pickApproval();
      if (a) await decide(a, 'deny');
    }),
    vscode.commands.registerCommand('agentcity.pauseSession', () => control('pause')),
    vscode.commands.registerCommand('agentcity.resumeSession', () => control('resume')),
    vscode.commands.registerCommand('agentcity.showSessionDiff', showDiff),
    vscode.commands.registerCommand('agentcity.startEngine', startEngine),
    vscode.window.onDidChangeVisibleTextEditors(renderDecorations),
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration('agentcity.port')) void reconnect();
      if (e.affectsConfiguration('agentcity.highlightActiveFiles')) renderDecorations();
    }),
    ...registerTools(() => client, `vscode-${randomUUID()}`),
    { dispose: () => client.stop() },
  );

  wire();
  renderStatus();
}

export function deactivate(): void {
  /* disposables handle cleanup */
}
