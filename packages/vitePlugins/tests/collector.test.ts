import { describe, it, expect } from 'vitest';
import { createCollector } from '../src/designSystemPlugin/collector';

describe('createCollector', () => {
  it('returns an empty set when no files are added', () => {
    const collector = createCollector();
    expect(collector.getAllUtilities().size).toBe(0);
  });

  it('returns safelisted strings even with no files', () => {
    const collector = createCollector({
      safelist: ['u-bg-primary', 'u-text-muted'],
    });
    const all = collector.getAllUtilities();
    expect(all).toContain('u-bg-primary');
    expect(all).toContain('u-text-muted');
    expect(all.size).toBe(2);
  });
});

describe('updateFile', () => {
  // @codex:example pithy.vite-plugin-design-system.collector
  it('collects utilities from file content', () => {
    const collector = createCollector();
    collector.updateFile('src/App.ts', `class="u-bg-primary u-p-lg"`);

    const all = collector.getAllUtilities();
    expect(all).toContain('u-bg-primary');
    expect(all).toContain('u-p-lg');
    expect(all.size).toBe(2);
  });

  it('returns diff with added utilities on first update', () => {
    const collector = createCollector();
    const diff = collector.updateFile(
      'src/App.ts',
      `class="u-bg-primary u-p-lg"`
    );

    expect(diff.hasChanges).toBe(true);
    expect(diff.added).toEqual(new Set(['u-bg-primary', 'u-p-lg']));
    expect(diff.removed.size).toBe(0);
  });

  it('returns diff with removed utilities when content changes', () => {
    const collector = createCollector();
    collector.updateFile('src/App.ts', `class="u-bg-primary u-p-lg"`);
    const diff = collector.updateFile('src/App.ts', `class="u-bg-primary"`);

    expect(diff.hasChanges).toBe(true);
    expect(diff.added.size).toBe(0);
    expect(diff.removed).toEqual(new Set(['u-p-lg']));
  });

  it('returns no-change diff when content is identical', () => {
    const collector = createCollector();
    collector.updateFile('src/App.ts', `class="u-bg-primary u-p-lg"`);
    const diff = collector.updateFile(
      'src/App.ts',
      `class="u-bg-primary u-p-lg"`
    );

    expect(diff.hasChanges).toBe(false);
    expect(diff.added.size).toBe(0);
    expect(diff.removed.size).toBe(0);
  });

  it('tracks files independently', () => {
    const collector = createCollector();
    collector.updateFile('src/A.ts', `class="u-bg-primary"`);
    collector.updateFile('src/B.ts', `class="u-p-lg"`);

    const all = collector.getAllUtilities();
    expect(all).toContain('u-bg-primary');
    expect(all).toContain('u-p-lg');
    expect(all.size).toBe(2);
  });

  it('deduplicates utilities across files', () => {
    const collector = createCollector();
    collector.updateFile('src/A.ts', `class="u-bg-primary u-p-lg"`);
    collector.updateFile('src/B.ts', `class="u-bg-primary u-text-muted"`);

    const all = collector.getAllUtilities();
    expect(all.size).toBe(3);
    expect(all).toContain('u-bg-primary');
    expect(all).toContain('u-p-lg');
    expect(all).toContain('u-text-muted');
  });

  it('handles content with no utilities', () => {
    const collector = createCollector();
    const diff = collector.updateFile(
      'src/App.ts',
      `const x = 1; // no utilities`
    );

    expect(diff.hasChanges).toBe(false);
    expect(collector.getAllUtilities().size).toBe(0);
  });
});

