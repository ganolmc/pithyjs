/**
 * Hygiene for the `default` values published into `REGISTRY_META`.
 *
 * `sync-registry.ts` carries every PIDL `default` into the public registry, so
 * whatever sits in that slot becomes stable metadata other packages reason
 * about — Doctor reads the sections' `headingLevel` default rather than
 * keeping its own copy. That only holds if a `default` is a value the prop can
 * actually take.
 *
 * One spec broke that: `ui.input.showPasswordToggle` carried
 * `"true when type='password', false otherwise"` — a sentence describing
 * conditional behaviour, published as a boolean prop's default.
 *
 * **Why this is a test and not a throw in the generator.** The obvious guard is
 * to compare the default against the prop's projected `type`, and it does not
 * work: that field is a lossy widget hint normalized from a union, so it
 * rejects correct specs. Three real examples, each of which failed a
 * successively narrower version of that rule:
 *
 *   - `ui.heading.truncate` — `boolean | number`, defaults `false`, editor "number"
 *   - `ui.grid.columns`     — `number | ResponsiveColumns | "auto-fit"`, defaults `1`, editor "string"
 *   - `ui.image.rounded`    — `boolean | RadiusLevel`, defaults `"none"`, editor normalizes to "boolean"
 *
 * A build-time rule that blocks a correct spec is worse than no rule. So the
 * invariant is asserted here, over the whole corpus, against the RAW union
 * type — where a false positive is a red test a reviewer can judge, not a
 * broken build.
 */

import { describe, it, expect } from 'vitest';

interface RawProp {
  name: string;
  type?: string;
  default?: unknown;
}
interface RawSpec {
  id?: string;
  domain?: string;
  props?: RawProp[];
}

/**
 * Loaded with `import.meta.glob`, which Vite resolves relative to THIS FILE.
 *
 * Deliberately not a `process.cwd()` path: vitest's cwd is the package root
 * under `pnpm --filter`, but the REPO root under the workspace runner CI uses
 * (`pnpm exec vitest run --changed`), so a cwd-relative path resolves outside
 * the repository there. `import.meta.url` is no good either — it is not a
 * `file:` URL under this suite's jsdom environment.
 */
const modules = import.meta.glob('../../pidl-catalog/specs/**/*.pidl.json', {
  eager: true,
}) as Record<string, { default: RawSpec }>;

const specs: RawSpec[] = Object.values(modules).map(m => m.default);

describe('PIDL prop defaults published into REGISTRY_META', () => {
  it('reads the spec corpus', () => {
    // Guards every assertion below: a glob that matched nothing would make
    // them all vacuously true.
    expect(specs.length).toBeGreaterThan(40);
    expect(specs.every(s => typeof s.id === 'string')).toBe(true);
  });

  it('no default is prose describing behaviour instead of a value', () => {
    // Heuristic, and deliberately a loose one: a multi-word string default on
    // a prop whose declared union does not include `string`. A real string
    // default with spaces is fine when the prop is string-valued (UI copy like
    // "Frequently asked questions"), and a single-word string default is fine
    // anywhere (`ui.image.rounded` defaults to "none").
    const prose = specs.flatMap(spec =>
      (spec.props ?? [])
        .filter(
          p =>
            typeof p.default === 'string' &&
            /\s/.test(p.default) &&
            !(p.type ?? '').toLowerCase().includes('string')
        )
        .map(p => `${spec.id}.${p.name} = ${JSON.stringify(p.default)}`)
    );

    // If this fires on a legitimate spec, widen the heuristic — do not delete
    // the assertion. The value it protects is that a consumer can treat
    // `REGISTRY_META[...].props[...].default` as a usable value.
    expect(prose).toEqual([]);
  });

  it('no default is a SERIALIZED value rather than a value', () => {
    // The whitespace heuristic above misses `"{}"` — `ui.form.initialValues`
    // and `validationRules` both declared the two-character string instead of
    // an empty object, so a consumer applying the advertised default would
    // hand `Object.keys` a string. Complements the prose check rather than
    // replacing it: this one catches a value that was JSON-encoded, that one
    // catches a sentence.
    const serialized = specs.flatMap(spec =>
      (spec.props ?? [])
        .filter(p => {
          if (typeof p.default !== 'string') return false;
          try {
            // Parses as JSON to anything other than a string => the author
            // wrote the encoding of a value, not the value. `"none"` and
            // `"Contact Us"` are not valid JSON and correctly do not match.
            return typeof JSON.parse(p.default) !== 'string';
          } catch {
            return false;
          }
        })
        .map(p => `${spec.id}.${p.name} = ${JSON.stringify(p.default)}`)
    );

    expect(serialized).toEqual([]);
  });

  it('every content section declares a numeric headingLevel default', () => {
    // The specific contract Doctor's headingLevel() depends on. A section
    // whose spec omits this makes the block invisible to
    // a11y/heading-hierarchy — the bug this work fixed.
    //
    // Filtered by DOMAIN, not by an "-section" id suffix: `ui.page-section` is
    // a layout container that renders no heading of its own and correctly
    // declares no `headingLevel`. Doctor handles it for the same reason —
    // isSectionType() accepts it, declaredHeadingLevelDefault() returns
    // undefined, headingLevel() returns null, and it contributes nothing to
    // the outline.
    const sections = specs.filter(s => s.domain === 'sections');
    expect(sections.length).toBeGreaterThan(0);

    const bad = sections
      .map(s => ({
        id: s.id,
        prop: (s.props ?? []).find(p => p.name === 'headingLevel'),
      }))
      .filter(({ prop }) => typeof prop?.default !== 'number')
      .map(({ id }) => id);

    expect(bad).toEqual([]);
  });
});
