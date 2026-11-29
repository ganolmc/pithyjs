import { describe, it, expect } from 'vitest';
import { generateCSS } from '../src/designSystemPlugin/generator';
import { resolveOptions } from '../src/designSystemPlugin/types';

const options = resolveOptions();

// Helper: generate CSS for a single utility and assert it matched
function gen(utility: string) {
  const result = generateCSS(new Set([utility]), options);
  return result;
}

function expectMatched(utility: string) {
  const result = gen(utility);
  expect(result.matched.has(utility), `${utility} should be matched`).toBe(
    true
  );
  expect(result.unknown.size).toBe(0);
  return result;
}

// ═══════════════════════════════════════════════════════════════════════
// Layout Patterns
// ═══════════════════════════════════════════════════════════════════════
describe('layout utilities', () => {
  describe('display', () => {
    // Note: u-inline is a spacing utility (semantic inline spacing), not display: inline
    it.each([
      ['u-block', 'block'],
      ['u-inline-block', 'inline-block'],
      ['u-flex', 'flex'],
      ['u-inline-flex', 'inline-flex'],
      ['u-grid', 'grid'],
      ['u-inline-grid', 'inline-grid'],
      ['u-hidden', 'none'],
      ['u-contents', 'contents'],
    ])('%s → display: %s', (utility, cssValue) => {
      const result = expectMatched(utility);
      expect(result.css).toContain(`display: ${cssValue} !important`);
      expect(result.stats.byCategory.layout).toBe(1);
    });
  });

  describe('flex direction', () => {
    it.each([
      ['u-flex-row', 'row'],
      ['u-flex-col', 'column'],
      ['u-flex-row-reverse', 'row-reverse'],
      ['u-flex-col-reverse', 'column-reverse'],
    ])('%s → flex-direction: %s', (utility, cssValue) => {
      const result = expectMatched(utility);
      expect(result.css).toContain(`flex-direction: ${cssValue} !important`);
    });
  });

  describe('flex wrap', () => {
    it.each([
      ['u-flex-wrap', 'wrap'],
      ['u-flex-nowrap', 'nowrap'],
      ['u-flex-wrap-reverse', 'wrap-reverse'],
    ])('%s → flex-wrap: %s', (utility, cssValue) => {
      const result = expectMatched(utility);
      expect(result.css).toContain(`flex-wrap: ${cssValue} !important`);
    });
  });

  describe('justify content', () => {
    it.each([
      ['u-justify-start', 'flex-start'],
      ['u-justify-end', 'flex-end'],
      ['u-justify-center', 'center'],
      ['u-justify-between', 'space-between'],
      ['u-justify-around', 'space-around'],
      ['u-justify-evenly', 'space-evenly'],
    ])('%s → justify-content: %s', (utility, cssValue) => {
      const result = expectMatched(utility);
      expect(result.css).toContain(`justify-content: ${cssValue} !important`);
    });
  });

  describe('align items', () => {
    it.each([
      ['u-items-start', 'flex-start'],
      ['u-items-end', 'flex-end'],
      ['u-items-center', 'center'],
      ['u-items-baseline', 'baseline'],
      ['u-items-stretch', 'stretch'],
    ])('%s → align-items: %s', (utility, cssValue) => {
      const result = expectMatched(utility);
      expect(result.css).toContain(`align-items: ${cssValue} !important`);
    });
  });

  describe('align self', () => {
    it('u-self-center → align-self: center', () => {
      const result = expectMatched('u-self-center');
      expect(result.css).toContain('align-self: center !important');
    });
  });

  describe('flex grow / shrink', () => {
    it('u-grow → flex-grow: 1', () => {
      const result = expectMatched('u-grow');
      expect(result.css).toContain('flex-grow: 1 !important');
    });

    it('u-grow-0 → flex-grow: 0', () => {
      const result = expectMatched('u-grow-0');
      expect(result.css).toContain('flex-grow: 0 !important');
    });

    it('u-shrink → flex-shrink: 1', () => {
      const result = expectMatched('u-shrink');
      expect(result.css).toContain('flex-shrink: 1 !important');
    });

    it('u-shrink-0 → flex-shrink: 0', () => {
      const result = expectMatched('u-shrink-0');
      expect(result.css).toContain('flex-shrink: 0 !important');
    });
  });

  describe('flex basis', () => {
    it('u-basis-auto', () => {
      const result = expectMatched('u-basis-auto');
      expect(result.css).toContain('flex-basis: auto !important');
    });

    it('u-basis-full → 100%', () => {
      const result = expectMatched('u-basis-full');
      expect(result.css).toContain('flex-basis: 100% !important');
    });

    it('u-basis-0', () => {
      const result = expectMatched('u-basis-0');
      expect(result.css).toContain('flex-basis: 0 !important');
    });
  });

  describe('flex shorthand', () => {
    it('u-flex-1 → flex: 1 1 0%', () => {
      const result = expectMatched('u-flex-1');
      expect(result.css).toContain('flex: 1 1 0% !important');
    });

    it('u-flex-none → flex: none', () => {
      const result = expectMatched('u-flex-none');
      expect(result.css).toContain('flex: none !important');
    });
  });

  describe('grid template columns', () => {
    it('u-grid-cols-3 → repeat(3, minmax(0, 1fr))', () => {
      const result = expectMatched('u-grid-cols-3');
      expect(result.css).toContain(
        'grid-template-columns: repeat(3, minmax(0, 1fr))'
      );
    });

    it('u-grid-cols-12 → repeat(12, ...)', () => {
      const result = expectMatched('u-grid-cols-12');
      expect(result.css).toContain('repeat(12, minmax(0, 1fr))');
    });

    it('u-grid-cols-none', () => {
      const result = expectMatched('u-grid-cols-none');
      expect(result.css).toContain('grid-template-columns: none');
    });

    it('rejects u-grid-cols-13 (out of range)', () => {
      const result = gen('u-grid-cols-13');
      expect(result.unknown.has('u-grid-cols-13')).toBe(true);
    });
  });

  describe('column span', () => {
    it('u-col-span-4 → grid-column: span 4 / span 4', () => {
      const result = expectMatched('u-col-span-4');
      expect(result.css).toContain('grid-column: span 4 / span 4');
    });

    it('u-col-span-full → grid-column: 1 / -1', () => {
      const result = expectMatched('u-col-span-full');
      expect(result.css).toContain('grid-column: 1 / -1');
    });

    it('u-col-auto → grid-column: auto', () => {
      const result = expectMatched('u-col-auto');
      expect(result.css).toContain('grid-column: auto');
    });
  });

  describe('column start / end', () => {
    it('u-col-start-1 → grid-column-start: 1', () => {
      const result = expectMatched('u-col-start-1');
      expect(result.css).toContain('grid-column-start: 1');
    });

    it('u-col-end-13 → grid-column-end: 13', () => {
      const result = expectMatched('u-col-end-13');
      expect(result.css).toContain('grid-column-end: 13');
    });

    it('u-col-start-auto', () => {
      const result = expectMatched('u-col-start-auto');
      expect(result.css).toContain('grid-column-start: auto');
    });
  });

  describe('grid rows', () => {
    it('u-grid-rows-3 → repeat(3, minmax(0, 1fr))', () => {
      const result = expectMatched('u-grid-rows-3');
      expect(result.css).toContain(
        'grid-template-rows: repeat(3, minmax(0, 1fr))'
      );
    });

    it('u-row-span-2 → grid-row: span 2 / span 2', () => {
      const result = expectMatched('u-row-span-2');
      expect(result.css).toContain('grid-row: span 2 / span 2');
    });

    it('u-row-span-full → grid-row: 1 / -1', () => {
      const result = expectMatched('u-row-span-full');
      expect(result.css).toContain('grid-row: 1 / -1');
    });
  });

  describe('grid flow', () => {
    it('u-grid-flow-row', () => {
      const result = expectMatched('u-grid-flow-row');
      expect(result.css).toContain('grid-auto-flow: row');
    });

    it('u-grid-flow-col → column', () => {
      const result = expectMatched('u-grid-flow-col');
      expect(result.css).toContain('grid-auto-flow: column');
    });

    it('u-grid-flow-dense', () => {
      const result = expectMatched('u-grid-flow-dense');
      expect(result.css).toContain('grid-auto-flow: dense');
    });
  });

  describe('place utilities', () => {
    it('u-place-content-center', () => {
      const result = expectMatched('u-place-content-center');
      expect(result.css).toContain('place-content: center');
    });

    it('u-place-items-stretch', () => {
      const result = expectMatched('u-place-items-stretch');
      expect(result.css).toContain('place-items: stretch');
    });

    it('u-place-self-end', () => {
      const result = expectMatched('u-place-self-end');
      expect(result.css).toContain('place-self: end');
    });
  });

  describe('order', () => {
    it('u-order-first → -9999', () => {
      const result = expectMatched('u-order-first');
      expect(result.css).toContain('order: -9999');
    });

    it('u-order-last → 9999', () => {
      const result = expectMatched('u-order-last');
      expect(result.css).toContain('order: 9999');
    });

    it('u-order-3 → order: 3', () => {
      const result = expectMatched('u-order-3');
      expect(result.css).toContain('order: 3');
    });

    it('rejects u-order-13 (out of range)', () => {
      const result = gen('u-order-13');
      expect(result.unknown.has('u-order-13')).toBe(true);
    });
  });

  describe('visibility', () => {
    it('u-visible', () => {
      const result = expectMatched('u-visible');
      expect(result.css).toContain('visibility: visible');
    });

    it('u-invisible', () => {
      const result = expectMatched('u-invisible');
      expect(result.css).toContain('visibility: hidden');
    });
  });

  describe('screen reader', () => {
    it('u-sr-only', () => {
      const result = expectMatched('u-sr-only');
      expect(result.css).toContain('position: absolute');
      expect(result.css).toContain('clip: rect(0, 0, 0, 0)');
    });

    it('u-not-sr-only', () => {
      const result = expectMatched('u-not-sr-only');
      expect(result.css).toContain('position: static');
      expect(result.css).toContain('clip: auto');
    });
  });

  describe('layout patterns', () => {
    it('u-center → flex centering', () => {
      const result = expectMatched('u-center');
      expect(result.css).toContain('display: flex');
      expect(result.css).toContain('align-items: center');
      expect(result.css).toContain('justify-content: center');
    });

    it('u-vstack → flex column', () => {
      const result = expectMatched('u-vstack');
      expect(result.css).toContain('display: flex');
      expect(result.css).toContain('flex-direction: column');
    });

    it('u-hstack → flex row', () => {
      const result = expectMatched('u-hstack');
      expect(result.css).toContain('display: flex');
      expect(result.css).toContain('flex-direction: row');
    });
  });

  describe('cursor', () => {
    it('u-cursor-pointer → cursor: pointer', () => {
      const result = expectMatched('u-cursor-pointer');
      expect(result.css).toContain('cursor: pointer');
    });

    it('u-cursor-not-allowed → cursor: not-allowed', () => {
      const result = expectMatched('u-cursor-not-allowed');
      expect(result.css).toContain('cursor: not-allowed');
    });
  });

  describe('pointer events', () => {
    it('u-pointer-events-none', () => {
      const result = expectMatched('u-pointer-events-none');
      expect(result.css).toContain('pointer-events: none');
    });

    it('u-pointer-events-auto', () => {
      const result = expectMatched('u-pointer-events-auto');
      expect(result.css).toContain('pointer-events: auto');
    });
  });

  describe('user select', () => {
    it('u-select-none', () => {
      const result = expectMatched('u-select-none');
      expect(result.css).toContain('user-select: none');
    });

    it('u-select-text', () => {
      const result = expectMatched('u-select-text');
      expect(result.css).toContain('user-select: text');
    });
  });

  describe('overflow', () => {
    it.each([
      ['u-overflow-hidden', 'hidden'],
      ['u-overflow-visible', 'visible'],
      ['u-overflow-auto', 'auto'],
      ['u-overflow-scroll', 'scroll'],
      ['u-overflow-clip', 'clip'],
    ])('%s → overflow: %s', (utility, cssValue) => {
      const result = expectMatched(utility);
      expect(result.css).toContain(`overflow: ${cssValue} !important`);
    });

    it('rejects u-overflow-unset (invalid value)', () => {
      const result = gen('u-overflow-unset');
      expect(result.unknown.has('u-overflow-unset')).toBe(true);
    });
  });
});

