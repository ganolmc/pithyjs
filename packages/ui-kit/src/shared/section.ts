/** @codex { "id": "pithy.ui-kit.shared-section", "title": "Shared Section Template Types", "category": "types" } */

/**
 * Shared types and validation for section template components.
 */

import type { SpacingSize } from '@pithyjs/design-system';
import { PY_CLASS } from './common';

// -- Deterministic section heading IDs ----------------------------------------

let sectionIdCounter = 0;

/** @codexApi {"parent":"pithy.ui-kit.shared-section","name":"generateSectionHeadingId","stability":"internal","signature":"(sectionName: string, explicitId?: string) => string"} */
export function generateSectionHeadingId(
  sectionName: string,
  explicitId?: string
): string {
  if (explicitId) return `${explicitId}-heading`;
  return `ui-${sectionName}-heading-${++sectionIdCounter}`;
}

/**
 * Resets the internal section heading ID counter to 0.
 * Call this between SSR requests to ensure deterministic IDs,
 * or in test `beforeEach` to avoid cross-test ordering dependencies.
 */
/** @codexApi {"parent":"pithy.ui-kit.shared-section","name":"resetSectionIdCounter","stability":"stable","signature":"() => void"} */
export function resetSectionIdCounter(): void {
  sectionIdCounter = 0;
}

// -- Content-derived heading slugs --------------------------------------------

/**
 * Default cap on a generated slug's length.
 *
 * A fragment identifier is a URL, a CSS selector and a piece of UI chrome all
 * at once; a 200-character heading would make an unusable one of each. 64 is
 * comfortably longer than any heading worth linking to and short enough to
 * paste.
 */
const DEFAULT_SLUG_MAX_LENGTH = 64;

/**
 * The Unicode "Combining Diacritical Marks" block (U+0300\u2013U+036F).
 *
 * These are the accent marks themselves, stored as separate characters that
 * render on top of the letter before them. They only appear after
 * `normalize('NFKD')` splits an accented character into its parts:
 *
 * ```
 * 'Caf\u00e9'.normalize('NFKD')  // 'Cafe' + U+0301 (combining acute accent)
 * ```
 *
 * Stripping them turns `Caf\u00e9` into `cafe`. Without this step the accent
 * survives NFKD as its own character and is then treated as a non-letter by
 * {@link NON_SLUG_CHARS}, which replaces it with a separator \u2014 yielding the
 * trailing-hyphen slug `cafe-` rather than `cafe`. (Verified, not assumed.)
 */
const COMBINING_MARKS = /[\u0300-\u036f]/g;

/** Anything that is neither a Unicode letter nor a Unicode number. */
const NON_SLUG_CHARS = /[^\p{L}\p{N}]+/gu;

/**
 * Derives a stable, URL-safe slug from a heading's text.
 *
 * Deliberately **content-derived**, unlike {@link generateSectionHeadingId}:
 * a table of contents links to headings an author wrote, so the fragment has to
 * survive re-ordering and be guessable — a counter-based id would change every
 * time a section moved.
 *
 * Rules, each of which exists because of a real failure mode:
 * - Latin diacritics are stripped (NFKD + combining-mark removal) so `Café`
 *   becomes `cafe` rather than a percent-encoded soup.
 * - **Non-latin letters are kept.** Reducing to `[a-z0-9]` would erase a
 *   Japanese or Cyrillic heading entirely and collapse a whole document into
 *   `section`, `section-2`, `section-3`.
 * - A slug that starts with a digit is prefixed with `section-`. HTML allows it,
 *   but `#2024-notes` is an invalid CSS selector, so `querySelector('#' + id)`
 *   would throw for anyone reading the fragment back.
 * - Empty and punctuation-only headings fall back to `section` rather than to
 *   the empty string (which is not a usable `id`).
 * - Long text is truncated at a word boundary where possible, never leaving a
 *   trailing hyphen.
 *
 * The result is **not** guaranteed unique — pair it with {@link uniqueHeadingId}.
 *
 * @param text - Raw heading text (`textContent`).
 * @param maxLength - Maximum slug length. Defaults to 64.
 * @returns A non-empty slug.
 *
 * @example
 * ```ts
 * slugifyHeadingText('Fine-Grained Reactivity'); // 'fine-grained-reactivity'
 * slugifyHeadingText('2024 in review');          // 'section-2024-in-review'
 * slugifyHeadingText('!!!');                     // 'section'
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.shared-section","name":"slugifyHeadingText","stability":"experimental","signature":"(text: string, maxLength?: number) => string"} */
export function slugifyHeadingText(
  text: string,
  maxLength: number = DEFAULT_SLUG_MAX_LENGTH
): string {
  let slug = String(text ?? '')
    .normalize('NFKD')
    .replace(COMBINING_MARKS, '')
    .toLowerCase()
    .replace(NON_SLUG_CHARS, '-')
    .replace(/^-+|-+$/g, '');

  if (!slug) return 'section';

  if (maxLength > 0 && slug.length > maxLength) {
    slug = slug.slice(0, maxLength);
    // Prefer cutting at a word boundary, but not if that throws away most of
    // the slug (a single very long word would otherwise be truncated to "").
    const lastHyphen = slug.lastIndexOf('-');
    if (lastHyphen > maxLength / 2) slug = slug.slice(0, lastHyphen);
    slug = slug.replace(/-+$/, '');
    if (!slug) return 'section';
  }

  // `#2024-notes` is a valid fragment but an invalid CSS selector.
  return /^\d/.test(slug) ? `section-${slug}` : slug;
}

