import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { duplicateSlotMessage } from '@pithyjs/compiler';
import { __applyBindings } from '../src/runtime/applyBindings';
import { drainDestroyCallbacks } from '../src/runtime/onDestroy';
import { buildCommentMap } from '../src/runtime/bindings/helpers';
import { resetDuplicateSlotWarnings } from '../src/compile/contentProjection';
import type { Desc, ChildFactory } from '../src/runtime/bindings/types';
import { frag, el, comment } from './applyBindings-helpers';

// BUG-185: two `<slot>`s of one name in one build-compiled template.

type Ctx = Record<string, unknown>;

const tag = (name: string, content: string) => () => {
  const f = document.createDocumentFragment();
  const node = document.createElement(name);
  node.textContent = content;
  f.appendChild(node);
  return { el: f, destroy: () => {} };
};

const bold: ChildFactory = ctx =>
  __applyBindings(frag(el('b')), [], ctx, false) as ReturnType<ChildFactory>;

/** `<section><slot>…</slot><hr><slot>…</slot></section>` as codegen emits it. */
function receiver(anchors: [string, string], descs: Desc[]) {
  return (_props: unknown) => {
    const section = el('section');
    section.append(comment(anchors[0]), el('hr'), comment(anchors[1]));
    return __applyBindings(frag(section), descs, {});
  };
}

function page(component: unknown, slots?: Record<string, ChildFactory>) {
  const out = __applyBindings(
    frag(el('twice', 'r1')),
    [
      {
        t: 'comp',
        pid: 'r1',
        tag: 'Twice',
        props: {},
        ...(slots ? { slots } : {}),
      },
    ],
    { Twice: component } as Ctx
  );
  const host = document.createElement('div');
  host.appendChild(out.el);
  return { host, destroy: out.destroy };
}

const html = (host: Element) =>
  host.innerHTML.replace(/<!--[^>]*-->/g, '').replace(/ data-pid="[^"]*"/g, '');

let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  resetDuplicateSlotWarnings();
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  warn.mockRestore();
  drainDestroyCallbacks();
});

const dupWarnings = () =>
  warn.mock.calls
    .map(args => String(args[0]))
    .filter(m => m.includes('has more than one'));

describe('buildCommentMap', () => {
  it('keeps the first of two anchors with one text', () => {
    const first = comment('slot:');
    const second = comment('slot:');
    const map = buildCommentMap(frag(first, el('hr'), second));
    expect(map.get('slot:')).toBe(first);
  });
});

describe('__applyBindings — duplicate slots', () => {
  const markedReceiver = () =>
    receiver(
      ['slot:', 'slot-dup:p2'],
      [
        { t: 'proj', pid: 'p1', name: '', fallback: tag('i', 'fb1') },
        {
          t: 'proj',
          pid: 'p2',
          name: '',
          dup: true,
          fallback: tag('i', 'fb2'),
        },
      ]
    );
  const marked = markedReceiver();

  it('gives the slot marked dup only its fallback, at its own anchor', () => {
    const { host } = page(marked, { '': bold });
    expect(html(host)).toBe('<section><b></b><hr><i>fb2</i></section>');
  });

  it('shows each fallback when given nothing', () => {
    const { host } = page(marked);
    expect(html(host)).toBe('<section><i>fb1</i><hr><i>fb2</i></section>');
  });

  it('warns once per template, naming the component and the slot', () => {
    page(marked, { '': bold });
    page(marked, { '': bold });
    expect(dupWarnings()).toEqual([
      `[PithyJS] ${duplicateSlotMessage('Twice', '')}`,
    ]);
  });

  it('warns for each of two components rendered under one tag', () => {
    page(marked, { '': bold });
    page(markedReceiver(), { '': bold });
    expect(dupWarnings()).toHaveLength(2);
  });

  it('warns for each of two components called directly', () => {
    marked({});
    markedReceiver()({});
    expect(dupWarnings()).toEqual([
      `[PithyJS] ${duplicateSlotMessage('component', '')}`,
      `[PithyJS] ${duplicateSlotMessage('component', '')}`,
    ]);
  });

  it('warns for each direct render that shares one context', () => {
    const scope = {};
    const descs: Desc[] = [
      { t: 'proj', pid: 'p1', name: '' },
      { t: 'proj', pid: 'p2', name: '', dup: true },
      { t: 'proj', pid: 'p3', name: '', dup: true },
    ];
    const Direct = () => {
      const section = el('section');
      section.append(
        comment('slot:'),
        comment('slot-dup:p2'),
        comment('slot-dup:p3')
      );
      return __applyBindings(frag(section), descs, scope);
    };
    Direct();
    Direct();
    expect(dupWarnings()).toHaveLength(2);
  });

  // Descriptors from a codegen that does not mark duplicates.
  const unmarked = receiver(
    ['slot:a', 'slot:a'],
    [
      { t: 'proj', pid: 'p1', name: 'a', fallback: tag('i', 'fb1') },
      { t: 'proj', pid: 'p2', name: 'a', fallback: tag('i', 'fb2') },
    ]
  );

  it('mounts unmarked duplicates at the first anchor, once', () => {
    const { host } = page(unmarked, { a: bold });
    expect(html(host)).toBe('<section><b></b><hr></section>');
  });

  it('never mounts a second fallback at the first anchor', () => {
    const { host } = page(unmarked);
    expect(html(host)).toBe('<section><i>fb1</i><hr></section>');
  });

  // Called as a function, the template has no slot map.
  const direct = (component: (p: unknown) => { el: Node }) => {
    const host = document.createElement('div');
    host.appendChild(component({}).el);
    return host;
  };

  it('shows each fallback when called directly', () => {
    expect(html(direct(marked))).toBe(
      '<section><i>fb1</i><hr><i>fb2</i></section>'
    );
  });

  it('never mounts a second fallback at the first anchor when called directly', () => {
    expect(html(direct(unmarked))).toBe('<section><i>fb1</i><hr></section>');
  });
});
