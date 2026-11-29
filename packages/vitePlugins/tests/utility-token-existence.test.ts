/**
 * Every `var(--token)` a utility pattern EMITS must be a token the design system
 * actually defines.
 *
 * WHY THIS EXISTS
 * ---------------
 * The `pithy/token-exists` stylelint rule closes this hole for `.scss`, but it can
 * only read stylesheets. Three of the BACKLOG #13 defects did not live in a
 * stylesheet at all — they lived in THESE files, as CSS inside TypeScript template
 * strings, where no CSS linter will ever look:
 *
 *   - `patterns/radius.ts`     emitted `var(--radius-full, 9999px)`   (token: `--radius-pill`)
 *   - `patterns/borders.ts`    emitted `var(--ring-offset-default, 2px)` (token: bare `--ring-offset`)
 *   - `patterns/typography.ts` emitted `var(--font-size-base, 1rem)`  (token: `--font-size-body`)
 *
 * That is a third of the defects, in the one place the new lint rule is blind. This
 * test is the TypeScript-side counterpart: it enumerates every utility class the
 * plugin can generate, runs its real `generate()`, and checks each emitted token
 * name against the same committed manifest the stylelint rule uses.
 */

import { describe, expect, it } from 'vitest';

import manifest from '../../design-system/src/manifest/_generated/token-names.json';
import { enumerateAllUtilities } from '../src/designSystemPlugin/enumerate';
import { allPatterns } from '../src/designSystemPlugin/patterns';

const KNOWN_TOKENS = new Set<string>(manifest.tokens);

/**
 * Custom properties a utility legitimately SETS rather than reads. These are the
 * plugin's own control surface (`.u-ring { --ring-width: … }`), not design tokens,
 * so they are declared here and are not expected in the manifest.
 */
const UTILITY_OWNED = new Set([
  '--ring-width',
  '--ring-offset',
  '--ring-color',
  '--ring-offset-color',
  '--ring-inset',
  '--tw-ring-inset',
]);

/** Every `var(--name)` in a chunk of generated CSS, fallbacks included. */
function varReferences(css: string): string[] {
  return [...css.matchAll(/var\(\s*(--[A-Za-z0-9_-]+)/g)].map(m => m[1]);
}

/** Generate the CSS for a class name using the first pattern that matches it. */
function generateFor(className: string): string | null {
  for (const pattern of allPatterns) {
    const match = className.match(pattern.pattern);
    if (match) return pattern.generate(className, match);
  }
  return null;
}

describe('utility patterns emit only real design-system tokens', () => {
  const utilities = [...enumerateAllUtilities()].sort();

  it('enumerates a non-trivial number of utilities', () => {
    // Guards the guard: if enumeration silently returned nothing, the assertion
    // below would pass vacuously and this whole test would be theatre.
    expect(utilities.length).toBeGreaterThan(500);
  });

  // @codex:example pithy.vite-plugin-design-system.patterns
  it('references no token the design system never defines', () => {
    const offenders: string[] = [];

    for (const className of utilities) {
      const css = generateFor(className);
      if (!css) continue;
      for (const token of varReferences(css)) {
        if (KNOWN_TOKENS.has(token)) continue;
        if (UTILITY_OWNED.has(token)) continue;
        if (token.startsWith('--_')) continue;
        offenders.push(`.${className} -> ${token}`);
      }
    }

    // Deduplicate so a single bad token in a 9-variant pattern reports once.
    expect([...new Set(offenders)]).toEqual([]);
  });

  // ── Regression pins for the three defects that lived in TS ─────────────────

  it.each([
    ['u-text-base', 'font-size: var(--font-size-body, 1rem) !important;'],
    ['u-radius-full', 'border-radius: var(--radius-pill, 9999px) !important;'],
    ['u-ring-offset', '--ring-offset: 2px;'],
  ])('%s emits %s', (className, expected) => {
    expect(generateFor(className)).toContain(expected);
  });

  it('keeps the public u-text-base class name while emitting the body token', () => {
    // The CLASS name is public API (used across apps/**); only the emitted custom
    // property was wrong. Renaming the class would be a breaking change.
    const css = generateFor('u-text-base');
    expect(css).toContain('.u-text-base');
    expect(css).not.toContain('--font-size-base');
  });
});
