import { describe, it, expect, vi, afterEach } from 'vitest';
import { signal } from '@pithyjs/signals';
import { __applyBindings } from '../src/runtime/applyBindings';
import { html } from '../src/runtime/html';
import {
  readChildPayload,
  renderChildren,
} from '../src/compile/renderChildren';
import { onDestroy, drainDestroyCallbacks } from '../src/runtime/onDestroy';
import { pithyGlobals } from '../src/types/globals';
import {
  collectUnhandledSSRRenderCrashes,
  resetSSRRenderCrashes,
} from '../src/compile/ssrCrashes';
import type { ChildFactory } from '../src/runtime/bindings/types';
import type { SlotMap } from '../src/compile/contentProjection';
import { frag, el, comment } from './applyBindings-helpers';

type Ctx = Record<string, unknown>;

/** What codegen emits for `<b>{{ n() }}</b>` as slot content. */
const boldSlot: ChildFactory = ctx => {
  const b = el('b', 's1');
  b.appendChild(document.createTextNode('{{ n() }}'));
  return __applyBindings(
    frag(b),
    [{ t: 'interp', pid: 's1', parts: [{ e: 'n()' }] }],
    ctx,
    false
  );
};

const slotMap = (): SlotMap =>
  pithyGlobals().__pithyComponentContext!.__slotMap!;

/** A child that hands its slot map to the test instead of mounting it. */
function capturingChild(seen: { slots?: SlotMap }) {
  return () => {
    seen.slots = slotMap();
    return { el: document.createElement('section'), destroy: () => {} };
  };
}

function render(slots: Record<string, ChildFactory>, ctx: Ctx) {
  return __applyBindings(
    frag(el('child', 'r1')),
    [{ t: 'comp', pid: 'r1', tag: 'Child', props: {}, slots }],
    ctx
  );
}

afterEach(() => {
  drainDestroyCallbacks();
});

describe('__applyBindings — slot factories', () => {
  // @codex:example pithy.runtime.apply-bindings
  it('renders fresh, bound content on every mount, owned by that mount', () => {
    const seen: { slots?: SlotMap } = {};
    const n = signal(1);
    render({ '': boldSlot }, { Child: capturingChild(seen), n });

    const first: (() => void)[] = [];
    const a = seen.slots!.get('')!(first);
    const second: (() => void)[] = [];
    const b = seen.slots!.get('')!(second);

    expect(a.firstChild).not.toBe(b.firstChild);
    expect(a.textContent).toBe('1');
    for (const dispose of first) dispose();
    n.set(2);
    expect(a.textContent).toBe('1');
    expect(b.textContent).toBe('2');
  });

  it('never renders a slot nobody mounts', () => {
    const factory = vi.fn(boldSlot);
    const Child = () => ({
      el: document.createElement('section'),
      destroy: () => {},
    });

    render({ fallback: factory }, { Child, n: signal(1) });

    expect(factory).not.toHaveBeenCalled();
  });

  it("binds against the parent's context, not the rendering child's", () => {
    let content: DocumentFragment | undefined;
    const Child = () => {
      const own = pithyGlobals().__pithyComponentContext!;
      own.k = () => 'child';
      own.m = () => 'child';
      content = slotMap().get('')!([]);
      return { el: document.createElement('section'), destroy: () => {} };
    };
    const slot: ChildFactory = ctx => {
      const i = el('i', 's1');
      i.appendChild(document.createTextNode('{{ k() }} {{ typeof m }}'));
      return __applyBindings(
        frag(i),
        [
          {
            t: 'interp',
            pid: 's1',
            parts: [{ e: 'k()' }, { s: ' ' }, { e: 'typeof m' }],
          },
        ],
        ctx,
        false
      );
    };

    render({ '': slot }, { Child, k: () => 'parent' });

    expect(content!.textContent).toBe('parent undefined');
  });

  it("leaves the child's pending onDestroy() callbacks to the child", () => {
    const ran: string[] = [];
    const Inner = () => {
      onDestroy(() => ran.push('inner'));
      return __applyBindings(frag(el('i')), [], {});
    };
    const slot: ChildFactory = ctx =>
      __applyBindings(
        frag(el('inner', 's1')),
        [{ t: 'comp', pid: 's1', tag: 'Inner', props: {} }],
        ctx,
        false
      );
    const slotDisposers: (() => void)[] = [];
    const Child = () => {
      onDestroy(() => ran.push('child'));
      slotMap().get('')!(slotDisposers);
      return __applyBindings(frag(el('section')), [], {});
    };

    const page = render({ '': slot }, { Child, Inner });
    for (const dispose of slotDisposers) dispose();
    expect(ran).toEqual(['inner']);
    page.destroy();
    expect(ran).toEqual(['inner', 'child']);
  });
});

