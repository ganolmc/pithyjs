import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { signal } from '@pithyjs/signals';
import { html } from '../src/runtime/html';

// BUG-070 and BUG-095: @for wins, and the control flow beside it is ignored.
describe('@for with control flow on the same element', () => {
  let container: HTMLDivElement;
  let warn: ReturnType<typeof vi.spyOn>;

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

  const mount = (template: string, ctx: Record<string, unknown>) =>
    container.appendChild(html(template, ctx).el);

  it('renders every row and ignores @if', () => {
    const on = signal(false);
    mount(
      `<ul><li @for="x of xs()" @if="on()">{{ x() }}</li><li @else>none</li></ul>`,
      { xs: signal(['a', 'b']), on }
    );

    expect(view()).toBe('<ul><li>a</li><li>b</li></ul>');
    on.set(true);
    expect(view()).toBe('<ul><li>a</li><li>b</li></ul>');
    expect(warnings()).toEqual([
      '[bindConditionals] @else has no @if directly before it; <li> is dropped, as in a build',
      '[pithy] <li> ignores @if: it cannot share an element with @for. Put @if on an element that wraps the loop, or on one inside it',
    ]);
  });

  it('drops a @case loop from its @switch, and says why', () => {
    mount(
      `<ul @switch="m()"><li @case="'a'" @for="x of xs()">{{ x() }}</li><li @default>d</li></ul>`,
      { m: signal('a'), xs: signal(['p']) }
    );

    expect(view()).toBe('<ul><li>d</li></ul>');
    expect(warnings()).toEqual([
      '[pithy] <li> ignores @case: it cannot share an element with @for. Put @case on an element that wraps the loop, or on one inside it',
      '[bindSwitchCases] @switch renders only its @case/@default children; <li> is dropped, as in a build',
    ]);
  });

  it('drops every child of a @switch with no @case or @default, as a build does', () => {
    mount(`<div><ul @switch="m()"><li>{{ m() }}</li></ul><b>kept</b></div>`, {
      m: signal('a'),
    });

    expect(view()).toBe('<div><ul></ul><b>kept</b></div>');
    expect(warnings()).toEqual([
      '[bindSwitchCases] @switch renders only its @case/@default children; <li> is dropped, as in a build',
    ]);
  });
});
