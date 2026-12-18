import { describe, it, expect, vi } from 'vitest';

// The production code does `(traverse.default || traverse).default(ast, ...)`
// to handle Vite's CJS interop layer where `traverse` is double-wrapped.
// In vitest's native ESM resolution `traverse.default` is already the
// function, so the second `.default` would be undefined.
// Re-wrap the real export so the double-dereference works in tests.
vi.mock('@babel/traverse', async importOriginal => {
  const mod: any = await importOriginal();
  const traverseFn = mod.default ?? mod;
  return { ...mod, default: { default: traverseFn } };
});

import {
  extractUsedIdentifiers,
  ComponentScopesMap,
} from '../../template-transform/src/babelPlugin/extractUsedIdentifiers';
import { PithyNode } from '../../compiler/src';

// ─── Helpers ────────────────────────────────────────────────────────────────

/** Shorthand: element node (simulates parse5 lowercasing of attr keys) */
const el = (
  tag: string,
  opts: {
    isComponent?: boolean;
    attrs?: Record<string, string>;
    directives?: PithyNode['directives'];
    children?: PithyNode[];
  } = {}
): PithyNode => {
  // Simulate parse5: attrs keys are lowercased, originalAttrs maps low → original
  let attrs: Record<string, string> | undefined;
  let originalAttrs: Record<string, string> | undefined;
  if (opts.attrs) {
    attrs = {};
    originalAttrs = {};
    for (const [key, val] of Object.entries(opts.attrs)) {
      const lower = key.toLowerCase();
      attrs[lower] = val;
      originalAttrs[lower] = key;
    }
  }
  return {
    type: 'element',
    tagName: tag.toLowerCase(),
    originalTagName: tag,
    isComponent: opts.isComponent ?? /^[A-Z]/.test(tag),
    attrs,
    originalAttrs,
    directives: opts.directives,
    children: opts.children,
  };
};

/** Shorthand: text node with interpolations */
const text = (...expressions: string[]): PithyNode => ({
  type: 'text',
  textContent: expressions.map(e => `{{ ${e} }}`).join(' '),
  interpolations: expressions.map(expression => ({
    target: 'text' as const,
    raw: `{{ ${expression} }}`,
    expression,
  })),
});

/** Wrap children in a root element for walking */
const root = (...children: PithyNode[]): PithyNode =>
  el('div', { isComponent: false, children });

// ─── Tests ──────────────────────────────────────────────────────────────────

