import { describe, it, expect, vi, afterEach } from 'vitest';
import { effect, signal } from '@pithyjs/signals';
import { __applyBindings } from '../src/runtime/applyBindings';
import { html } from '../src/runtime/html';
import { renderChildren } from '../src/compile/renderChildren';
import { drainDestroyCallbacks } from '../src/runtime/onDestroy';
import {
  registerDirectiveBinder,
  unregisterDirectiveBinder,
  type DirectiveBinder,
} from '../src/compile/binds/directiveRegistry';
import {
  collectUnhandledSSRRenderCrashes,
  resetSSRRenderCrashes,
} from '../src/compile/ssrCrashes';
import type { ChildFactory, Desc } from '../src/runtime/bindings/types';
import { frag, el, comment } from './applyBindings-helpers';

// BUG-120: a boundary outside the slot receiver must catch a crash in slotted content.

type Err = ReturnType<typeof signal<Error | null>>;

function Boom(): never {
  throw new Error('boom');
}

function RuntimePanel() {
  return html('<div class="panel"><slot></slot></div>', {});
}

function BuildPanel() {
  const div = el('div', 'b1', { class: 'panel' });
  div.append(comment('slot:'));
  return __applyBindings(frag(div), [{ t: 'proj', pid: 'p1', name: '' }], {});
}

/** Takes its children through `renderChildren()`, as ui-kit's Button does. */
function Wrap() {
  const children = renderChildren();
  const span = document.createElement('span');
  span.className = 'wrap';
  span.appendChild(children.el);
  return { el: span, destroy: children.destroy };
}

interface Shape {
  name: string;
  /** Runtime template inside the boundary, before the fallback. */
  template: string;
  /** The same content as build descriptors: the page's component and its slot. */
  tag: string;
  slot: ChildFactory;
  /** Receiver placeholders that must not come back when the boundary resets. */
  hosts: string[];
  /** What the receivers render, which must be back once it resets. */
  rendered: string[];
}

const boomSlot: ChildFactory = ctx =>
  __applyBindings(
    frag(el('boom', 's1')),
    [{ t: 'comp', pid: 's1', tag: 'Boom', props: {} }],
    ctx,
    false
  );

const wrapSlot: ChildFactory = ctx =>
  __applyBindings(
    frag(el('wrap', 's2')),
    [{ t: 'comp', pid: 's2', tag: 'Wrap', props: {}, slots: { '': boomSlot } }],
    ctx,
    false
  );

const SHAPES: Shape[] = [
  // Control: no receiver between the boundary and the crash.
  {
    name: 'Boom',
    template: '<Boom></Boom>',
    tag: 'Boom',
    slot: boomSlot,
    hosts: [],
    rendered: [],
  },
  ...(['RuntimePanel', 'BuildPanel'] as const).flatMap(panel => [
    {
      name: `${panel} > Boom`,
      template: `<${panel}><Boom></Boom></${panel}>`,
      tag: panel,
      slot: boomSlot,
      hosts: [panel.toLowerCase()],
      rendered: ['div.panel'],
    },
    {
      name: `${panel} > Wrap > Boom`,
      template: `<${panel}><Wrap><Boom></Boom></Wrap></${panel}>`,
      tag: panel,
      slot: wrapSlot,
      hosts: [panel.toLowerCase(), 'wrap'],
      rendered: ['div.panel', 'span.wrap'],
    },
  ]),
  {
    name: 'Wrap > Boom',
    template: '<Wrap><Boom></Boom></Wrap>',
    tag: 'Wrap',
    slot: boomSlot,
    hosts: ['wrap'],
    rendered: ['span.wrap'],
  },
];

const components = { Boom, RuntimePanel, BuildPanel, Wrap };

function runtimePage(shape: Shape, err: Err) {
  return html(
    `<div @error="err">${shape.template}<b @fallback>caught</b></div>`,
    {
      err,
      ...components,
      __importedIdentifiers: new Set(Object.keys(components)),
    }
  );
}

function buildPage(shape: Shape, err: Err) {
  const div = el('div', 'b1');
  const fallback = document.createElement('b');
  fallback.setAttribute('data-fallback', '');
  fallback.textContent = 'caught';
  div.append(el(shape.tag.toLowerCase(), 'c1'), fallback);
  const descriptors: Desc[] = [
    { t: 'error', pid: 'b1', expr: 'err' },
    {
      t: 'comp',
      pid: 'c1',
      tag: shape.tag,
      props: {},
      slots: { '': shape.slot },
    },
  ];
  return __applyBindings(frag(div), descriptors, { err, ...components });
}

afterEach(() => {
  drainDestroyCallbacks();
});

const cases = SHAPES.flatMap(shape =>
  (['runtime', 'build'] as const).flatMap(page =>
    [false, true].map(ssr => [shape.name, page, ssr, shape] as const)
  )
);

