import path from 'node:path';
import type { AgentEvent } from '@agent-city/spec';

/**
 * Actions across providers that spawn a delegated subagent:
 * - Claude Code: Task, Agent
 * - Antigravity: invoke_subagent (mapped to Task), swarm
 * - Cursor / Codex / Gemini CLI / generic MCP: subagent, spawn_agent, dispatch_agent, delegate
 */
const DELEGATION_ACTIONS = new Set([
  'task',
  'agent',
  'invoke_subagent',
  'subagent',
  'spawn_agent',
  'dispatch_agent',
  'delegate',
  'swarm',
]);

const DEFAULT_WINDOW_MS = 30_000;
const MAX_PENDING_SLOTS = 64;
const MAX_BINDINGS = 500;

type PendingSlot = {
  parentSessionId: string;
  parentAgentId: string;
  tool: string;
  workspaceKey: string;
  role?: string;
  expiresAt: number;
};

export type ChildBinding = {
  parentSessionId: string;
  parentAgentId: string;
  agentId: string;
  role?: string;
};

export type SubagentCorrelator = {
  /**
   * Correlates an incoming local event:
   * 1. Records delegation intent when a parent session starts a subagent tool call.
   * 2. Binds a brand-new child session arriving within the window from the same tool & workspace
   *    to its parent session as a real subagent (`agent.parentId` set, `session.start` -> `agent.spawn`,
   *    `session.end` -> `agent.end` so it never closes the parent session).
   * 3. Ensures native in-session subagents (`agent.id !== 'main'`) always carry `parentId`.
   */
  correlate(ev: AgentEvent, knownSessions: ReadonlySet<string>, now?: number): AgentEvent;
  /** Returns the parent binding if `rawSessionId` was folded into a parent session. */
  bindingOf(rawSessionId: string): ChildBinding | undefined;
};

function normWorkspace(cwd?: string, project?: string): string {
  if (cwd && cwd.trim()) {
    return path.normalize(cwd.trim()).replace(/[\\/]+$/, '').toLowerCase();
  }
  if (project && project.trim()) {
    return `project:${project.trim().toLowerCase()}`;
  }
  return '';
}

function slugRole(role: string | undefined, fallbackId: string): string {
  if (role && role.trim()) {
    const slug = role
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 28);
    if (slug.length >= 2) return slug;
  }
  const clean = fallbackId.replace(/[^a-zA-Z0-9_-]/g, '');
  return `sub-${clean.slice(0, 8) || 'agent'}`;
}

function isDelegationStart(ev: AgentEvent): boolean {
  if (ev.kind !== 'step.start') return false;
  const action = ev.step?.action?.trim().toLowerCase();
  return !!action && DELEGATION_ACTIONS.has(action);
}

function sameWorkspace(a: string, b: string): boolean {
  if (!a || !b) return true; // if one side omitted cwd/project, allow same-tool match within window
  if (a === b) return true;
  const baseA = a.startsWith('project:') ? a.slice(8) : path.basename(a);
  const baseB = b.startsWith('project:') ? b.slice(8) : path.basename(b);
  return baseA.length > 0 && baseA === baseB;
}

function compatibleTool(parentTool: string, childTool: string): boolean {
  if (parentTool === childTool) return true;
  // An IDE/CLI orchestrator may spawn an MCP-only subagent or vice versa
  return parentTool === 'mcp' || childTool === 'mcp';
}

