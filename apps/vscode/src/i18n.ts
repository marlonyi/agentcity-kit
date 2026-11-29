import * as vscode from 'vscode';

/** Runtime strings: English source text, translated through l10n/bundle.l10n.<lang>.json. */
export function t(message: string, ...args: Array<string | number>): string {
  return vscode.l10n.t(message, ...args);
}