// ═══════════════════════════════════════════════════════════════════════
// A11y Patterns
// ═══════════════════════════════════════════════════════════════════════
describe('a11y utilities', () => {
  it('u-sr-only-focusable → hidden + visible on focus', () => {
    const result = expectMatched('u-sr-only-focusable');
    expect(result.css).toContain('clip: rect(0, 0, 0, 0)');
    expect(result.css).toContain(':focus');
    expect(result.css).toContain('position: static');
    expect(result.stats.byCategory.a11y).toBe(1);
  });

  it('u-skip-link → hidden + fixed on focus', () => {
    const result = expectMatched('u-skip-link');
    expect(result.css).toContain('clip: rect(0, 0, 0, 0)');
    expect(result.css).toContain(':focus');
    expect(result.css).toContain('position: fixed');
    expect(result.css).toContain('z-index: 9999');
  });

  it('u-focus-ring → :focus-visible outline', () => {
    const result = expectMatched('u-focus-ring');
    expect(result.css).toContain(':focus-visible');
    expect(result.css).toContain('outline:');
    expect(result.css).toContain('outline-offset:');
  });

  it('u-focus-ring-always → :focus outline', () => {
    const result = expectMatched('u-focus-ring-always');
    expect(result.css).toContain(':focus {');
    expect(result.css).toContain('outline:');
  });

  it('u-focus-ring-inset → negative offset', () => {
    const result = expectMatched('u-focus-ring-inset');
    expect(result.css).toContain('calc(-1 *');
  });

  it('u-focus-none → outline: none', () => {
    const result = expectMatched('u-focus-none');
    expect(result.css).toContain('outline: none');
  });

  it('u-control-sm → sized control (height derives from the fluid font)', () => {
    const result = expectMatched('u-control-sm');
    // Height derives from line-height × 1em + padding + border (see a11y.ts) so
    // text controls track the fluid font and match a border-less button.
    expect(result.css).toContain('min-block-size: calc(');
    expect(result.css).toContain('var(--control-line-height) * 1em');
    // border-box is required so the calc (which already includes padding+border)
    // isn't double-counted by the box model in a content-box environment.
    expect(result.css).toContain('box-sizing: border-box');
    // min-inline-size matches the static control-size() mixin (consistency).
    expect(result.css).toContain('min-inline-size: var(--control-min-width)');
    expect(result.css).toContain('--control-padding-y-sm');
    expect(result.css).toContain('--control-padding-x-sm');
    expect(result.css).toContain('--control-gap-sm');
  });

  it('u-control → default (md) control', () => {
    const result = expectMatched('u-control');
    expect(result.css).toContain('box-sizing: border-box');
    expect(result.css).toContain('var(--control-line-height) * 1em');
    // Dynamic alias vars (not -md) so bare u-control stays runtime size-switchable.
    expect(result.css).toContain(
      'padding: var(--control-padding-y) var(--control-padding-x)'
    );
    expect(result.css).toContain('gap: var(--control-gap)');
  });

  it('u-touch-target → min touch dimensions', () => {
    const result = expectMatched('u-touch-target');
    expect(result.css).toContain('min-width: var(--control-min-touch)');
    expect(result.css).toContain('min-height: var(--control-min-touch)');
  });

  it('u-is-disabled → disabled state', () => {
    const result = expectMatched('u-is-disabled');
    expect(result.css).toContain('opacity: var(--state-disabled-opacity)');
    expect(result.css).toContain('cursor: not-allowed');
    expect(result.css).toContain('pointer-events: none');
  });

  it('u-is-disabled-surface → surface disabled state', () => {
    const result = expectMatched('u-is-disabled-surface');
    expect(result.css).toContain(
      'opacity: var(--state-disabled-surface-opacity)'
    );
    expect(result.css).toContain('pointer-events: none');
  });

  it('u-motion-safe → prefers-reduced-motion media query', () => {
    const result = expectMatched('u-motion-safe');
    expect(result.css).toContain('prefers-reduced-motion: reduce');
    expect(result.css).toContain('animation: none');
    expect(result.css).toContain('transition: none');
  });

  it('u-motion-none → unconditional no motion', () => {
    const result = expectMatched('u-motion-none');
    expect(result.css).toContain('animation: none');
    expect(result.css).toContain('transition: none');
    // Should NOT have media query
    expect(result.css).not.toContain('@media');
  });

  it('u-forced-colors-visible → forced-colors media query', () => {
    const result = expectMatched('u-forced-colors-visible');
    expect(result.css).toContain('forced-colors: active');
    expect(result.css).toContain('forced-color-adjust: none');
  });

  it('u-interactive → control + focus ring + transition', () => {
    const result = expectMatched('u-interactive');
    // Derived height (matches u-control), not a fixed min-height.
    expect(result.css).toContain('min-block-size: calc(');
    expect(result.css).toContain('var(--control-line-height) * 1em');
    expect(result.css).toContain(':focus-visible');
    // Transition uses motion tokens and is gated on reduced-motion (a11y).
    expect(result.css).toContain('prefers-reduced-motion: no-preference');
    expect(result.css).toContain('transition:');
    expect(result.css).toContain('var(--motion-duration-fast');
  });
});