describe('a boundary outside the slot receiver (BUG-120)', () => {
  it.each(cases)(
    '%s: a %s-compiled page catches the crash (SSR %s)',
    (_name, page, ssr, shape) => {
      const g = globalThis as Record<string, unknown>;
      const wasSSR = g.__PITHY_SSR__;
      g.__PITHY_SSR__ = ssr;
      resetSSRRenderCrashes();
      const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const err = signal<Error | null>(null);
        const out = (page === 'runtime' ? runtimePage : buildPage)(shape, err);
        const host = document.createElement('div');
        host.appendChild(out.el);

        expect(err()?.message).toBe('boom');
        const fallback = host.querySelector('b')!;
        expect(fallback.style.display).toBe('');
        expect(host.querySelector('boom')).toBeNull();
        expect(errors).not.toHaveBeenCalled();
        expect(
          collectUnhandledSSRRenderCrashes().map(c => c.error.message)
        ).toEqual([]);

        err.set(null);
        expect(fallback.style.display).toBe('none');
        for (const tag of shape.hosts)
          expect(host.querySelector(tag), `raw <${tag}>`).toBeNull();
        for (const sel of shape.rendered)
          expect(host.querySelector(sel), sel).not.toBeNull();
        out.destroy();
      } finally {
        errors.mockRestore();
        resetSSRRenderCrashes();
        if (wasSSR === undefined) delete g.__PITHY_SSR__;
        else g.__PITHY_SSR__ = wasSSR;
      }
    }
  );
});

describe('content a renderChildren() host takes, after its boundary caught a crash', () => {
  // Whether the host wraps it is unknown while it renders: unwrapped, the
  // content's own active boundary would stay visible, so its fallback is built.
  it("builds the fallback of the content's own active boundary", () => {
    const made: string[] = [];
    const Probe = () => {
      made.push('probe');
      return { el: document.createElement('i'), destroy: () => {} };
    };
    /** Crashes in its own template, then takes its children. */
    function CrashFirst() {
      __applyBindings(
        frag(el('boom', 'w1')),
        [{ t: 'comp', pid: 'w1', tag: 'Boom', props: {} }],
        { Boom }
      );
      return Wrap();
    }
    // `<div @error="inner"><i @fallback><Probe /></i></div>`, `inner` already set
    const content: ChildFactory = ctx => {
      const div = el('div', 'd1');
      const fallback = el('i', 'f1', { 'data-fallback': '' });
      fallback.append(el('probe', 'i2'));
      div.append(fallback);
      return __applyBindings(
        frag(div),
        [
          { t: 'error', pid: 'd1', expr: 'inner' },
          { t: 'comp', pid: 'i2', tag: 'Probe', props: {} },
        ],
        ctx,
        false
      );
    };
    // A receiver whose own boundary holds its `<slot>` directly.
    const Shell = () => {
      const section = el('section', 'b1');
      section.append(comment('slot:'), el('b', 'f2', { 'data-fallback': '' }));
      return __applyBindings(
        frag(section),
        [
          { t: 'error', pid: 'b1', expr: 'err' },
          { t: 'proj', pid: 'p1', name: '' },
        ],
        { err }
      );
    };
    const err = signal<Error | null>(null);
    const inner = signal<Error | null>(new Error('inner'));
    const slot: ChildFactory = ctx =>
      __applyBindings(
        frag(el('crashfirst', 's1')),
        [
          {
            t: 'comp',
            pid: 's1',
            tag: 'CrashFirst',
            props: {},
            slots: { '': content },
          },
        ],
        ctx,
        false
      );
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const out = __applyBindings(
        frag(el('shell', 'r1')),
        [
          {
            t: 'comp',
            pid: 'r1',
            tag: 'Shell',
            props: {},
            slots: { '': slot },
          },
        ],
        { Shell, CrashFirst, Boom, Probe, inner }
      );

      expect(err()?.message).toBe('boom');
      expect(made).toEqual(['probe']);
      out.destroy();
    } finally {
      errors.mockRestore();
    }
  });
});

