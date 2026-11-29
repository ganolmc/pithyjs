import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { undeclaredSlotMessage } from '@pithyjs/compiler';
import { __applyBindings } from '../src/runtime/applyBindings';
import { drainDestroyCallbacks } from '../src/runtime/onDestroy';
import { html as jit } from '../src/runtime/html';
import { captureChildren } from '../src/compile/renderChildren';
import {
  declareSlots,
  resetUndeclaredSlotWarnings,
} from '../src/compile/contentProjection';
import type { Desc, ChildFactory } from '../src/runtime/bindings/types';
import { frag, el, comment } from './applyBindings-helpers';

// BUG-130: in a build, content for a slot the component never declares warns in DEV.

type Ctx = Record<string, unknown>;
type Declaring = DocumentFragment & { __pithySlots?: string[] };

const bold: ChildFactory = ctx =>
  __applyBindings(frag(el('b')), [], ctx, false) as ReturnType<ChildFactory>;

/** A root factory as codegen emits it: `declared` is what it lists, if anything. */
function receiver(anchors: string[], descs: Desc[], declared?: string[]) {
  return (_props: unknown) => {
    const section = el('section');
    for (const text of anchors) section.appendChild(comment(text));
    const f: Declaring = frag(section);
    if (declared) f.__pithySlots = declared;
    return __applyBindings(f, descs, {});
  };
}

const Plain = receiver(['slot:'], [{ t: 'proj', pid: 'p1', name: '' }], ['']);
// The footer slot sits in an `@if="false"` branch, a sub-factory that declares nothing.
const footerBranch = (ctx: Ctx) =>
  __applyBindings(
    frag(comment('slot:footer')),
    [{ t: 'proj', pid: 'p2', name: 'footer' }],
    ctx,
    false
  );
const BranchFooted = receiver(
  ['if:i1'],
  [
    {
      t: 'if',
      pid: 'i1',
      branches: [{ expr: 'false', factory: footerBranch }],
    },
  ],
  ['footer']
);
const Undeclared = receiver(['slot:'], [{ t: 'proj', pid: 'p1', name: '' }]);

function ChildrenOnly() {
  const { el: children, destroy } = captureChildren();
  const root = document.createElement('article');
  root.appendChild(children);
  return { el: frag(root), destroy };
}

function HandReader() {
  declareSlots('fallback');
  return ChildrenOnly();
}

function RawDom() {
  return { el: frag(el('hr')), destroy: () => {} };
}

function page(
  component: unknown,
  slots: Record<string, ChildFactory>,
  tag = 'Box'
) {
  const out = __applyBindings(
    frag(el('box', 'r1')),
    [{ t: 'comp', pid: 'r1', tag, props: {}, slots }],
    { [tag]: component } as Ctx
  );
  const host = document.createElement('div');
  host.appendChild(out.el);
  return host;
}

const html = (host: Element) =>
  host.innerHTML.replace(/<!--[^>]*-->/g, '').replace(/ data-pid="[^"]*"/g, '');

let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  resetUndeclaredSlotWarnings();
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  warn.mockRestore();
  drainDestroyCallbacks();
});

const undeclared = () =>
  warn.mock.calls
    .map(args => String(args[0]))
    .filter(m => m.includes('has nowhere to go'));

const message = (tag: string, slot: string) =>
  `[PithyJS] ${undeclaredSlotMessage(tag, slot)}`;

describe('__applyBindings — content for an undeclared slot', () => {
  // @codex:example pithy.feature.content-projection
  it('warns, naming the component and the slot', () => {
    page(Plain, { '': bold, footer: bold }, 'Plain');
    expect(undeclared()).toEqual([message('Plain', 'footer')]);
  });

  it('warns once per component tag and slot', () => {
    page(Plain, { footer: bold }, 'Plain');
    page(Plain, { footer: bold }, 'Plain');
    expect(undeclared()).toEqual([message('Plain', 'footer')]);
  });

  it('warns for a component that renders its children with no <slot>, and drops the content', () => {
    const host = page(ChildrenOnly, { '': bold, footer: bold }, 'Card');
    expect(undeclared()).toEqual([message('Card', 'footer')]);
    expect(html(host)).toBe('<article><b></b></article>');
  });

  it('is silent for a slot the template declares only inside a branch', () => {
    page(BranchFooted, { footer: bold });
    expect(undeclared()).toEqual([]);
  });

  it('never warns for default-slot content', () => {
    page(Plain, { '': bold });
    page(ChildrenOnly, { '': bold });
    expect(undeclared()).toEqual([]);
  });

  it('is silent for a slot a component declares it reads by hand', () => {
    page(HandReader, { fallback: bold });
    expect(undeclared()).toEqual([]);
  });

  it('is silent for a factory that declares nothing, or no template at all', () => {
    page(Undeclared, { footer: bold });
    page(RawDom, { footer: bold });
    expect(undeclared()).toEqual([]);
  });

  // Slot content serialized into the placeholder reaches renderChildren() as an injection.
  it('warns for a children consumer given a descriptor without slots', () => {
    const box = el('box', 'r1');
    const footer = el('i', undefined, { slot: 'footer' });
    box.append(el('b'), footer);
    __applyBindings(
      frag(box),
      [{ t: 'comp', pid: 'r1', tag: 'Card', props: {} }],
      { Card: ChildrenOnly } as Ctx
    );
    expect(undeclared()).toEqual([message('Card', 'footer')]);
  });

  it('reads the slots of a runtime-compiled child', () => {
    const Footed = () =>
      jit('<section><slot></slot><slot name="footer"></slot></section>', {});
    const Bare = () => jit('<section><slot></slot></section>', {});
    page(Footed, { footer: bold }, 'Footed');
    page(Bare, { footer: bold }, 'Bare');
    expect(undeclared()).toEqual([message('Bare', 'footer')]);
  });
});