// ═══════════════════════════════════════════════════════════════════════
// Radius Patterns
// ═══════════════════════════════════════════════════════════════════════
describe('radius utilities', () => {
  it('u-radius-md → var(--radius-md)', () => {
    const result = expectMatched('u-radius-md');
    expect(result.css).toContain('border-radius: var(--radius-md) !important');
    expect(result.stats.byCategory.radius).toBe(1);
  });

  it('u-radius-none → 0', () => {
    const result = expectMatched('u-radius-none');
    expect(result.css).toContain('border-radius: 0 !important');
  });

  it.each(['xs', 'sm', 'lg', 'xl'])('u-radius-%s → var(--radius-%s)', size => {
    const result = expectMatched(`u-radius-${size}`);
    expect(result.css).toContain(
      `border-radius: var(--radius-${size}) !important`
    );
  });

  it('u-radius-circle → 50%', () => {
    const result = expectMatched('u-radius-circle');
    expect(result.css).toContain('border-radius: 50% !important');
  });

  it('u-radius-full → pill shape (9999px fallback)', () => {
    const result = expectMatched('u-radius-full');
    expect(result.css).toContain(
      'border-radius: var(--radius-pill, 9999px) !important'
    );
    // Must differ from u-radius-circle (which uses 50%)
    expect(result.css).not.toContain('50%');
  });

  // The font-size SCALE LEVEL is `base`, but the emitted custom property is
  // `--font-size-body` — `typographyCssVars()` never writes `--font-size-base`.
  // Emitting the level name meant every `u-text-base` silently fell back to the
  // hardcoded `1rem` and lost fluid scaling. `u-text-base` is the default size of
  // the `Text` component, so this pin protects the most-used size in the repo.
  it('u-text-base → var(--font-size-body), NOT --font-size-base', () => {
    const result = expectMatched('u-text-base');
    expect(result.css).toContain(
      'font-size: var(--font-size-body, 1rem) !important'
    );
    expect(result.css).not.toContain('--font-size-base');
    // The CLASS name is public API and must not change.
    expect(result.css).toContain('.u-text-base');
  });

  it.each(['xs', 'sm', 'lg', 'xl'])('u-text-%s → var(--font-size-%s)', size => {
    const result = expectMatched(`u-text-${size}`);
    expect(result.css).toContain(`font-size: var(--font-size-${size},`);
  });

  it('u-radius-t-md → top corners only', () => {
    const result = expectMatched('u-radius-t-md');
    expect(result.css).toContain(
      'border-top-left-radius: var(--radius-md) !important'
    );
    expect(result.css).toContain(
      'border-top-right-radius: var(--radius-md) !important'
    );
    expect(result.css).not.toContain('border-bottom');
  });

  it('u-radius-b-lg → bottom corners only', () => {
    const result = expectMatched('u-radius-b-lg');
    expect(result.css).toContain('border-bottom-left-radius: var(--radius-lg)');
    expect(result.css).toContain(
      'border-bottom-right-radius: var(--radius-lg)'
    );
  });

  it('u-radius-l-sm → left corners only', () => {
    const result = expectMatched('u-radius-l-sm');
    expect(result.css).toContain('border-top-left-radius: var(--radius-sm)');
    expect(result.css).toContain('border-bottom-left-radius: var(--radius-sm)');
  });

  it('u-radius-tl-xl → single corner', () => {
    const result = expectMatched('u-radius-tl-xl');
    expect(result.css).toContain(
      'border-top-left-radius: var(--radius-xl) !important'
    );
  });

  it('u-radius-br-xs → bottom-right corner', () => {
    const result = expectMatched('u-radius-br-xs');
    expect(result.css).toContain(
      'border-bottom-right-radius: var(--radius-xs) !important'
    );
  });
});

