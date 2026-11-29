import * as vscode from 'vscode';
import { randomBytes } from 'node:crypto';
import { t } from './i18n.js';

export type ViewStrings = { title: string; down: string; start: string; retry: string };

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);
}

/** Origin only (scheme://host:port) for the CSP frame-src. */
export function originOf(url: string): string {
  const u = new URL(url);
  return `${u.protocol}//${u.host}`;
}

/**
 * HTML for the side view. CSP: nothing loads except the engine origin in a frame, our inline styles,
 * and one nonce'd script that posts 'start' / 'retry' to the extension.
 */
export function renderHtml(opts: { cspSource: string; frameUrl: string; connected: boolean; nonce: string; strings: ViewStrings }): string {
  const { cspSource, frameUrl, connected, nonce, strings } = opts;
  const origin = originOf(frameUrl);
  const csp = [
    "default-src 'none'",
    `frame-src ${origin}`,
    `style-src ${cspSource} 'unsafe-inline'`,
    `script-src 'nonce-${nonce}'`,
  ].join('; ');
  const body = connected
    ? `<iframe src="${esc(frameUrl)}" title="${esc(strings.title)}" sandbox="allow-scripts allow-same-origin allow-forms allow-popups"></iframe>`
    : `<div class="down"><p>${esc(strings.down)}</p>
<button id="start">${esc(strings.start)}</button> <button id="retry" class="secondary">${esc(strings.retry)}</button></div>`;
  return `<!DOCTYPE html>
<html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
html,body{margin:0;padding:0;height:100%;color:var(--vscode-foreground);font-family:var(--vscode-font-family)}
iframe{border:0;width:100%;height:100vh;display:block}
.down{padding:12px}
button{background:var(--vscode-button-background);color:var(--vscode-button-foreground);border:0;padding:6px 12px;cursor:pointer}
button.secondary{background:var(--vscode-button-secondaryBackground);color:var(--vscode-button-secondaryForeground)}
</style></head>
<body>${body}
<script nonce="${nonce}">
const vscode = acquireVsCodeApi();
for (const id of ['start', 'retry']) { const b = document.getElementById(id); if (b) b.addEventListener('click', () => vscode.postMessage({ type: id })); }
</script></body></html>`;
}

export class ControlRoomView implements vscode.WebviewViewProvider {
  static readonly id = 'agentcity.controlRoom';
  private view: vscode.WebviewView | undefined;

  constructor(
    private readonly getUrl: () => string,
    private readonly isConnected: () => boolean,
    private readonly onStart: () => void,
    private readonly onRetry: () => void,
  ) {}

  resolveWebviewView(view: vscode.WebviewView): void {
    this.view = view;
    view.webview.options = { enableScripts: true, localResourceRoots: [] };
    view.webview.onDidReceiveMessage((m: { type?: string }) => {
      if (m?.type === 'start') this.onStart();
      if (m?.type === 'retry') this.onRetry();
    });
    view.onDidDispose(() => (this.view = undefined));
    void this.refresh();
  }

  reveal(): void {
    this.view?.show(true);
  }

  async refresh(): Promise<void> {
    const view = this.view;
    if (!view) return;
    // asExternalUri makes it work in remote / Codespaces setups (port forwarding); local stays 127.0.0.1.
    const external = await vscode.env.asExternalUri(vscode.Uri.parse(this.getUrl()));
    view.webview.html = renderHtml({
      cspSource: view.webview.cspSource,
      frameUrl: external.toString(true),
      connected: this.isConnected(),
      nonce: randomBytes(16).toString('base64'),
      strings: {
        title: t('AgentCity control room'),
        down: t('The AgentCity engine is not running at {0}.', this.getUrl()),
        start: t('Start engine'),
        retry: t('Retry'),
      },
    });
  }
}
