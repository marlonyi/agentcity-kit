import { describe, expect, it } from 'vitest';
import { registerClaudeMcp, unregisterClaudeMcp } from '../src/claude-mcp.js';

const fake = (registered: boolean) => {
  const calls: string[][] = [];
  let reg = registered;
  const run = (args: string[]) => {
    calls.push(args);
    if (args[1] === 'get') return { status: reg ? 0 : 1, error: undefined };
    if (args[1] === 'add') { reg = true; return { status: 0, error: undefined }; }
    if (args[1] === 'remove') { reg = false; return { status: 0, error: undefined }; }
    return { status: 1, error: undefined };
  };
  return { run, calls };
};

describe('Claude Code MCP registration', () => {
  it('adds the server once, at user scope, with node and the bin path', () => {
    const f = fake(false);
    expect(registerClaudeMcp(f.run, 'C:\\x\\mcp-server\\dist\\bin.js')).toBe(true);
    expect(f.calls[1]).toEqual(['mcp', 'add', '--scope', 'user', 'agentcity', '--', 'node', 'C:/x/mcp-server/dist/bin.js']);
    expect(registerClaudeMcp(f.run, 'x')).toBe(true);
    expect(f.calls.filter((c) => c[1] === 'add')).toHaveLength(1);
    unregisterClaudeMcp(f.run);
    expect(f.calls.at(-1)).toEqual(['mcp', 'remove', '--scope', 'user', 'agentcity']);
  });

  it('reports failure when the claude command is missing', () => {
    const run = () => ({ status: null, error: new Error('ENOENT') });
    expect(registerClaudeMcp(run, 'x')).toBe(false);
  });
});