// ═══════════════════════════════════════════════════════════════════════
// Border / Ring Patterns
// ═══════════════════════════════════════════════════════════════════════
describe('ring color utilities', () => {
  it('u-ring-primary → --ring-color: var(--color-primary)', () => {
    const result = expectMatched('u-ring-primary');
    expect(result.css).toContain('--ring-color: var(--color-primary)');
    expect(result.stats.byCategory.borders).toBe(1);
  });

  it('u-ring-danger → --ring-color: var(--color-danger) (alias)', () => {
    const result = expectMatched('u-ring-danger');
    expect(result.css).toContain('--ring-color: var(--color-danger)');
  });

  it('u-ring-secondary → --ring-color: var(--color-secondary) (alias)', () => {
    const result = expectMatched('u-ring-secondary');
    expect(result.css).toContain('--ring-color: var(--color-secondary)');
  });

  it('u-ring-tertiary → --ring-color: var(--color-tertiary) (alias)', () => {
    const result = expectMatched('u-ring-tertiary');
    expect(result.css).toContain('--ring-color: var(--color-tertiary)');
  });

  it('u-ring-subtle → --ring-color: var(--color-primary-disabled)', () => {
    const result = expectMatched('u-ring-subtle');
    expect(result.css).toContain('--ring-color: var(--color-primary-disabled)');
  });

  it('u-ring-error → --ring-color: var(--color-danger)', () => {
    const result = expectMatched('u-ring-error');
    expect(result.css).toContain('--ring-color: var(--color-danger)');
  });

  it('u-ring-invert → --ring-color: var(--color-surface)', () => {
    const result = expectMatched('u-ring-invert');
    expect(result.css).toContain('--ring-color: var(--color-surface)');
  });
});

