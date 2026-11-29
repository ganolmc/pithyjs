import { describe, it, expect, afterEach } from 'vitest';
import { signal } from '@pithyjs/signals';
import { html } from '../src/runtime/html';
import { renderChildren } from '../src/compile/renderChildren';
import { onDestroy } from '../src/runtime/onDestroy';

// BUG-071: a component's `<slot>` written inside another component tag.

const strip = (node: Node) =>
  (node as Element).innerHTML
    .replace(/ data-[\w-]+="[^"]*"/g, '')
    .replace(/<!--[^>]*-->/g, '');

const imported = (...names: string[]) => ({
  __importedIdentifiers: new Set(names),
});

function Card() {
  return html('<article><slot></slot></article>', {});
}

/** Rebuilds its children with `renderChildren()`, as Stack and Grid do. */
function Rebuild() {
  const el = document.createElement('article');
  const children = renderChildren();
  el.appendChild(children.el);
  return { el, destroy: children.destroy };
}

function Outer() {
  return html('<section><Card><slot><b>fb</b></slot></Card></section>', {
    Card,
    ...imported('Card'),
  });
}

function OuterRebuild() {
  return html('<section><Rebuild><slot><b>fb</b></slot></Rebuild></section>', {
    Rebuild,
    ...imported('Rebuild'),
  });
}

const hosts: { host: HTMLElement; destroy: () => void }[] = [];
afterEach(() => {
  for (const { host, destroy } of hosts.splice(0)) {
    destroy();
    host.remove();
  }
});

function render(template: string, ctx: Record<string, unknown>) {
  const out = html(template, ctx);
  const host = document.createElement('div');
  host.appendChild(out.el);
  document.body.appendChild(host);
  hosts.push({ host, destroy: out.destroy });
  return host;
}

describe.each([
  ['a slot component', 'Outer', Outer],
  ['a renderChildren() component', 'OuterRebuild', OuterRebuild],
] as const)('a slot passed through %s', (_label, name, Component) => {
  it("renders the page's content, bound against the page", () => {
    const v = signal('P');
    const host = render(`<div><${name}><i>{{ v() }}</i></${name}></div>`, {
      v,
      [name]: Component,
      ...imported(name),
    });
    expect(strip(host)).toBe(
      '<div><section><article><i>P</i></article></section></div>'
    );
    v.set('Q');
    expect(host.querySelector('i')!.textContent).toBe('Q');
  });

  it('renders the fallback when the page passes nothing', () => {
    const host = render(`<div><${name}></${name}></div>`, {
      [name]: Component,
      ...imported(name),
    });
    expect(strip(host)).toBe(
      '<div><section><article><b>fb</b></article></section></div>'
    );
  });

  it("constructs a component in the page's content once, and destroys it", () => {
    const log: string[] = [];
    function Probe() {
      log.push('init');
      onDestroy(() => log.push('destroy'));
      return html('<em>probe</em>', {});
    }
    const host = render(`<div><${name}><Probe></Probe></${name}></div>`, {
      Probe,
      [name]: Component,
      ...imported(name, 'Probe'),
    });
    expect(host.querySelector('article em')!.textContent).toBe('probe');
    expect(log).toEqual(['init']);
    const { destroy } = hosts.pop()!;
    destroy();
    expect(log).toEqual(['init', 'destroy']);
  });
});
