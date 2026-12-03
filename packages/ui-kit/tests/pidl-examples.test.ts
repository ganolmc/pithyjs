/**
 * The PIDL example snippets compile, and mean what they say.
 *
 * `examples[].pithy` is published through `REGISTRY_DOCS`, so a catalog page
 * renders these verbatim. Three failure modes, none of which shows up by
 * reading the JSON:
 *
 * 1. The snippet cannot be embedded in an `html` template at all — in
 *    practice an unescaped backtick, which ends the template and reports the
 *    error somewhere else entirely.
 * 2. A loop name is read outside its loop, so it reaches the component
 *    context and throws ReferenceError at render.
 * 3. A bare word in an attribute parses as JavaScript instead of a string
 *    (BUG-037). `as="strong"` emits `{ strong }` and throws; worse,
 *    `aria-label="Copy install command"` does not parse and is dropped
 *    silently.
 *
 * (3) is the hard one, because `items="items"` — a real variable reference —
 * and `as="strong"` — a missing quote — are syntactically identical. Nothing
 * in the template distinguishes them. PIDL does: the component's own prop
 * declares an `enum`, and a bare value that matches one of its members is a
 * quote that was left off. That is the rule used below.
 *
 * Two more, found by review after the first three shipped:
 *
 * 4. Vue's `:attr` shorthand, which PithyJS does not have — the colon lands in
 *    the attribute name, so the binding is dropped without a word.
 * 5. A valueless attribute, which HTML reads as the empty string. A boolean
 *    prop written that way is OFF, so the snippet demonstrates its feature
 *    with the feature disabled.
 *
 * And three more, from the review of the round above:
 *
 * 6. An attribute value that is not JavaScript at all. The compiler only
 *    `console.warn`s, so `not.toThrow()` sees nothing: `values:[…]` with a
 *    literal U+2026 made the whole `series` expression fail to parse and the
 *    chart rendered "No data to display".
 * 7. A QUOTED value that is not one of that prop's enum members. The mirror of
 *    (3): the quotes are right and the word is wrong, so the component warns
 *    and falls back (`color="'neutral'"` rendered `data-color="primary"`).
 * 8. An attribute naming nothing the component declares. Only `data-*` is
 *    forwarded, so `<Heading id="…">` is read as a prop, dropped, and the
 *    `aria-labelledby` pointing at it dangles.
 *
 * (1) is weak: the compiler recovers silently from most malformed markup and
 * only a backtick throws. **(2) is DORMANT** — no snippet in the corpus uses
 * `@for`, so it compares `[]` to `[]` for all of them; its control proves the
 * extractor works, and the rule starts biting the day someone writes a loop.
 * The rest have teeth, and each caught shipped snippets.
 *
 * The last rule is the one that generalises: every snippet that needs no host
 * variable is RENDERED, and any DEV warning or error fails it. That is what
 * found `rounded="'full'"` (not a radius level) and two snippets missing the
 * width/height their own components ask for — none of which is visible in the
 * source text. It is the JIT path only.
 */

import { describe, it, expect, vi } from 'vitest';

// The plugin does `(traverse.default || traverse).default(...)` for Vite's CJS
// interop; under vitest's ESM resolution the second `.default` is undefined.
vi.mock('@babel/traverse', async importOriginal => {
  const mod = (await importOriginal()) as Record<string, unknown>;
  const traverseFn = mod.default ?? mod;
  return { ...mod, default: { default: traverseFn } };
});

import { htmlTransformPlugin } from '../../vitePlugins/src/htmlTransform/htmlTransform';
import { componentScopes } from '../src/compiler';
import * as UI_KIT from '../src/index';
import { registerCatalogIcons } from '../src/icons/catalog';
import { createParity } from './helpers/aotParity';

interface RawProp {
  name: string;
  enum?: unknown;
}
interface RawExample {
  id: string;
  title: string;
  pithy?: string;
  code?: string;
}
interface RawSpec {
  id?: string;
  name?: string;
  props?: RawProp[];
  examples?: RawExample[];
  ai?: { patterns?: unknown };
}

const modules = import.meta.glob('../../pidl-catalog/specs/**/*.pidl.json', {
  eager: true,
}) as Record<string, { default: RawSpec }>;

const specs: RawSpec[] = Object.values(modules).map(m => m.default);

/** Component tag name → every prop name it declares. */
const PROPS_BY_TAG = new Map<string, Set<string>>();

