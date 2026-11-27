import { describe, expect, it } from 'vitest';
import { checkpointLabel } from '../src/index.js';

describe('checkpointLabel', () => {
  const cp = { label: 'Before Edit src/cart.ts', labelKey: 'checkpoint.before', labelParams: { action: 'Edit', path: 'src/cart.ts' } };
  it('translates labelKey', () => {
    expect(checkpointLabel(cp, 'es')).toBe('Antes de Edit src/cart.ts');
    expect(checkpointLabel(cp, 'en')).toBe('Before Edit src/cart.ts');
  });
  it('falls back to label without a known key', () => {
    expect(checkpointLabel({ label: 'x' }, 'es')).toBe('x');
    expect(checkpointLabel({ label: 'x', labelKey: 'nope' }, 'es')).toBe('x');
  });
});