describe('removeFile', () => {
  it('removes utilities belonging to a file', () => {
    const collector = createCollector();
    collector.updateFile('src/A.ts', `class="u-bg-primary"`);
    collector.updateFile('src/B.ts', `class="u-p-lg"`);

    const diff = collector.removeFile('src/A.ts');

    expect(diff.hasChanges).toBe(true);
    expect(diff.removed).toEqual(new Set(['u-bg-primary']));
    expect(collector.getAllUtilities()).toEqual(new Set(['u-p-lg']));
  });

  it('does not remove utilities shared with other files', () => {
    const collector = createCollector();
    collector.updateFile('src/A.ts', `class="u-bg-primary"`);
    collector.updateFile('src/B.ts', `class="u-bg-primary u-p-lg"`);

    collector.removeFile('src/A.ts');

    const all = collector.getAllUtilities();
    expect(all).toContain('u-bg-primary');
    expect(all).toContain('u-p-lg');
  });

  it('returns no-change diff for unknown file', () => {
    const collector = createCollector();
    const diff = collector.removeFile('src/nonexistent.ts');

    expect(diff.hasChanges).toBe(false);
    expect(diff.added.size).toBe(0);
    expect(diff.removed.size).toBe(0);
  });

  it('prevents double-removal', () => {
    const collector = createCollector();
    collector.updateFile('src/A.ts', `class="u-bg-primary"`);

    const diff1 = collector.removeFile('src/A.ts');
    expect(diff1.hasChanges).toBe(true);

    const diff2 = collector.removeFile('src/A.ts');
    expect(diff2.hasChanges).toBe(false);
  });
});

describe('getFileUtilities', () => {
  it('returns utilities for a tracked file', () => {
    const collector = createCollector();
    collector.updateFile('src/A.ts', `class="u-bg-primary u-p-lg"`);

    const utils = collector.getFileUtilities('src/A.ts');
    expect(utils).toEqual(new Set(['u-bg-primary', 'u-p-lg']));
  });

  it('returns undefined for an untracked file', () => {
    const collector = createCollector();
    expect(collector.getFileUtilities('src/unknown.ts')).toBeUndefined();
  });
});

describe('safelist', () => {
  // @codex:example pithy.vite-plugin-design-system.collector
  it('includes string safelist entries in all utilities', () => {
    const collector = createCollector({
      safelist: ['u-bg-success', 'u-text-error'],
    });
    collector.updateFile('src/A.ts', `class="u-p-lg"`);

    const all = collector.getAllUtilities();
    expect(all).toContain('u-bg-success');
    expect(all).toContain('u-text-error');
    expect(all).toContain('u-p-lg');
    expect(all.size).toBe(3);
  });

  it('expands RegExp safelist against allPossibleUtilities', () => {
    const allPossible = new Set([
      'u-text-primary',
      'u-text-secondary',
      'u-text-muted',
      'u-bg-primary',
    ]);
    const collector = createCollector({
      safelist: [/^u-text-(primary|secondary)$/],
      allPossibleUtilities: allPossible,
    });

    const all = collector.getAllUtilities();
    expect(all).toContain('u-text-primary');
    expect(all).toContain('u-text-secondary');
    expect(all).not.toContain('u-text-muted');
    expect(all).not.toContain('u-bg-primary');
  });

  it('ignores RegExp safelist when allPossibleUtilities is not provided', () => {
    const collector = createCollector({
      safelist: [/^u-text-/],
    });

    // RegExp without allPossibleUtilities should not match anything
    expect(collector.getAllUtilities().size).toBe(0);
  });

  it('combines string and RegExp safelist entries', () => {
    const allPossible = new Set([
      'u-text-primary',
      'u-text-secondary',
      'u-bg-primary',
    ]);
    const collector = createCollector({
      safelist: ['u-bg-success', /^u-text-/],
      allPossibleUtilities: allPossible,
    });

    const all = collector.getAllUtilities();
    expect(all).toContain('u-bg-success');
    expect(all).toContain('u-text-primary');
    expect(all).toContain('u-text-secondary');
    expect(all.size).toBe(3);
  });

  it('safelist utilities persist after clear()', () => {
    const collector = createCollector({
      safelist: ['u-bg-success'],
    });
    collector.updateFile('src/A.ts', `class="u-p-lg"`);
    collector.clear();

    const all = collector.getAllUtilities();
    expect(all).toContain('u-bg-success');
    expect(all).not.toContain('u-p-lg');
  });
});

