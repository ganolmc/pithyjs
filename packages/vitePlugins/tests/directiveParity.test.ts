import { describe, it, expect } from 'vitest';
// Relative, matching the compiler imports below: template-parse is not a
// declared dependency of this package, and the specifier form resolves only
// where a Vite alias happens to be configured.
import { KNOWN_DIRECTIVE_NAMES } from '../../template-parse/src';
import type { ParsedDirectives, PithyNode } from '../../compiler/src';
import {
  forEachDirectiveAttr,
  forEachDomDirectiveAttr,
} from '../../compiler/src/directives';
import { generateDomFactory } from '../../template-transform/src/aotCodegen/generateDomFactory';

/**
 * The two compilation paths must agree on what a directive puts in the DOM.
 *
 * They did not. `serializeNode` drops every `@`-prefixed attribute because
 * Phase 6 moved directive data-* attributes onto binding descriptors — true for
 * every directive that HAS a descriptor, and silently wrong for the three that
 * do not. `@routerOutlet`, `@routerLink` and `@fallback` reach their consumers
 * only by being queried off real DOM (`Router.mount`, `bindRouterDirectives`,
 * `bindErrorBoundary`), so AOT emitted nothing for them and every production
 * build shipped an app whose router found no outlet. Dev was unaffected — the
 * JIT path goes through `pithyTreeToDom` → `forEachDirectiveAttr`, which does
 * emit them.
 *
 * A test for those two names alone would fence today's bug and nothing else.
 * What makes the class unlandable is the completeness case below: every name in
 * `KNOWN_DIRECTIVE_NAMES` must leave an observable trace in AOT output, so a new
 * directive that is neither descriptor-backed nor DOM-emitted fails here rather
 * than in someone's deployed app.
 */

/** Canonical camelCase key for the parse5-lowercased and hyphenated aliases. */
const ALIASES: Record<string, string> = {
  elseif: 'elseIf',
  'else-if': 'elseIf',
  routeroutlet: 'routerOutlet',
  routerlink: 'routerLink',
  'defer-priority': 'deferPriority',
  'defer-timeout': 'deferTimeout',
};

const canonical = (name: string): string => ALIASES[name] ?? name;

/**
 * One case per directive: what the parser produces, and a fragment that must
 * appear in the emitted program.
 *
 * The fragment is deliberately the *mechanism* — a `setAttribute` for the DOM
 * pair, a descriptor tag for the rest — so a case cannot pass by accident on a
 * string that happens to survive somewhere else in the output.
 */
type Case = {
  directives: ParsedDirectives;
  child?: ParsedDirectives;
  siblings?: ParsedDirectives[];
  emits: string;
};

const CASES = {
  if: { directives: { if: 'cond()' }, emits: "t:'if'" },
  // @else and @else-if only exist as SIBLINGS of an @if — `collectIfChain` walks
  // forward from the @if node, and a branch directive on the @if node itself is
  // never read. Putting all three on one node (as these cases first did) makes
  // both assertions pass on the `t:'if'` the @if alone emits, so dropping either
  // branch from the codegen left the whole suite green — verified by injection.
  // Each now asserts the branch entry that only its own directive can produce:
  // an @else-if contributes a second `expr`, an @else a branch with none.
  else: {
    directives: { if: 'a()' },
    siblings: [{ else: true }],
    emits: ',{factory:__f_parity_if_r0_1}]',
  },
  elseIf: {
    directives: { if: 'a()' },
    siblings: [{ elseIf: 'b()' }],
    emits: "{expr:'b()',factory:__f_parity_if_r0_1}",
  },
  switch: { directives: { switch: 'value()' }, emits: "t:'switch'" },
  // @case only reaches the codegen as a child of its @switch — on a standalone
  // element it is an orphan the generator is entitled to drop.
  case: {
    directives: { switch: 'v()' },
    child: { case: "'a'" },
    emits: 'val:',
  },
  default: { directives: { switch: 'v()' }, emits: "t:'switch'" },
  for: {
    directives: { for: { itemVar: 'x', collectionExpr: 'list()' } },
    emits: "t:'for'",
  },
  ref: { directives: { ref: 'myRef' }, emits: "t:'ref'" },
  bind: { directives: { bind: 'sig' }, emits: "t:'bind'" },
  error: { directives: { error: 'errSig' }, emits: "t:'error'" },
  // Found by this test's own completeness pass, not by the report that started
  // it: `bindErrorBoundary` collects its fallback with
  // `querySelectorAll('[data-fallback]')`, so @fallback is the third DOM-read
  // directive AOT was dropping. A production build rendered the fallback branch
  // as ordinary content and left the boundary with nothing to show on a throw.
  fallback: {
    directives: { error: 'errSig' },
    child: { fallback: true },
    emits: "setAttribute('data-fallback','')",
  },
  routerOutlet: {
    directives: { routerOutlet: true },
    emits: "setAttribute('data-router-outlet'",
  },
  routerLink: {
    directives: { routerLink: '/about' },
    emits: "setAttribute('data-router-link','/about')",
  },
  defer: {
    directives: { defer: 'visible', load: 'Handle' },
    emits: "t:'defer'",
  },
  load: { directives: { defer: 'visible', load: 'Handle' }, emits: "load:'" },
  when: {
    directives: { defer: 'when', load: 'Handle', when: 'ready()' },
    emits: "when:'ready()'",
  },
  placeholder: {
    directives: { defer: 'visible', load: 'Handle', placeholder: 'Spinner' },
    emits: "placeholder:'Spinner'",
  },
  deferPriority: {
    directives: { defer: 'visible', load: 'Handle', deferPriority: 'high' },
    emits: 'high',
  },
  deferTimeout: {
    directives: { defer: 'visible', load: 'Handle', deferTimeout: 5000 },
    emits: '5000',
  },
} satisfies Record<string, Case>;