/** Component tag name → its enum-valued props. "Button" → { variant: Set{…} }. */
const ENUMS_BY_TAG = new Map<string, Map<string, Set<string>>>();
for (const spec of specs) {
  if (!spec.name) continue;
  PROPS_BY_TAG.set(spec.name, new Set((spec.props ?? []).map(p => p.name)));
  const props = new Map<string, Set<string>>();
  for (const p of spec.props ?? []) {
    if (!Array.isArray(p.enum)) continue;
    const values = p.enum.filter((v): v is string => typeof v === 'string');
    if (values.length > 0) props.set(p.name, new Set(values));
  }
  ENUMS_BY_TAG.set(spec.name, props);
}

interface Snippet {
  id: string;
  exampleId: string;
  pithy: string;
}

const PITHY: Snippet[] = specs.flatMap(spec =>
  (spec.examples ?? [])
    .filter(e => typeof e.pithy === 'string')
    .map(e => ({
      id: spec.id ?? '(no id)',
      exampleId: e.id,
      pithy: e.pithy as string,
    }))
);

/**
 * Examples written as a `code` block rather than a template.
 *
 * SKIPPED by the template rules below, deliberately: they are TypeScript call
 * sites (imperative `toast()` / form-submit wiring), so there is no template
 * to transform and the quoting rules do not apply. The count is pinned so the
 * skip cannot quietly grow — a new `code` example has to come here and be
 * judged.
 */
const CODE_ONLY = specs.flatMap(spec =>
  (spec.examples ?? [])
    .filter(e => typeof e.pithy !== 'string')
    .map(e => `${spec.id}/${e.id}`)
);

/**
 * `ai.patterns` — prose lines that each carry a snippet, the material an LLM is
 * handed when it writes a page.
 *
 * Not published through `REGISTRY_DOCS`, so these are not part of the public
 * contract and the render and compile rules cannot reach them: a pattern is a
 * fragment behind a label ("Card title: <Heading …>"), not a template. The
 * five STATIC rules do apply, because the tokeniser finds `<Tag …>` wherever it
 * sits and ignores everything around it.
 *
 * Worth gating because the sweep is not self-maintaining: two defects of
 * exactly the shape already fixed in `examples` were still here afterwards
 * (`Button.color='neutral'`, `Heading.size='md'`).
 */
const PATTERNS: Snippet[] = specs.flatMap(spec => {
  const lines = spec.ai?.patterns;
  return Array.isArray(lines)
    ? lines
        .filter((line): line is string => typeof line === 'string')
        .map((line, index) => ({
          id: spec.id ?? '(no id)',
          exampleId: `patterns[${index}]`,
          pithy: line,
        }))
    : [];
});

/**
 * The component tags inside one line of prose, as written.
 *
 * A pattern cannot be compiled whole: two `ui.docs-sidebar` lines quote a prop
 * name in backticks, and a backtick ends the `html` template. The tags alone
 * compile, which is all the expression rule needs.
 *
 * Blind spot: a pattern that shows a prop VALUE without a tag around it
 * (`ui.line` "Semantic colours: series=[{…}]") has no fragment, so the rule
 * skips it — that line carried a literal ellipsis of exactly the kind the rule
 * exists to catch, and only reading it found that one.
 */
const fragmentsOf = (pattern: string): string =>
  [...pattern.matchAll(COMPONENT_TAGS)].map(m => m[0]).join('');

const LOOP_HELPERS = ['count', 'first', 'last', 'even', 'odd'];
const FOR_VARS =
  /@for="\(?\s*([A-Za-z_$][\w$]*)\s*(?:,\s*([A-Za-z_$][\w$]*)\s*)?\)?\s+of\s/g;

/**
 * The build's own transform, with the config ui-kit passes it.
 *
 * `console.warn` is captured rather than silenced: an expression the compiler
 * cannot parse does not throw, it warns and leaves the prop undefined
 * (`extractUsedIdentifiers.ts:144`). Without reading those the snippet looks
 * like it compiled.
 */
function transform(
  code: string,
  id: string
): { code: string; warnings: string[] } {
  const plugin = htmlTransformPlugin({ aot: false, componentScopes }) as {
    configResolved: (c: unknown) => void;
    transform: (code: string, id: string) => { code?: string } | undefined;
  };
  plugin.configResolved({ command: 'serve' });

  const warnings: string[] = [];
  const spy = vi.spyOn(console, 'warn').mockImplementation((...args) => {
    warnings.push(args.map(String).join(' '));
  });
  try {
    const out = plugin.transform(code, id);
    if (!out?.code) throw new Error('the transform produced no output');
    return { code: out.code, warnings };
  } finally {
    spy.mockRestore();
  }
}