describe('hash and cache invalidation', () => {
  it('returns a consistent hash for the same utilities', () => {
    const collector = createCollector();
    collector.updateFile('src/A.ts', `class="u-bg-primary u-p-lg"`);

    const hash1 = collector.getHash();
    const hash2 = collector.getHash();
    expect(hash1).toBe(hash2);
  });

  it('changes hash when utilities change', () => {
    const collector = createCollector();
    collector.updateFile('src/A.ts', `class="u-bg-primary"`);
    const hash1 = collector.getHash();

    collector.updateFile('src/A.ts', `class="u-bg-primary u-p-lg"`);
    const hash2 = collector.getHash();

    expect(hash1).not.toBe(hash2);
  });

  it('hasChanged returns true when hash differs', () => {
    const collector = createCollector();
    collector.updateFile('src/A.ts', `class="u-bg-primary"`);
    const hash = collector.getHash();

    collector.updateFile('src/A.ts', `class="u-bg-primary u-p-lg"`);
    expect(collector.hasChanged(hash)).toBe(true);
  });

  it('hasChanged returns false when hash is the same', () => {
    const collector = createCollector();
    collector.updateFile('src/A.ts', `class="u-bg-primary"`);
    const hash = collector.getHash();

    expect(collector.hasChanged(hash)).toBe(false);
  });

  it('hash does not change when file update has no new utilities', () => {
    const collector = createCollector();
    collector.updateFile('src/A.ts', `class="u-bg-primary u-p-lg"`);
    const hash1 = collector.getHash();

    // Same utilities, different formatting
    collector.updateFile('src/A.ts', `class="u-p-lg u-bg-primary"`);
    const hash2 = collector.getHash();

    expect(hash1).toBe(hash2);
  });

  it('invalidates cached getAllUtilities after update', () => {
    const collector = createCollector();
    collector.updateFile('src/A.ts', `class="u-bg-primary"`);

    // Access to populate cache
    const all1 = collector.getAllUtilities();
    expect(all1.size).toBe(1);

    collector.updateFile('src/B.ts', `class="u-p-lg"`);
    const all2 = collector.getAllUtilities();
    expect(all2.size).toBe(2);
  });
});

describe('getState', () => {
  it('returns a snapshot of the current state', () => {
    const collector = createCollector({
      safelist: ['u-bg-success'],
    });
    collector.updateFile('src/A.ts', `class="u-bg-primary"`);

    const state = collector.getState();

    expect(state.fileUtilities.size).toBe(1);
    expect(state.fileUtilities.get('src/A.ts')).toEqual(
      new Set(['u-bg-primary'])
    );
    expect(state.allUtilities).toContain('u-bg-primary');
    expect(state.allUtilities).toContain('u-bg-success');
    expect(state.safelistedUtilities).toEqual(new Set(['u-bg-success']));
    expect(typeof state.hash).toBe('string');
  });

  it("returns defensive copies (mutations don't affect collector)", () => {
    const collector = createCollector();
    collector.updateFile('src/A.ts', `class="u-bg-primary"`);

    const state = collector.getState();
    state.fileUtilities.clear();
    state.allUtilities.clear();

    // Original collector should be unaffected
    expect(collector.getAllUtilities().size).toBe(1);
    expect(collector.getFileUtilities('src/A.ts')?.size).toBe(1);
  });
});

describe('clear', () => {
  it('removes all tracked file utilities', () => {
    const collector = createCollector();
    collector.updateFile('src/A.ts', `class="u-bg-primary"`);
    collector.updateFile('src/B.ts', `class="u-p-lg"`);

    collector.clear();

    expect(collector.getFileUtilities('src/A.ts')).toBeUndefined();
    expect(collector.getFileUtilities('src/B.ts')).toBeUndefined();
  });

  it('invalidates hash after clear', () => {
    const collector = createCollector();
    collector.updateFile('src/A.ts', `class="u-bg-primary"`);
    const hashBefore = collector.getHash();

    collector.clear();
    const hashAfter = collector.getHash();

    expect(hashBefore).not.toBe(hashAfter);
  });

  it('allows re-adding files after clear', () => {
    const collector = createCollector();
    collector.updateFile('src/A.ts', `class="u-bg-primary"`);
    collector.clear();

    collector.updateFile('src/A.ts', `class="u-p-lg"`);
    const all = collector.getAllUtilities();
    expect(all).toContain('u-p-lg');
    expect(all).not.toContain('u-bg-primary');
  });
});