const BINDING_CASES: Record<
  Exclude<keyof ParsedDirectives, keyof typeof CASES | 'slot'>,
  Case
> = {
  events: { directives: { events: { click: 'go()' } }, emits: "t:'event'" },
  bound: { directives: { bound: { title: 'tip()' } }, emits: "t:'bound'" },
  classMap: {
    directives: { classMap: { active: 'on()' } },
    emits: "t:'class',",
  },
  classes: {
    directives: { classes: '{ active: on() }' },
    emits: "t:'classes'",
  },
  styleMap: {
    directives: { styleMap: { color: 'c()' } },
    emits: "t:'style'",
  },
};

function element(
  directives: ParsedDirectives,
  nodeId: string,
  children: PithyNode[] = []
): PithyNode {
  return {
    type: 'element',
    tagName: 'div',
    nodeId,
    attrs: {},
    children,
    directives,
  };
}

function compile(
  directives: ParsedDirectives,
  child?: ParsedDirectives,
  siblings: ParsedDirectives[] = []
): string {
  const children = child ? [element(child, 'r1')] : [];
  const nodes = [
    element(directives, 'r0', children),
    ...siblings.map((d, i) => element(d, `s${i}`)),
  ];
  return generateDomFactory(nodes, 'parity').code;
}

describe('AOT ↔ JIT directive parity', () => {
  it('covers every directive the parser can produce', () => {
    const uncovered = [...KNOWN_DIRECTIVE_NAMES]
      .map(canonical)
      .filter(name => !(name in CASES));

    expect(
      [...new Set(uncovered)].sort(),
      'a directive with no parity case can be dropped by AOT without any test noticing'
    ).toEqual([]);
  });

  it('has a directive case only for a name the parser produces', () => {
    const known = new Set([...KNOWN_DIRECTIVE_NAMES].map(canonical));

    expect(
      Object.keys(CASES).filter(name => !known.has(name)),
      'a binding field belongs in BINDING_CASES, which also checks the runtime path'
    ).toEqual([]);
  });

  for (const [
    name,
    { directives, child, siblings, emits },
  ] of Object.entries<Case>(CASES)) {
    it(`@${name} leaves a trace in AOT output`, () => {
      expect(compile(directives, child, siblings)).toContain(emits);
    });
  }

  for (const [name, { directives, emits }] of Object.entries(BINDING_CASES)) {
    it(`[${name}] leaves a trace in AOT output`, () => {
      expect(compile(directives)).toContain(emits);
    });

    it(`[${name}] is a binding the runtime path emits too`, () => {
      const attrs: string[] = [];
      forEachDirectiveAttr(directives, attr => attrs.push(attr));
      expect(attrs).toHaveLength(1);
    });
  }

  it('emits every DOM-read attribute the runtime path emits', () => {
    const directives: ParsedDirectives = {
      routerOutlet: true,
      routerLink: '/about',
    };

    // The runtime side of the comparison is taken from the mapping itself
    // rather than hardcoded, so adding a DOM-read directive to
    // forEachDomDirectiveAttr extends this assertion instead of leaving it
    // asserting the old pair.
    const code = compile(directives);
    forEachDomDirectiveAttr(directives, (attr, value) => {
      expect(code, `AOT dropped ${attr}`).toContain(
        `setAttribute('${attr}','${value}')`
      );
    });
  });

  it('keeps the DOM-read set a strict subset of the runtime mapping', () => {
    const directives: ParsedDirectives = {
      routerOutlet: true,
      routerLink: '/about',
      ref: 'r',
      bind: 's',
    };

    const runtime = new Set<string>();
    forEachDirectiveAttr(directives, attr => runtime.add(attr));
    const dom: string[] = [];
    forEachDomDirectiveAttr(directives, attr => dom.push(attr));

    // forEachDirectiveAttr delegates to forEachDomDirectiveAttr; if that
    // delegation is ever unpicked, the two mappings can drift apart again and
    // this is what says so.
    expect(dom.filter(attr => !runtime.has(attr))).toEqual([]);
    expect(dom).toContain('data-router-outlet');
  });
});