/** Shorthand properties of the one context object the wrapper emits. */
const contextProps = (emitted: string) =>
  [...emitted.matchAll(/^\s+([A-Za-z_$][A-Za-z0-9_$]*),?$/gm)].map(m => m[1]);

/**
 * What a template needs from its component. Component tags are declared as
 * imports: an undeclared capitalised tag reads as a free variable and would
 * drown the result.
 */
function compile(template: string): { names: string[]; warnings: string[] } {
  const tags = [
    ...new Set([...template.matchAll(/<([A-Z][A-Za-z0-9]*)/g)].map(m => m[1])),
  ];
  const preamble = tags.length
    ? `import { ${tags.join(', ')} } from '@pithyjs/ui-kit';\n`
    : '';

  const { code, warnings } = transform(
    `${preamble}const t = html\`${template}\`;\n`,
    '/src/sample.ts'
  );
  return {
    names: contextProps(code).filter(name => !tags.includes(name)),
    warnings: warnings.filter(w => !w.includes('no binding in this module')),
  };
}

function hoisted(template: string): string[] {
  return compile(template).names;
}

/** Loop-scope names this template declares, plus the five free helpers. */
function loopScopeNames(template: string): string[] {
  if (!template.includes('@for=')) return [];
  const names = new Set(LOOP_HELPERS);
  for (const m of template.matchAll(FOR_VARS)) {
    names.add(m[1]);
    if (m[2]) names.add(m[2]);
  }
  return [...names];
}

/**
 * One component tag's attribute text. The value alternative must come FIRST
 * and consume the closing quote, or a value containing `>` ends the tag early.
 */
