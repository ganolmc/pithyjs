/**
 * Shared fixtures for the two parity suites (`parity.test.ts` — the curated
 * whole-config scenarios — and `parity-matrix.test.ts` — the per-category preset
 * sweep).
 *
 * Not a `*.test.ts` file, so vitest's `include` glob never collects it as a
 * suite; it exists purely so the two suites cannot drift in *how* they compare
 * runtime and emitted output. A parity harness that differs between suites can
 * report parity that does not hold.
 */

import { expect, vi } from 'vitest';

/**
 * Mock element recording every `style.setProperty()` call. The design-system
 * vitest env is `node`, so there is no real DOM to lean on.
 */
export function createRecordingElement(): {
  el: HTMLElement;
  props: Map<string, string>;
  attrs: Map<string, string>;
  classes: Set<string>;
} {
  const props = new Map<string, string>();
  const attrs = new Map<string, string>();
  const classes = new Set<string>();

  const el = {
    style: {
      setProperty: vi.fn((name: string, value: string) => {
        props.set(name, value);
      }),
      removeProperty: vi.fn((name: string) => {
        props.delete(name);
      }),
      getPropertyValue: vi.fn((name: string) => props.get(name) || ''),
    },
    setAttribute: vi.fn((name: string, value: string) => {
      attrs.set(name, value);
    }),
    removeAttribute: vi.fn((name: string) => {
      attrs.delete(name);
    }),
    getAttribute: vi.fn((name: string) => attrs.get(name) || null),
    classList: {
      toggle: vi.fn((name: string, force?: boolean) => {
        if (force) classes.add(name);
        else classes.delete(name);
      }),
      add: vi.fn((name: string) => classes.add(name)),
      remove: vi.fn((name: string) => classes.delete(name)),
    },
  } as unknown as HTMLElement;

  return { el, props, attrs, classes };
}

/**
 * Minimal CSS block parser: selector → (custom property → value). Sufficient
 * because the serializer only emits flat `:root`-ish blocks of custom
 * properties (no nesting, no semicolons inside values).
 */
export function parseCssBlocks(css: string): Map<string, Map<string, string>> {
  const blocks = new Map<string, Map<string, string>>();
  const blockRe = /([^{}]+)\{([^}]*)\}/g;

  let match: RegExpExecArray | null;
  while ((match = blockRe.exec(css)) !== null) {
    const selector = match[1].replace(/\/\*[\s\S]*?\*\//g, '').trim();
    const declarations = new Map<string, string>();

    for (const raw of match[2].split(';')) {
      const decl = raw.trim();
      if (!decl) continue;
      const idx = decl.indexOf(':');
      if (idx === -1) continue;
      declarations.set(decl.slice(0, idx).trim(), decl.slice(idx + 1).trim());
    }

    blocks.set(selector, declarations);
  }

  return blocks;
}

/** Run `fn` with a fresh recording element and return what it wrote. */
export function captureRuntimeVars(
  fn: (el: HTMLElement) => { destroy?: () => void } | void
): Map<string, string> {
  const { el, props } = createRecordingElement();
  // Do NOT destroy() — destroy() removes the very properties being captured.
  fn(el);
  return new Map(props);
}

/**
 * Collect every emitted declaration for a mode: the flat `:root` block merged
 * with the mode-scoped block.
 */
export function emittedFor(
  css: string,
  mode: 'light' | 'dark'
): Map<string, string> {
  const blocks = parseCssBlocks(css);
  const merged = new Map<string, string>(blocks.get(':root') ?? []);
  for (const [k, v] of blocks.get(`:root[data-theme='${mode}']`) ?? []) {
    merged.set(k, v);
  }
  return merged;
}

/**
 * The custom-property namespace each of the five late-unified categories owns.
 *
 * Slicing an emitted block by *what the runtime happened to write* makes
 * `expectExactParity`'s key-set assertion one-directional: `emitted ⊆ runtime`
 * holds by construction, so a property the serializer emits and no manager ever
 * writes can never be caught. Slicing by owned prefix instead keeps the
 * assertion genuinely bidirectional.
 *
 * Only these five have a clean namespace. Typography deliberately emits
 * static-only tokens no manager writes (`--inline-code-*`, `--leading-*`; see
 * `typographyStaticTokenCssVars()`), and borders/a11y span several prefixes, so
 * those three still slice by runtime keys.
 */
export const CATEGORY_PREFIXES = {
  shadows: ['--shadow-'],
  radius: ['--radius-'],
  // `--space-*` (fluid + semantic + density ratio) and the legacy `--spacing-*`
  // base scale the module still emits "for backward compatibility".
  spacing: ['--space-', '--spacing-'],
  motion: ['--motion-'],
  iconography: ['--icon-'],
} as const satisfies Record<string, readonly string[]>;

