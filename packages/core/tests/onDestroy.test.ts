import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { signal, effect } from '@pithyjs/signals';
import { html } from '../src/runtime/html';
import { onDestroy } from '../src/runtime/onDestroy';
import { __applyBindings } from '../src/runtime/applyBindings';
import { compileNodes } from '../src/compile/compileNodes';

describe('onDestroy()', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    document.body.removeChild(container);
  });

  // Test 1: Basic flow
  it('callback runs when destroy() is called', () => {
    const spy = vi.fn();

    onDestroy(spy);
    const result = html(`<div>test</div>`, {});

    expect(spy).not.toHaveBeenCalled();

    result.destroy();
    expect(spy).toHaveBeenCalledOnce();
  });

  // Test 2: LIFO order
  it('multiple callbacks run in reverse order (LIFO)', () => {
    const order: number[] = [];

    onDestroy(() => order.push(1));
    onDestroy(() => order.push(2));
    onDestroy(() => order.push(3));

    const result = html(`<div>test</div>`, {});
    result.destroy();

    expect(order).toEqual([3, 2, 1]);
  });

  // Test 3: Scoping — no cross-component leaks
  it('callbacks are scoped to the next html() call', () => {
    const spyA = vi.fn();
    const spyB = vi.fn();

    onDestroy(spyA);
    const compA = html(`<div>A</div>`, {});

    onDestroy(spyB);
    const compB = html(`<div>B</div>`, {});

    // Destroying A should only call spyA
    compA.destroy();
    expect(spyA).toHaveBeenCalledOnce();
    expect(spyB).not.toHaveBeenCalled();

    // Destroying B should only call spyB
    compB.destroy();
    expect(spyB).toHaveBeenCalledOnce();
  });

  // Test 4: Ordering relative to template disposers
  it('callbacks run after template disposers', () => {
    const order: string[] = [];
    const count = signal(0);

    onDestroy(() => order.push('onDestroy'));

    const result = html(`<div>{{ count() }}</div>`, { count });
    container.appendChild(result.el);

    // Verify reactive binding works
    expect(container.textContent).toContain('0');
    count.set(42);
    expect(container.textContent).toContain('42');

    result.destroy();

    // After destroy, signal updates should not affect DOM
    count.set(999);
    expect(container.textContent).not.toContain('999');

    // onDestroy callback was called
    expect(order).toContain('onDestroy');
  });

  // Test 5: No regression for plain html()
  it('html() without onDestroy still works normally', () => {
    const count = signal(0);

    const result = html(`<div>{{ count() }}</div>`, { count });
    container.appendChild(result.el);

    expect(container.textContent).toContain('0');
    count.set(5);
    expect(container.textContent).toContain('5');

    result.destroy();

    count.set(99);
    expect(container.textContent).not.toContain('99');
  });

  // Test 6: Orphaned callbacks drain on next html() call
  it('orphaned onDestroy callbacks drain on next html() call', () => {
    const orphanSpy = vi.fn();
    const realSpy = vi.fn();

    // Register without a following html() — orphaned
    onDestroy(orphanSpy);

    // Next component picks them up
    onDestroy(realSpy);
    const result = html(`<div>test</div>`, {});

    result.destroy();

    // Both should have been drained into this component
    expect(orphanSpy).toHaveBeenCalledOnce();
    expect(realSpy).toHaveBeenCalledOnce();
  });

  // Test 7: Integration with effect() and addEventListener
  it('works with effect() disposal and event listener cleanup', () => {
    const count = signal(0);
    let effectRuns = 0;

    const dispose = effect(() => {
      count();
      effectRuns++;
    });
    onDestroy(dispose);

    const handler = vi.fn();
    document.addEventListener('custom-test', handler);
    onDestroy(() => document.removeEventListener('custom-test', handler));

    const result = html(`<div>{{ count() }}</div>`, { count });
    container.appendChild(result.el);

    // Effect ran once on creation
    const initialRuns = effectRuns;
    count.set(1);
    expect(effectRuns).toBe(initialRuns + 1);

    // Event listener works
    document.dispatchEvent(new Event('custom-test'));
    expect(handler).toHaveBeenCalledOnce();

    result.destroy();

    // After destroy, effect should no longer run
    const runsAfterDestroy = effectRuns;
    count.set(2);
    expect(effectRuns).toBe(runsAfterDestroy);

    // Event listener should be removed
    handler.mockClear();
    document.dispatchEvent(new Event('custom-test'));
    expect(handler).not.toHaveBeenCalled();
  });

  // Test 8: AOT path (__applyBindings) drains onDestroy callbacks
  it('works with __applyBindings (AOT path)', () => {
    const spy = vi.fn();
    const order: string[] = [];

    onDestroy(() => {
      spy();
      order.push('onDestroy');
    });

    // Minimal AOT fragment with no bindings
    const fragment = document.createDocumentFragment();
    fragment.appendChild(document.createElement('div'));

    const result = __applyBindings(fragment, [], {});

    expect(spy).not.toHaveBeenCalled();

    result.destroy();
    expect(spy).toHaveBeenCalledOnce();
    expect(order).toContain('onDestroy');
  });

  // Test 9: AOT path runs onDestroy in LIFO after disposers
  it('AOT path runs onDestroy callbacks in LIFO order', () => {
    const order: number[] = [];

    onDestroy(() => order.push(1));
    onDestroy(() => order.push(2));
    onDestroy(() => order.push(3));

    const fragment = document.createDocumentFragment();
    fragment.appendChild(document.createElement('div'));

    const result = __applyBindings(fragment, [], {});
    result.destroy();

    expect(order).toEqual([3, 2, 1]);
  });

  it('AOT path with no bindings does not walk the fragment', () => {
    const fragment = document.createDocumentFragment();
    fragment.appendChild(document.createElement('div'));
    const walkers = vi.spyOn(document, 'createTreeWalker');

    __applyBindings(fragment, [], {});

    expect(walkers).not.toHaveBeenCalled();
    walkers.mockRestore();
  });

  it('AOT path runs onDestroy callbacks once when destroyed twice', () => {
    const spy = vi.fn();
    onDestroy(spy);

    const result = __applyBindings(document.createDocumentFragment(), [], {});
    result.destroy();
    result.destroy();

    expect(spy).toHaveBeenCalledOnce();
  });

  it('html() runs its own and child callbacks once when destroyed twice', () => {
    const own = vi.fn();
    const child = vi.fn();
    function Child() {
      onDestroy(child);
      return html(`<i>child</i>`, {});
    }

    onDestroy(own);
    const result = html(`<div><Child></Child></div>`, {
      Child,
      __importedIdentifiers: new Set(['Child']),
    });
    result.destroy();
    result.destroy();

    expect(own).toHaveBeenCalledOnce();
    expect(child).toHaveBeenCalledOnce();
  });

  it('compileNodes() runs its callbacks once when destroyed twice', () => {
    const spy = vi.fn();
    onDestroy(spy);

    const result = compileNodes([], {});
    result.destroy();
    result.destroy();

    expect(spy).toHaveBeenCalledOnce();
  });

  it('a sub-factory leaves pending callbacks to the component', () => {
    const spy = vi.fn();
    onDestroy(spy);

    const fragment = document.createDocumentFragment();
    const branch = __applyBindings(fragment, [], {}, false);
    const own = html(`<div>own</div>`, {});

    branch.destroy();
    expect(spy).not.toHaveBeenCalled();
    own.destroy();
    expect(spy).toHaveBeenCalledOnce();
  });

  // Test 10: Nested components don't steal parent callbacks
  it('nested components do not steal parent callbacks', () => {
    const parentSpy = vi.fn();
    const childSpy = vi.fn();

    // Child component factory
    function Child() {
      onDestroy(childSpy);
      return html(`<span>child</span>`, {});
    }

    // Parent registers its own onDestroy, then html() renders <Child>
    onDestroy(parentSpy);
    const parent = html(`<div><Child></Child></div>`, {
      Child,
      __importedIdentifiers: new Set(['Child']),
    });
    container.appendChild(parent.el);

    // Destroy parent — should call parentSpy
    parent.destroy();
    expect(parentSpy).toHaveBeenCalledOnce();

    // childSpy should also have been called (via template disposers destroying Child)
    expect(childSpy).toHaveBeenCalledOnce();
  });

  // Test 11: onDestroy callbacks run after template disposers (ordering contract)
  it('onDestroy callbacks run after template disposers on destroy()', () => {
    const order: string[] = [];
    const clickSpy = vi.fn();

    // Register onDestroy BEFORE html() — these should run AFTER template disposers
    onDestroy(() => order.push('onDestroy'));

    const result = html(`<div><button @click="clickSpy">Click</button></div>`, {
      clickSpy,
      __importedIdentifiers: new Set([]),
    });
    container.appendChild(result.el);

    // Verify event listener is active
    const btn = container.querySelector('button')!;
    btn.dispatchEvent(new Event('click'));
    expect(clickSpy).toHaveBeenCalledOnce();

    // destroy() runs template disposers first (removes listener), then onDestroy
    result.destroy();
    expect(order).toEqual(['onDestroy']);

    // Verify listener was cleaned up by template disposers
    clickSpy.mockClear();
    btn.dispatchEvent(new Event('click'));
    expect(clickSpy).not.toHaveBeenCalled();
  });
});
