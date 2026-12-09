import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createPkcePair, stateMatches } from './pkce';

describe('OAuth PKCE helpers', () => {
  it('creates a 64 character verifier and an S256 challenge', () => {
    const pair = createPkcePair();
    expect(pair.verifier).toHaveLength(64);
    expect(pair.challenge).toBe(createHash('sha256').update(pair.verifier).digest('base64url'));
    expect(pair.state.length).toBeGreaterThanOrEqual(43);
  });

  it('compares OAuth state and rejects missing or mismatched values', () => {
    expect(stateMatches('same-state', 'same-state')).toBe(true);
    expect(stateMatches('same-state', 'wrong-state')).toBe(false);
    expect(stateMatches('same-state', null)).toBe(false);
  });
});
