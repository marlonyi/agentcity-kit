/** Language Model Tools for Copilot / VS Code chat agents. See https://code.visualstudio.com/api/extension-guides/ai/tools */
import * as vscode from 'vscode';
import { randomUUID } from 'node:crypto';
import type { AgentEvent, Lesson, PreToolResponse, StepCategory } from '@agent-city/spec';
import type { EngineClient } from './engineClient.js';
import { t } from './i18n.js';

export type ApprovalInput = { action: string; category?: string; target?: string; summary?: string };
export type RecallInput = { query: string; project?: string };

const CATEGORIES = ['search', 'read', 'write', 'execute', 'test', 'plan', 'communicate', 'other'] as const;

/** Builds a spec v0.1 step.start event for /hooks/pre-tool. */
export function buildApprovalEvent(input: ApprovalInput, ctx: { sessionId: string; cwd?: string; project?: string; vscodeVersion?: string }): AgentEvent {
  const category: StepCategory = (CATEGORIES as readonly string[]).includes(input.category ?? '') ? (input.category as StepCategory) : 'other';
  return {
    v: '0.1',
    id: randomUUID(),
    ts: new Date().toISOString(),
    source: { tool: 'vscode-chat', version: ctx.vscodeVersion },
    session: { id: ctx.sessionId, cwd: ctx.cwd, project: ctx.project },
    agent: { id: 'vscode-chat', role: 'chat' },
    kind: 'step.start',
    step: { action: input.action, category, target: input.target, summary: input.summary?.slice(0, 200) },
  } as AgentEvent;
}

export function formatDecision(r: PreToolResponse): string {
  return r.decision === 'allow'
    ? `allow${r.reason ? `: ${r.reason}` : ''}`
    : `deny${r.reason ? `: ${r.reason}` : ''}. Do NOT perform this action.`;
}

export function formatLessons(lessons: Lesson[]): string {
  const verified = lessons.filter((l) => l.verified);
  if (verified.length === 0) return 'No verified lessons found.';
  return verified
    .slice(0, 10)
    .map((l, i) => `${i + 1}. ${l.text} (score ${l.score}, source ${l.source.tool}; evidence: ${l.evidence})`)
    .join('\n');
}

export function registerTools(client: () => EngineClient, sessionId: string): vscode.Disposable[] {
  if (!vscode.lm?.registerTool) return [];
  const cwd = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
  const project = vscode.workspace.workspaceFolders?.[0]?.name;

  const approval: vscode.LanguageModelTool<ApprovalInput> = {
    prepareInvocation(options) {
      const i = options.input;
      return {
        invocationMessage: t('Waiting for AgentCity approval: {0}', i.action),
        confirmationMessages: {
          title: t('Send approval request to AgentCity?'),
          message: new vscode.MarkdownString(t('Action: **{0}**\n\nTarget: `{1}`\n\n{2}', i.action, i.target ?? '-', i.summary ?? '')),
        },
      };
    },
    async invoke(options, token) {
      const ctrl = new AbortController();
      const sub = token.onCancellationRequested(() => ctrl.abort());
      try {
        const event = buildApprovalEvent(options.input, { sessionId, cwd, project, vscodeVersion: vscode.version });
        const r = await client().preTool(event, ctrl.signal, undefined, true);
        return new vscode.LanguageModelToolResult([new vscode.LanguageModelTextPart(formatDecision(r))]);
      } catch {
        throw new Error('AgentCity engine is not reachable; approval could not be obtained. Do not perform the action; ask the user directly.');
      } finally {
        sub.dispose();
      }
    },
  };

  const recall: vscode.LanguageModelTool<RecallInput> = {
    prepareInvocation(options) {
      return { invocationMessage: t('Searching AgentCity memory: {0}', options.input.query) };
    },
    async invoke(options) {
      try {
        const lessons = await client().lessons(options.input.query, options.input.project ?? project);
        return new vscode.LanguageModelToolResult([new vscode.LanguageModelTextPart(formatLessons(lessons))]);
      } catch {
        throw new Error('AgentCity engine is not reachable; no lessons available. Continue without them.');
      }
    },
  };

  return [
    vscode.lm.registerTool('agentcity_request_approval', approval),
    vscode.lm.registerTool('agentcity_recall_lessons', recall),
  ];
}
