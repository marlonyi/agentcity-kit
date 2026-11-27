import { PassThrough } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { readStdin } from '../src/index.js';

describe('readStdin', () => {
  it('resolves as soon as the text is valid JSON, without waiting for end', async () => {
    const s = new PassThrough();
    const t0 = performance.now();
    const p = readStdin(s);
    s.write('{"a":');
    setTimeout(() => s.write('1}'), 20);
    expect(await p).toBe('{"a":1}');
    expect(performance.now() - t0).toBeLessThan(500);
  });

  it('resolves on end', async () => {
    const s = new PassThrough();
    const p = readStdin(s);
    s.end('not json');
    expect(await p).toBe('not json');
  });

  it('resolves empty after 200 ms with no data', async () => {
    const t0 = performance.now();
    expect(await readStdin(new PassThrough())).toBe('');
    const dt = performance.now() - t0;
    expect(dt).toBeGreaterThanOrEqual(150);
    expect(dt).toBeLessThan(600);
  });

  it('caps at 1000 ms when data never becomes valid JSON nor ends', async () => {
    const s = new PassThrough();
    const t0 = performance.now();
    const p = readStdin(s);
    s.write('{"partial":');
    expect(await p).toBe('{"partial":');
    const dt = performance.now() - t0;
    expect(dt).toBeGreaterThanOrEqual(900);
    expect(dt).toBeLessThan(1500);
  });
});