describe('extractUsedIdentifiers', () => {
  describe('basic extraction', () => {
    // @codex:example pithy.babel.identifier-extractor
    it('extracts identifiers from text interpolations', () => {
      const tree = root(text('count'), text('name'));
      const vars = extractUsedIdentifiers(tree);
      expect(vars).toEqual(new Set(['count', 'name']));
    });

    // Regression: `a?.b` parses as an OptionalMemberExpression, a different
    // node type from MemberExpression, so the property-access guard missed it
    // and every optional access leaked its property name as a free identifier.
    // The generated scope then referenced a bare `length`, which a browser
    // silently resolves as `window.length` (0) while a server DOM throws
    // ReferenceError — dropping the component's subtree. Found by BUG-020:
    // studio's `@if="(actions?.length ?? 0) > 0"` failed static generation.
    it('does not collect property names behind optional chaining', () => {
      const tree = root(
        el('div', {
          isComponent: false,
          directives: { if: '(actions?.length ?? 0) > 0' },
        })
      );
      expect(extractUsedIdentifiers(tree)).toEqual(new Set(['actions']));
    });

    // BUG-099: a name used only in slot fallback must reach the factory context.
    it('collects names from a slot fallback', () => {
      const tree = root({
        type: 'slot',
        slotName: '',
        fallbackChildren: [text('k')],
      });
      expect(extractUsedIdentifiers(tree)).toEqual(new Set(['k']));
    });

    it('does not collect property names from a chain of optional accesses', () => {
      const tree = root(text('a?.b?.c'));
      expect(extractUsedIdentifiers(tree)).toEqual(new Set(['a']));
    });

    it('still collects a computed optional key, which is a real reference', () => {
      // `a?.[k]` reads `k` from scope — unlike `a?.k`, it must be collected.
      const tree = root(text('a?.[k]'));
      expect(extractUsedIdentifiers(tree)).toEqual(new Set(['a', 'k']));
    });

    // These expressions are NOT supported: the string reaches `new Function`
    // verbatim, so `(value as Item).done` is a SyntaxError there regardless.
    // What the guard buys is blast radius. A collected name is emitted as a
    // shorthand property in the context object, and a type is erased at emit —
    // so collecting it takes the WHOLE module down with
    // `ReferenceError: Item is not defined`, rather than failing the one
    // expression. `{ Event }` is worse still: it loads and binds the global.
    it('does not collect a type-only name, which would break module load', () => {
      const tree = root(
        el('div', {
          isComponent: false,
          directives: { if: '(value as Item).done' },
        })
      );
      expect(extractUsedIdentifiers(tree)).toEqual(new Set(['value']));
    });

    // `foo<Bar>(x)` is NOT TypeScript-only: JavaScript parses it as
    // `foo < Bar > (x)`, and `new Function` uses the JavaScript grammar. So
    // `Bar` is a genuine runtime dependency and must reach the context object.
    // Reading it as a call with type arguments — which the TS grammar does —
    // dropped `Bar` and left a valid template resolving an unrelated global.
    // This is why extraction parses as JS first and only falls back to TS.
    it('collects a name that JavaScript reads as a value, not a type argument', () => {
      const tree = root(text('foo<Bar>(x)'));
      expect(extractUsedIdentifiers(tree)).toEqual(
        new Set(['foo', 'Bar', 'x'])
      );
    });

    it('does not collect the right-hand side of `satisfies`', () => {
      const tree = root(text('a satisfies Baz'));
      expect(extractUsedIdentifiers(tree)).toEqual(new Set(['a']));
    });

    it('collects a bare identifier used as a computed object key', () => {
      const tree = root(
        el('div', {
          isComponent: false,
          directives: { classes: '{ [extra]: true, on: flag() }' },
        })
      );
      expect(extractUsedIdentifiers(tree)).toEqual(new Set(['extra', 'flag']));
    });

    it('collects a computed method key but not a static one', () => {
      const tree = root(
        text('{ m() { return 1 }, get g() { return 2 }, [k]() { return 3 } }')
      );
      expect(extractUsedIdentifiers(tree)).toEqual(new Set(['k']));
    });

    it('collects the value of a shorthand property', () => {
      const tree = root(text('{ a, ...rest }'));
      expect(extractUsedIdentifiers(tree)).toEqual(new Set(['a', 'rest']));
    });

    describe('function scope', () => {
      it.each([
        ['((c) => c)(v)', ['v']],
        ['(({ a }) => a)({ a: v })', ['v']],
        ['(([b]) => b)([v])', ['v']],
        ['(d = 1) => d', []],
        ['(d = v) => d', ['v']],
        ['(...r) => r', []],
        ['({ m(value) { return value } }).m(1)', []],
        ['({ set g(value) {} })', []],
        ['(function (v) { return v })(1)', []],
        ['(function () { const y = 1; return y })()', []],
        ['(function f() { return f })', []],
        ['() => { try { go() } catch (err) { log(err) } }', ['go', 'log']],
        ['(x) => x + y', ['y']],
      ])('collects only the free names of %s', (expr, expected) => {
        const tree = root(
          el('div', {
            isComponent: false,
            directives: { bound: { title: expr } },
          })
        );
        expect(extractUsedIdentifiers(tree)).toEqual(new Set(expected));
      });

      it('collects a name that a handler parameter shadows elsewhere', () => {
        const tree = root(
          el('button', {
            isComponent: false,
            directives: { events: { click: '(item) => pick(item)' } },
            children: [text('item')],
          })
        );
        expect(extractUsedIdentifiers(tree)).toEqual(new Set(['pick', 'item']));
      });

      it('does not collect the parameters of a component prop function', () => {
        const tree = root(
          el('Text', {
            attrs: { onchange: '({ target }) => set(target.value)' },
          })
        );
        expect(extractUsedIdentifiers(tree)).toEqual(new Set(['set']));
      });
    });

    it('extracts identifiers from directive expressions', () => {
      const tree = root(
        el('div', {
          isComponent: false,
          directives: { if: 'isVisible' },
        })
      );
      const vars = extractUsedIdentifiers(tree);
      expect(vars).toEqual(new Set(['isVisible']));
    });

    it('extracts identifiers from @error directive', () => {
      const tree = root(
        el('div', {
          isComponent: false,
          directives: { error: 'errorSignal' },
        })
      );
      const vars = extractUsedIdentifiers(tree);
      expect(vars).toContain('errorSignal');
    });

    // @codex:example pithy.babel.identifier-extractor
    it('extracts identifiers from component props', () => {
      const tree = root(
        el('MyComp', {
          attrs: { items: 'dataList', label: 'title' },
        })
      );
      const vars = extractUsedIdentifiers(tree);
      expect(vars).toEqual(new Set(['dataList', 'title']));
    });
  });

  describe('@for scoping', () => {
    it('excludes loop vars from children', () => {
      const tree = root(
        el('div', {
          isComponent: false,
          directives: {
            for: { itemVar: 'item', indexVar: 'i', collectionExpr: 'items' },
          },
          children: [text('item.name'), text('i')],
        })
      );
      const vars = extractUsedIdentifiers(tree);
      // items is hoisted; item, i are scoped and excluded
      expect(vars).toContain('items');
      expect(vars).not.toContain('item');
      expect(vars).not.toContain('i');
    });

    it('excludes loop helper vars (count, first, last, even, odd) from children', () => {
      const tree = root(
        el('div', {
          isComponent: false,
          directives: {
            for: { itemVar: 'item', collectionExpr: 'items' },
          },
          children: [
            text('first'),
            text('last'),
            text('even'),
            text('odd'),
            text('count'),
          ],
        })
      );
      const vars = extractUsedIdentifiers(tree);
      expect(vars).toContain('items');
      for (const helper of ['first', 'last', 'even', 'odd', 'count']) {
        expect(vars).not.toContain(helper);
      }
    });

    it('does NOT scope loop vars for collectionExpr (evaluated in parent scope)', () => {
      // Edge case: collectionExpr name collides with itemVar
      const tree = root(
        el('ul', {
          isComponent: false,
          directives: {
            for: { itemVar: 'x', collectionExpr: 'x' },
          },
          children: [text('x.name')],
        })
      );
      const vars = extractUsedIdentifiers(tree);
      // x in collectionExpr should be extracted (parent scope)
      // x in children should be excluded (child scope)
      expect(vars).toContain('x');
    });

    it('scopes trackBy in the child scope (loop var available)', () => {
      const tree = root(
        el('div', {
          isComponent: false,
          directives: {
            for: {
              itemVar: 'item',
              collectionExpr: 'items',
              trackBy: 'item.id',
            },
          },
          children: [text('item.name')],
        })
      );
      const vars = extractUsedIdentifiers(tree);
      // items hoisted, item excluded from both trackBy and children
      expect(vars).toContain('items');
      expect(vars).not.toContain('item');
    });

    it("scopes the @for element's own bindings to the loop", () => {
      const tree = root(
        el('li', {
          isComponent: false,
          directives: {
            for: { itemVar: 'x', indexVar: 'i', collectionExpr: 'items()' },
            bound: { title: 'x()' },
            classMap: { on: 'x() === sel()' },
            styleMap: { width: 'i()' },
            classes: '{ [x()]: first() }',
            events: { click: 'pick(x())' },
          },
        })
      );
      expect(extractUsedIdentifiers(tree)).toEqual(
        new Set(['items', 'sel', 'pick'])
      );
    });

    it('scopes the props of a component tag that carries @for', () => {
      const tree = root(
        el('Card', {
          attrs: { title: 't()', tone: 'tone' },
          directives: {
            for: { itemVar: 't', collectionExpr: 'ts()' },
          },
        })
      );
      expect(extractUsedIdentifiers(tree)).toEqual(new Set(['ts', 'tone']));
    });

    it("does not parse a component tag's directive attributes as props", () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const tree = root(
        el('Card', {
          attrs: { '@for': 't of ts()', '@click': 'pick(t())', title: 't()' },
          directives: {
            for: { itemVar: 't', collectionExpr: 'ts()' },
            events: { click: 'pick(t())' },
          },
        })
      );
      expect(extractUsedIdentifiers(tree)).toEqual(new Set(['ts', 'pick']));
      expect(warn).not.toHaveBeenCalled();
      warn.mockRestore();
    });

    it('keeps @if on the @for element in the parent scope', () => {
      const tree = root(
        el('li', {
          isComponent: false,
          directives: {
            for: { itemVar: 'x', collectionExpr: 'items()' },
            if: 'x',
          },
        })
      );
      expect(extractUsedIdentifiers(tree)).toEqual(new Set(['items', 'x']));
    });

    it('restores loop vars after leaving subtree (sibling not affected)', () => {
      const tree = root(
        el('ul', {
          isComponent: false,
          directives: {
            for: { itemVar: 'item', indexVar: 'i', collectionExpr: 'items' },
          },
          children: [text('item.name')],
        }),
        // Sibling uses the same name — must be hoisted
        text('item'),
        text('i')
      );
      const vars = extractUsedIdentifiers(tree);
      expect(vars).toContain('items');
      expect(vars).toContain('item');
      expect(vars).toContain('i');
    });

    it('handles nested @for loops with independent scopes', () => {
      const tree = root(
        el('div', {
          isComponent: false,
          directives: {
            for: { itemVar: 'group', collectionExpr: 'groups' },
          },
          children: [
            text('group.title'),
            el('div', {
              isComponent: false,
              directives: {
                for: { itemVar: 'item', collectionExpr: 'group.items' },
              },
              children: [text('item.name'), text('group.label')],
            }),
            // After inner loop, "item" should no longer be scoped
            text('item'),
          ],
        })
      );
      const vars = extractUsedIdentifiers(tree);
      expect(vars).toContain('groups');
      // "group" inside children is scoped by outer loop
      expect(vars).not.toContain('group');
      // "item" appears both inside inner loop (scoped) and after it (as sibling
      // of inner loop but still child of outer — "item" after inner loop is NOT
      // scoped by inner loop, so it should be extracted)
      expect(vars).toContain('item');
    });
  });

  describe('componentScopes config scoping', () => {
    const scopes: ComponentScopesMap = {
      For: { vars: ['item', 'index', 'count'] },
      Show: { vars: ['data'] },
    };

    it('excludes componentScopes vars from children', () => {
      const tree = root(
        el('For', {
          attrs: { each: 'items' },
          children: [text('item.name'), text('index'), text('count')],
        })
      );
      const vars = extractUsedIdentifiers(tree, scopes);
      expect(vars).toContain('items');
      expect(vars).not.toContain('item');
      expect(vars).not.toContain('index');
      expect(vars).not.toContain('count');
    });

    it("does NOT exclude componentScopes vars from the component's own props", () => {
      const tree = root(
        el('For', {
          attrs: { each: 'item', fallback: 'count' },
          children: [text('item.name')],
        })
      );
      const vars = extractUsedIdentifiers(tree, scopes);
      // "item" and "count" in props should be extracted (parent scope)
      expect(vars).toContain('item');
      expect(vars).toContain('count');
    });

    it("does NOT exclude componentScopes vars from the component's own directives", () => {
      const tree = root(
        el('For', {
          attrs: { each: 'items' },
          directives: { if: 'item' },
          children: [text('item.name')],
        })
      );
      const vars = extractUsedIdentifiers(tree, scopes);
      // "item" in @if is parent scope → extracted
      expect(vars).toContain('item');
    });

    it('restores componentScopes vars after leaving subtree', () => {
      const tree = root(
        el('For', {
          attrs: { each: 'items' },
          children: [text('item.name')],
        }),
        text('item'),
        text('index')
      );
      const vars = extractUsedIdentifiers(tree, scopes);
      expect(vars).toContain('items');
      expect(vars).toContain('item');
      expect(vars).toContain('index');
    });

    it('does not apply componentScopes to non-matching components', () => {
      const tree = root(
        el('Other', {
          children: [text('item'), text('data')],
        })
      );
      const vars = extractUsedIdentifiers(tree, scopes);
      // "Other" is not in scopes map, so item and data are extracted
      expect(vars).toContain('item');
      expect(vars).toContain('data');
    });

    it('scopes multiple componentScopes components independently', () => {
      const tree = root(
        el('For', {
          attrs: { each: 'items' },
          children: [text('item.name')],
        }),
        el('Show', {
          attrs: { when: 'loaded' },
          children: [text('data.value')],
        }),
        // After both components, their scoped vars should be available
        text('item'),
        text('data')
      );
      const vars = extractUsedIdentifiers(tree, scopes);
      expect(vars).toContain('items');
      expect(vars).toContain('loaded');
      expect(vars).toContain('item');
      expect(vars).toContain('data');
    });
  });

  describe('nested scope interactions', () => {
    it('handles @for inside componentScopes component', () => {
      const scopes: ComponentScopesMap = { Show: { vars: ['data'] } };
      const tree = root(
        el('Show', {
          attrs: { when: 'loaded' },
          children: [
            text('data.title'),
            el('ul', {
              isComponent: false,
              directives: {
                for: { itemVar: 'item', collectionExpr: 'data.list' },
              },
              children: [text('item.name'), text('data.prefix')],
            }),
            // After @for, "item" should be available but "data" still scoped
            text('item'),
          ],
        }),
        // After <Show>, "data" should be available
        text('data')
      );
      const vars = extractUsedIdentifiers(tree, scopes);
      expect(vars).toContain('loaded');
      // "data" appears in sibling after <Show> → extracted
      expect(vars).toContain('data');
      // "item" appears as sibling after @for (but still inside <Show>) → extracted
      expect(vars).toContain('item');
    });

    it('handles componentScopes inside @for', () => {
      const scopes: ComponentScopesMap = { Tooltip: { vars: ['tip'] } };
      const tree = root(
        el('ul', {
          isComponent: false,
          directives: {
            for: { itemVar: 'item', collectionExpr: 'items' },
          },
          children: [
            el('Tooltip', {
              attrs: { content: 'item.hint' },
              children: [text('tip')],
            }),
            // After <Tooltip>, "tip" should not be scoped
            text('tip'),
          ],
        })
      );
      const vars = extractUsedIdentifiers(tree, scopes);
      expect(vars).toContain('items');
      // "tip" appears after <Tooltip> as sibling (still inside @for) → extracted
      expect(vars).toContain('tip');
      // "item" used in Tooltip's prop — but it's in @for child scope → excluded
      expect(vars).not.toContain('item');
    });

    it("shadowed var in nested scope: outer pop does not remove inner's addition", () => {
      // Outer @for introduces "item", inner componentScopes also declares "item".
      // Popping inner should not remove it from outer scope.
      const scopes: ComponentScopesMap = { Nested: { vars: ['item'] } };
      const tree = root(
        el('div', {
          isComponent: false,
          directives: {
            for: { itemVar: 'item', collectionExpr: 'outerList' },
          },
          children: [
            el('Nested', {
              children: [text('item.deep')],
            }),
            // After <Nested>, "item" should still be scoped by outer @for
            text('item.shallow'),
          ],
        }),
        // After outer @for, "item" should be available
        text('item')
      );
      const vars = extractUsedIdentifiers(tree, scopes);
      expect(vars).toContain('outerList');
      // "item" after the outer loop → extracted
      expect(vars).toContain('item');
    });
  });

  describe('componentScopes alias support', () => {
    const aliasScopes: ComponentScopesMap = {
      For: {
        vars: ['item', 'index', 'count', 'first', 'last', 'even', 'odd'],
        aliases: { as: 'item', indexAs: 'index' },
      },
    };

    it('as attribute renames scoped variable', () => {
      const tree = root(
        el('For', {
          attrs: { each: 'fruits', as: "'fruit'" },
          children: [text('fruit.name'), text('count')],
        })
      );
      const vars = extractUsedIdentifiers(tree, aliasScopes);
      expect(vars).toContain('fruits');
      // "fruit" is the alias → scoped, excluded from parent
      expect(vars).not.toContain('fruit');
      // "item" is no longer scoped (replaced by alias)
      // count is still scoped
      expect(vars).not.toContain('count');
    });

    it('item is no longer scoped when as alias replaces it', () => {
      const tree = root(
        el('For', {
          attrs: { each: 'items', as: "'fruit'" },
          children: [text('item'), text('fruit.name')],
        })
      );
      const vars = extractUsedIdentifiers(tree, aliasScopes);
      // "item" is NOT in the resolved scope (replaced by "fruit")
      // so "item" inside children should be extracted
      expect(vars).toContain('item');
      expect(vars).not.toContain('fruit');
    });

    it('indexAs attribute renames index variable', () => {
      const tree = root(
        el('For', {
          attrs: { each: 'items', indexAs: "'idx'" },
          children: [text('item.name'), text('idx')],
        })
      );
      const vars = extractUsedIdentifiers(tree, aliasScopes);
      expect(vars).not.toContain('item');
      expect(vars).not.toContain('idx');
      // "index" is no longer scoped (replaced by "idx")
    });

    it('both as and indexAs together', () => {
      const tree = root(
        el('For', {
          attrs: { each: 'people', as: "'person'", indexAs: "'pos'" },
          children: [text('person.name'), text('pos'), text('count')],
        })
      );
      const vars = extractUsedIdentifiers(tree, aliasScopes);
      expect(vars).toContain('people');
      expect(vars).not.toContain('person');
      expect(vars).not.toContain('pos');
      expect(vars).not.toContain('count');
    });

    it('non-string-literal attribute values are ignored (fallback to defaults)', () => {
      const tree = root(
        el('For', {
          attrs: { each: 'items', as: 'someVar' },
          children: [text('item.name'), text('index')],
        })
      );
      const vars = extractUsedIdentifiers(tree, aliasScopes);
      // "someVar" is not a string literal → alias ignored → defaults used
      expect(vars).not.toContain('item');
      expect(vars).not.toContain('index');
      // someVar is extracted as a prop expression in parent scope
      expect(vars).toContain('someVar');
    });

    it('alias vars restore correctly after leaving subtree', () => {
      const tree = root(
        el('For', {
          attrs: { each: 'items', as: "'fruit'" },
          children: [text('fruit.name')],
        }),
        // After <For>, alias should no longer be scoped
        text('fruit'),
        text('item')
      );
      const vars = extractUsedIdentifiers(tree, aliasScopes);
      expect(vars).toContain('fruit');
      expect(vars).toContain('item');
    });

    it('alias interacts correctly with nested @for', () => {
      const tree = root(
        el('For', {
          attrs: { each: 'groups', as: "'group'" },
          children: [
            text('group.title'),
            el('div', {
              isComponent: false,
              directives: {
                for: { itemVar: 'item', collectionExpr: 'group.items' },
              },
              children: [text('item.name'), text('group.label')],
            }),
            // After inner @for, "item" should no longer be scoped
            // but "group" should still be scoped by <For>
            text('item'),
          ],
        })
      );
      const vars = extractUsedIdentifiers(tree, aliasScopes);
      expect(vars).toContain('groups');
      // "group" is scoped by alias inside <For> children
      expect(vars).not.toContain('group');
      // "item" appears after inner @for (sibling) → extracted
      expect(vars).toContain('item');
    });

    it('config without aliases ignores as attribute', () => {
      const noAliasScopes: ComponentScopesMap = {
        For: { vars: ['item', 'index', 'count'] },
      };
      const tree = root(
        el('For', {
          attrs: { each: 'items', as: "'fruit'" },
          children: [text('item.name'), text('index')],
        })
      );
      const vars = extractUsedIdentifiers(tree, noAliasScopes);
      // No aliases configured, so defaults are used regardless of as attr
      expect(vars).not.toContain('item');
      expect(vars).not.toContain('index');
    });
  });

  describe('edge cases', () => {
    it('empty tree returns no vars', () => {
      const tree = root();
      const vars = extractUsedIdentifiers(tree);
      expect(vars.size).toBe(0);
    });

    it('component with no children and componentScopes does not leak', () => {
      const scopes: ComponentScopesMap = { For: { vars: ['item'] } };
      const tree = root(el('For', { attrs: { each: 'items' } }), text('item'));
      const vars = extractUsedIdentifiers(tree, scopes);
      expect(vars).toContain('items');
      expect(vars).toContain('item');
    });

    it('deeply nested scopes all restore correctly', () => {
      const tree = root(
        el('div', {
          isComponent: false,
          directives: {
            for: { itemVar: 'a', collectionExpr: 'listA' },
          },
          children: [
            el('div', {
              isComponent: false,
              directives: {
                for: { itemVar: 'b', collectionExpr: 'a.children' },
              },
              children: [
                el('div', {
                  isComponent: false,
                  directives: {
                    for: { itemVar: 'c', collectionExpr: 'b.items' },
                  },
                  children: [text('c.val')],
                }),
                // After innermost, "c" is no longer scoped
                text('c'),
              ],
            }),
            // After middle, "b" is no longer scoped
            text('b'),
          ],
        }),
        // After outermost, "a" is no longer scoped
        text('a')
      );
      const vars = extractUsedIdentifiers(tree);
      expect(vars).toContain('listA');
      expect(vars).toContain('a');
      expect(vars).toContain('b');
      expect(vars).toContain('c');
    });

    it('bound attributes on scoped component are in parent scope', () => {
      const scopes: ComponentScopesMap = { For: { vars: ['item'] } };
      const tree = root(
        el('For', {
          directives: {
            bound: { disabled: 'item' },
          },
          children: [text('item.name')],
        })
      );
      const vars = extractUsedIdentifiers(tree, scopes);
      // "item" in :disabled is parent scope → extracted
      expect(vars).toContain('item');
    });

    it('event handlers on scoped component are in parent scope', () => {
      const scopes: ComponentScopesMap = { For: { vars: ['item'] } };
      const tree = root(
        el('For', {
          attrs: { each: 'items' },
          directives: {
            events: { click: 'handleClick(item)' },
          },
          children: [text('item.name')],
        })
      );
      const vars = extractUsedIdentifiers(tree, scopes);
      // "item" in @click and "handleClick" are parent scope → extracted
      expect(vars).toContain('item');
      expect(vars).toContain('handleClick');
    });

    it('empty string literal alias preserves defaults', () => {
      const aliasScopes: ComponentScopesMap = {
        For: {
          vars: ['item', 'index', 'count'],
          aliases: { as: 'item', indexAs: 'index' },
        },
      };
      const tree = root(
        el('For', {
          attrs: { each: 'items', as: "''" },
          children: [text('item.name'), text('index')],
        })
      );
      const vars = extractUsedIdentifiers(tree, aliasScopes);
      // Empty string is not a valid identifier → alias ignored → defaults used
      expect(vars).not.toContain('item');
      expect(vars).not.toContain('index');
      expect(vars).toContain('items');
    });

    it("invalid identifier alias (e.g. '123') preserves defaults", () => {
      const aliasScopes: ComponentScopesMap = {
        For: {
          vars: ['item', 'index', 'count'],
          aliases: { as: 'item', indexAs: 'index' },
        },
      };
      const tree = root(
        el('For', {
          attrs: { each: 'items', as: "'123'" },
          children: [text('item.name'), text('index')],
        })
      );
      const vars = extractUsedIdentifiers(tree, aliasScopes);
      // '123' is not a valid JS identifier → alias ignored → defaults used
      expect(vars).not.toContain('item');
      expect(vars).not.toContain('index');
      expect(vars).toContain('items');
    });
  });
});