/**
 * Turns a slug into an id that collides with nothing, appending `-2`, `-3`, … .
 *
 * Checks **two** namespaces, because either alone is insufficient:
 * - `used` catches slugs this pass already handed out, including ones assigned
 *   to elements that are not attached to the document yet.
 * - `doc` catches ids that already exist on the page — an author's own anchor,
 *   a router outlet, another component's generated id. Overwriting one of those
 *   would silently break every link pointing at it.
 *
 * The returned id is added to `used`, so callers can pass the same set through
 * a whole document scan.
 *
 * @param base - Slug from {@link slugifyHeadingText}.
 * @param used - Mutable set of ids already handed out in this pass.
 * @param doc - Document to check for pre-existing ids. Pass `null` under SSR.
 * @returns A unique id.
 */
/** @codexApi {"parent":"pithy.ui-kit.shared-section","name":"uniqueHeadingId","stability":"experimental","signature":"(base: string, used: Set<string>, doc?: Document | null) => string"} */
export function uniqueHeadingId(
  base: string,
  used: Set<string>,
  doc?: Document | null
): string {
  const taken = (id: string): boolean =>
    used.has(id) || Boolean(doc?.getElementById(id));

  let candidate = base;
  let suffix = 1;
  while (taken(candidate)) {
    suffix += 1;
    candidate = `${base}-${suffix}`;
  }
  used.add(candidate);
  return candidate;
}

// -- Heading level clamping ---------------------------------------------------

/** @codexApi {"parent":"pithy.ui-kit.shared-section","name":"clampHeadingLevel","stability":"internal","signature":"(level: number) => number"} */
export function clampHeadingLevel(level: number): number {
  if (!Number.isFinite(level)) return 2;
  return Math.max(1, Math.min(6, Math.round(level)));
}

// -- Shared section validation ------------------------------------------------

/** @codexApi {"parent":"pithy.ui-kit.shared-section","name":"validateSpacing","stability":"internal","signature":"(componentName: string, rawSpacing: SpacingSize, fallback?: SpacingSize) => SpacingSize"} */
export function validateSpacing(
  componentName: string,
  rawSpacing: SpacingSize,
  fallback: SpacingSize = 'lg'
): SpacingSize {
  const hasOwn = Object.prototype.hasOwnProperty;
  const valid = hasOwn.call(PY_CLASS, rawSpacing);

  if (import.meta.env?.DEV && !valid) {
    const validValues = Object.keys(PY_CLASS).join(', ');
    console.warn(
      `[<${componentName}>] Invalid spacing value: "${rawSpacing}". Expected one of: ${validValues}. Falling back to "${fallback}".`
    );
  }

  return valid ? rawSpacing : fallback;
}

/** @codexApi {"parent":"pithy.ui-kit.shared-section","name":"validateEnum","stability":"internal","signature":"<T extends string>(component: string, prop: string, value: unknown, allowed: readonly T[], fallback: T) => T"} */
export function validateEnum<T extends string>(
  component: string,
  prop: string,
  value: unknown,
  allowed: readonly T[],
  fallback: T
): T {
  if (
    typeof value === 'string' &&
    (allowed as readonly string[]).includes(value)
  ) {
    return value as T;
  }
  if (import.meta.env?.DEV) {
    let formatted: string;
    try {
      formatted = JSON.stringify(value);
      if (formatted === undefined) formatted = String(value);
    } catch {
      formatted = String(value);
    }
    console.warn(
      `[<${component}>] Invalid ${prop}: ${formatted}. Expected one of: ${allowed
        .map(v => `"${v}"`)
        .join(', ')}. Falling back to "${fallback}".`
    );
  }
  return fallback;
}

// -- Containment styles (reused by all sections with contained layout) --------

/** @codexApi {"parent":"pithy.ui-kit.shared-section","name":"applyContainment","stability":"internal","signature":"(el: HTMLElement) => void"} */
export function applyContainment(el: HTMLElement): void {
  el.classList.add('ui-section-container');
}