// ═══════════════════════════════════════════════════════════════════════
// Shadow Patterns
// ═══════════════════════════════════════════════════════════════════════
describe('shadow utilities', () => {
  it('u-shadow-md → var(--shadow-md)', () => {
    const result = expectMatched('u-shadow-md');
    expect(result.css).toContain('box-shadow: var(--shadow-md)');
    expect(result.stats.byCategory.shadows).toBe(1);
  });

  it('u-shadow-none → box-shadow: none', () => {
    const result = expectMatched('u-shadow-none');
    expect(result.css).toContain('box-shadow: none');
  });

  it.each(['xs', 'sm', 'lg', 'xl'])('u-shadow-%s', size => {
    const result = expectMatched(`u-shadow-${size}`);
    expect(result.css).toContain(`box-shadow: var(--shadow-${size})`);
  });

  it('u-shadow-inset-sm → var(--shadow-inset-sm)', () => {
    const result = expectMatched('u-shadow-inset-sm');
    expect(result.css).toContain('box-shadow: var(--shadow-inset-sm)');
  });

  it.each(['xs', 'md', 'lg', 'xl'])('u-shadow-inset-%s', level => {
    const result = expectMatched(`u-shadow-inset-${level}`);
    expect(result.css).toContain(`box-shadow: var(--shadow-inset-${level})`);
  });

  describe('shadow transitions', () => {
    it('u-shadow-transition → base transition', () => {
      const result = expectMatched('u-shadow-transition');
      expect(result.css).toContain('transition:');
      expect(result.css).toContain('box-shadow');
    });

    it('u-shadow-transition-fast', () => {
      const result = expectMatched('u-shadow-transition-fast');
      expect(result.css).toContain('--motion-duration-fast');
    });

    it('u-shadow-transition-slow', () => {
      const result = expectMatched('u-shadow-transition-slow');
      expect(result.css).toContain('--motion-duration-slow');
    });
  });

  describe('lift utilities', () => {
    it('u-lift-sm → translateY(-2px) on hover', () => {
      const result = expectMatched('u-lift-sm');
      expect(result.css).toContain(':hover');
      expect(result.css).toContain('translateY(-2px)');
    });

    it('u-lift-lg → translateY(-4px)', () => {
      const result = expectMatched('u-lift-lg');
      expect(result.css).toContain('translateY(-4px)');
    });

    it('u-lift-transition', () => {
      const result = expectMatched('u-lift-transition');
      expect(result.css).toContain('transition:');
      expect(result.css).toContain('transform');
    });

    it('u-lift-transition-fast', () => {
      const result = expectMatched('u-lift-transition-fast');
      expect(result.css).toContain('--motion-duration-fast');
    });
  });

  describe('combined shadow + lift transitions', () => {
    it('u-shadow-lift-transition → both properties', () => {
      const result = expectMatched('u-shadow-lift-transition');
      expect(result.css).toContain('box-shadow');
      expect(result.css).toContain('transform');
    });

    it('u-shadow-lift-transition-fast', () => {
      const result = expectMatched('u-shadow-lift-transition-fast');
      expect(result.css).toContain('box-shadow');
      expect(result.css).toContain('transform');
      expect(result.css).toContain('--motion-duration-fast');
    });

    it('u-shadow-lift-transition-slow', () => {
      const result = expectMatched('u-shadow-lift-transition-slow');
      expect(result.css).toContain('--motion-duration-slow');
    });
  });
});

