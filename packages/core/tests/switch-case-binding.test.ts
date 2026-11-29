import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { signal } from '@pithyjs/signals';
import { html } from '../src/runtime/html';

describe('@switch case binding', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    container.remove();
  });

  it('leaves no switch effect behind for a switch inside an @if branch', () => {
    const m = signal('a');
    let evaluations = 0;
    const probe = () => {
      evaluations++;
      return m();
    };
    const component = html(
      `<section @if="show()"><div @switch="probe()"><i @case="'a'">A</i><i @case="'b'">B</i></div></section>`,
      { show: signal(true), probe }
    );
    container.appendChild(component.el);

    evaluations = 0;
    m.set('b');

    expect(container.querySelector('i')!.textContent).toBe('B');
    expect(evaluations).toBe(1);
    component.destroy();
  });

  it('binds an element carrying both @if and @switch once, inside the branch', () => {
    const m = signal('a');
    let evaluations = 0;
    const probe = () => {
      evaluations++;
      return m();
    };
    const component = html(
      `<div @if="show()" @switch="probe()"><i @case="'a'">A</i><i @case="'b'">B</i></div>`,
      { show: signal(true), probe }
    );
    container.appendChild(component.el);

    evaluations = 0;
    m.set('b');

    expect(container.textContent).toBe('B');
    expect(evaluations).toBe(1);
    component.destroy();
  });

  it('binds a @switch on a case element', () => {
    const outer = signal('a');
    const inner = signal('x');
    const component = html(
      `<div @switch="outer()"><section @case="'a'" @switch="inner()"><i @case="'x'">X</i><i @case="'y'">Y</i></section><p @default>D</p></div>`,
      { outer, inner }
    );
    container.appendChild(component.el);

    expect(container.textContent).toBe('X');
    inner.set('y');
    expect(container.textContent).toBe('Y');
    outer.set('z');
    expect(container.textContent).toBe('D');
    outer.set('a');
    expect(container.textContent).toBe('Y');
    component.destroy();
  });

  it('registers an error boundary in a case once', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const component = html(
        `<div @switch="m()"><div @case="'a'" data-error="err"><b>x</b></div></div>`,
        { m: signal('a'), err: signal<Error | null>(null) }
      );
      container.appendChild(component.el);

      const registrations = warn.mock.calls.filter(call =>
        String(call[0]).includes('No fallback element found')
      );
      expect(registrations).toHaveLength(1);
      component.destroy();
    } finally {
      warn.mockRestore();
    }
  });

  it('stops a case binding once the switch moves to another case', () => {
    const n = signal(0);
    let reads = 0;
    const count = () => {
      reads++;
      return n();
    };
    const m = signal('a');
    const component = html(
      `<div @switch="m()"><i @case="'a'">a</i><b @case="'b'">{{ count() }}</b></div>`,
      { m, count }
    );
    container.appendChild(component.el);

    m.set('b');
    expect(container.querySelector('b')!.textContent).toBe('0');
    m.set('a');
    reads = 0;
    n.set(1);

    expect(reads).toBe(0);
    component.destroy();
  });
});
