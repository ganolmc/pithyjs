import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { signal } from '@pithyjs/signals';
import { html } from '../src/runtime/html';
import { onDestroy } from '../src/runtime/onDestroy';

describe('@if and @case on a component tag', () => {
  let container: HTMLDivElement;
  let built: number;
  let destroyed: number;

  function Child() {
    built++;
    onDestroy(() => destroyed++);
    return html(`<article class="child">child</article>`, {});
  }

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    built = 0;
    destroyed = 0;
  });

  afterEach(() => {
    container.remove();
  });

  const view = () =>
    container.innerHTML
      .replace(/<!--.*?-->/g, '')
      .replace(/ data-[\w-]+="[^"]*"/g, '');

  function mount(template: string, ctx: Record<string, unknown>) {
    const c = html(template, {
      ...ctx,
      Child,
      __importedIdentifiers: new Set(['Child']),
    });
    container.appendChild(c.el);
    return c;
  }

  it('builds the component once and removes it when the condition turns false', () => {
    const show = signal(true);
    mount(`<div><Child @if="show()"></Child></div>`, { show });

    expect(built).toBe(1);
    expect(view()).toBe('<div><article class="child">child</article></div>');

    show.set(false);
    expect(destroyed).toBe(1);
    expect(container.querySelector('.child')).toBeNull();
    expect(container.querySelector('child')).toBeNull();

    show.set(true);
    expect(built).toBe(2);
    expect(container.querySelectorAll('.child')).toHaveLength(1);
    expect(container.querySelector('child')).toBeNull();
  });

  it('swaps a component branch for an @else branch and back', () => {
    const show = signal(true);
    mount(`<div><Child @if="show()"></Child><p @else>none</p></div>`, {
      show,
    });

    expect(view()).toBe('<div><article class="child">child</article></div>');

    show.set(false);
    expect(view()).toBe('<div><p>none</p></div>');

    show.set(true);
    expect(view()).toBe('<div><article class="child">child</article></div>');
    expect(built).toBe(2);
    expect(destroyed).toBe(1);
  });

  it('removes every root of a component that renders several', () => {
    function Pair() {
      return html(`<b>one</b><i>two</i>`, {});
    }
    const show = signal(true);
    const c = html(`<div><Pair @if="show()"></Pair></div>`, {
      show,
      Pair,
      __importedIdentifiers: new Set(['Pair']),
    });
    container.appendChild(c.el);

    expect(view()).toBe('<div><b>one</b><i>two</i></div>');

    show.set(false);
    expect(view()).toBe('<div></div>');
  });

  it('destroys the shown component with the template', () => {
    const show = signal(true);
    const c = mount(`<div><Child @if="show()"></Child></div>`, { show });

    c.destroy();
    expect(destroyed).toBe(1);
  });

  it('builds a @case component once and removes it when the case stops matching', () => {
    const v = signal('x');
    mount(
      `<div><div @switch="v()"><Child @case="'x'"></Child><p @default>d</p></div></div>`,
      { v }
    );

    expect(built).toBe(1);
    expect(view()).toBe(
      '<div><div><article class="child">child</article></div></div>'
    );

    v.set('y');
    expect(destroyed).toBe(1);
    expect(view()).toBe('<div><div><p>d</p></div></div>');

    v.set('x');
    expect(built).toBe(2);
    expect(view()).toBe(
      '<div><div><article class="child">child</article></div></div>'
    );
  });

  it('builds projected children once and keeps them reactive', () => {
    function Wrap() {
      return html(`<section><slot></slot></section>`, {});
    }
    const show = signal(true);
    const msg = signal('a');
    const c = html(
      `<div><Wrap @if="show()"><p>{{ msg() }}</p><Child></Child></Wrap></div>`,
      {
        show,
        msg,
        Wrap,
        Child,
        __importedIdentifiers: new Set(['Wrap', 'Child']),
      }
    );
    container.appendChild(c.el);

    expect(built).toBe(1);
    expect(view()).toBe(
      '<div><section><p>a</p><article class="child">child</article></section></div>'
    );

    msg.set('b');
    expect(view()).toContain('<p>b</p>');

    show.set(false);
    expect(view()).toBe('<div></div>');
    expect(destroyed).toBe(1);
  });

  it('toggles a component branch inside an @for row', () => {
    const rows = signal([{ on: true }, { on: false }]);
    mount(`<ul><li @for="r of rows()"><Child @if="r().on"></Child></li></ul>`, {
      rows,
    });

    expect(built).toBe(1);
    expect(container.querySelectorAll('.child')).toHaveLength(1);

    rows.set([{ on: false }, { on: false }]);
    expect(container.querySelectorAll('.child')).toHaveLength(0);
    expect(container.querySelector('child')).toBeNull();
    expect(destroyed).toBe(1);
  });

  it('toggles a component branch inside a keyed @for row that survives', () => {
    const rows = signal([
      { id: 1, on: true },
      { id: 2, on: false },
    ]);
    mount(
      `<ul><li @for="r of rows()" @key="r().id"><Child @if="r().on"></Child></li></ul>`,
      { rows }
    );
    const first = container.querySelector('li');

    rows.set([
      { id: 1, on: false },
      { id: 2, on: false },
    ]);
    expect(container.querySelector('li')).toBe(first);
    expect(container.querySelectorAll('.child')).toHaveLength(0);
    expect(built).toBe(1);
    expect(destroyed).toBe(1);
  });

  it('destroys a component branch once when its keyed @for row is removed', () => {
    const rows = signal([
      { id: 1, on: true },
      { id: 2, on: false },
    ]);
    mount(
      `<ul><li @for="r of rows()" @key="r().id"><Child @if="r().on"></Child></li></ul>`,
      { rows }
    );

    rows.set([{ id: 2, on: false }]);
    expect(container.querySelectorAll('li')).toHaveLength(1);
    expect(container.querySelectorAll('.child')).toHaveLength(0);
    expect(built).toBe(1);
    expect(destroyed).toBe(1);
  });

  it('swaps between two component branches and leaves nothing behind', () => {
    function Alpha() {
      built++;
      onDestroy(() => destroyed++);
      return html(`<em>alpha</em>`, {});
    }
    function Beta() {
      built++;
      onDestroy(() => destroyed++);
      return html(`<strong>beta</strong>`, {});
    }
    const s = signal(true);
    const c = html(`<div><Alpha @if="s()"></Alpha><Beta @else></Beta></div>`, {
      s,
      Alpha,
      Beta,
      __importedIdentifiers: new Set(['Alpha', 'Beta']),
    });
    container.appendChild(c.el);

    s.set(false);
    s.set(true);
    s.set(false);
    expect(view()).toBe('<div><strong>beta</strong></div>');
    expect(built).toBe(4);
    expect(destroyed).toBe(3);

    c.destroy();
    expect(destroyed).toBe(4);
  });

  it('keeps forwarded @click and class bindings after a re-show', () => {
    const show = signal(true);
    const on = signal(false);
    let clicks = 0;
    mount(
      `<div><Child @if="show()" class="extra" [class.on]="on()" @click="hit()"></Child></div>`,
      { show, on, hit: () => clicks++ }
    );

    show.set(false);
    show.set(true);
    const child = container.querySelector<HTMLElement>('.child')!;
    expect(child.classList.contains('extra')).toBe(true);

    on.set(true);
    expect(child.classList.contains('on')).toBe(true);

    child.click();
    expect(clicks).toBe(1);
  });

  it('removes every root of a component that renders several under @case', () => {
    function Pair() {
      return html(`<b>one</b><i>two</i>`, {});
    }
    const v = signal('x');
    const c = html(
      `<div @switch="v()"><Pair @case="'x'"></Pair><p @default>d</p></div>`,
      { v, Pair, __importedIdentifiers: new Set(['Pair']) }
    );
    container.appendChild(c.el);

    expect(view()).toBe('<div><b>one</b><i>two</i></div>');

    v.set('y');
    expect(view()).toBe('<div><p>d</p></div>');
  });

  describe('under SSR', () => {
    let previous: unknown;

    beforeEach(() => {
      previous = (globalThis as any).__PITHY_SSR__;
      (globalThis as any).__PITHY_SSR__ = true;
    });

    afterEach(() => {
      if (previous === undefined) delete (globalThis as any).__PITHY_SSR__;
      else (globalThis as any).__PITHY_SSR__ = previous;
    });

    it('builds an @if component once', () => {
      mount(`<div><Child @if="true"></Child></div>`, {});
      expect(built).toBe(1);
      expect(view()).toBe('<div><article class="child">child</article></div>');
    });

    it('builds a @case component once', () => {
      mount(
        `<div><div @switch="'x'"><Child @case="'x'"></Child></div></div>`,
        {}
      );
      expect(built).toBe(1);
      expect(view()).toBe(
        '<div><div><article class="child">child</article></div></div>'
      );
    });
  });
});