describe('siblings after the crash in slot content (BUG-120)', () => {
  function Boom2(): never {
    throw new Error('boom2');
  }
  const made: string[] = [];
  function Probe() {
    made.push('probe');
    return { el: document.createElement('i'), destroy: () => {} };
  }
  const all = { ...components, Boom2, Probe };

  it.each(
    ['Wrap', 'RuntimePanel', 'BuildPanel'].flatMap(receiver =>
      [false, true].map(nested => [receiver, nested] as const)
    )
  )(
    'a runtime page with <%s> builds none of them (parent boundary: %s)',
    (receiver, nested) => {
      const g = globalThis as Record<string, unknown>;
      const wasSSR = g.__PITHY_SSR__;
      g.__PITHY_SSR__ = true;
      resetSSRRenderCrashes();
      made.length = 0;
      const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const err = signal<Error | null>(null);
        const parent = signal<Error | null>(null);
        const inner = `<div @error="err"><${receiver}><Boom></Boom><Probe></Probe><Boom2></Boom2></${receiver}><b @fallback>caught</b></div>`;
        const out = html(
          nested
            ? `<section @error="parent">${inner}<em @fallback>parent</em></section>`
            : inner,
          {
            err,
            parent,
            ...all,
            __importedIdentifiers: new Set(Object.keys(all)),
          }
        );
        expect(err()?.message).toBe('boom');
        expect(parent()).toBeNull();
        expect(made).toEqual([]);
        expect(errors).not.toHaveBeenCalled();
        expect(
          collectUnhandledSSRRenderCrashes().map(c => c.error.message)
        ).toEqual([]);
        out.destroy();
      } finally {
        errors.mockRestore();
        resetSSRRenderCrashes();
        if (wasSSR === undefined) delete g.__PITHY_SSR__;
        else g.__PITHY_SSR__ = wasSSR;
      }
    }
  );
});

describe('a receiver that returns renderChildren() as is (BUG-120)', () => {
  /** Puts its children in its own place, unwrapped. */
  const Inner = () => renderChildren();
  function Oops(): never {
    throw new Error('oops');
  }
  const made: string[] = [];
  function Last() {
    made.push('last');
    const button = document.createElement('button');
    return { el: button, destroy: () => {} };
  }

  /** The same page as build descriptors. */
  function buildPage(ctx: Record<string, unknown>, forward = false) {
    const content: ChildFactory = c => {
      const div = el('div', 'd1');
      const fallback = el('i', 'f1', { 'data-fallback': '' });
      fallback.append(el('oops', 'x2'), el('last', 'x3'));
      div.append(el('boom', 'x1'), fallback);
      return __applyBindings(
        frag(div),
        [
          { t: 'error', pid: 'd1', expr: 'innerErr' },
          { t: 'comp', pid: 'x1', tag: 'Boom', props: {} },
          { t: 'comp', pid: 'x2', tag: 'Oops', props: {} },
          { t: 'comp', pid: 'x3', tag: 'Last', props: {} },
        ],
        c,
        false
      );
    };
    const innerSlot: ChildFactory = c =>
      __applyBindings(
        frag(el('inner', 's1', forward ? { 'data-testid': 'x' } : {})),
        [
          {
            t: 'comp',
            pid: 's1',
            tag: 'Inner',
            props: {},
            slots: { '': content },
          },
          ...(forward
            ? [{ t: 'event', pid: 's1', event: 'click', expr: 'tap()' } as Desc]
            : []),
        ],
        c,
        false
      );
    const div = document.createElement('div');
    div.append(el('shell', 'r1'));
    return __applyBindings(
      frag(div),
      [
        {
          t: 'comp',
          pid: 'r1',
          tag: 'Shell',
          props: {},
          slots: { '': innerSlot },
        },
      ],
      ctx
    );
  }

  it.each(
    (['runtime', 'build'] as const).flatMap(shell =>
      (['runtime', 'build'] as const).map(page => [shell, page] as const)
    )
  )(
    "builds the rest of a nested fallback that stays visible beside a %s-compiled receiver's (%s page)",
    (shell, page) => {
      made.length = 0;
      const outerErr = signal<Error | null>(null);
      const innerErr = signal<Error | null>(null);
      const Shell = () => {
        if (shell === 'runtime')
          return html(
            '<section @error="outerErr"><slot></slot><b @fallback>outer fallback</b></section>',
            { outerErr }
          );
        const section = el('section', 'b1');
        section.append(
          comment('slot:'),
          el('b', 'f2', { 'data-fallback': '' })
        );
        return __applyBindings(
          frag(section),
          [
            { t: 'error', pid: 'b1', expr: 'outerErr' },
            { t: 'proj', pid: 'p1', name: '' },
          ],
          { outerErr }
        );
      };
      const ctx = { Shell, Inner, Boom, Oops, Last, innerErr };
      const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const out =
          page === 'runtime'
            ? html(
                '<div><Shell><Inner><div @error="innerErr"><Boom></Boom><i @fallback><Oops></Oops><Last></Last></i></div></Inner></Shell></div>',
                { ...ctx, __importedIdentifiers: new Set(Object.keys(ctx)) }
              )
            : buildPage(ctx);
        const host = document.createElement('div');
        host.appendChild(out.el);
        expect(innerErr()?.message).toBe('boom');
        expect(outerErr()?.message).toBe('oops');
        expect(made).toEqual(['last']);
        expect(host.querySelector('last')).toBeNull();
        expect(host.querySelector('i button')).not.toBeNull();
        out.destroy();
      } finally {
        errors.mockRestore();
      }
    }
  );
  it.each(['runtime', 'build'] as const)(
    'keeps a visible nested boundary that is the receiver root, with its forwarded bindings (%s page)',
    page => {
      let taps = 0;
      const outerErr = signal<Error | null>(null);
      const innerErr = signal<Error | null>(null);
      const Shell = () =>
        html(
          '<section @error="outerErr"><slot></slot><b @fallback>outer fallback</b></section>',
          { outerErr }
        );
      const ctx = {
        Shell,
        Inner,
        Boom,
        Oops,
        Last,
        innerErr,
        tap: () => taps++,
      };
      const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const out =
          page === 'runtime'
            ? html(
                '<div><Shell><Inner data-testid="x" @click="tap()"><div @error="innerErr"><Boom></Boom><i @fallback><Oops></Oops><Last></Last></i></div></Inner></Shell></div>',
                { ...ctx, __importedIdentifiers: new Set(Object.keys(ctx)) }
              )
            : buildPage(ctx, true);
        const host = document.createElement('div');
        host.appendChild(out.el);
        expect(outerErr()?.message).toBe('oops');
        const inner = () =>
          host.querySelector<HTMLElement>('section > [data-testid="x"]');
        expect(inner()).not.toBeNull();

        outerErr.set(null);
        expect(inner()).not.toBeNull();
        inner()!.click();
        expect(taps).toBe(1);
        out.destroy();
      } finally {
        errors.mockRestore();
      }
    }
  );
});

