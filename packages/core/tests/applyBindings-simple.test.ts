import { describe, it, expect, vi } from 'vitest';
import { __applyBindings } from '../src/runtime/applyBindings';
import { signal } from '@pithyjs/signals';
import { styleWriter } from '../src/compile/binds/bindBoundAttributes';
import { frag, el, text } from './applyBindings-helpers';

// ═══════════════════════════════════════════════════════════════════════════════
// Event bindings
// ═══════════════════════════════════════════════════════════════════════════════

describe('__applyBindings — events', () => {
  it('binds a click event handler', () => {
    const handler = vi.fn();
    const btn = el('button', 'r1');
    const fragment = frag(btn);

    __applyBindings(
      fragment,
      [{ t: 'event', pid: 'r1', event: 'click', expr: 'onClick' }],
      { onClick: handler }
    );

    btn.click();
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('applies .prevent modifier', () => {
    const handler = vi.fn();
    const btn = el('button', 'r1');
    const fragment = frag(btn);

    __applyBindings(
      fragment,
      [
        {
          t: 'event',
          pid: 'r1',
          event: 'click',
          expr: 'onClick',
          mods: ['prevent'],
        },
      ],
      { onClick: handler }
    );

    const event = new Event('click', { cancelable: true });
    btn.dispatchEvent(event);
    expect(handler).toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(true);
  });

  it('applies .stop modifier', () => {
    const handler = vi.fn();
    const btn = el('button', 'r1');
    const fragment = frag(btn);

    __applyBindings(
      fragment,
      [
        {
          t: 'event',
          pid: 'r1',
          event: 'click',
          expr: 'onClick',
          mods: ['stop'],
        },
      ],
      { onClick: handler }
    );

    const event = new Event('click', { bubbles: true });
    const stopSpy = vi.spyOn(event, 'stopPropagation');
    btn.dispatchEvent(event);
    expect(stopSpy).toHaveBeenCalled();
  });

  it('handles expression-based event handler with $event', () => {
    const received: Event[] = [];
    const btn = el('button', 'r1');
    const fragment = frag(btn);

    __applyBindings(
      fragment,
      [{ t: 'event', pid: 'r1', event: 'click', expr: 'capture($event)' }],
      { capture: (e: Event) => received.push(e) }
    );

    btn.click();
    expect(received.length).toBe(1);
    expect(received[0]).toBeInstanceOf(Event);
  });

  it('idempotency: skips duplicate event binding on same element', () => {
    const handler = vi.fn();
    const btn = el('button', 'r1');
    const fragment = frag(btn);

    const desc = {
      t: 'event',
      pid: 'r1',
      event: 'click',
      expr: 'onClick',
    } as const;
    // Bind twice with the same descriptor
    __applyBindings(fragment, [desc, desc], { onClick: handler });

    btn.click();
    // Should fire only once due to idempotency guard
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('cleans up event listeners on destroy', () => {
    const handler = vi.fn();
    const btn = el('button', 'r1');
    const fragment = frag(btn);

    const result = __applyBindings(
      fragment,
      [{ t: 'event', pid: 'r1', event: 'click', expr: 'onClick' }],
      { onClick: handler }
    );

    btn.click();
    expect(handler).toHaveBeenCalledTimes(1);

    result.destroy();
    btn.click();
    expect(handler).toHaveBeenCalledTimes(1); // still 1 — listener removed
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// Text interpolation
// ═══════════════════════════════════════════════════════════════════════════════

describe('__applyBindings — interpolations', () => {
  it('binds a simple text interpolation', () => {
    const count = signal(0);
    const div = el('div', 'r1');
    div.appendChild(text('Count: {{ count() }}'));
    const fragment = frag(div);

    __applyBindings(
      fragment,
      [{ t: 'interp', pid: 'r1', parts: [{ s: 'Count: ' }, { e: 'count()' }] }],
      { count }
    );

    expect(div.textContent).toContain('Count: ');
    expect(div.textContent).toContain('0');
  });

  it('reactively updates text when signal changes', async () => {
    const count = signal(0);
    const div = el('div', 'r1');
    div.appendChild(text('{{ count() }}'));
    const fragment = frag(div);

    __applyBindings(
      fragment,
      [{ t: 'interp', pid: 'r1', parts: [{ e: 'count()' }] }],
      { count }
    );

    expect(div.textContent).toContain('0');

    count.set(42);
    await Promise.resolve();
    expect(div.textContent).toContain('42');
  });

  it('handles mixed static and dynamic parts', () => {
    const name = signal('World');
    const div = el('div', 'r1');
    div.appendChild(text('Hello {{ name() }}!'));
    const fragment = frag(div);

    __applyBindings(
      fragment,
      [
        {
          t: 'interp',
          pid: 'r1',
          parts: [{ s: 'Hello ' }, { e: 'name()' }, { s: '!' }],
        },
      ],
      { name }
    );

    expect(div.textContent).toContain('Hello ');
    expect(div.textContent).toContain('World');
    expect(div.textContent).toContain('!');
  });

  it('cleans up interpolation effects on destroy', async () => {
    const val = signal('A');
    const div = el('div', 'r1');
    div.appendChild(text('{{ val() }}'));
    const fragment = frag(div);

    const result = __applyBindings(
      fragment,
      [{ t: 'interp', pid: 'r1', parts: [{ e: 'val()' }] }],
      { val }
    );

    expect(div.textContent).toContain('A');
    result.destroy();

    val.set('B');
    await Promise.resolve();
    // Should still show "A" — effect was disposed
    expect(div.textContent).not.toContain('B');
  });

  it("binds root-level text interpolation with pid=''", () => {
    const msg = signal('hello');
    // Root-level text node — no parent element with data-pid
    const fragment = frag(text('{{ msg() }}'));

    __applyBindings(
      fragment,
      [{ t: 'interp', pid: '', parts: [{ e: 'msg()' }] }],
      { msg }
    );

    expect(fragment.textContent).toContain('hello');
  });

  it('leaves text that belongs to an element with its own pid to that element', () => {
    const owned = el('em', 'r1');
    owned.appendChild(text('[{{ inner() }}]'));
    const fragment = frag(owned);

    __applyBindings(
      fragment,
      [
        { t: 'interp', pid: '', parts: [{ e: 'outer()' }] },
        {
          t: 'interp',
          pid: 'r1',
          parts: [{ s: '[' }, { e: 'inner()' }, { s: ']' }],
        },
      ],
      { outer: () => 'OUTER', inner: () => 'inner' }
    );

    expect(owned.textContent).toBe('[inner]');
  });

  it('binds root-level text that was moved under an element with no pid', () => {
    const wrapper = document.createElement('div');
    wrapper.appendChild(text('{{ msg() }}'));
    const fragment = frag(wrapper);

    __applyBindings(
      fragment,
      [{ t: 'interp', pid: '', parts: [{ e: 'msg()' }] }],
      { msg: () => 'hello' }
    );

    expect(wrapper.textContent).toBe('hello');
  });

  it("reactively updates root-level text interpolation with pid=''", async () => {
    const msg = signal('hello');
    const fragment = frag(text('{{ msg() }}'));

    __applyBindings(
      fragment,
      [{ t: 'interp', pid: '', parts: [{ e: 'msg()' }] }],
      { msg }
    );

    expect(fragment.textContent).toContain('hello');

    msg.set('world');
    await Promise.resolve();
    expect(fragment.textContent).toContain('world');
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// Class bindings
// ═══════════════════════════════════════════════════════════════════════════════

describe('__applyBindings — bound style', () => {
  const bound = (expr: string) => ({
    t: 'bound' as const,
    pid: 'r1',
    attr: 'style',
    expr,
  });
  const prop = (name: string, expr: string) => ({
    t: 'style' as const,
    pid: 'r1',
    prop: name,
    expr,
  });

  it('keeps [style.x] over the string, at mount and after', () => {
    const t = signal('1px');
    const div = el('div', 'r1');

    __applyBindings(frag(div), [bound("'top: ' + t()"), prop('top', "'9px'")], {
      t,
    });
    expect(div.style.getPropertyValue('top')).toBe('9px');
    t.set('2px');
    expect(div.style.getPropertyValue('top')).toBe('9px');
  });

  it('keeps [style.x] when the string holds the same value', () => {
    const t = signal('1px');
    const div = el('div', 'r1');

    __applyBindings(frag(div), [bound("'top: ' + t()"), prop('top', "'1px'")], {
      t,
    });
    t.set('2px');

    expect(div.style.getPropertyValue('top')).toBe('1px');
  });

  it('keeps a longhand over a shorthand in the string', () => {
    const m = signal('1px');
    const div = el('div', 'r1');

    __applyBindings(
      frag(div),
      [bound("'margin: ' + m()"), prop('margin-top', "'9px'")],
      { m }
    );
    m.set('2px');

    expect(div.style.getPropertyValue('margin-top')).toBe('9px');
    expect(div.style.getPropertyValue('margin-left')).toBe('2px');
  });

  it('gives a property back to the string when [style.x] lets go', () => {
    const c = signal<string | null>('red');
    const div = el('div', 'r1');

    __applyBindings(frag(div), [bound("'color: blue'"), prop('color', 'c()')], {
      c,
    });
    c.set(null);

    expect(div.style.getPropertyValue('color')).toBe('blue');
  });

  it('shows the string under an invalid [style.x] value', () => {
    const c = signal('red');
    const div = el('div', 'r1');

    __applyBindings(frag(div), [bound("'color: blue'"), prop('color', 'c()')], {
      c,
    });
    c.set('not a colour !!');

    expect(div.style.getPropertyValue('color')).toBe('blue');
  });

  it('keeps the priority of [style.x] through an update', () => {
    const t = signal('1px');
    const div = el('div', 'r1');

    __applyBindings(
      frag(div),
      [bound("'top: ' + t()"), prop('color', "'red !important'")],
      { t }
    );
    t.set('2px');

    expect(div.style.getPropertyPriority('color')).toBe('important');
  });

  it('composes two strings in bind order', () => {
    const a = signal('1px');
    const b = signal('2px');
    const div = el('div', 'r1');

    __applyBindings(
      frag(div),
      [bound("'top: ' + a()"), bound("'left: ' + b() + '; top: 5px'")],
      { a, b }
    );
    a.set('3px');
    b.set('4px');

    expect(div.style.getPropertyValue('left')).toBe('4px');
    expect(div.style.getPropertyValue('top')).toBe('5px');
  });

  it('keeps a static style beside a string', () => {
    const div = el('div', 'r1');
    div.setAttribute('style', 'color: red');

    __applyBindings(frag(div), [bound("'top: 1px'")], {});

    expect(div.style.getPropertyValue('color')).toBe('red');
    expect(div.style.getPropertyValue('top')).toBe('1px');
  });

  it('does not freeze a [style.x] that ran first into the static style', () => {
    const c = signal<string | null>('red');
    const div = el('div', 'r1');

    __applyBindings(frag(div), [prop('color', 'c()'), bound("'top: 1px'")], {
      c,
    });
    c.set(null);

    expect(div.style.getPropertyValue('color')).toBe('');
  });

  it('drops a property the string stopped writing', () => {
    const on = signal(true);
    const div = el('div', 'r1');

    __applyBindings(
      frag(div),
      [bound("on() ? 'top: 1px; left: 1px' : 'top: 1px'")],
      { on }
    );
    on.set(false);

    expect(div.style.getPropertyValue('left')).toBe('');
    expect(div.style.getPropertyValue('top')).toBe('1px');
  });

  it('keeps other owners through a boolean value', () => {
    const on = signal(true);
    const div = el('div', 'r1');

    __applyBindings(
      frag(div),
      [bound("on() && 'top: 1px'"), prop('color', "'red'")],
      { on }
    );
    on.set(false);

    expect(div.style.getPropertyValue('top')).toBe('');
    expect(div.style.getPropertyValue('color')).toBe('red');
  });

  it('removes an empty style attribute', () => {
    const div = el('div', 'r1');

    __applyBindings(frag(div), [bound('false')], {});

    expect(div.hasAttribute('style')).toBe(false);
  });

  it('writes the attribute on an element with no style object', () => {
    const writes: string[] = [];
    const write = styleWriter({
      getAttribute: () => null,
      setAttribute: (_: string, value: string) => writes.push(value),
    } as unknown as Element);

    write('top: 1px');

    expect(writes).toEqual(['top: 1px']);
  });
});

describe('__applyBindings — class groups', () => {
  it('toggles every class of an object entry, splitting on whitespace', async () => {
    const picked = signal('a');
    const div = el('div', 'r1');

    __applyBindings(
      frag(div),
      [
        {
          t: 'classes',
          pid: 'r1',
          expr: "{ 'on strong': picked() === 'a', off: picked() !== 'a' }",
        },
      ],
      { picked }
    );

    expect(div.className).toBe('on strong');

    picked.set('b');
    await Promise.resolve();
    expect(div.className).toBe('off');
  });

  it('adds every string of an array', () => {
    const div = el('div', 'r1');

    __applyBindings(
      frag(div),
      [{ t: 'classes', pid: 'r1', expr: "['a', 'b', 3]" }],
      {}
    );

    expect(div.className).toBe('a b');
  });

  it('adds the strings of an array that changes', async () => {
    const names = signal(['a']);
    const div = el('div', 'r1');

    __applyBindings(frag(div), [{ t: 'classes', pid: 'r1', expr: 'names()' }], {
      names,
    });

    expect(div.className).toBe('a');

    names.set(['a', 'b']);
    await Promise.resolve();
    expect(div.className).toBe('a b');
  });

  it('keeps classes the element already has', () => {
    const div = el('div', 'r1');
    div.className = 'ui-nav-link';

    __applyBindings(
      frag(div),
      [{ t: 'classes', pid: 'r1', expr: 'linkClasses' }],
      { linkClasses: ['pg-moat-more'] }
    );

    expect(div.className).toBe('ui-nav-link pg-moat-more');
  });

  it('applies after [class.x], whatever the descriptor order', () => {
    const div = el('div', 'r1');

    __applyBindings(
      frag(div),
      [
        { t: 'classes', pid: 'r1', expr: "['active']" },
        { t: 'class', pid: 'r1', name: 'active', expr: 'false' },
      ],
      {}
    );

    expect(div.className).toBe('active');
  });

  it('destroy() stops the effect', async () => {
    const on = signal(true);
    const div = el('div', 'r1');

    const result = __applyBindings(
      frag(div),
      [{ t: 'classes', pid: 'r1', expr: '{ active: on() }' }],
      { on }
    );
    result.destroy();

    on.set(false);
    await Promise.resolve();
    expect(div.classList.contains('active')).toBe(true);
  });
});

describe('__applyBindings — classes', () => {
  it('toggles a class based on expression', () => {
    const isActive = signal(true);
    const div = el('div', 'r1');
    const fragment = frag(div);

    __applyBindings(
      fragment,
      [{ t: 'class', pid: 'r1', name: 'active', expr: 'isActive()' }],
      { isActive }
    );

    expect(div.classList.contains('active')).toBe(true);
  });

  it('removes class when expression becomes false', async () => {
    const isActive = signal(true);
    const div = el('div', 'r1');
    const fragment = frag(div);

    __applyBindings(
      fragment,
      [{ t: 'class', pid: 'r1', name: 'active', expr: 'isActive()' }],
      { isActive }
    );

    expect(div.classList.contains('active')).toBe(true);

    isActive.set(false);
    await Promise.resolve();
    expect(div.classList.contains('active')).toBe(false);
  });

  it('handles multiple class bindings on same element', () => {
    const a = signal(true);
    const b = signal(false);
    const div = el('div', 'r1');
    const fragment = frag(div);

    __applyBindings(
      fragment,
      [
        { t: 'class', pid: 'r1', name: 'cls-a', expr: 'a()' },
        { t: 'class', pid: 'r1', name: 'cls-b', expr: 'b()' },
      ],
      { a, b }
    );

    expect(div.classList.contains('cls-a')).toBe(true);
    expect(div.classList.contains('cls-b')).toBe(false);
  });

  it('destroy() stops class effect updates', async () => {
    const isActive = signal(true);
    const div = el('div', 'r1');
    const fragment = frag(div);

    const result = __applyBindings(
      fragment,
      [{ t: 'class', pid: 'r1', name: 'active', expr: 'isActive()' }],
      { isActive }
    );

    expect(div.classList.contains('active')).toBe(true);
    result.destroy();

    isActive.set(false);
    await Promise.resolve();
    expect(div.classList.contains('active')).toBe(true); // effect disposed
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// Style bindings
// ═══════════════════════════════════════════════════════════════════════════════

describe('__applyBindings — styles', () => {
  it('sets a style property from expression', () => {
    const color = signal('red');
    const div = el('div', 'r1');
    const fragment = frag(div);

    __applyBindings(
      fragment,
      [{ t: 'style', pid: 'r1', prop: 'color', expr: 'color()' }],
      { color }
    );

    expect(div.style.color).toBe('red');
  });

  it('reactively updates style', async () => {
    const color = signal('red');
    const div = el('div', 'r1');
    const fragment = frag(div);

    __applyBindings(
      fragment,
      [{ t: 'style', pid: 'r1', prop: 'color', expr: 'color()' }],
      { color }
    );

    expect(div.style.color).toBe('red');

    color.set('blue');
    await Promise.resolve();
    expect(div.style.color).toBe('blue');
  });

  it('sets empty string for null/undefined value', () => {
    const val = signal(null as any);
    const div = el('div', 'r1');
    const fragment = frag(div);

    __applyBindings(
      fragment,
      [{ t: 'style', pid: 'r1', prop: 'color', expr: 'val()' }],
      { val }
    );

    // Should not throw; empty string is a valid CSS reset
    expect(div.style.color).toBe('');
  });

  it('removes the property when the value turns false', () => {
    const val = signal<unknown>('1');
    const div = el('div', 'r1');

    __applyBindings(
      frag(div),
      [{ t: 'style', pid: 'r1', prop: '--flag', expr: 'val()' }],
      { val }
    );
    expect(div.style.getPropertyValue('--flag')).toBe('1');
    val.set(false);

    expect(div.style.getPropertyValue('--flag')).toBe('');
  });

  it('handles camelCase prop names (e.g. fontSize)', () => {
    const size = signal('16px');
    const div = el('div', 'r1');
    const fragment = frag(div);

    __applyBindings(
      fragment,
      [{ t: 'style', pid: 'r1', prop: 'fontSize', expr: 'size()' }],
      { size }
    );

    expect(div.style.fontSize).toBe('16px');
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// Bound attribute bindings
// ═══════════════════════════════════════════════════════════════════════════════

describe('__applyBindings — bound attributes', () => {
  it('sets an attribute from expression', () => {
    const title = signal('hello');
    const div = el('div', 'r1');
    const fragment = frag(div);

    __applyBindings(
      fragment,
      [{ t: 'bound', pid: 'r1', attr: 'title', expr: 'title()' }],
      { title }
    );

    expect(div.getAttribute('title')).toBe('hello');
  });

  it('sets empty attribute for boolean true', () => {
    const disabled = signal(true);
    const btn = el('button', 'r1');
    const fragment = frag(btn);

    __applyBindings(
      fragment,
      [{ t: 'bound', pid: 'r1', attr: 'disabled', expr: 'disabled()' }],
      { disabled }
    );

    expect(btn.hasAttribute('disabled')).toBe(true);
    expect(btn.getAttribute('disabled')).toBe('');
  });

  it('removes attribute for boolean false', () => {
    const disabled = signal(false);
    const btn = el('button', 'r1');
    const fragment = frag(btn);

    __applyBindings(
      fragment,
      [{ t: 'bound', pid: 'r1', attr: 'disabled', expr: 'disabled()' }],
      { disabled }
    );

    expect(btn.hasAttribute('disabled')).toBe(false);
  });

  it('reactively updates attribute', async () => {
    const title = signal('before');
    const div = el('div', 'r1');
    const fragment = frag(div);

    __applyBindings(
      fragment,
      [{ t: 'bound', pid: 'r1', attr: 'title', expr: 'title()' }],
      { title }
    );

    expect(div.getAttribute('title')).toBe('before');

    title.set('after');
    await Promise.resolve();
    expect(div.getAttribute('title')).toBe('after');
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// Ref bindings
// ═══════════════════════════════════════════════════════════════════════════════

describe('__applyBindings — refs', () => {
  it('sets a ref signal to the element', () => {
    const myRef = { set: vi.fn() };
    const div = el('div', 'r1');
    const fragment = frag(div);

    __applyBindings(fragment, [{ t: 'ref', pid: 'r1', name: 'myRef' }], {
      myRef,
    });

    expect(myRef.set).toHaveBeenCalledWith(div);
  });

  it('clears ref on destroy', () => {
    const myRef = { set: vi.fn() };
    const div = el('div', 'r1');
    const fragment = frag(div);

    const result = __applyBindings(
      fragment,
      [{ t: 'ref', pid: 'r1', name: 'myRef' }],
      { myRef }
    );

    result.destroy();
    expect(myRef.set).toHaveBeenCalledWith(null);
  });

  it('ignores missing ref in context', () => {
    const div = el('div', 'r1');
    const fragment = frag(div);

    // No "myRef" in context — should not throw
    const result = __applyBindings(
      fragment,
      [{ t: 'ref', pid: 'r1', name: 'myRef' }],
      {}
    );
    expect(result.el).toBe(fragment);
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// Two-way bind
// ═══════════════════════════════════════════════════════════════════════════════

describe('__applyBindings — two-way bind', () => {
  it('binds signal → input value (model to view)', () => {
    const name = signal('Alice');
    const input = el('input', 'r1') as HTMLInputElement;
    input.type = 'text';
    const fragment = frag(input);

    __applyBindings(fragment, [{ t: 'bind', pid: 'r1', expr: 'name' }], {
      name,
    });

    expect(input.value).toBe('Alice');
  });

  it('binds input → signal (view to model)', () => {
    const name = signal('Alice');
    const input = el('input', 'r1') as HTMLInputElement;
    input.type = 'text';
    const fragment = frag(input);

    __applyBindings(fragment, [{ t: 'bind', pid: 'r1', expr: 'name' }], {
      name,
    });

    // Simulate user typing
    input.value = 'Bob';
    input.dispatchEvent(new Event('input'));

    expect(name()).toBe('Bob');
  });

  it('binds checkbox to checked property', () => {
    const checked = signal(false);
    const input = el('input', 'r1') as HTMLInputElement;
    input.type = 'checkbox';
    const fragment = frag(input);

    __applyBindings(fragment, [{ t: 'bind', pid: 'r1', expr: 'checked' }], {
      checked,
    });

    expect(input.checked).toBe(false);

    // Simulate check
    input.checked = true;
    input.dispatchEvent(new Event('change'));
    expect(checked()).toBe(true);
  });

  it('coerces number input value to number', () => {
    const age = signal(25);
    const input = el('input', 'r1') as HTMLInputElement;
    input.type = 'number';
    const fragment = frag(input);

    __applyBindings(fragment, [{ t: 'bind', pid: 'r1', expr: 'age' }], { age });

    input.value = '30';
    input.dispatchEvent(new Event('input'));
    expect(age()).toBe(30); // number, not string "30"
  });

  it('cleans up bind listeners on destroy', () => {
    const name = signal('Alice');
    const input = el('input', 'r1') as HTMLInputElement;
    input.type = 'text';
    const fragment = frag(input);

    const result = __applyBindings(
      fragment,
      [{ t: 'bind', pid: 'r1', expr: 'name' }],
      { name }
    );

    result.destroy();

    input.value = 'Bob';
    input.dispatchEvent(new Event('input'));
    expect(name()).toBe('Alice'); // unchanged — listener removed
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// Event modifier coverage
// ═══════════════════════════════════════════════════════════════════════════════

describe('__applyBindings — event modifiers', () => {
  it('applies .self modifier (skips events from children)', () => {
    const handler = vi.fn();
    const div = el('div', 'r1');
    const child = document.createElement('span');
    div.appendChild(child);
    const fragment = frag(div);

    __applyBindings(
      fragment,
      [
        {
          t: 'event',
          pid: 'r1',
          event: 'click',
          expr: 'handler',
          mods: ['self'],
        },
      ],
      { handler }
    );

    // Click on child — should NOT fire
    const childEvent = new Event('click', { bubbles: true });
    Object.defineProperty(childEvent, 'target', { value: child });
    div.dispatchEvent(childEvent);
    expect(handler).not.toHaveBeenCalled();

    // Click on div itself — should fire
    const selfEvent = new Event('click', { bubbles: true });
    Object.defineProperty(selfEvent, 'target', { value: div });
    div.dispatchEvent(selfEvent);
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('applies .once modifier', () => {
    const handler = vi.fn();
    const btn = el('button', 'r1');
    const fragment = frag(btn);

    __applyBindings(
      fragment,
      [
        {
          t: 'event',
          pid: 'r1',
          event: 'click',
          expr: 'handler',
          mods: ['once'],
        },
      ],
      { handler }
    );

    btn.click();
    btn.click();
    btn.click();
    // .once — handler fires only on first click
    expect(handler).toHaveBeenCalledTimes(1);
  });
});
