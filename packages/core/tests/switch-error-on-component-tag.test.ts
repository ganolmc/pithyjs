import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { signal } from '@pithyjs/signals';
import { html } from '../src/runtime/html';

describe('@switch and @error on a component tag', () => {
  let container: HTMLDivElement;
  let warn: ReturnType<typeof vi.spyOn>;

  function Wrap() {
    return html(`<section><slot></slot></section>`, {});
  }

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    warn.mockRestore();
    container.remove();
  });

  const view = () =>
    container.innerHTML
      .replace(/<!--.*?-->/g, '')
      .replace(/ data-[\w-]+="[^"]*"/g, '');

  const warnings = () => warn.mock.calls.map(c => String(c[0]));

  function mount(template: string, ctx: Record<string, unknown>) {
    const c = html(template, {
      ...ctx,
      Wrap,
      __importedIdentifiers: new Set(['Wrap']),
    });
    container.appendChild(c.el);
    return c;
  }

  it('ignores @switch, drops its cases and says how to write it', () => {
    const v = signal('a');
    mount(
      `<div><Wrap @switch="v()"><p @case="'a'">A</p><p @default>D</p><i>kept</i></Wrap></div>`,
      { v }
    );

    expect(view()).toBe('<div><section><i>kept</i></section></div>');
    v.set('b');
    expect(view()).toBe('<div><section><i>kept</i></section></div>');
    expect(warnings()).toEqual([
      `[pithy] <Wrap> ignores @switch: a component's children are its slot content. Put @switch on an element inside it: <Wrap><div @switch="…">…</div></Wrap>`,
      '[bindSwitchCases] @case has no @switch parent, or its @switch is on a @for element, which ignores it; <p> is dropped, as in a build',
      '[bindSwitchCases] @default has no @switch parent, or its @switch is on a @for element, which ignores it; <p> is dropped, as in a build',
    ]);
  });

  it('ignores @error and renders its children as slot content', () => {
    const err = signal<unknown>(null);
    mount(`<div><Wrap @error="err"><p>ok</p><p @fallback>F</p></Wrap></div>`, {
      err,
    });

    expect(view()).toBe('<div><section><p>ok</p><p>F</p></section></div>');
    expect(warnings()).toEqual([
      `[pithy] <Wrap> ignores @error: a component's children are its slot content. Put @error on an element inside it: <Wrap><div @error="…">…</div></Wrap>`,
    ]);
  });

  it('still switches inside the component', () => {
    const v = signal('a');
    mount(
      `<div><Wrap><div @switch="v()"><p @case="'a'">A</p><p @default>D</p></div></Wrap></div>`,
      { v }
    );

    expect(view()).toBe('<div><section><div><p>A</p></div></section></div>');
    v.set('b');
    expect(view()).toBe('<div><section><div><p>D</p></div></section></div>');
    expect(warnings()).toEqual([]);
  });
});