export function createSubagentCorrelator(windowMs = DEFAULT_WINDOW_MS): SubagentCorrelator {
  const pending: PendingSlot[] = [];
  const bindings = new Map<string, ChildBinding>();
  const usedIdsPerParent = new Map<string, Set<string>>();

  const prune = (now: number): void => {
    for (let i = pending.length - 1; i >= 0; i--) {
      if (pending[i]!.expiresAt <= now) pending.splice(i, 1);
    }
  };

  const uniqueAgentId = (parentSessionId: string, base: string): string => {
    let set = usedIdsPerParent.get(parentSessionId);
    if (!set) {
      set = new Set(['main']);
      usedIdsPerParent.set(parentSessionId, set);
    }
    if (!set.has(base)) {
      set.add(base);
      return base;
    }
    for (let n = 2; n < 100; n++) {
      const candidate = `${base}-${n}`;
      if (!set.has(candidate)) {
        set.add(candidate);
        return candidate;
      }
    }
    return `${base}-${Date.now().toString(36).slice(-4)}`;
  };

  const rewrite = (ev: AgentEvent, binding: ChildBinding): AgentEvent => {
    const kind =
      ev.kind === 'session.start'
        ? 'agent.spawn'
        : ev.kind === 'session.end'
          ? 'agent.end'
          : ev.kind;
    return {
      ...ev,
      kind,
      session: {
        ...ev.session,
        id: binding.parentSessionId,
      },
      agent: {
        ...ev.agent,
        id: binding.agentId,
        parentId: binding.parentAgentId,
        ...(binding.role && !ev.agent.role ? { role: binding.role } : {}),
      },
    };
  };

  return {
    bindingOf(rawSessionId: string): ChildBinding | undefined {
      return bindings.get(rawSessionId);
    },

    correlate(ev: AgentEvent, knownSessions: ReadonlySet<string>, now = Date.now()): AgentEvent {
      prune(now);

      // 1. Already bound child session -> always rewrite to parent session + subagent id
      const existing = bindings.get(ev.session.id);
      if (existing) {
        const mapped = rewrite(ev, existing);
        if (isDelegationStart(mapped)) {
          // Nested subagent delegation (subagent spawning its own child)
          if (pending.length >= MAX_PENDING_SLOTS) pending.shift();
          pending.push({
            parentSessionId: mapped.session.id,
            parentAgentId: mapped.agent.id,
            tool: mapped.source.tool,
            workspaceKey: normWorkspace(mapped.session.cwd, mapped.session.project),
            role: mapped.step?.target,
            expiresAt: now + windowMs,
          });
        }
        return mapped;
      }

      // 2. Brand-new session arriving while a parent has an open delegation slot
      if (!knownSessions.has(ev.session.id) && pending.length > 0) {
        const ws = normWorkspace(ev.session.cwd, ev.session.project);
        const idx = pending.findIndex(
          (slot) =>
            slot.parentSessionId !== ev.session.id &&
            compatibleTool(slot.tool, ev.source.tool) &&
            sameWorkspace(slot.workspaceKey, ws),
        );
        if (idx !== -1) {
          const [slot] = pending.splice(idx, 1);
          const agentId = uniqueAgentId(slot!.parentSessionId, slugRole(slot!.role, ev.session.id));
          const binding: ChildBinding = {
            parentSessionId: slot!.parentSessionId,
            parentAgentId: slot!.parentAgentId,
            agentId,
            role: slot!.role,
          };
          if (bindings.size >= MAX_BINDINGS) {
            const firstKey = bindings.keys().next().value;
            if (firstKey) bindings.delete(firstKey);
          }
          bindings.set(ev.session.id, binding);
          return rewrite(ev, binding);
        }
      }

      // 3. Record delegation intent on parent session
      if (isDelegationStart(ev)) {
        if (pending.length >= MAX_PENDING_SLOTS) pending.shift();
        pending.push({
          parentSessionId: ev.session.id,
          parentAgentId: ev.agent.id,
          tool: ev.source.tool,
          workspaceKey: normWorkspace(ev.session.cwd, ev.session.project),
          role: ev.step?.target,
          expiresAt: now + windowMs,
        });
      }

      // 4. Native in-session subagent (Claude Code / Cursor / Codex) missing parentId -> default to 'main'
      if (ev.agent.id !== 'main' && !ev.agent.parentId) {
        return {
          ...ev,
          agent: { ...ev.agent, parentId: 'main' },
        };
      }

      return ev;
    },
  };
}
