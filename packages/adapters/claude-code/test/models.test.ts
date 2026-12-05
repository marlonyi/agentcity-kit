import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { installModelTeam, modelTeamEnabled, runHook, uninstallModelTeam } from '../src/index.js';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ac-models-'));

import { translate } from '../src/index.js';

describe('failed tools', () => {
  it('PostToolUseFailure becomes a step.end with status error', () => {
    const [ev] = translate({ hook_event_name: 'PostToolUseFailure', session_id: 's', cwd: '/x/shop', tool_name: 'Bash', tool_input: { command: 'pnpm test' } } as never, 'PostToolUseFailure');
    expect(ev).toMatchObject({ kind: 'step.end', step: { action: 'Bash', target: 'pnpm test', status: 'error' }, session: { project: 'shop' } });
  });
});

describe('model team', () => {
  it('installs haiku reader and sonnet worker, keeps foreign files, uninstalls only ours', () => {
    const claude = tmp(); const home = tmp();
    fs.mkdirSync(path.join(claude, 'agents'));
    fs.writeFileSync(path.join(claude, 'agents', 'agentcity-lector.md'), 'mine');
    const r = installModelTeam(claude, home);
    expect(r.skipped).toHaveLength(1);
    const worker = fs.readFileSync(path.join(claude, 'agents', 'agentcity-trabajador.md'), 'utf8');
    expect(worker).toContain('model: sonnet');
    expect(modelTeamEnabled(home)).toBe(true);
    expect(uninstallModelTeam(claude, home)).toHaveLength(1);
    expect(fs.readFileSync(path.join(claude, 'agents', 'agentcity-lector.md'), 'utf8')).toBe('mine');
    expect(modelTeamEnabled(home)).toBe(false);
  });

  it('SessionStart hands orchestrator rules to Claude Code only when on, even without the engine', async () => {
    const home = tmp();
    const input = JSON.stringify({ hook_event_name: 'SessionStart', session_id: 's', source: 'startup' });
    const opts = { port: 1, connectTimeoutMs: 20, agentcityHome: home };
    expect((await runHook('SessionStart', input, opts)).stdout).toBe('');
    installModelTeam(tmp(), home);
    const out = JSON.parse((await runHook('SessionStart', input, opts)).stdout);
    expect(out.hookSpecificOutput.additionalContext).toContain('agentcity-trabajador');
  });
});

describe('plan mode (opusplan)', () => {
  it('sets opusplan, remembers the previous model and restores it', async () => {
    const { enablePlanMode, disablePlanMode, planModeEnabled } = await import('../src/models.js');
    const fsm = await import('node:fs'); const osm = await import('node:os'); const pm = await import('node:path');
    const dir = fsm.mkdtempSync(pm.join(osm.tmpdir(), 'ac-plan-'));
    const settings = pm.join(dir, 'claude', 'settings.json');
    const home = pm.join(dir, 'ac');
    fsm.mkdirSync(pm.dirname(settings), { recursive: true });
    fsm.writeFileSync(settings, JSON.stringify({ model: 'sonnet', hooks: { x: 1 } }));
    expect(enablePlanMode(settings, home)).toEqual({ previous: 'sonnet' });
    enablePlanMode(settings, home); // twice: still remembers sonnet
    expect(JSON.parse(fsm.readFileSync(settings, 'utf8'))).toEqual({ model: 'opusplan', hooks: { x: 1 } });
    expect(planModeEnabled(home)).toBe(true);
    expect(disablePlanMode(settings, home)).toBe(true);
    expect(JSON.parse(fsm.readFileSync(settings, 'utf8'))).toEqual({ model: 'sonnet', hooks: { x: 1 } });
    expect(planModeEnabled(home)).toBe(false);
    // no previous model: the key is removed; a model the user chose later is left alone
    fsm.writeFileSync(settings, '{}');
    enablePlanMode(settings, home); disablePlanMode(settings, home);
    expect(JSON.parse(fsm.readFileSync(settings, 'utf8'))).toEqual({});
    enablePlanMode(settings, home);
    fsm.writeFileSync(settings, JSON.stringify({ model: 'haiku' }));
    disablePlanMode(settings, home);
    expect(JSON.parse(fsm.readFileSync(settings, 'utf8'))).toEqual({ model: 'haiku' });
  });
});