describe('forwarded bindings on a receiver its boundary hid during its render (BUG-120)', () => {
  it.each(['runtime', 'build'] as const)(
    'work once a %s-compiled page resets the boundary',
    page => {
      let clicks = 0;
      const err = signal<Error | null>(null);
      const title = signal('t1');
      const ctx = {
        err,
        title,
        onClick: () => clicks++,
        ...components,
      };
      const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        let out: { el: Node; destroy: () => void };
        if (page === 'runtime') {
          out = html(
            '<div @error="err"><Wrap @click="onClick()" [title]="title()" [class.active]="true"><Boom></Boom></Wrap><b @fallback>caught</b></div>',
            { ...ctx, __importedIdentifiers: new Set(Object.keys(components)) }
          );
        } else {
          const div = el('div', 'b1');
          const fallback = document.createElement('b');
          fallback.setAttribute('data-fallback', '');
          div.append(el('wrap', 'c1'), fallback);
          out = __applyBindings(
            frag(div),
            [
              { t: 'error', pid: 'b1', expr: 'err' },
              {
                t: 'comp',
                pid: 'c1',
                tag: 'Wrap',
                props: {},
                slots: { '': boomSlot },
              },
              { t: 'event', pid: 'c1', event: 'click', expr: 'onClick()' },
              { t: 'bound', pid: 'c1', attr: 'title', expr: 'title()' },
              { t: 'class', pid: 'c1', name: 'active', expr: 'true' },
            ],
            ctx
          );
        }
        const host = document.createElement('div');
        host.appendChild(out.el);
        expect(err()?.message).toBe('boom');

        err.set(null);
        const wrap = host.querySelector<HTMLElement>('span.wrap')!;
        expect(wrap).not.toBeNull();
        wrap.click();
        expect(clicks).toBe(1);
        expect(wrap.title).toBe('t1');
        title.set('t2');
        expect(wrap.title).toBe('t2');
        expect(wrap.classList.contains('active')).toBe(true);
        out.destroy();
      } finally {
        errors.mockRestore();
      }
    }
  );

  it('cleans up the receiver when a forwarded directive binder throws', () => {
    const tick = signal(0);
    let runs = 0;
    let destroyed = 0;
    function Counted() {
      effect(() => {
        tick();
        runs++;
      });
      const wrap = Wrap();
      return {
        el: wrap.el,
        destroy: () => {
          destroyed++;
          wrap.destroy();
        },
      };
    }
    const reject: DirectiveBinder = root => {
      if (root.querySelector('[data-fail-bind]'))
        throw new Error('binder failed');
    };
    registerDirectiveBinder(reject);
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const ctx = { err: signal<Error | null>(null), Counted, Boom };
      expect(() =>
        html(
          '<div @error="err"><Counted data-fail-bind=""><Boom></Boom></Counted><b @fallback>caught</b></div>',
          { ...ctx, __importedIdentifiers: new Set(['Counted', 'Boom']) }
        )
      ).toThrow('binder failed');
      expect(runs).toBe(1);
      expect(destroyed).toBe(1);
      tick.set(1);
      expect(runs).toBe(1);
    } finally {
      unregisterDirectiveBinder(reject);
      errors.mockRestore();
    }
  });
});
