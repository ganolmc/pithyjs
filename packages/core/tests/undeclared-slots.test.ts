import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { signal } from '@pithyjs/signals';
import { undeclaredSlotMessage } from '@pithyjs/compiler';
import { html } from '../src/runtime/html';
import { __applyBindings } from '../src/runtime/applyBindings';
import { captureChildren } from '../src/compile/renderChildren';
import {
  declareSlots,
  resetUndeclaredSlotWarnings,
} from '../src/compile/contentProjection';
import { frag, el, comment } from './applyBindings-helpers';

// BUG-130: content for a slot the component never declares warns in DEV.

const strip = (node: Node) =>
  (node as Element).innerHTML
    .replace(/ data-[\w-]+="[^"]*"/g, '')
    .replace(/<!--[^>]*-->/g, '');

const component = (template: string, props: string[] = []) =>
  function (p: Record<string, unknown> = {}) {
    return html(template, Object.fromEntries(props.map(k => [k, p[k]])));
  };

const Plain = component('<section><slot></slot></section>');
const Footed = component(
  '<section><slot></slot><footer><slot name="footer"></slot></footer></section>'
);
const InIf = component(
  '<section><div @if="on()"><slot name="footer"></slot></div></section>',
  ['on']
);
const InElse = component(
  '<section><div @if="on()"><slot></slot></div><div @else><slot name="footer"></slot></div></section>',
  ['on']
);
const InFor = component(
  '<ul><li @for="i of items()"><slot name="footer"></slot></li></ul>',
  ['items']
);
const InSwitch = component(
  '<div @switch="k()"><p @case="1"><slot></slot></p><p @case="2"><slot name="footer"></slot></p></div>',
  ['k']
);

/** Like ui-kit's Card: renders its children itself and has no `<slot>`. */
function ChildrenOnly() {
  const { el: children, destroy } = captureChildren();
  const root = document.createElement('article');
  root.appendChild(children);
  const f = document.createDocumentFragment();
  f.appendChild(root);
  return { el: f, destroy };
}

/** Reads `slot="fallback"` from its children by hand. */
function HandReader() {
  declareSlots('fallback');
  return ChildrenOnly();
}

/** Never looks at its children or renders a template. */
function RawDom() {
  const f = document.createDocumentFragment();
  f.appendChild(document.createElement('hr'));
  return { el: f, destroy: () => {} };
}

/** A build-compiled template, `<section><slot name="footer"></slot></section>`. */
function BuiltFooted() {
  const section = el('section');
  section.appendChild(comment('slot:footer'));
  const f = frag(section) as DocumentFragment & { __pithySlots?: string[] };
  f.__pithySlots = ['footer'];
  return __applyBindings(f, [{ t: 'proj', pid: 'p1', name: 'footer' }], {});
}

/** The same template from a plugin that does not declare its slots. */
function BuiltUndeclared() {
  const section = el('section');
  section.appendChild(comment('slot:'));
  return __applyBindings(
    frag(section),
    [{ t: 'proj', pid: 'p1', name: '' }],
    {}
  );
}

const components = {
  Plain,
  Footed,
  InIf,
  InElse,
  InFor,
  InSwitch,
  ChildrenOnly,
  HandReader,
  RawDom,
  BuiltFooted,
  BuiltUndeclared,
};
const scope = {
  ...components,
  __importedIdentifiers: new Set(Object.keys(components)),
};

const hosts: { host: HTMLElement; destroy: () => void }[] = [];
let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  resetUndeclaredSlotWarnings();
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
  const out = html(template, { ...ctx, ...scope });
  const host = document.createElement('div');
  host.appendChild(out.el);
  document.body.appendChild(host);
  hosts.push({ host, destroy: out.destroy });
  return host;
}

const undeclared = () =>
  warn.mock.calls
    .map(args => String(args[0]))
    .filter(m => m.includes('has nowhere to go'));

const message = (tag: string, slot: string) =>
  `[PithyJS] ${undeclaredSlotMessage(tag, slot)}`;

describe('content for an undeclared slot (JIT)', () => {
  // @codex:example pithy.feature.content-projection
  it('warns, naming the component and the slot', () => {
    render('<Plain><b>x</b><i slot="footer">f</i></Plain>');
    expect(undeclared()).toEqual([message('Plain', 'footer')]);
  });

  it('warns once per component tag and slot, across renders and instances', () => {
    render(
      '<Plain><i slot="footer">f</i></Plain><Plain><i slot="footer">g</i></Plain>'
    );
    render('<Plain><i slot="footer">h</i><i slot="aside">a</i></Plain>');
    expect(undeclared()).toEqual([
      message('Plain', 'footer'),
      message('Plain', 'aside'),
    ]);
  });

  it('warns for a component that renders its children with no <slot>', () => {
    const host = render('<ChildrenOnly><i slot="footer">f</i></ChildrenOnly>');
    expect(undeclared()).toEqual([message('ChildrenOnly', 'footer')]);
    // Only a warning: dev still shows the content flat.
    expect(strip(host)).toBe('<article><i slot="footer">f</i></article>');
  });

  it('is silent for a slot the template renders', () => {
    render('<Footed><b>x</b><i slot="footer">f</i></Footed>');
    expect(undeclared()).toEqual([]);
  });

  it('never warns for default-slot content', () => {
    render('<Plain><b>x</b></Plain><ChildrenOnly><b>y</b></ChildrenOnly>');
    expect(undeclared()).toEqual([]);
  });

  it('counts a slot inside an @if that is false, and mounts it once true', () => {
    const on = signal(false);
    const host = render('<InIf on="on"><i slot="footer">f</i></InIf>', { on });
    expect(undeclared()).toEqual([]);
    on.set(true);
    expect(strip(host)).toBe(
      '<section><div><i slot="footer">f</i></div></section>'
    );
  });

  it('counts slots in an @else branch, an @for body and an inactive @case', () => {
    render('<InElse on="on"><i slot="footer">f</i></InElse>', {
      on: signal(true),
    });
    render('<InFor items="items"><i slot="footer">f</i></InFor>', {
      items: signal([]),
    });
    render('<InSwitch k="k"><i slot="footer">f</i></InSwitch>', {
      k: signal(1),
    });
    expect(undeclared()).toEqual([]);
  });

  it('is silent for a slot a component declares it reads by hand', () => {
    render('<HandReader><i slot="fallback">f</i></HandReader>');
    expect(undeclared()).toEqual([]);
  });

  it('is silent for a component whose template it never saw', () => {
    render('<RawDom><i slot="footer">f</i></RawDom>');
    render('<BuiltUndeclared><i slot="footer">f</i></BuiltUndeclared>');
    expect(undeclared()).toEqual([]);
  });

  it('reads the slots a build-compiled child declares', () => {
    render(
      '<BuiltFooted><i slot="footer">f</i><i slot="aside">a</i></BuiltFooted>'
    );
    expect(undeclared()).toEqual([message('BuiltFooted', 'aside')]);
  });
});