/** Restrict a block to the properties one category owns, by prefix. */
export function sliceByPrefix(
  block: Map<string, string>,
  prefixes: readonly string[]
): Map<string, string> {
  const out = new Map<string, string>();
  for (const [name, value] of block) {
    if (prefixes.some(p => name.startsWith(p))) out.set(name, value);
  }
  return out;
}

/**
 * Custom properties that **two** modules both write. `initDesignSystem()`
 * initializes typography (step 2) before spacing (step 6), so spacing's value is
 * what actually lands in the DOM; the serializer merges in the same order and
 * therefore agrees with the final runtime state, not with typography in
 * isolation.
 *
 * `--spacing-{xs,sm,md,lg,xl}` is the one such collision today: typography ships
 * a legacy fixed scale (`typography/_generated/tokens.ts` `SPACING_VALUES`) while
 * the spacing module derives the same names from its own scale
 * (`SPACING_CSS_VARS.base*`, kept "for backward compatibility"). Both are
 * pre-existing; this list exists so a *new* collision cannot appear silently.
 */
const KNOWN_CROSS_MODULE_COLLISIONS = new Set([
  '--spacing-xs',
  '--spacing-sm',
  '--spacing-md',
  '--spacing-lg',
  '--spacing-xl',
]);

/**
 * Assert exact key-set equality AND per-key value equality between what one
 * manager wrote and what the serializer emitted.
 *
 * Keys another module overwrites later in the init order are exempt from the
 * *value* check (the composite test pins those), but never from the *key-set*
 * check — and any exempted key must be a documented collision.
 */
export function expectExactParity(
  runtime: Map<string, string>,
  emitted: Map<string, string>,
  label: string
): void {
  expect(runtime.size, `${label}: runtime wrote nothing`).toBeGreaterThan(0);

  const runtimeKeys = [...runtime.keys()].sort();
  const emittedKeys = [...emitted.keys()].sort();

  expect(emittedKeys, `${label}: key sets differ`).toEqual(runtimeKeys);

  for (const [name, value] of runtime) {
    if (emitted.get(name) !== value) {
      expect(
        KNOWN_CROSS_MODULE_COLLISIONS.has(name),
        `${label}: ${name} differs (${emitted.get(name)} vs ${value}) and is not a documented cross-module collision`
      ).toBe(true);
      continue;
    }
    expect(emitted.get(name), `${label}: value for ${name}`).toBe(value);
  }
}

/**
 * Assert the documented collision list still matches reality.
 *
 * {@link KNOWN_CROSS_MODULE_COLLISIONS} is an allowlist: a name in it is exempt
 * from the value check. Checked one way, that only catches a *new* collision. A
 * collision that gets **fixed** — typography dropping its legacy `--spacing-*`
 * scale, say — leaves a stale entry behind, and that entry then silently exempts
 * the very name it was meant to document, masking a real future divergence.
 *
 * So compare the documented set against the collisions that actually occur.
 * Both directions fail loudly, and neither needs anyone to remember: adding a
 * colliding token names it, removing one names it too.
 *
 * @param actual - Names observed to differ between runtime and serializer.
 */
/** @codexApi {"parent":"pithy.design-system.static-css.parity-helpers","name":"expectCollisionListCurrent","stability":"experimental","signature":"(actual: ReadonlySet<string>) => void"} */
export function expectCollisionListCurrent(actual: ReadonlySet<string>): void {
  const documented = [...KNOWN_CROSS_MODULE_COLLISIONS].sort();
  const observed = [...actual].sort();

  expect(
    observed,
    'KNOWN_CROSS_MODULE_COLLISIONS is out of date. Entries no longer colliding ' +
      'must be deleted (a stale entry exempts a name from the value check and ' +
      'hides a real divergence); newly colliding names must be added with the ' +
      'reason they collide.'
  ).toEqual(documented);
}

/**
 * Names that more than one module writes.
 *
 * A cross-module collision is defined by the *runtime*: two managers declaring
 * the same custom property. Comparing a manager against the serializer instead
 * would fold in ordinary config differences — a typography manager built with
 * defaults "differs" from a sheet serialized with `bodyFont: 'Inter'` on every
 * font token, none of which is a collision.
 *
 * @param captures - Per-manager runtime captures.
 * @returns Names written by two or more of them.
 */
/** @codexApi {"parent":"pithy.design-system.static-css.parity-helpers","name":"observedCollisions","stability":"experimental","signature":"(captures: Array<Map<string, string>>) => Set<string>"} */
export function observedCollisions(
  captures: Array<Map<string, string>>
): Set<string> {
  const seen = new Set<string>();
  const twice = new Set<string>();
  for (const capture of captures) {
    for (const name of capture.keys()) {
      if (seen.has(name)) twice.add(name);
      seen.add(name);
    }
  }
  return twice;
}