describe('__applyBindings — slot content under the receiver', () => {
  function Boom(): never {
    throw new Error('boom');
  }
  function Oops(): never {
    throw new Error('fallback boom');
  }
  /** `<strong>normal</strong><Boom />` */
  const boomSlot: ChildFactory = ctx =>
    __applyBindings(
      frag(el('strong'), el('boom', 's1')),
      [{ t: 'comp', pid: 's1', tag: 'Boom', props: {} }],
      ctx,
      false
    );
  type Shell = (err: ReturnType<typeof signal<Error | null>>) => () => unknown;
  const TEMPLATE =
    '<section @error="err"><slot></slot><b @fallback>caught</b></section>';
  const jitShell: Shell = err => () => html(TEMPLATE, { err });
  const aotShell: Shell = err => () => {
    const section = el('section', 'b1');
    const fallback = document.createElement('b');
    fallback.setAttribute('data-fallback', '');
    fallback.textContent = 'caught';
    section.append(comment('slot:'), fallback);
    return __applyBindings(
      frag(section),
      [
        { t: 'error', pid: 'b1', expr: 'err' },
        { t: 'proj', pid: 'p1', name: '' },
      ],
      { err }
    );
  };
  const receivers = [
    ['runtime', false, jitShell],
    ['runtime', true, jitShell],
    ['build', false, aotShell],
    ['build', true, aotShell],
  ] as const;

  function page(
    Shell: () => unknown,
    slot: ChildFactory,
    ctx: Ctx = {},
    more: Record<string, ChildFactory> = {}
  ) {
    const host = document.createElement('div');
    const out = __applyBindings(
      frag(el('shell', 'r1')),
      [
        {
          t: 'comp',
          pid: 'r1',
          tag: 'Shell',
          props: {},
          slots: { '': slot, ...more },
        },
      ],
      { Shell, Boom, Oops, ...ctx }
    );
    host.appendChild(out.el);
    return { host, out };
  }

  /** Element children a viewer sees: hidden content leaves only comments. */
  const visible = (host: Element) =>
    Array.from(host.querySelector('section')!.children)
      .filter(c => (c as HTMLElement).style.display !== 'none')
      .map(c => c.tagName.toLowerCase());

  function inMode(ssr: boolean, run: () => void, unhandled: string[] = []) {
    const g = globalThis as Record<string, unknown>;
    const wasSSR = g.__PITHY_SSR__;
    g.__PITHY_SSR__ = ssr;
    resetSSRRenderCrashes();
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      run();
      expect(
        collectUnhandledSSRRenderCrashes().map(c => c.error.message)
      ).toEqual(unhandled);
    } finally {
      spy.mockRestore();
      resetSSRRenderCrashes();
      if (wasSSR === undefined) delete g.__PITHY_SSR__;
      else g.__PITHY_SSR__ = wasSSR;
    }
  }

  it.each(receivers)(
    "routes a slotted crash to a %s-compiled receiver's boundary, hiding the slot (SSR %s)",
    (_, ssr, shell) =>
      inMode(ssr, () => {
        const err = signal<Error | null>(null);
        const { host, out } = page(shell(err), boomSlot);

        expect(err()?.message).toBe('boom');
        expect(visible(host)).toEqual(['b']);

        err.set(null);
        expect(visible(host)).toEqual(['strong', 'boom']);
        const section = host.querySelector('section')!;
        expect(section.lastElementChild!.tagName).toBe('B');
        out.destroy();
      })
  );

  const footerSlot: ChildFactory = ctx =>
    __applyBindings(frag(el('i')), [], ctx, false);
  const TWO_SLOTS =
    '<section @error="err"><slot></slot><hr><slot name="footer"></slot><b @fallback>caught</b></section>';
  const twoSlotReceivers = [
    [
      'runtime',
      false,
      (err: Parameters<Shell>[0]) => () => html(TWO_SLOTS, { err }),
    ],
    [
      'runtime',
      true,
      (err: Parameters<Shell>[0]) => () => html(TWO_SLOTS, { err }),
    ],
    ...[false, true].map(
      ssr =>
        [
          'build',
          ssr,
          (err: Parameters<Shell>[0]) => () => {
            const section = el('section', 'b1');
            const fallback = document.createElement('b');
            fallback.setAttribute('data-fallback', '');
            section.append(
              comment('slot:'),
              document.createElement('hr'),
              comment('slot:footer'),
              fallback
            );
            return __applyBindings(
              frag(section),
              [
                { t: 'error', pid: 'b1', expr: 'err' },
                { t: 'proj', pid: 'p1', name: '' },
                { t: 'proj', pid: 'p2', name: 'footer' },
              ],
              { err }
            );
          },
        ] as const
    ),
  ] as const;

  it.each(twoSlotReceivers)(
    'restores a later slot an earlier slot hid, in order, under a %s-compiled receiver (SSR %s)',
    (_, ssr, shell) =>
      inMode(ssr, () => {
        const err = signal<Error | null>(null);
        const { host, out } = page(
          shell(err),
          boomSlot,
          {},
          {
            footer: footerSlot,
          }
        );

        expect(err()?.message).toBe('boom');
        expect(visible(host)).toEqual(['b']);

        err.set(null);
        expect(visible(host)).toEqual(['strong', 'boom', 'hr', 'i']);
        out.destroy();
      })
  );

  describe('after a crash replaced the slot with the fallback', () => {
    let made: string[] = [];
    const First = () => {
      made.push('first');
      throw new Error('first');
    };
    const Second = () => {
      made.push('second');
      throw new Error('second');
    };
    const slotOf =
      (...tags: string[]): ChildFactory =>
      ctx =>
        __applyBindings(
          frag(...tags.map((tag, i) => el(tag.toLowerCase(), `s${i}`))),
          tags.map((tag, i) => ({
            t: 'comp' as const,
            pid: `s${i}`,
            tag,
            props: {},
          })),
          ctx,
          false
        );

    it.each(receivers)(
      'builds no later component of that slot, %s-compiled receiver (SSR %s)',
      (_, ssr, shell) =>
        inMode(ssr, () => {
          made = [];
          const err = signal<Error | null>(null);
          const { host, out } = page(shell(err), slotOf('First', 'Second'), {
            First,
            Second,
          });

          expect(made).toEqual(['first']);
          expect(err()?.message).toBe('first');
          expect(visible(host)).toEqual(['b']);
          out.destroy();
        })
    );

    it.each(twoSlotReceivers)(
      'builds no component of a later slot, %s-compiled receiver (SSR %s)',
      (_, ssr, shell) =>
        inMode(ssr, () => {
          made = [];
          const err = signal<Error | null>(null);
          const { host, out } = page(
            shell(err),
            slotOf('First'),
            { First, Second },
            { footer: slotOf('Second') }
          );

          expect(made).toEqual(['first']);
          expect(err()?.message).toBe('first');
          expect(visible(host)).toEqual(['b']);
          out.destroy();
        })
    );
  });

  it.each(receivers)(
    "routes a crash two slots deep to the outer %s-compiled receiver's boundary (SSR %s)",
    (_, ssr, shell) =>
      inMode(ssr, () => {
        const Inner = () => {
          const article = el('article');
          article.appendChild(comment('slot:'));
          return __applyBindings(
            frag(article),
            [{ t: 'proj', pid: 'p1', name: '' }],
            {}
          );
        };
        const innerSlot: ChildFactory = ctx =>
          __applyBindings(
            frag(el('inner', 's0')),
            [
              {
                t: 'comp',
                pid: 's0',
                tag: 'Inner',
                props: {},
                slots: { '': boomSlot },
              },
            ],
            ctx,
            false
          );
        const err = signal<Error | null>(null);
        const { host, out } = page(shell(err), innerSlot, { Inner });

        expect(err()?.message).toBe('boom');
        expect(visible(host)).toEqual(['b']);
        out.destroy();
      })
  );

  /** `<div @error="innerErr"><Boom /><i @fallback><Oops /><Last /></i></div>` */
  const guarded: ChildFactory = ctx => {
    const div = el('div', 'd1');
    const fallback = document.createElement('i');
    fallback.setAttribute('data-fallback', '');
    fallback.append(el('oops', 's2'), el('last', 's3'));
    div.append(el('boom', 's1'), fallback);
    return __applyBindings(
      frag(div),
      [
        { t: 'error', pid: 'd1', expr: 'innerErr' },
        { t: 'comp', pid: 's1', tag: 'Boom', props: {} },
        { t: 'comp', pid: 's2', tag: 'Oops', props: {} },
        { t: 'comp', pid: 's3', tag: 'Last', props: {} },
      ],
      ctx,
      false
    );
  };

  it.each(
    receivers.flatMap(([name, ssr, shell]) => [
      [name, ssr, 'retry', shell] as const,
      [name, ssr, 'throw', shell] as const,
    ])
  )(
    "escalates from an active boundary in slot content to the %s-compiled receiver's (SSR %s), then renders the rest of its visible fallback (%s)",
    (_, ssr, last, shell) =>
      inMode(
        ssr,
        () => {
          const Last = () => {
            if (last === 'throw') throw new Error('last');
            return { el: document.createElement('button'), destroy() {} };
          };
          const innerErr = signal<Error | null>(null);
          const err = signal<Error | null>(null);
          const { host, out } = page(shell(err), guarded, { innerErr, Last });

          expect(innerErr()?.message).toBe('boom');
          expect(err()?.message).toBe('fallback boom');
          // An active nested boundary stays visible beside the outer fallback.
          expect(visible(host)).toEqual(['div', 'b']);
          expect(!!host.querySelector('button')).toBe(last === 'retry');
          out.destroy();
        },
        ssr && last === 'throw' ? ['last'] : []
      )
  );

  it.each([
    [
      'runtime',
      () => (err: Parameters<Shell>[0]) => () =>
        html(
          '<section @error="err"><p><slot></slot></p><b @fallback>caught</b></section>',
          { err }
        ),
    ],
    [
      'build',
      () => (err: Parameters<Shell>[0]) => () => {
        const section = el('section', 'b1');
        const p = document.createElement('p');
        p.appendChild(comment('slot:'));
        const fallback = document.createElement('b');
        fallback.setAttribute('data-fallback', '');
        section.append(p, fallback);
        return __applyBindings(
          frag(section),
          [
            { t: 'error', pid: 'b1', expr: 'err' },
            { t: 'proj', pid: 'p1', name: '' },
          ],
          { err }
        );
      },
    ],
  ] as const)(
    'builds nothing more in a nested fallback a wrapper hid, %s-compiled receiver',
    (_, make) =>
      inMode(false, () => {
        let built = 0;
        const Last = () => {
          built++;
          return { el: document.createElement('button'), destroy() {} };
        };
        const err = signal<Error | null>(null);
        const { host, out } = page(make()(err), guarded, {
          innerErr: signal<Error | null>(null),
          Last,
        });

        expect(err()?.message).toBe('fallback boom');
        expect(visible(host)).toEqual(['b']);
        expect(built).toBe(0);
        out.destroy();
      })
  );

  /** A build-compiled slot component: `<article><slot/></article>`, or a bare `<slot/>`. */
  const slotComponent = (wrapped: boolean) => () => {
    const anchor = comment('slot:');
    const root = wrapped ? el('article') : anchor;
    if (wrapped) root.appendChild(anchor);
    return __applyBindings(
      frag(root),
      [{ t: 'proj', pid: 'p1', name: '' }],
      {}
    );
  };
  /** `content` wrapped in `depth` levels of `<Inner>`. */
  const throughInner =
    (content: ChildFactory, depth: number): ChildFactory =>
    ctx =>
      depth === 0
        ? content(ctx)
        : __applyBindings(
            frag(el('inner', `n${depth}`)),
            [
              {
                t: 'comp',
                pid: `n${depth}`,
                tag: 'Inner',
                props: {},
                slots: { '': throughInner(content, depth - 1) },
              },
            ],
            ctx,
            false
          );

  it.each(
    receivers.flatMap(([name, ssr, shell]) =>
      [true, false].flatMap(wrapped =>
        [1, 2].map(depth => [name, ssr, wrapped, depth, shell] as const)
      )
    )
  )(
    "resolves a nested fallback's visibility through slot components, %s-compiled receiver (SSR %s, wrapped %s, depth %s)",
    (_, ssr, wrapped, depth, shell) => {
      let built = 0;
      const Last = () => {
        built++;
        throw new Error('last');
      };
      inMode(
        ssr,
        () => {
          const err = signal<Error | null>(null);
          const { host, out } = page(shell(err), throughInner(guarded, depth), {
            innerErr: signal<Error | null>(null),
            Last,
            Inner: slotComponent(wrapped),
          });

          expect(err()?.message).toBe('fallback boom');
          // A wrapper hides the nested boundary; bare, it stays visible.
          expect(visible(host)).toEqual(wrapped ? ['b'] : ['div', 'b']);
          expect(built).toBe(wrapped ? 0 : 1);
          out.destroy();
        },
        ssr && !wrapped ? ['last'] : []
      );
    }
  );

  /** A build-compiled slot component with its own boundary: `<aside @error><slot/><em @fallback/></aside>`, optionally in an `<article>`. */
  const guardComponent = (wrapped: boolean) => () => {
    const aside = el('aside', 'g1');
    const fallback = document.createElement('em');
    fallback.setAttribute('data-fallback', '');
    aside.append(comment('slot:'), fallback);
    const root = wrapped ? el('article') : aside;
    if (wrapped) root.appendChild(aside);
    return __applyBindings(
      frag(root),
      [
        { t: 'error', pid: 'g1', expr: 'midErr' },
        { t: 'proj', pid: 'p1', name: '' },
      ],
      { midErr: signal<Error | null>(null) }
    );
  };
  /** `<div @error="leafErr"><First /><i @fallback><Oops /><Last /><Final /></i></div>` */
  const leafGuarded: ChildFactory = ctx => {
    const div = el('div', 'd1');
    const fallback = document.createElement('i');
    fallback.setAttribute('data-fallback', '');
    fallback.append(el('oops', 's2'), el('last', 's3'), el('final', 's4'));
    div.append(el('first', 's1'), fallback);
    return __applyBindings(
      frag(div),
      [
        { t: 'error', pid: 'd1', expr: 'leafErr' },
        { t: 'comp', pid: 's1', tag: 'First', props: {} },
        { t: 'comp', pid: 's2', tag: 'Oops', props: {} },
        { t: 'comp', pid: 's3', tag: 'Last', props: {} },
        { t: 'comp', pid: 's4', tag: 'Final', props: {} },
      ],
      ctx,
      false
    );
  };
  /** `content` in `<Guard>`, itself optionally in `<Inner>`. */
  const throughGuard =
    (content: ChildFactory, inner: boolean): ChildFactory =>
    ctx => {
      const guard: ChildFactory = c =>
        __applyBindings(
          frag(el('guard', 'g0')),
          [
            {
              t: 'comp',
              pid: 'g0',
              tag: 'Guard',
              props: {},
              slots: { '': content },
            },
          ],
          c,
          false
        );
      return inner ? throughInner(guard, 1)(ctx) : guard(ctx);
    };

  it.each(
    receivers.flatMap(([name, ssr, shell]) =>
      [true, false].flatMap(guardWrapped =>
        (['none', 'bare', 'wrapped'] as const).map(
          inner => [name, ssr, guardWrapped, inner, shell] as const
        )
      )
    )
  )(
    "resolves visibility across a slot component's own boundary, %s-compiled receiver (SSR %s, Guard wrapped %s, Inner %s)",
    (_, ssr, guardWrapped, inner, shell) => {
      const made: string[] = [];
      const thrower = (name: string) => () => {
        made.push(name);
        throw new Error(name);
      };
      const hidden = guardWrapped || inner === 'wrapped';
      inMode(
        ssr,
        () => {
          const err = signal<Error | null>(null);
          const { host, out } = page(
            shell(err),
            throughGuard(leafGuarded, inner !== 'none'),
            {
              leafErr: signal<Error | null>(null),
              First: thrower('first'),
              Oops: thrower('oops'),
              Last: thrower('last'),
              Final: thrower('final'),
              Guard: guardComponent(guardWrapped),
              Inner: slotComponent(inner === 'wrapped'),
            }
          );

          expect(err()?.message).toBe('last');
          expect(made).toEqual(
            hidden
              ? ['first', 'oops', 'last']
              : ['first', 'oops', 'last', 'final']
          );
          expect(visible(host)).toEqual(hidden ? ['b'] : ['aside', 'b']);
          out.destroy();
        },
        ssr && !hidden ? ['final'] : []
      );
    }
  );

  it("does not construct a slotted component again from the receiver's binder", () => {
    let made = 0;
    function Child({ value = 'default' }: { value?: string }) {
      made++;
      const child = document.createElement('child');
      child.textContent = value;
      return { el: child, destroy() {} };
    }
    const childSlot: ChildFactory = ctx =>
      __applyBindings(
        frag(el('child', 's1')),
        [
          {
            t: 'comp',
            pid: 's1',
            tag: 'Child',
            props: { value: "'expected'" },
          },
        ],
        ctx,
        false
      );
    const Shell = () => html('<section><slot></slot></section>', {});
    const host = document.createElement('div');
    const out = __applyBindings(
      frag(el('shell', 'r1')),
      [
        {
          t: 'comp',
          pid: 'r1',
          tag: 'Shell',
          props: {},
          slots: { '': childSlot },
        },
      ],
      { Shell, Child }
    );
    host.appendChild(out.el);

    expect(made).toBe(1);
    expect(host.querySelector('child')!.textContent).toBe('expected');
    out.destroy();
  });
});

