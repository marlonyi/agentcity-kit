import { describe, expect, it } from 'vitest';

describe('project name', () => {
  it('is the git repository name even when the agent starts in a subfolder', async () => {
    const { projectName } = await import('../src/translate.js');
    const fsm = await import('node:fs'); const osm = await import('node:os'); const pm = await import('node:path');
    const root = fsm.mkdtempSync(pm.join(osm.tmpdir(), 'ac-proj-'));
    const repo = pm.join(root, 'shop');
    fsm.mkdirSync(pm.join(repo, '.git'), { recursive: true });
    fsm.mkdirSync(pm.join(repo, 'packages', 'engine'), { recursive: true });
    expect(projectName(pm.join(repo, 'packages', 'engine'))).toBe('shop');
    expect(projectName(repo)).toBe('shop');
    const loose = pm.join(root, 'loose');
    fsm.mkdirSync(loose);
    expect(projectName(loose)).toBe('loose');
  });
});