// ═══════════════════════════════════════════════════════════════════════
// Motion Patterns
// ═══════════════════════════════════════════════════════════════════════
describe('motion utilities', () => {
  describe('duration', () => {
    it.each(['instant', 'fast', 'normal', 'slow', 'deliberate'])(
      'u-motion-%s → transition-duration',
      level => {
        const result = expectMatched(`u-motion-${level}`);
        expect(result.css).toContain(
          `transition-duration: var(--motion-duration-${level})`
        );
        expect(result.stats.byCategory.motion).toBe(1);
      }
    );
  });

  describe('easing', () => {
    it.each(['standard', 'emphasized', 'entrance', 'exit', 'springy'])(
      'u-ease-%s → timing function',
      name => {
        const result = expectMatched(`u-ease-${name}`);
        expect(result.css).toContain(
          `transition-timing-function: var(--motion-easing-${name})`
        );
      }
    );
  });

  describe('animations', () => {
    it('u-animate-fade-in → animation shorthand', () => {
      const result = expectMatched('u-animate-fade-in');
      expect(result.css).toContain('animation:');
      expect(result.css).toContain('--motion-animation-fade-in');
      expect(result.css).toContain('--motion-duration-normal');
      expect(result.css).toContain('--motion-easing-entrance');
    });

    it('u-animate-fade-out → exit easing', () => {
      const result = expectMatched('u-animate-fade-out');
      expect(result.css).toContain('--motion-easing-exit');
    });

    it('u-animate-fade-scale-in → slow + emphasized', () => {
      const result = expectMatched('u-animate-fade-scale-in');
      expect(result.css).toContain('--motion-duration-slow');
      expect(result.css).toContain('--motion-easing-emphasized');
    });

    it('u-animate-slide-up', () => {
      const result = expectMatched('u-animate-slide-up');
      expect(result.css).toContain('--motion-animation-slide-up');
    });

    it.each(['slide-down', 'slide-left', 'slide-right'])(
      'u-animate-%s',
      pattern => {
        expectMatched(`u-animate-${pattern}`);
      }
    );
  });

  describe('transition per-property', () => {
    it.each([
      'color',
      'background',
      'border',
      'shadow',
      'radius',
      'transform',
      'opacity',
    ])('u-transition-%s → var(--motion-transition-%s)', prop => {
      const result = expectMatched(`u-transition-${prop}`);
      expect(result.css).toContain(
        `transition: var(--motion-transition-${prop})`
      );
    });
  });

  describe('transition presets', () => {
    it('u-transition-interactive → bg + border + shadow', () => {
      const result = expectMatched('u-transition-interactive');
      expect(result.css).toContain('--motion-transition-background');
      expect(result.css).toContain('--motion-transition-border');
      expect(result.css).toContain('--motion-transition-shadow');
    });

    it('u-transition-all → all transition vars', () => {
      const result = expectMatched('u-transition-all');
      expect(result.css).toContain('--motion-transition-color');
      expect(result.css).toContain('--motion-transition-opacity');
      expect(result.css).toContain('--motion-transition-transform');
    });

    it('u-transition-none → transition: none', () => {
      const result = expectMatched('u-transition-none');
      expect(result.css).toContain('transition: none !important');
    });
  });

  describe('animation control', () => {
    it('u-animation-paused → paused', () => {
      const result = expectMatched('u-animation-paused');
      expect(result.css).toContain('animation-play-state: paused');
    });

    it('u-animation-running → running', () => {
      const result = expectMatched('u-animation-running');
      expect(result.css).toContain('animation-play-state: running');
    });

    it('u-animation-none → animation: none', () => {
      const result = expectMatched('u-animation-none');
      expect(result.css).toContain('animation: none');
    });
  });

  describe('delay', () => {
    it('u-delay-none → 0ms', () => {
      const result = expectMatched('u-delay-none');
      expect(result.css).toContain('animation-delay: 0ms');
      expect(result.css).toContain('transition-delay: 0ms');
    });

    it('u-delay-fast → var(--motion-duration-fast)', () => {
      const result = expectMatched('u-delay-fast');
      expect(result.css).toContain(
        'animation-delay: var(--motion-duration-fast)'
      );
      expect(result.css).toContain(
        'transition-delay: var(--motion-duration-fast)'
      );
    });

    it('u-delay-slow → var(--motion-duration-slow)', () => {
      const result = expectMatched('u-delay-slow');
      expect(result.css).toContain('--motion-duration-slow');
    });
  });
});

// ═══════════════════════════════════════════════════════════════════════
// Iconography Patterns
// ═══════════════════════════════════════════════════════════════════════
describe('iconography utilities', () => {
  describe('icon size', () => {
    it.each(['xs', 'sm', 'md', 'lg', 'xl', 'xxl'])(
      'u-icon-%s → width + height',
      level => {
        const result = expectMatched(`u-icon-${level}`);
        expect(result.css).toContain(
          `width: var(--icon-size-${level}) !important`
        );
        expect(result.css).toContain(
          `height: var(--icon-size-${level}) !important`
        );
        expect(result.stats.byCategory.iconography).toBe(1);
      }
    );
  });

  describe('icon button', () => {
    it.each(['sm', 'md', 'lg'])(
      'u-icon-button-%s → flex container with size',
      level => {
        const result = expectMatched(`u-icon-button-${level}`);
        expect(result.css).toContain('display: inline-flex');
        expect(result.css).toContain('align-items: center');
        expect(result.css).toContain('justify-content: center');
        expect(result.css).toContain(
          `width: var(--icon-button-${level}) !important`
        );
        expect(result.css).toContain(
          `height: var(--icon-button-${level}) !important`
        );
      }
    );
  });
});
