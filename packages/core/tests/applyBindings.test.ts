import { describe, it, expect, vi, afterEach } from 'vitest';
import { __applyBindings } from '../src/runtime/applyBindings';
import { signal } from '@pithyjs/signals';
import { frag, el, comment, wrapInParent } from './applyBindings-helpers';

// ═══════════════════════════════════════════════════════════════════════════════
// Basic contract
// ═══════════════════════════════════════════════════════════════════════════════

describe('__applyBindings', () => {
  // @codex:example pithy.runtime.apply-bindings
  it('returns the fragment with a destroy function', () => {
    const fragment = frag(el('div'));
    const result = __applyBindings(fragment, [], {});
    expect(result.el).toBe(fragment);
    expect(typeof result.destroy).toBe('function');
    result.destroy(); // should not throw
  });

  it('returns same fragment when bindings array is empty', () => {
    const div = el('div', 'r1');
    div.textContent = 'hello';
    const fragment = frag(div);

    const result = __applyBindings(fragment, [], {});
    expect(result.el).toBe(fragment);
    expect(result.el.querySelector("[data-pid='r1']")!.textContent).toBe(
      'hello'
    );
  });

  it('skips descriptors for missing pids gracefully', () => {
    const fragment = frag(el('div', 'r1'));
    // pid "r99" doesn't exist — should not throw
    const result = __applyBindings(
      fragment,
      [{ t: 'class', pid: 'r99', name: 'x', expr: 'true' }],
      {}
    );
    expect(result.el).toBe(fragment);
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// Context merging
// ═══════════════════════════════════════════════════════════════════════════════

describe('__applyBindings — context merging', () => {
  afterEach(() => {
    delete (globalThis as any).__pithyComponentContext;
    delete (globalThis as any).__getComponentContext;
  });

  it('merges parent component context (functions + __ keys)', () => {
    const parentHandler = vi.fn();
    (globalThis as any).__pithyComponentContext = {
      parentHandler,
      __slotMap: new Map(),
      nonFunctionValue: 42, // should NOT be inherited
    };

    const btn = el('button', 'r1');
    const fragment = frag(btn);

    __applyBindings(
      fragment,
      [{ t: 'event', pid: 'r1', event: 'click', expr: 'parentHandler' }],
      {} // parentHandler comes from __pithyComponentContext, not explicit context
    );

    btn.click();
    // parentHandler should be accessible via merged context
    expect(parentHandler).toHaveBeenCalledTimes(1);
  });

  it('explicit context wins over parent context', () => {
    const parentFn = vi.fn();
    const explicitFn = vi.fn();
    (globalThis as any).__pithyComponentContext = { handler: parentFn };

    const btn = el('button', 'r1');
    const fragment = frag(btn);

    __applyBindings(
      fragment,
      [{ t: 'event', pid: 'r1', event: 'click', expr: 'handler' }],
      { handler: explicitFn }
    );

    btn.click();
    expect(explicitFn).toHaveBeenCalledTimes(1);
    expect(parentFn).not.toHaveBeenCalled();
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// Destroy / cleanup
// ═══════════════════════════════════════════════════════════════════════════════

describe('__applyBindings — cleanup', () => {
  it('destroy() handles errors in individual disposers gracefully', () => {
    const div = el('div', 'r1');
    const fragment = frag(div);

    const isActive = signal(true);
    const color = signal('red');

    const result = __applyBindings(
      fragment,
      [
        { t: 'class', pid: 'r1', name: 'active', expr: 'isActive()' },
        { t: 'style', pid: 'r1', prop: 'color', expr: 'color()' },
      ],
      { isActive, color }
    );

    // Should not throw even if a disposer internally errors
    expect(() => result.destroy()).not.toThrow();
  });

  it('destroy() is idempotent — safe to call multiple times', () => {
    const count = signal(0);
    const div = el('div', 'r1');
    const fragment = frag(div);

    const result = __applyBindings(
      fragment,
      [{ t: 'class', pid: 'r1', name: 'active', expr: 'count() > 0' }],
      { count }
    );

    // Call destroy multiple times — should not throw
    expect(() => {
      result.destroy();
      result.destroy();
      result.destroy();
    }).not.toThrow();
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// Edge cases
// ═══════════════════════════════════════════════════════════════════════════════

describe('__applyBindings — edge cases', () => {
  it('@for handles null collection gracefully', () => {
    const items = signal(null as any);
    const { wrapper, fragment } = wrapInParent(comment('for:r1'));

    const factory = (_ctx: any) => {
      const f = document.createDocumentFragment();
      f.appendChild(document.createElement('span'));
      return { el: f, destroy: () => {} };
    };

    // Should not throw on null collection
    __applyBindings(
      fragment,
      [{ t: 'for', pid: 'r1', item: 'item', expr: 'items()', factory }],
      { items }
    );

    expect(wrapper.querySelectorAll('span').length).toBe(0);
  });

  it("@if factory error doesn't crash the binder", () => {
    const show = signal(true);
    const { fragment } = wrapInParent(comment('if:r1'));

    const throwingFactory = () => {
      throw new Error('factory boom');
    };

    // Should not throw — factory error is caught
    expect(() => {
      __applyBindings(
        fragment,
        [
          {
            t: 'if',
            pid: 'r1',
            branches: [{ expr: 'show()', factory: throwingFactory }],
          },
        ],
        { show }
      );
    }).not.toThrow();
  });

  it('component that throws is caught gracefully', () => {
    const ThrowComp = () => {
      throw new Error('component crash');
    };
    const compEl = el('throwcomp', 'r1');
    const fragment = frag(compEl);

    // Should not throw — component error is caught
    expect(() => {
      __applyBindings(
        fragment,
        [{ t: 'comp', pid: 'r1', tag: 'ThrowComp', props: {} }],
        { ThrowComp }
      );
    }).not.toThrow();
  });

  it('unknown descriptor type is silently ignored', () => {
    const fragment = frag(el('div', 'r1'));

    // Unknown type "unknown" — should not throw
    expect(() => {
      __applyBindings(fragment, [{ t: 'unknown', pid: 'r1' } as any], {});
    }).not.toThrow();
  });

  it('@bind on read-only signal warns in DEV', () => {
    const readOnly = signal(42);
    // Remove .set to simulate read-only
    delete (readOnly as any).set;
    const input = el('input', 'r1') as HTMLInputElement;
    input.type = 'text';
    const fragment = frag(input);

    // Should not throw — just warn
    expect(() => {
      __applyBindings(fragment, [{ t: 'bind', pid: 'r1', expr: 'readOnly' }], {
        readOnly,
      });
    }).not.toThrow();

    // Input should not have been bound (value unchanged)
    expect(input.value).toBe('');
  });
});
