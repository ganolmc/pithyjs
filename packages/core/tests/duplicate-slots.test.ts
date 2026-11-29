import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { signal } from '@pithyjs/signals';
import { duplicateSlotMessage } from '@pithyjs/compiler';
import { html } from '../src/runtime/html';
import { resetDuplicateSlotWarnings } from '../src/compile/contentProjection';

// BUG-185: two `<slot>`s of one name in one template fill only the first.

const strip = (node: Node) =>
  (node as Element).innerHTML
    .replace(/ data-[\w-]+="[^"]*"/g, '')
    .replace(/<!--[^>]*-->/g, '');

const component = (template: string, props: string[] = []) =>
  function (p: Record<string, unknown> = {}) {
    return html(template, Object.fromEntries(props.map(k => [k, p[k]])));
  };

const TWICE = '<section><slot></slot><hr><slot></slot></section>';
const Twice = component(TWICE);
const TwiceNamed = component(
  '<section><slot name="a"></slot><hr><slot name="a"></slot></section>'
);
const TwiceFb = component(
  '<section><slot><i>fb1</i></slot><hr><slot><i>fb2</i></slot></section>'
);
const Nested = component(
  '<section><div><slot></slot></div><p><slot><i>fb2</i></slot></p></section>'
);
const Toggle = component(
  '<section><div @if="on()"><slot></slot></div><p @else><slot></slot></p></section>',
  ['on']
);
const TopAndIf = component(
  '<section><slot></slot><div @if="on()"><slot></slot></div></section>',
  ['on']
);

const components = {
  Twice,
  TwiceNamed,
  TwiceFb,
  Nested,
  Toggle,
  TopAndIf,
  __importedIdentifiers: new Set([
    'Twice',
    'TwiceNamed',
    'TwiceFb',
    'Nested',
    'Toggle',
    'TopAndIf',
  ]),
};

const hosts: { host: HTMLElement; destroy: () => void }[] = [];
let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  resetDuplicateSlotWarnings();
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  warn.mockRestore();
  for (const { host, destroy } of hosts.splice(0)) {
    destroy();
    host.remove();
  }
});

function render(template: string, ctx: Record<string, unknown> = {}) {
  const out = html(template, { ...ctx, ...components });
  const host = document.createElement('div');
  host.appendChild(out.el);
  document.body.appendChild(host);
  hosts.push({ host, destroy: out.destroy });
  return host;
}

const dupWarnings = () =>
  warn.mock.calls
    .map(args => String(args[0]))
    .filter(m => m.includes('has more than one'));

describe('duplicate <slot>s in one template (JIT)', () => {
  it('fills only the first default slot', () => {
    const host = render('<div><Twice><b>x</b></Twice></div>');
    expect(strip(host)).toBe('<div><section><b>x</b><hr></section></div>');
  });

  it('fills only the first of two slots with one name', () => {
    const host = render(
      '<div><TwiceNamed><b slot="a">x</b></TwiceNamed></div>'
    );
    expect(strip(host)).toBe(
      '<div><section><b slot="a">x</b><hr></section></div>'
    );
  });

  it('shows each fallback when given nothing', () => {
    const host = render('<div><TwiceFb></TwiceFb></div>');
    expect(strip(host)).toBe(
      '<div><section><i>fb1</i><hr><i>fb2</i></section></div>'
    );
  });

  it('shows the later slot its fallback when the first takes the content', () => {
    const host = render('<div><TwiceFb><b>x</b></TwiceFb></div>');
    expect(strip(host)).toBe(
      '<div><section><b>x</b><hr><i>fb2</i></section></div>'
    );
  });

  it('counts slots in different elements of one template', () => {
    const host = render('<div><Nested><b>x</b></Nested></div>');
    expect(strip(host)).toBe(
      '<div><section><div><b>x</b></div><p><i>fb2</i></p></section></div>'
    );
  });

  it('warns once per template, naming the component and the slot', () => {
    render('<div><TwiceNamed><b slot="a">x</b></TwiceNamed></div>');
    render('<div><TwiceNamed><b slot="a">y</b></TwiceNamed></div>');
    expect(dupWarnings()).toEqual([
      `[PithyJS] ${duplicateSlotMessage('TwiceNamed', 'a')}`,
    ]);
  });

  it('warns for each of two components rendered under one tag', () => {
    const twice = '<div><Twice><b>x</b></Twice></div>';
    for (const Twice of [component(TWICE), component(TWICE)]) {
      const out = html(twice, {
        Twice,
        __importedIdentifiers: new Set(['Twice']),
      });
      hosts.push({ host: document.createElement('div'), destroy: out.destroy });
    }
    expect(dupWarnings()).toHaveLength(2);
  });

  it('warns for each of two components called directly', () => {
    for (const Direct of [component(TWICE), component(TWICE)])
      hosts.push({ host: document.createElement('div'), ...Direct() });
    expect(dupWarnings()).toEqual([
      `[PithyJS] ${duplicateSlotMessage('component', '')}`,
      `[PithyJS] ${duplicateSlotMessage('component', '')}`,
    ]);
  });

  it('warns for each direct render that shares one context', () => {
    const scope = {};
    const Direct = () =>
      html('<section><slot></slot><slot></slot><slot></slot></section>', scope);
    hosts.push({ host: document.createElement('div'), ...Direct() });
    hosts.push({ host: document.createElement('div'), ...Direct() });
    expect(dupWarnings()).toHaveLength(2);
  });

  it('warns for the default slot when given nothing', () => {
    render('<div><TwiceFb></TwiceFb></div>');
    expect(dupWarnings()).toEqual([
      `[PithyJS] ${duplicateSlotMessage('TwiceFb', '')}`,
    ]);
  });

  it('treats an @if/@else slot pair as one slot, across toggles', () => {
    const on = signal(true);
    const host = render('<div><Toggle on="on"><b>x</b></Toggle></div>', {
      on,
    });
    expect(strip(host)).toBe(
      '<div><section><div><b>x</b></div></section></div>'
    );
    on.set(false);
    expect(strip(host)).toBe('<div><section><p><b>x</b></p></section></div>');
    on.set(true);
    expect(strip(host)).toBe(
      '<div><section><div><b>x</b></div></section></div>'
    );
    expect(dupWarnings()).toEqual([]);
  });

  // Across scopes: each render scope fills its own first slot.
  it('fills a top-level slot and one in an @if branch both', () => {
    const on = signal(true);
    const host = render('<div><TopAndIf on="on"><b>x</b></TopAndIf></div>', {
      on,
    });
    expect(strip(host)).toBe(
      '<div><section><b>x</b><div><b>x</b></div></section></div>'
    );
    expect(dupWarnings()).toEqual([]);
  });
});
