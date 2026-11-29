import { describe, it, expect } from 'vitest';
import { combineFingerprints } from './scan';

describe('combineFingerprints', () => {
  const parts = ['aa', 'bb', 'cc', 'dd'];

  it('is independent of the order the files were scanned in', () => {
    const forward = combineFingerprints(parts);
    const reversed = combineFingerprints([...parts].reverse());
    const shuffled = combineFingerprints(['cc', 'aa', 'dd', 'bb']);

    expect(reversed).toBe(forward);
    expect(shuffled).toBe(forward);
  });

  it('does not mutate the caller array', () => {
    const input = [...parts];
    combineFingerprints(input);
    expect(input).toEqual(parts);
  });

  it('still changes when any one contributing fingerprint changes', () => {
    // The point of combining at all: a change in ANY declaring file must move
    // the id's fingerprint. Overwriting with the last file's hash was the
    // original bug, and it hid every change to the others.
    const base = combineFingerprints(parts);
    for (let i = 0; i < parts.length; i++) {
      const mutated = [...parts];
      mutated[i] = 'zz';
      expect(combineFingerprints(mutated)).not.toBe(base);
    }
  });
});
