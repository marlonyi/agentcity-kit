import { spawnSync, type SpawnSyncReturns } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import process from 'node:process';

/**
 * Registers the AgentCity MCP server (memory, approvals, steps) in Claude Code, user scope, through Claude Code's own
 * CLI (`claude mcp add`): the hooks only show the agent; without the MCP tools it cannot read or write memory.
 * Everything is best effort: if the `claude` command is missing, init goes on and tells the user how to do it.
 */
export const CLAUDE_MCP_NAME = 'agentcity';

export type Runner = (args: string[]) => Pick<SpawnSyncReturns<string>, 'status' | 'error'>;

const defaultRunner: Runner = (args) =>
  spawnSync('claude', args, { encoding: 'utf8', shell: process.platform === 'win32', timeout: 30_000, windowsHide: true });

/** Absolute path of the MCP server bin shipped with the CLI. */
export function mcpBinPath(): string {
  const main = createRequire(import.meta.url).resolve('@agent-city/mcp-server');
  return path.join(path.dirname(main), 'bin.js');
}

export function claudeMcpRegistered(run: Runner = defaultRunner): boolean {
  const r = run(['mcp', 'get', CLAUDE_MCP_NAME]);
  return !r.error && r.status === 0;
}

/** Returns true when the server is registered (already or now). */
export function registerClaudeMcp(run: Runner = defaultRunner, bin = mcpBinPath()): boolean {
  if (claudeMcpRegistered(run)) return true;
  const r = run(['mcp', 'add', '--scope', 'user', CLAUDE_MCP_NAME, '--', 'node', bin.replace(/\\/g, '/')]);
  return !r.error && r.status === 0;
}

export function unregisterClaudeMcp(run: Runner = defaultRunner): void {
  if (claudeMcpRegistered(run)) run(['mcp', 'remove', '--scope', 'user', CLAUDE_MCP_NAME]);
}