describe('renderChildren — a build-compiled default slot', () => {
  it('renders the slot afresh on each call and disposes it on destroy', () => {
    const n = signal(1);
    let calls: ReturnType<typeof renderChildren>[] = [];
    const Child = () => {
      calls = [renderChildren(), renderChildren()];
      return { el: document.createElement('section'), destroy: () => {} };
    };

    render({ '': boldSlot }, { Child, n });

    const [a, b] = calls;
    expect(a.el.textContent).toBe('1');
    expect(b.el.textContent).toBe('1');
    a.destroy();
    n.set(2);
    expect(a.el.textContent).toBe('1');
    expect(b.el.textContent).toBe('2');
  });

  it('is announced by readChildPayload() as `slot`, with no AST or factory', () => {
    let payload: ReturnType<typeof readChildPayload> | undefined;
    const Child = () => {
      payload = readChildPayload();
      return { el: document.createElement('section'), destroy: () => {} };
    };

    render({ '': boldSlot }, { Child, n: signal(1) });

    expect(payload!.slot).toBeTypeOf('function');
    expect(payload!.astNodes).toBeUndefined();
    expect(payload!.factory).toBeUndefined();
    expect(payload!.projected).toBeUndefined();
  });

  it.each([
    ['img', false],
    ['b', false],
    ['img', true],
    ['b', true],
  ])(
    'mounts and removes a fallback that is a single <%s> (another window: %s)',
    (tag, foreign) => {
      const main = document.createElement('main');
      main.append(document.createComment('slot:example'));
      const fragment = document.createDocumentFragment();
      fragment.append(main);
      // happy-dom shares element classes between windows, so swap this one's.
      if (foreign) vi.stubGlobal('HTMLElement', class {});
      const destroyed = vi.fn();
      const { destroy } = __applyBindings(
        fragment,
        [
          {
            t: 'proj',
            pid: 'p',
            name: 'example',
            fallback: () => {
              const el = document.createElement(tag);
              if (tag === 'b') el.textContent = 'text';
              expect(el instanceof HTMLElement).toBe(!foreign);
              return { el, destroy: destroyed };
            },
          },
        ],
        {}
      );
      expect(main.querySelectorAll(tag)).toHaveLength(1);
      destroy();
      expect(main.children).toHaveLength(0);
      expect(destroyed).toHaveBeenCalledTimes(1);
      vi.unstubAllGlobals();
    }
  );
});
