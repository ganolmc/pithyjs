import { describe, it, expect, afterEach, vi } from 'vitest';
import { signal } from '@pithyjs/signals';
import {
  applyClassGroup,
  bindClassDirectives,
} from '../src/compile/binds/bindClassDirectives';
import { nodeExpando } from '../src/compile/nodeExpando';
import type { PithyNode } from '@pithyjs/compiler';

function declare(root: Element, classMap: string[] = []) {
  for (const el of root.querySelectorAll('*')) {
    const names = classMap.length
      ? classMap
      : Array.from(el.attributes)
          .filter(a => a.name.startsWith('data-class-toggle-'))
          .map(a => a.name.slice('data-class-toggle-'.length));
    nodeExpando(el).__pithyNode = {
      attrs: Object.fromEntries(
        Array.from(el.attributes).map(a => [a.name, a.value])
      ),
      directives: { classMap: Object.fromEntries(names.map(n => [n, ''])) },
    } as unknown as PithyNode;
  }
}

/**
 * Helper: build a container with the given inner HTML and run bindClassDirectives.
 */
function bind(html: string, ctx: Record<string, any>, classMap?: string[]) {
  const root = document.createElement('div');
  root.innerHTML = html;
  declare(root, classMap);
  const disposers: (() => void)[] = [];
  bindClassDirectives(root, ctx, disposers);
  return { root, disposers };
}