const COMPONENT_TAGS = /<([A-Z][A-Za-z0-9]*)((?:"[^"]*"|'[^']*'|[^>])*?)\/?>/g;

/**
 * One attribute: a name, then optionally `= "value"`.
 *
 * Matching is SEQUENTIAL, which is the whole point — each match consumes its
 * quoted value, so words inside the value are never read as attribute names.
 * A span-plus-tokenise version got this wrong on
 * `content="'Plain body copy, inserted as text.'"`: the nested single quotes
 * broke the alternation and the prose word `as` was reported as a valueless
 * `Prose.as` prop. That is the same class of flaw as the unanchored name
 * pattern this rule set was extended to fix, so all three rules now share
 * this one tokeniser.
 */
const ATTR = /([@:[]?[A-Za-z_$][\w$.-]*\]?)(?:\s*=\s*("[^"]*"|'[^']*'))?/g;

interface Attr {
  /** As written, including any `@`, `:` or `[…]`. */
  name: string;
  /** Inner text with the outer quotes stripped, or undefined when valueless. */
  value?: string;
}

/** Every component tag in a snippet, with its attributes tokenised. */
function componentTags(template: string): { tag: string; attrs: Attr[] }[] {
  const out: { tag: string; attrs: Attr[] }[] = [];
  for (const m of template.matchAll(COMPONENT_TAGS)) {
    const attrs: Attr[] = [];
    for (const a of (m[2] ?? '').matchAll(ATTR)) {
      attrs.push({
        name: a[1],
        value: a[2] === undefined ? undefined : a[2].slice(1, -1),
      });
    }
    out.push({ tag: m[1], attrs });
  }
  return out;
}

/**
 * Whether this attribute's value is parsed as a JavaScript expression.
 * `data-*` and `class*` are not; `@event` and `[binding]` never carry a plain
 * string, and a `:attr` has its own rule.
 */
const isExpressionAttr = (name: string) =>
  !name.startsWith('data-') &&
  !name.startsWith('class') &&
  !name.startsWith('@') &&
  !name.startsWith('[') &&
  !name.startsWith(':');

/** `'x'` or `"x"` as the whole value → `x`; anything else → undefined. */
function quotedLiteral(value: string): string | undefined {
  const m = /^\s*(['"])([\s\S]*)\1\s*$/.exec(value);
  return m ? m[2] : undefined;
}

/**
 * Attribute values that ARE one of that prop's PIDL enum members, written
 * without the inner quotes — i.e. a string literal missing them.
 *
 * The enum membership is what makes this decidable: `items="items"` (a real
 * variable reference) and `variant="solid"` (a missing quote) are
 * syntactically identical, and only the spec distinguishes them.
 *
 * The raw text is tested, not a bare identifier, because the forms that are
 * not identifiers are the quiet ones: `recipe="auto-grid"` parses as a
 * subtraction and throws `ReferenceError`, `size="2xl"` does not parse at all
 * and the prop is dropped.
 *
 * Returns `"Tag.prop=value"` per hit.
 */
function unquotedEnums(template: string): string[] {
  const hits: string[] = [];
  for (const { tag, attrs } of componentTags(template)) {
    const props = ENUMS_BY_TAG.get(tag);
    if (!props) continue;
    for (const { name, value } of attrs) {
      if (value === undefined || !isExpressionAttr(name)) continue;
      if (props.get(name)?.has(value.trim()))
        hits.push(`${tag}.${name}=${value}`);
    }
  }
  return hits;
}

/**
 * The mirror of the rule above: the quotes are right and the word is wrong.
 *
 * A quoted literal reaches the component as a string, so an enum-valued prop
 * either matches a member or is rejected at runtime — `color="'neutral'"`
 * warned "Invalid color … Falling back to primary" and rendered
 * `data-color="primary"`, against the example's own assertion.
 */
function invalidEnums(template: string): string[] {
  const hits: string[] = [];
  for (const { tag, attrs } of componentTags(template)) {
    const props = ENUMS_BY_TAG.get(tag);
    if (!props) continue;
    for (const { name, value } of attrs) {
      if (value === undefined || !isExpressionAttr(name)) continue;
      const members = props.get(name);
      if (!members) continue;
      const literal = quotedLiteral(value);
      if (literal !== undefined && !members.has(literal))
        hits.push(`${tag}.${name}='${literal}'`);
    }
  }
  return hits;
}

/**
 * An attribute naming nothing the component declares.
 *
 * `isForwardableAttr` forwards `data-*` and nothing else, so `id`, `role`,
 * `style` and `aria-*` on a component tag are read as PROPS — collected,
 * matched against no parameter, and dropped. `<Heading id="'publish-title'">`
 * shipped that way and left `aria-labelledby="publish-title"` pointing at an
 * element with no id, which axe reports as a dialog with no name.
 *
 * `on*` is exempt: PIDL declares only what the editor can set, so a handler a
 * component genuinely accepts (`Modal.onClose`) is never in its prop list.
 */
function undeclaredAttrs(template: string): string[] {
  const hits: string[] = [];
  for (const { tag, attrs } of componentTags(template)) {
    const declared = PROPS_BY_TAG.get(tag);
    if (!declared) continue;
    for (const { name } of attrs) {
      if (!isExpressionAttr(name)) continue;
      if (/^on[A-Z]/.test(name)) continue;
      if (!declared.has(name)) hits.push(`${tag}.${name}`);
    }
  }
  return hits;
}

/**
 * Vue's `:attr` shorthand. PithyJS has no such syntax, so the colon lands in
 * the attribute NAME: it never binds, and the attribute is dropped without a
 * word. Three snippets shipped this way — `:aria-pressed`, `:aria-expanded`
 * and `:sources`. The enum rule could not see them because its name pattern
 * was unanchored, so `:aria-pressed` matched as `aria-pressed`.
 */
function colonAttrs(template: string): string[] {
  const hits: string[] = [];
  for (const { tag, attrs } of componentTags(template)) {
    for (const { name } of attrs) {
      if (name.startsWith(':')) hits.push(`${tag}${name}`);
    }
  }
  return hits;
}

/**
 * A valueless attribute naming a declared prop. HTML gives it the empty
 * string, which is falsy, so a boolean prop written this way is OFF — five
 * snippets demonstrated a feature with the feature disabled (`<Icon
 * decorative>`, `<Heading truncate>`, `<PageSection contained>`).
 */
function valuelessProps(template: string): string[] {
  const hits: string[] = [];
  for (const { tag, attrs } of componentTags(template)) {
    const declared = PROPS_BY_TAG.get(tag);
    if (!declared) continue;
    for (const { name, value } of attrs) {
      if (value === undefined && declared.has(name))
        hits.push(`${tag}.${name}`);
    }
  }
  return hits;
}

// ---------------------------------------------------------------------------
// The render gate
// ---------------------------------------------------------------------------

registerCatalogIcons();

const COMPONENTS = Object.fromEntries(
  Object.entries(UI_KIT as Record<string, unknown>).filter(
    ([name, value]) => /^[A-Z]/.test(name) && typeof value === 'function'
  )
);

const { renderJit } = createParity(COMPONENTS);

/**
 * Snippets whose DEV output is expected, with the reason. Everything else that
 * warns is a defect in the snippet.
 *
 * Keyed by exact snippet id, and each entry PINS the diagnostics it expects.
 * Both directions are checked, so an unrelated warning cannot ride in on an
 * exemption and a warning that disappears fails too.
 */
const EXPECTED_OUTPUT = new Map<
  string,
  { reason: string; diagnostics: readonly string[] }
>([
  // Each of these three exists to document the out-of-range path, and the
  // warning IS the documented behaviour.
  [
    'ui.bars/over-ceiling',
    {
      reason: 'rows past `max` — the example is the warning',
      diagnostics: ['[<Bars>] 1 row(s) exceed max'],
    },
  ],
  [
    'ui.line-area/clamped',
    {
      reason: 'readings outside min/max — same',
      diagnostics: ['[<LineArea>] 1 reading(s) fall outside min/max'],
    },
  ],
  [
    'ui.stacked-bar/overflow',
    {
      reason: 'segments summing past `total` — same',
      diagnostics: ['[<StackedBar>] The segments sum to 140'],
    },
  ],
  // TableOfContents scans the document for its container. The gate renders a
  // snippet on its own, so there is no prose for it to find.
  ...(['default', 'nesting', 'scroll-spy'] as const).map(
    (id): [string, { reason: string; diagnostics: readonly string[] }] => [
      `ui.table-of-contents/${id}`,
      {
        reason: 'needs a page with a `.u-prose` container',
        diagnostics: ['[<TableOfContents>] No container matched ".u-prose"'],
      },
    ]
  ),
  [
    'ui.table-of-contents/custom-container',
    {
      reason: 'needs a page with `#docs-body`',
      diagnostics: ['[<TableOfContents>] No container matched "#docs-body"'],
    },
  ],
]);

/** Renders a snippet with an empty scope and returns everything DEV printed. */
function renderOutput(template: string): string[] {
  const lines: string[] = [];
  const record = (...args: unknown[]) => {
    lines.push(args.map(String).join(' '));
  };
  const warn = vi.spyOn(console, 'warn').mockImplementation(record);
  const error = vi.spyOn(console, 'error').mockImplementation(record);
  try {
    renderJit(template, {}).destroy();
  } finally {
    warn.mockRestore();
    error.mockRestore();
  }
  return lines;
}

/**
 * The snippets a reader can paste with nothing else: no free identifier, so
 * the gate can render them with an empty scope and no stub can mask a defect.
 * The other 75 reference a host variable (`items`, `src`, `close`), and a stub
 * for those would make the component warn about the stub.
 */
const SELF_CONTAINED = PITHY.filter(({ pithy }) => {
  try {
    return hoisted(pithy).length === 0;
  } catch {
    return false;
  }
});

describe('PIDL example snippets', () => {
  it('reads the corpus', () => {
    // Guard: an empty corpus would pass everything below.
    expect(specs.length).toBeGreaterThan(40);
    expect(PITHY.length).toBeGreaterThan(200);
    // Every spec carries at least one example.
    expect(specs.filter(s => (s.examples ?? []).length === 0)).toEqual([]);
    // And the tag→enum map actually resolved, or `unquotedEnums` is inert.
    expect(ENUMS_BY_TAG.get('Button')?.get('variant')?.size).toBeGreaterThan(1);
  });

  it('skips exactly the six `code` examples', () => {
    expect(CODE_ONLY.sort()).toEqual([
      'ui.dynamic-form/conditional',
      'ui.dynamic-form/contact',
      'ui.dynamic-form/formsubmit',
      'ui.form/basic',
      'ui.subscribe-form/action',
      'ui.subscribe-form/basic',
    ]);
  });

  it('the loop-leak extractor is not inert', () => {
    // Borrowed from apps/playground/src/components/docs/samples.test.ts — the
    // control that stops the per-snippet assertion passing by extracting
    // nothing.
    expect(
      hoisted(
        '<li @for="(item, i) of rows()">{{ item().label }}</li><b [class.is-first]="first()"></b>'
      ),
      'a loop helper read outside its loop'
    ).toContain('first');
    expect(
      hoisted(
        '<li @for="(item, i) of rows()" [class.is-first]="first()">{{ item().label }}</li>'
      ),
      'a binding on the @for element runs in the loop scope'
    ).not.toContain('first');
  });

  it('the unquoted-enum rule is not inert', () => {
    // The control for the BUG-037 rule: a known-bad snippet IS caught, and the
    // correctly quoted form of the same snippet is NOT.
    expect(unquotedEnums('<Button variant="solid">Save</Button>')).toEqual([
      'Button.variant=solid',
    ]);
    expect(unquotedEnums(`<Button variant="'solid'">Save</Button>`)).toEqual(
      []
    );
    // The single-quoted form is caught too — missing it would be this rule
    // failing in the way it exists to catch.
    expect(unquotedEnums("<Button variant='solid'>Save</Button>")).toEqual([
      'Button.variant=solid',
    ]);
    // A real variable reference on a non-enum prop stays clean.
    expect(unquotedEnums('<Accordion items="items"/>')).toEqual([]);
  });

  it('leaves the two deliberate variable references alone', () => {
    // `ui.callout` content="body" and `ui.code-block` code="src" LOOK
    // mis-quoted and are not: both props are `type: string` with no enum, so
    // a bare word there is a reference to the host's own variable. The enum
    // rule skips them by construction — no allowlist needed. Pinned so that a
    // future loosening into a naive bare-word check fails here instead of
    // reporting two false positives nobody can act on.
    expect(unquotedEnums('<Callout content="body" />')).toEqual([]);
    expect(
      unquotedEnums(
        `<CodeBlock code="src" lang="'javascript'" highlightLines="'1,3-5'" />`
      )
    ).toEqual([]);
  });

  it('the colon-attribute rule is not inert', () => {
    expect(
      colonAttrs(`<Button :aria-pressed="isBold">B</Button>`),
      'Vue-style :attr never binds in PithyJS'
    ).toEqual(['Button:aria-pressed']);
    // The corrected form must NOT be flagged.
    expect(
      colonAttrs(
        `<Button [aria-pressed]="isBold() ? 'true' : 'false'">B</Button>`
      )
    ).toEqual([]);
    // A `@event` is not a colon attribute, and a value may contain a colon.
    expect(
      colonAttrs(`<Button @click="go()" title="'a: b'">B</Button>`)
    ).toEqual([]);
  });

  it('the valueless-prop rule is not inert', () => {
    expect(
      valuelessProps(`<Icon decorative name="'check'" />`),
      'a valueless boolean prop is the empty string, which is falsy'
    ).toEqual(['Icon.decorative']);
    expect(valuelessProps(`<Icon decorative="true" name="'check'" />`)).toEqual(
      []
    );
    // Prose inside a value must not tokenise into attribute names. This exact
    // snippet reported a valueless `Prose.as` under the span-based scanner,
    // because `content="'…inserted as text.'"` nests quotes.
    expect(
      valuelessProps(
        `<Prose content="'Plain body copy, inserted as text.'" />`
      ),
      'a word inside a quoted value is not an attribute'
    ).toEqual([]);
    expect(
      valuelessProps(`<Input helperText="'We will never share your email'" />`)
    ).toEqual([]);
    // A value containing `>` must not end the tag early.
    expect(valuelessProps(`<Prose content="'a > b'" />`)).toEqual([]);
    // And the map must have resolved, or the rule is inert.
    expect(PROPS_BY_TAG.get('Icon')?.has('decorative')).toBe(true);
  });

  it('the invalid-enum rule is not inert', () => {
    expect(
      invalidEnums(
        `<Button variant="'outline'" color="'neutral'">All</Button>`
      ),
      'a quoted word that is not an enum member — the component warns and falls back'
    ).toEqual(["Button.color='neutral'"]);
    // A member passes, and so does a variable reference on the same prop: the
    // rule must judge literals only.
    expect(
      invalidEnums(
        `<Button variant="'outline'" color="'secondary'">All</Button>`
      )
    ).toEqual([]);
    expect(invalidEnums(`<Button color="tone">All</Button>`)).toEqual([]);
    // A prop with no enum is nobody's business here.
    expect(invalidEnums(`<Image alt="'full'" />`)).toEqual([]);
    // `rounded` lists xs–xl beside its boolean member.
    expect(invalidEnums(`<Image rounded="'full'" />`)).toEqual([
      "Image.rounded='full'",
    ]);
  });

  it('the unquoted-enum rule reads values that are not identifiers', () => {
    // The generalisation: these three would have been missed by a bare-word
    // test, and all three fail at runtime — the first two throw
    // `ReferenceError`, the third does not parse and the prop is dropped.
    expect(unquotedEnums(`<SmartContainer recipe="auto-grid" />`)).toEqual([
      'SmartContainer.recipe=auto-grid',
    ]);
    expect(unquotedEnums(`<Gauge value="42" color="categorical-1" />`)).toEqual(
      ['Gauge.color=categorical-1']
    );
    expect(unquotedEnums(`<Text size="2xl">Big</Text>`)).toEqual([
      'Text.size=2xl',
    ]);
    expect(unquotedEnums(`<SmartContainer recipe="'auto-grid'" />`)).toEqual(
      []
    );
  });

  it('the undeclared-attribute rule is not inert', () => {
    // Only `data-*` is forwarded, so `id` is read as a prop and dropped.
    expect(
      undeclaredAttrs(`<Heading id="'publish-title'">Publish</Heading>`),
      'a non-data attribute on a component tag is a prop, not an attribute'
    ).toEqual(['Heading.id']);
    // The bracket form IS a real attribute binding, and must not be flagged.
    expect(
      undeclaredAttrs(`<Heading [id]="'publish-title'">Publish</Heading>`)
    ).toEqual([]);
    // A declared prop, a forwarded `data-*`, a `class` and a handler PIDL
    // does not declare all stay clean.
    expect(
      undeclaredAttrs(
        `<Modal open="true" onClose="close" data-testid="m" class="x" title="'T'" />`
      )
    ).toEqual([]);
  });

  it('the render gate is not inert', () => {
    // Its control: a snippet the gate must reject, in the shape it exists to
    // catch — a value the component validates and refuses. Without this the
    // per-snippet assertion could pass because nothing is ever recorded.
    expect(
      renderOutput(
        `<Image src="'/a.jpg'" alt="'J'" width="1" height="1" rounded="'full'" />`
      ).join(' ')
    ).toContain('Invalid rounded');
    // And the corrected form is silent.
    expect(
      renderOutput(
        `<Image src="'/a.jpg'" alt="'J'" width="1" height="1" rounded="'xl'" />`
      )
    ).toEqual([]);
    // Floor: the subset must not quietly shrink to nothing.
    expect(SELF_CONTAINED.length).toBeGreaterThan(100);
    // Every exemption must still name a snippet that exists.
    const ids = new Set(PITHY.map(p => `${p.id}/${p.exampleId}`));
    expect([...EXPECTED_OUTPUT.keys()].filter(id => !ids.has(id))).toEqual([]);
  });

  it('the transform assertion is not inert', () => {
    // Its control: the one malformation that does throw. Without this the
    // per-snippet `not.toThrow()` below could never fail.
    expect(() => hoisted('<Button>a`b</Button>')).toThrow();
  });

  it.each(PITHY)(
    'embeds in an html template: $id/$exampleId',
    ({ pithy }: Snippet) => {
      expect(() => hoisted(pithy)).not.toThrow();
    }
  );

  it.each(PITHY)(
    'no snippet leaks a loop name to the component: $id/$exampleId',
    ({ pithy }: Snippet) => {
      const leaked = hoisted(pithy).filter(name =>
        loopScopeNames(pithy).includes(name)
      );
      expect(leaked, 'a loop name read outside its loop').toEqual([]);
    }
  );

  it.each(PITHY)(
    'uses no Vue-style :attr: $id/$exampleId',
    ({ pithy }: Snippet) => {
      expect(
        colonAttrs(pithy),
        'PithyJS has no `:attr` syntax — the colon lands in the attribute name and the binding is dropped silently. Use [attr]="expr"'
      ).toEqual([]);
    }
  );

  it.each(PITHY)(
    'writes every boolean prop with a value: $id/$exampleId',
    ({ pithy }: Snippet) => {
      expect(
        valuelessProps(pithy),
        'a valueless attribute is the empty string, which is falsy — write prop="true"'
      ).toEqual([]);
    }
  );

  it.each(PITHY)(
    'no enum value is missing its quotes: $id/$exampleId',
    ({ pithy }: Snippet) => {
      expect(
        unquotedEnums(pithy),
        "a bare word matching this prop's enum — quote it (variant=\"'solid'\"), or it parses as JavaScript (BUG-037)"
      ).toEqual([]);
    }
  );

  it.each(PITHY)(
    'every quoted enum value is a member: $id/$exampleId',
    ({ pithy }: Snippet) => {
      expect(
        invalidEnums(pithy),
        "the quotes are right and the word is not in this prop's enum — the component warns and falls back to its default"
      ).toEqual([]);
    }
  );

  it.each(PITHY)(
    'names only props the component declares: $id/$exampleId',
    ({ pithy }: Snippet) => {
      expect(
        undeclaredAttrs(pithy),
        'only `data-*` is forwarded onto the rendered root — every other attribute is read as a prop and dropped. Use the bracket form ([id]="…") for a real DOM attribute (BUG-037)'
      ).toEqual([]);
    }
  );

  it.each(PITHY)(
    'the compiler parses every expression: $id/$exampleId',
    ({ pithy }: Snippet) => {
      expect(
        compile(pithy).warnings,
        'the compiler could not parse an expression — it warns rather than throwing, so the prop silently arrives undefined'
      ).toEqual([]);
    }
  );

  it('reads the pattern corpus', () => {
    // Guard: the rules below are per-entry, so an empty list passes silently.
    expect(PATTERNS.length).toBeGreaterThan(150);
    expect(specs.filter(s => !Array.isArray(s.ai?.patterns))).toEqual([]);
  });

  it.each(PATTERNS)(
    'the pattern is written the way the component reads it: $id/$exampleId',
    ({ pithy }: Snippet) => {
      // All five static rules at once: a pattern is prose plus a fragment, so
      // there is no reason to report them one assertion at a time.
      expect({
        unquotedEnum: unquotedEnums(pithy),
        invalidEnum: invalidEnums(pithy),
        colonAttr: colonAttrs(pithy),
        valuelessProp: valuelessProps(pithy),
        undeclaredAttr: undeclaredAttrs(pithy),
      }).toEqual({
        unquotedEnum: [],
        invalidEnum: [],
        colonAttr: [],
        valuelessProp: [],
        undeclaredAttr: [],
      });
    }
  );

  it.each(PATTERNS)(
    'the compiler parses every expression in the pattern: $id/$exampleId',
    ({ pithy }: Snippet) => {
      const fragments = fragmentsOf(pithy);
      if (!fragments) return;
      expect(
        compile(fragments).warnings,
        'the compiler could not parse an expression — this is the copy an LLM is handed'
      ).toEqual([]);
    }
  );

  it('the pattern expression rule is not inert', () => {
    // The two shapes it exists for: the defect it found, and the prose that
    // broke the naive version (a backtick ends the template).
    expect(
      compile(
        fragmentsOf(
          `Custom heading: <ContactSection description="'We'd love to hear from you'" />`
        )
      ).warnings.join(' ')
    ).toContain('Failed to parse expression');
    expect(
      compile(
        fragmentsOf(
          'Grouped: a group entry with `items` and no `href` renders <DocsSidebar items="nav" />'
        )
      ).warnings
    ).toEqual([]);
  });

  it.each(SELF_CONTAINED)(
    'renders with no DEV output: $id/$exampleId',
    ({ id, exampleId, pithy }: Snippet) => {
      const expected = EXPECTED_OUTPUT.get(`${id}/${exampleId}`);
      const output = renderOutput(pithy);
      if (expected) {
        // An exemption names the diagnostics it expects and accepts no
        // others, in BOTH directions. `toBeGreaterThan(0)` here took any
        // non-empty output, so an unrelated warning rode in on the exemption
        // and a replaced warning passed as the original.
        const unexpected = output.filter(
          line => !expected.diagnostics.some(d => line.includes(d))
        );
        expect(
          unexpected,
          `${id}/${exampleId} is exempt for one reason (${expected.reason}) and printed something else`
        ).toEqual([]);
        const missing = expected.diagnostics.filter(
          d => !output.some(line => line.includes(d))
        );
        expect(
          missing,
          'the behaviour this snippet documents has changed — it no longer warns'
        ).toEqual([]);
        return;
      }
      expect(
        output,
        'the snippet renders, but the component rejected something in it — a reader pasting this gets the fallback, not what the example claims'
      ).toEqual([]);
    }
  );
});