describe('bindClassDirectives', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  // ================================================================
  // [class.name] toggle
  // ================================================================
  describe('[class.name] toggle', () => {
    // @codex:example pithy.runtime.classes
    it('adds class when expression is truthy', () => {
      const isActive = signal(true);
      const { root, disposers } = bind(
        `<span data-class-toggle-active="isActive()"></span>`,
        { isActive }
      );
      expect(root.querySelector('span')!.classList.contains('active')).toBe(
        true
      );
      disposers.forEach(d => d());
    });

    it('removes class when expression is falsy', () => {
      const isActive = signal(false);
      const { root, disposers } = bind(
        `<span data-class-toggle-active="isActive()"></span>`,
        { isActive }
      );
      expect(root.querySelector('span')!.classList.contains('active')).toBe(
        false
      );
      disposers.forEach(d => d());
    });

    // @codex:example pithy.runtime.classes
    it('reacts to signal changes', () => {
      const isActive = signal(false);
      const { root, disposers } = bind(
        `<span data-class-toggle-active="isActive()"></span>`,
        { isActive }
      );
      const el = root.querySelector('span')!;

      expect(el.classList.contains('active')).toBe(false);
      isActive.set(true);
      expect(el.classList.contains('active')).toBe(true);
      isActive.set(false);
      expect(el.classList.contains('active')).toBe(false);

      disposers.forEach(d => d());
    });
  });

  describe('[class.name] declared names', () => {
    it('applies a camelCase class name in its declared case', () => {
      const { root, disposers } = bind(
        `<span data-class-toggle-isactive="true"></span>`,
        {},
        ['isActive']
      );
      expect(root.querySelector('span')!.className).toBe('isActive');
      disposers.forEach(d => d());
    });

    it('applies a camelCase class name on an SVG element, which keeps the attribute case', () => {
      const root = document.createElement('div');
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('data-class-toggle-isActive', 'true');
      root.append(svg);
      declare(root, ['isActive']);
      const disposers: (() => void)[] = [];
      bindClassDirectives(root, {}, disposers);
      expect(svg.getAttribute('class')).toBe('isActive');
      disposers.forEach(d => d());
    });

    it('leaves an author-written data-class-toggle-* attribute alone', () => {
      const { root, disposers } = bind(
        `<span data-class-toggle-x="dark"></span>`,
        {},
        ['other']
      );
      const el = root.querySelector('span')!;
      expect(el.getAttribute('data-class-toggle-x')).toBe('dark');
      expect(el.className).toBe('');
      expect(disposers).toHaveLength(0);
    });
  });

  const run = (
    html: string,
    value: ReturnType<typeof signal<unknown>>,
    next: unknown
  ) => {
    const { root, disposers } = bind(html, { value });
    const el = root.querySelector('p')!;
    const before = el.className;
    value.set(next);
    const after = el.className;
    disposers.forEach(d => d());
    return [before, after];
  };

  // ================================================================
  // [classes] string/array/object
  // ================================================================
  describe('[classes] string/array/object', () => {
    // @codex:example pithy.runtime.classes
    it('applies class map from object expression', () => {
      const isActive = signal(true);
      const hasError = signal(false);
      const { root, disposers } = bind(
        `<div data-classes="{ active: isActive(), error: hasError() }"></div>`,
        { isActive, hasError }
      );
      const el = root.querySelector('div')!;

      expect(el.classList.contains('active')).toBe(true);
      expect(el.classList.contains('error')).toBe(false);

      disposers.forEach(d => d());
    });

    it('reads a string result as space-separated classes', () => {
      const value = signal<unknown>('a b');
      expect(run(`<p data-classes="value()"></p>`, value, 'b c')).toEqual([
        'a b',
        'b c',
      ]);
    });

    it('switches from an array or an object to a string', () => {
      expect(
        run(`<p data-classes="value()"></p>`, signal<unknown>(['a']), 'b c')
      ).toEqual(['a', 'b c']);
      expect(
        run(`<p data-classes="value()"></p>`, signal<unknown>({ a: true }), 'b')
      ).toEqual(['a', 'b']);
    });

    it('warns in dev when the result is not a string, an array or an object', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const el = document.createElement('p');
      const owned = new Set<string>();
      applyClassGroup(el, 'a', owned);
      applyClassGroup(el, () => 'a', owned);
      expect(el.className).toBe('');
      expect(warn).toHaveBeenCalledTimes(1);
      applyClassGroup(el, null, owned);
      applyClassGroup(el, false, owned);
      applyClassGroup(el, 0, owned);
      expect(warn).toHaveBeenCalledTimes(1);
      warn.mockRestore();
    });

    it('keeps a static class a string result drops', () => {
      const value = signal<unknown>('base a');
      expect(
        run(`<p class="base" data-classes="value()"></p>`, value, 'b')
      ).toEqual(['base a', 'base b']);
    });
  });

  describe('[classes] removes what it no longer names', () => {
    it('drops the old key of a computed object key', () => {
      const name = signal<unknown>('a');
      expect(
        run(`<p data-classes="{ [value()]: true }"></p>`, name, 'b')
      ).toEqual(['a', 'b']);
    });

    it('drops an array entry that leaves the array', () => {
      const list = signal<unknown>(['a', 'b']);
      expect(run(`<p data-classes="value()"></p>`, list, ['b', 'c'])).toEqual([
        'a b',
        'b c',
      ]);
    });

    it('drops everything when the result becomes empty or nullish', () => {
      const list = signal<unknown>(['a']);
      expect(run(`<p data-classes="value()"></p>`, list, null)).toEqual([
        'a',
        '',
      ]);
    });

    it('keeps a static class the result also named', () => {
      const list = signal<unknown>(['base', 'a']);
      expect(
        run(`<p class="base" data-classes="value()"></p>`, list, ['b'])
      ).toEqual(['base a', 'base b']);
    });

    it('keeps a class another binding owns', () => {
      const list = signal<unknown>(['on']);
      const { root, disposers } = bind(
        `<p data-class-toggle-on="true" data-classes="value()"></p>`,
        { value: list }
      );
      list.set([]);
      expect(root.querySelector('p')!.className).toBe('on');
      disposers.forEach(d => d());
    });

    it('keeps removing a class it owned across runs that name it', () => {
      const list = signal<unknown>(['a', 'b']);
      const { root, disposers } = bind(`<p data-classes="value()"></p>`, {
        value: list,
      });
      list.set(['b', 'c']);
      list.set([]);
      expect(root.querySelector('p')!.className).toBe('');
      disposers.forEach(d => d());
    });

    it('removes a class whose object key turns falsy', () => {
      const on = signal<unknown>(true);
      expect(run(`<p data-classes="{ a: value() }"></p>`, on, false)).toEqual([
        'a',
        '',
      ]);
    });

    it('lets two groups on one element own their classes separately', () => {
      const el = document.createElement('p');
      const inner = new Set<string>();
      const outer = new Set<string>();
      applyClassGroup(el, ['inner'], inner);
      applyClassGroup(el, { outer: true }, outer);
      applyClassGroup(el, { outer: false }, outer);
      applyClassGroup(el, [], outer);
      expect(el.className).toBe('inner');
    });

    it('switches off a static class whose object key turns falsy', () => {
      const open = signal<unknown>(false);
      expect(
        run(
          `<p class="collapsed" data-classes="{ collapsed: !value() }"></p>`,
          open,
          true
        )
      ).toEqual(['collapsed', '']);
    });

    it('splits a space-separated array entry', () => {
      const list = signal<unknown>(['a b']);
      expect(run(`<p data-classes="value()"></p>`, list, ['b'])).toEqual([
        'a b',
        'b',
      ]);
    });

    // jsdom's classList.add accepts 'a b'; a browser throws InvalidCharacterError.
    it('never hands classList a token containing whitespace', () => {
      const el = document.createElement('p');
      const added: string[] = [];
      const add = el.classList.add.bind(el.classList);
      el.classList.add = (...tokens: string[]) => {
        added.push(...tokens);
        add(...tokens);
      };
      applyClassGroup(el, ['a b', ' c\td '], new Set());
      applyClassGroup(el, { 'e f': true }, new Set());
      expect(added).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
    });

    it('drops a class it added even when a later [class.x] toggle asserts it', () => {
      const on = signal(false);
      const list = signal<unknown>(['hot']);
      const { root, disposers } = bind(
        `<p data-class-toggle-hot="on()" data-classes="list()"></p>`,
        { on, list }
      );
      const el = root.querySelector('p')!;
      on.set(true);
      list.set([]);
      expect(el.className).toBe('');
      disposers.forEach(d => d());
    });

    it('splits on ASCII whitespace only, as DOMTokenList does', () => {
      const el = document.createElement('p');
      applyClassGroup(el, ['a\u00a0b'], new Set());
      expect(el.classList.length).toBe(1);
    });
  });

  // ================================================================
  // Idempotency — no duplicate effects on re-bind
  // ================================================================
  describe('idempotency', () => {
    it('does not attach duplicate effects when run twice on the same DOM', () => {
      const isActive = signal(true);
      const ctx = { isActive };
      const root = document.createElement('div');
      root.innerHTML = `<span data-class-toggle-active="isActive()"></span>`;
      declare(root);

      const disposers1: (() => void)[] = [];
      bindClassDirectives(root, ctx, disposers1);

      // Run binder a second time on the same subtree (simulates parent re-bind
      // after a component subtree is inserted into the outer DOM)
      const disposers2: (() => void)[] = [];
      bindClassDirectives(root, ctx, disposers2);

      // First call should have created 1 disposer; second call should create 0
      // because the directive attribute was removed after the first bind
      expect(disposers1.length).toBe(1);
      expect(disposers2.length).toBe(0);

      disposers1.forEach(d => d());
    });

    it('does not attach duplicate effects for [classes] when run twice', () => {
      const isActive = signal(true);
      const ctx = { isActive };
      const root = document.createElement('div');
      root.innerHTML = `<div data-classes="{ active: isActive() }"></div>`;
      declare(root);

      const disposers1: (() => void)[] = [];
      bindClassDirectives(root, ctx, disposers1);

      const disposers2: (() => void)[] = [];
      bindClassDirectives(root, ctx, disposers2);

      expect(disposers1.length).toBe(1);
      expect(disposers2.length).toBe(0);

      disposers1.forEach(d => d());
    });

    it('removes data-class-toggle-* attribute after binding', () => {
      const isActive = signal(true);
      const { root, disposers } = bind(
        `<span data-class-toggle-active="isActive()"></span>`,
        { isActive }
      );
      const el = root.querySelector('span')!;

      // Directive attribute should be gone
      expect(el.hasAttribute('data-class-toggle-active')).toBe(false);
      // But the class itself should be applied
      expect(el.classList.contains('active')).toBe(true);

      disposers.forEach(d => d());
    });

    it('removes data-classes attribute after binding', () => {
      const isActive = signal(true);
      const { root, disposers } = bind(
        `<div data-classes="{ active: isActive() }"></div>`,
        { isActive }
      );
      const el = root.querySelector('div')!;

      expect(el.hasAttribute('data-classes')).toBe(false);
      expect(el.classList.contains('active')).toBe(true);

      disposers.forEach(d => d());
    });
  });
});
