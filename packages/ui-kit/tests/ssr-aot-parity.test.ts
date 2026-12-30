// @ts-expect-error -- jsdom ships no types
import { JSDOM } from 'jsdom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { html, lazy, onDestroy } from '@pithyjs/core';
import { effect, onCleanup, signal } from '@pithyjs/signals';
import {
  boundaryForElement,
  registerBoundary,
} from '../../core/src/compile/binds/bindErrorBoundary';
import { ErrorBoundary } from '../src/structural/ErrorBoundary';
import { For } from '../src/structural/For';
import {
  collectUnhandledSSRRenderCrashes,
  resetSSRRenderCrashes,
} from '../../core/src/compile/ssrCrashes';
import {
  createParity,
  mount,
  unmount,
  type Rendered,
  type Scope,
} from './helpers/aotParity';

// B4 PR 1: what an AOT-compiled template renders on the server. Expected
// values are the client's, not JIT's server render, which has its own bugs.
const g = globalThis as { __PITHY_SSR__?: boolean };
let log: string[];

const node = (tag: string, text: string) => {
  const el = document.createElement(tag);
  el.textContent = text;
  return el;
};
let skeletons: string[] = [];
const Skeleton = (): Rendered => {
  skeletons.push('create');
  return { el: node('b', 'SK'), destroy: () => skeletons.push('destroy') };
};
const Row = ({ label }: { label?: unknown }): Rendered => ({
  el: node('b', String(label)),
  destroy: () => {},
});
const Boom = (): Rendered => {
  throw new Error('boom');
};
const parity = createParity({ Boom, Row });
/** A component whose own AOT template is `template`. */
const childOf = (template: string, scope: Scope) => () =>
  parity.renderAot(template, scope);

/** Text of what is not hidden by `display: none`. */
function visible(host: Element): string {
  const copy = host.cloneNode(true) as Element;
  copy
    .querySelectorAll<HTMLElement>('[style]')
    .forEach(el => el.style.display === 'none' && el.remove());
  return (copy.textContent ?? '').replace(/\s+/g, ' ').trim();
}

/** The HTML parsed as a page, which moves elements their parent cannot contain. */
const reparsed = (host: Element): Element =>
  new JSDOM(host.innerHTML).window.document.body;

/** happy-dom holds an observer's callback weakly, so a GC would stop it. */
const keepObservers = () =>
  vi.stubGlobal(
    'WeakRef',
    class<T> {
      constructor(private target: T) {}
      deref = () => this.target;
    }
  );

function onServer<T>(fn: () => T): T {
  g.__PITHY_SSR__ = true;
  try {
    return fn();
  } finally {
    delete g.__PITHY_SSR__;
  }
}
/** What would fail the route; a held crash counts only in server mode. */
const crashes = () => onServer(() => collectUnhandledSSRRenderCrashes());
const server = (template: string, scope: Scope) =>
  onServer(() => mount(parity.renderAot(template, scope)));
const client = (template: string, scope: Scope) =>
  mount(parity.renderAot(template, scope));

describe.each([true, false])('AOT on the server, DEV %s', dev => {
  beforeEach(() => {
    vi.stubEnv('DEV', dev);
    log = [];
    skeletons = [];
    resetSSRRenderCrashes();
    for (const level of ['error', 'warn'] as const)
      vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
        log.push(`${level}: ${String(args[0])}`);
      });
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    resetSSRRenderCrashes();
  });

  describe('@defer (BUG-240)', () => {
    const load = vi.fn(() => new Promise<never>(() => {}));
    const scope = (on: boolean) => ({
      C: lazy(load as never, { key: `ssr-${Math.random()}` }),
      on: () => on,
      Skeleton,
    });
    beforeEach(() => {
      load.mockClear();
    });

    const slots =
      '<p slot="placeholder">Loading</p><p slot="error">Failed</p></div>';
    it.each([
      ['visible', `<div @defer="visible" @load="C">${slots}`, true, 'Loading'],
      [
        'visible, text',
        `<div @defer="visible" @load="C" @placeholder="'wait'"></div>`,
        true,
        'wait',
      ],
      [
        'when, false',
        `<div @defer="when" @when="on()" @load="C">${slots}`,
        false,
        '',
      ],
      [
        'when, false, text',
        `<div @defer="when" @when="on()" @load="C" @placeholder="'wait'"></div>`,
        false,
        '',
      ],
      [
        'when, true',
        `<div @defer="when" @when="on()" @load="C">${slots}`,
        true,
        '',
      ],
      [
        'when, true, high priority',
        `<div @defer="when" @when="on()" @load="C" @defer-priority="high">${slots}`,
        true,
        '',
      ],
    ])('%s', async (_name, template, on, text) => {
      const host = server(`<main>${template}</main>`, scope(on));
      expect(visible(host)).toBe(text);
      await new Promise(resolve => setTimeout(resolve, 0));
      expect(visible(host)).toBe(text);
      expect(load).not.toHaveBeenCalled();
      expect(log).toEqual([]);
    });

    it('creates and destroys a component placeholder once', () => {
      const host = server(
        '<main><div @defer="visible" @load="C" @placeholder="Skeleton"></div></main>',
        scope(true)
      );
      expect(visible(host)).toBe('SK');
      expect(skeletons).toEqual(['create']);
      unmount(host);
      expect(skeletons).toEqual(['create', 'destroy']);
    });
  });

  describe('@for', () => {
    const xs = [
      { k: 1, n: 'first' },
      { k: 2, n: 'middle' },
      { k: 1, n: 'last' },
    ];
    const rows = (host: Element) =>
      Array.from(host.querySelectorAll('p'), p => p.textContent?.trim());
    const duplicate = '[PithyJS] ⚠️ Duplicate @for key "1" on <p>';

    it('renders one row per key, from the last item, as the client does (BUG-170)', () => {
      const template =
        '<main><p @for="(x, i) of xs" track="x.k">{{ x().n }}/{{ i() }}/{{ count() }}</p></main>';
      const want = ['middle/1/3', 'last/2/3'];
      expect(rows(server(template, { xs }))).toEqual(want);
      expect(rows(client(template, { xs }))).toEqual(want);
      const warning = `warn: ${duplicate}`;
      expect(log).toEqual(dev ? [warning, warning] : []);
    });

    // The client reuses the first instance, and a plain prop is a snapshot.
    it('gives a plain prop the last item, where the client keeps the first', () => {
      const template =
        '<main><p @for="x of xs" track="x.k"><Row label="x().n"></Row>/{{ x().n }}</p></main>';
      expect(rows(server(template, { xs }))).toEqual([
        'middle/middle',
        'last/last',
      ]);
      expect(rows(client(template, { xs }))).toEqual([
        'middle/middle',
        'first/last',
      ]);
    });

    it('never renders a skipped duplicate, so it cannot fail the route', () => {
      const template =
        '<main><p @for="x of us" track="x.k"><b @if="x().user.show">{{ x().n }}</b></p></main>';
      const us = xs.map((x, i) => ({
        ...x,
        user: i === 0 ? null : { show: true },
      }));
      expect(rows(server(template, { us }))).toEqual(['middle', 'last']);
      expect(rows(client(template, { us }))).toEqual([]);

      const kept = us.map((x, i) => ({
        ...x,
        user: i === 2 ? null : { show: true },
      }));
      expect(() => server(template, { us: kept })).toThrow(/show/);
    });

    it.each([
      ['a string', '<i @for="x of items">r</i>', { items: 'abc' }, 'warn'],
      ['null', '<i @for="x of items">r</i>', { items: null }, 'warn'],
      [
        'a collection that throws',
        '<i @for="x of user.items">r</i>',
        { user: null },
        'error',
      ],
      [
        'a track that throws',
        '<i @for="x of items" track="user.id">r</i>',
        { items: [1, 2], user: null },
        'error',
      ],
    ])('renders no rows for %s (BUG-242)', (_name, loop, scope, level) => {
      const template = `<main>a<p @if="on()">b${loop}c</p>d${loop}e</main>`;
      const all = { ...scope, on: () => true };
      expect(visible(server(template, all))).toBe('abcde');
      expect(crashes()).toEqual([]);
      const logged = log.splice(0);
      expect(visible(client(template, all))).toBe('abcde');
      if (dev) expect(logged).toEqual(log);
      else expect(log).toEqual([]);
      // An export must not lose a list silently, in production either.
      expect(logged.map(line => line.split(':')[0])).toEqual(
        dev || level === 'error' ? [level, level] : []
      );
    });
  });

  describe('@for, unusual arrays', () => {
    const holed = (last: unknown) => {
      const xs: unknown[] = ['a'];
      xs[2] = last;
      return xs;
    };
    const template =
      '<main><p @for="(x, i) of xs" track="x">{{ i() }}{{ x() }}</p></main>';
    const rows = (host: Element) =>
      Array.from(host.querySelectorAll('p'), p => p.textContent);

    it.each([
      ['a hole', holed('c'), ['0a', '1undefined', '2c']],
      [
        'a hole and undefined',
        holed(undefined),
        ['0a', '1undefined', '2undefined'],
      ],
      ['undefined twice', [undefined, undefined], ['1undefined']],
    ])('keeps the client rows for %s', (_name, xs, want) => {
      expect(rows(server(template, { xs }))).toEqual(want);
      expect(rows(client(template, { xs }))).toEqual(want);
    });

    it('renders no rows when an item cannot be read again', () => {
      const once = () => {
        let reads = 0;
        return Object.defineProperty(['a'], 0, {
          get() {
            if (++reads === 2) throw new Error('second read');
            return 'a';
          },
        });
      };
      expect(rows(server(template, { xs: once() }))).toEqual([]);
      expect(rows(client(template, { xs: once() }))).toEqual([]);
    });

    it('reports a failed track without a duplicate warning', () => {
      const xs = [{ k: 1 }, { k: 1 }, null];
      server('<main><p @for="x of xs" track="x.k">r</p></main>', { xs });
      expect(log).toEqual(['error: [AOT @for] update failed:']);
    });

    it('keeps a hole when the client updates, and when every item is one', () => {
      const xs = signal<unknown[]>(['a', 'b']);
      const live = client(template.replace('of xs', 'of xs()'), { xs });
      xs.set(holed('b'));
      expect(rows(live)).toEqual(['0a', '1undefined', '2b']);
      const moved: unknown[] = ['b', 'a'];
      moved[3] = 'c';
      xs.set(moved);
      expect(rows(live)).toEqual(['0b', '1a', '2undefined', '3c']);
      const empty = { xs: Array(3) };
      expect(rows(server(template, empty))).toEqual(['2undefined']);
      expect(rows(client(template, empty))).toEqual(['2undefined']);
    });

    it('keys an array subclass by index, whatever its iterator does', () => {
      class LatestFirst extends Array<{ id: number; n: string }> {
        *[Symbol.iterator](): ArrayIterator<{ id: number; n: string }> {
          for (let i = this.length - 1; i >= 0; i--) yield this[i];
        }
      }
      const list = (...ids: number[]) => {
        const out = new LatestFirst();
        ids.forEach((id, i) => (out[i] = { id, n: `${id}${i}` }));
        return out;
      };
      const { renderAot, renderJit } = createParity({ Row });
      const repeated =
        '<main><p @for="x of xs" track="x.id">{{ x().n }}</p></main>';
      const moving =
        '<main><p @for="x of xs()" track="x.id"><Row label="x().id"></Row></p></main>';
      for (const render of [renderAot, renderJit]) {
        const host = mount(render(repeated, { xs: list(1, 1, 2) }));
        expect(rows(host)).toEqual(['11', '22']);
        const xs = signal(list(1, 2, 3));
        const live = mount(render(moving, { xs }));
        xs.set(list(2, 3, 1));
        expect(rows(live)).toEqual(['2', '3', '1']);
      }
      expect(rows(server(repeated, { xs: list(1, 1, 2) }))).toEqual([
        '11',
        '22',
      ]);
    });

    it('does not call an item that is a function when a row updates', () => {
      const call = vi.fn(() => ({ label: 'WRONG' }));
      const row = (label: string) =>
        Object.assign(() => call(), { k: 1, label });
      const template =
        '<main><p @for="x of xs()" track="x.k">{{ x().label }}</p></main>';
      const { renderAot, renderJit } = createParity({});
      for (const render of [renderAot, renderJit]) {
        const xs = signal([row('start')]);
        const host = mount(render(template, { xs }));
        xs.set([row('first'), row('last')]);
        expect(rows(host)).toEqual(['last']);
      }
      expect(call).not.toHaveBeenCalled();
    });

    it('keeps the last item of a key when the client updates too', () => {
      const xs = signal([{ k: 1, n: 'a' }]);
      const host = client(
        '<main><p @for="x of xs()" track="x.k">{{ x().n }}</p></main>',
        { xs }
      );
      xs.set([
        { k: 1, n: 'c' },
        { k: 2, n: 'd' },
        { k: 1, n: 'e' },
      ]);
      expect(rows(host)).toEqual(['d', 'e']);
    });
  });

  describe('what a failed render leaves behind', () => {
    const caught = (tag: string) =>
      `<main>T<div @error="err">${tag}<p @fallback>caught</p></div></main>`;
    const under = (
      parent: 'renderAot' | 'renderJit',
      components: Record<string, unknown>,
      tag: string
    ) => {
      const p = createParity(components);
      return onServer(() =>
        mount(p[parent](caught(tag), { err: signal<Error | null>(null) }))
      );
    };
    const users = () => [{ user: { show: true } }, { user: null }];
    const parents = ['renderAot', 'renderJit'] as const;

    it.each(parents)(
      '%s: a crash in a discarded row does not fail a handled route',
      parent => {
        const Child = childOf(
          '<section><div @for="x of xs"><p @if="x().user.show"><Boom></Boom></p></div></section>',
          { xs: users() }
        );
        const Outer = () =>
          createParity({ Child }).renderAot('<div><Child></Child></div>', {});
        for (const [components, tag] of [
          [{ Child }, '<Child></Child>'],
          [{ Outer }, '<Outer></Outer>'],
        ] as const) {
          expect(visible(under(parent, components, tag))).toBe('Tcaught');
          expect(crashes()).toEqual([]);
        }
      }
    );

    it('still reports a sibling, a portaled and a fallback crash', () => {
      const Child = childOf(
        '<section><p @for="x of xs"><i @if="x().user.show">x</i></p></section>',
        { xs: users() }
      );
      const Portal = () => {
        document.body.append(parity.renderAot('<b><Boom></Boom></b>', {}).el);
        throw new Error('portal');
      };
      const messages = () => crashes().map(c => c.error.message);
      const { renderAot } = createParity({ Boom, Child, Portal });
      const render = (template: string) =>
        onServer(() =>
          mount(renderAot(template, { err: signal<Error | null>(null) }))
        );
      render('<main><Boom></Boom><Child></Child></main>');
      expect(messages()).toEqual(['boom', expect.stringMatching(/show/)]);
      render(
        '<main><div @error="err"><Child></Child><p @fallback><Boom></Boom></p></div></main>'
      );
      expect(messages()).toEqual(['boom']);
      render(
        '<main><div @error="err"><Portal></Portal><p @fallback>caught</p></div></main>'
      );
      expect(messages()).toEqual(['boom']);
      document.body.querySelectorAll('body > b').forEach(el => el.remove());
    });

    it.each(
      parents.flatMap(parent => [
        [parent, 'before', true],
        [parent, 'after', true],
        [parent, 'never', false],
      ])
    )(
      '%s: a crash moved to a detached node counts if the node reaches the page (%s)',
      (parent, when, placed) => {
        const aside = document.createElement('aside');
        const Portal = () => {
          const { el } = parity.renderAot(
            '<section><Boom></Boom></section>',
            {}
          );
          aside.append(el);
          throw new Error('portal');
        };
        const Persist = () => ({ el: aside, destroy: () => {} });
        const p = createParity({ Portal, Persist });
        const persist = placed ? '<Persist></Persist>' : '';
        const portal =
          '<div @error="err"><Portal></Portal><p @fallback>caught</p></div>';
        const host = onServer(() =>
          mount(
            p[parent as 'renderAot'](
              `<main>${when === 'before' ? portal + persist : persist + portal}</main>`,
              { err: signal<Error | null>(null) }
            )
          )
        );
        expect(visible(host)).toBe('caught');
        expect(host.querySelectorAll('boom')).toHaveLength(placed ? 1 : 0);
        expect(crashes().map(c => c.error.message)).toEqual(
          placed ? ['boom'] : []
        );
      }
    );

    it.each(
      parents.flatMap(parent => [
        [parent, true] as const,
        [parent, false] as const,
      ])
    )(
      '%s: a crash staged in the failed tag counts if a sibling publishes it (%s)',
      (parent, placed) => {
        const aside = document.createElement('aside');
        const ref = signal<HTMLElement | null>(null);
        const Portal = () => {
          const { el } = parity.renderAot(
            '<section><Boom></Boom></section>',
            {}
          );
          aside.append(el);
          ref()?.firstElementChild?.append(aside);
          throw new Error('portal');
        };
        const Persist = () => ({ el: aside, destroy: () => {} });
        const err = signal<Error | null>(null);
        const host = onServer(() =>
          mount(
            createParity({ Portal, Persist })[parent](
              `<main><div @error="err"><div @ref="ref"><Portal></Portal></div><p @fallback>caught</p></div>${placed ? '<Persist></Persist>' : ''}</main>`,
              { err, ref }
            )
          )
        );
        expect(visible(host)).toBe('caught');
        expect(err()?.message).toBe('portal');
        expect(host.querySelectorAll('boom')).toHaveLength(placed ? 1 : 0);
        expect(crashes().map(c => c.error.message)).toEqual(
          placed ? ['boom'] : []
        );
      }
    );

    it.each(parents)(
      '%s: a crash left in the failed tag is part of its failure',
      parent => {
        const Outer = () => {
          const ref = signal<HTMLElement | null>(null);
          const Stage = () => {
            const { el } = parity.renderAot('<i><Boom></Boom></i>', {});
            ref()?.firstElementChild?.append(el);
            throw new Error('stage');
          };
          return createParity({ Stage }).renderAot(
            '<div><p @ref="ref"><Stage></Stage></p></div>',
            { ref }
          );
        };
        const render = (template: string) => {
          const err = signal<Error | null>(null);
          onServer(() =>
            mount(createParity({ Outer })[parent](template, { err }))
          );
          return [err()?.message, crashes().map(c => c.error.message)];
        };
        expect(render('<main><Outer></Outer></main>')).toEqual([
          undefined,
          ['stage'],
        ]);
        expect(
          render(
            '<main><div @error="err"><Outer></Outer><p @fallback>caught</p></div></main>'
          )
        ).toEqual(['stage', []]);
      }
    );

    it('releases the rows of a ui-kit <For> whose later row fails', () => {
      const other = signal(0);
      const seen = { runs: 0, destroyed: 0 };
      const Tracked = (): Rendered => {
        onDestroy(() => seen.destroyed++);
        effect(() => {
          other();
          seen.runs++;
        });
        return parity.renderAot('<b>t</b>', {});
      };
      const Child = () =>
        createParity({ For, Tracked }).renderAot(
          `<div><For list="xs" as="'x'"><section @if="true"><b @if="x().user.show">ok</b></section><Tracked></Tracked></For></div>`,
          { xs: signal(users()) }
        );
      const host = under('renderAot', { Child }, '<Child></Child>');
      expect(visible(host)).toBe('Tcaught');
      expect(seen).toEqual({ runs: 1, destroyed: 1 });
      other.set(1);
      expect(seen.runs).toBe(1);
    });

    it('releases a ui-kit <ErrorBoundary> whose content fails', () => {
      const roots: Element[] = [];
      const setAttribute = Element.prototype.setAttribute;
      vi.spyOn(Element.prototype, 'setAttribute').mockImplementation(function (
        this: Element,
        name: string,
        value: string
      ) {
        if (value === '__errorSignal') roots.push(this);
        return setAttribute.call(this, name, value);
      });
      const Child = () =>
        createParity({ ErrorBoundary }).renderAot(
          '<div><ErrorBoundary><div @switch="1"><p @case="1"><i @if="user.show">x</i></p></div><p slot="fallback">inner</p></ErrorBoundary></div>',
          { user: null }
        );
      const host = under('renderAot', { Child }, '<Child></Child>');
      expect(visible(host)).toBe('Tcaught');
      expect(roots).toHaveLength(1);
      expect(boundaryForElement(roots[0])).toBeNull();
    });
  });

  describe('@defer placeholders', () => {
    const C = lazy((() => new Promise(() => {})) as never, { key: 'ssr-ph' });
    const lazyOf = () => ({
      CompiledLazy: ({ load }: { load?: unknown }) =>
        parity.renderAot(
          '<div @defer="visible" @load="load"><slot name="placeholder"></slot><slot name="error"></slot></div>',
          { load }
        ),
      Skeleton,
    });
    const parents = ['renderAot', 'renderJit'] as const;
    const failing = (): Rendered =>
      parity.renderAot(
        '<section @if="true"><i @if="user.show">x</i>OK</section>',
        { user: null }
      );

    it.each(
      parents.flatMap(parent => [
        [
          parent,
          'a component',
          '<Skeleton slot="placeholder"></Skeleton>',
          'SK',
        ],
        [
          parent,
          'a loop',
          '<b @for="x of xs" slot="placeholder">SK{{ x() }}</b>',
          'SK1SK2SK3',
        ],
      ])
    )('%s: projects %s', (parent, _name, child, want) => {
      const p = createParity(lazyOf());
      const template = `<main><CompiledLazy load="C">${child}<p slot="error">Failed</p></CompiledLazy></main>`;
      const render = () =>
        visible(
          mount(p[parent as 'renderAot'](template, { C, xs: [1, 2, 3] }))
        );
      expect(onServer(render)).toBe(want);
      expect(render()).toBe(want);
    });

    it.each([
      [
        'a component written in the host',
        '<div @defer="visible" @load="C"><Skeleton slot="placeholder"></Skeleton>rest</div>',
        'SK',
      ],
      [
        'its own placeholder, not a nested one',
        '<div @defer="visible" @load="C"><div @defer="visible" @load="C"><p slot="placeholder">inner</p></div><p slot="placeholder">outer</p></div>',
        'outer',
      ],
    ])('shows %s', (_name, template, want) => {
      const p = createParity({ Skeleton });
      const render = () =>
        visible(mount(p.renderAot(`<main>${template}</main>`, { C })));
      expect(onServer(render)).toBe(want);
      expect(render()).toBe(want);
    });

    it('needs no lazy handle: another copy of core may have made it', () => {
      expect(
        visible(
          server(
            '<main><div @defer="visible" @load="C"><p slot="placeholder">Loading</p><p slot="error">Failed</p></div></main>',
            { C: { load: () => {} } }
          )
        )
      ).toBe('Loading');
    });

    it.each(parents)('%s: a failing component is not swallowed', parent => {
      const Child = childOf(
        '<div><div @defer="visible" @load="C" @placeholder="failing"></div></div>',
        { C, failing }
      );
      const p = createParity({ Child });
      const render = (template: string) =>
        onServer(() =>
          visible(
            mount(p[parent](template, { err: signal<Error | null>(null) }))
          )
        );
      expect(
        render(
          '<main>T<div @error="err"><Child></Child><p @fallback>caught</p></div></main>'
        )
      ).toBe('Tcaught');
      expect(crashes()).toEqual([]);
      render('<main>T<Child></Child></main>');
      expect(crashes().map(c => c.tag)).toEqual(['failing']);
    });

    it('gives the fallback of its own template the error', () => {
      const host = server(
        '<main><div @error="err"><div @defer="visible" @load="C" @placeholder="failing"></div><p @fallback>caught {{ err()?.message }}</p></div></main>',
        { C, failing, err: signal<Error | null>(null) }
      );
      expect(visible(host)).toMatch(/^caught .*show/);
    });

    it.each([
      ['@placeholder="Boom">', 'boom / boom'],
      ['><Boom slot="placeholder"></Boom>', 'boom / boom'],
      ['@placeholder="user.Skeleton">', /^(.*null.*) \/ \1$/],
    ])('gives a component in the fallback the error: %s', (rest, want) => {
      const Notice = ({ error }: { error?: Error | null }): Rendered => ({
        el: document.createTextNode(error?.message ?? 'not set'),
        destroy: () => {},
      });
      const { renderAot } = createParity({ Boom, Notice });
      const host = onServer(() =>
        mount(
          renderAot(
            `<main><div @error="err"><div @defer="visible" @load="C" ${rest}</div><p @fallback><Notice error="err()"></Notice> / {{ err()?.message }}</p></div></main>`,
            { C, Boom, user: null, err: signal<Error | null>(null) }
          )
        )
      );
      expect(visible(host)).toEqual(
        typeof want === 'string' ? want : expect.stringMatching(want)
      );
      expect(crashes()).toEqual([]);
    });

    it('fails the route when the placeholder expression throws', () => {
      server(
        '<main><div @defer="visible" @load="C" @placeholder="user.Skeleton"></div></main>',
        { C, user: null }
      );
      expect(crashes().map(c => c.tag)).toEqual(['user.Skeleton']);
    });

    it.each([
      ['a component', '@placeholder="Skeleton">', 'SK'],
      ['text', `@placeholder="'text'">`, 'text'],
    ])('keeps a nested @defer with its %s', (_name, rest, want) => {
      const nested = (outer: string) =>
        `<main><div @defer="${outer}" @when="false" @load="C"><div slot="placeholder" @defer="visible" @load="C" ${rest}</div></div></main>`;
      for (const render of [server, client]) {
        expect(visible(render(nested('visible'), { C, Skeleton }))).toBe(want);
        expect(visible(render(nested('when'), { C, Skeleton }))).toBe('');
      }
    });

    describe('a branch or loop as the slot stays live', () => {
      const loop =
        '<b @for="x of xs()" track="x" slot="placeholder">{{ x() }}</b>';
      const branch =
        '<Skeleton @if="xs().length" slot="placeholder"></Skeleton>';
      const inHost = (slot: string) =>
        `<main><div @defer="visible" @load="C">${slot}rest</div></main>`;
      const inLazy = (slot: string) =>
        `<main><CompiledLazy load="C">${slot}</CompiledLazy></main>`;
      it.each([
        ['a loop in the host', inHost(loop), '1', '23'],
        ['a loop in <Lazy>', inLazy(loop), '1', '23'],
        ['a branch in the host', inHost(branch), 'SK', 'SK'],
        ['a branch in <Lazy>', inLazy(branch), 'SK', 'SK'],
      ])('%s', (_name, template, one, two) => {
        const p = createParity(lazyOf());
        for (const start of [[1], []]) {
          const xs = signal<number[]>(start);
          const host = mount(p.renderAot(template, { C, xs }));
          expect(visible(host)).toBe(start.length ? one : '');
          xs.set([]);
          expect(visible(host)).toBe('');
          xs.set([2, 3]);
          expect(visible(host)).toBe(two);
          xs.set([1]);
          expect(visible(host)).toBe(one);
        }
        const xs = signal<number[]>([2, 3]);
        expect(
          visible(onServer(() => mount(p.renderAot(template, { C, xs }))))
        ).toBe(two);
      });

      it('gives way to a text placeholder while empty', () => {
        const template = `<main><div @defer="visible" @load="C" @placeholder="'text'">${loop}</div></main>`;
        for (const render of [server, client])
          expect(visible(render(template, { C, xs: signal([]) }))).toBe('text');
      });

      it('keeps the branches of a chain in the slots they name', () => {
        const template =
          '<main><div @defer="visible" @load="C"><p @if="xs().length" slot="placeholder">wait</p><p @else slot="error">failed</p></div></main>';
        for (const render of [server, client]) {
          const xs = signal<number[]>([]);
          const host = render(template, { C, xs });
          expect(visible(host)).toBe('');
          if (render === server) continue;
          for (const next of [[1], [], [2]]) {
            xs.set(next);
            expect(visible(host)).toBe(next.length ? 'wait' : '');
          }
          const filled = client(template, { C, xs: signal([1]) });
          expect(visible(filled)).toBe('wait');
        }
      });

      it('routes a mixed chain to the error slot once the load fails', async () => {
        const fails = lazy(() => Promise.reject(new Error('no')), {
          key: `ssr-mixed-${dev}`,
        });
        const xs = signal<number[]>([]);
        const host = client(
          '<main><div @defer="when" @when="true" @defer-priority="high" @load="fails"><p @if="xs().length" slot="placeholder">wait</p><p @else slot="error">failed</p></div></main>',
          { fails, xs }
        );
        await vi.waitFor(() =>
          expect(host.querySelector('[data-defer-state="error"]')).toBeTruthy()
        );
        expect(visible(host)).toBe('failed');
        xs.set([1]);
        expect(visible(host)).toBe('');
        xs.set([]);
        expect(visible(host)).toBe('failed');
      });

      it('keeps an empty branch beside a slot that shows', () => {
        const cases = [
          [
            '<b slot="placeholder">B</b><p @if="b()" slot="placeholder">A</p>',
            'B',
            'BA',
          ],
          [
            '<p @if="b()" slot="placeholder">A</p><p @if="!b()" slot="placeholder">B</p>',
            'B',
            'A',
          ],
          [
            '<div @switch="b()"><b @case="true" slot="placeholder">A</b><i @default slot="placeholder">B</i></div>',
            'B',
            'A',
          ],
          [
            '<div><b @if="b()" slot="placeholder">A</b><i @else slot="placeholder">B</i></div>',
            'B',
            'A',
          ],
        ];
        for (const [slot, off, on] of cases) {
          const template = `<main><div @defer="visible" @load="C">${slot}</div></main>`;
          for (const start of [false, true]) {
            const b = signal(start);
            const host = client(template, { C, b });
            for (const now of [start, !start, start]) {
              b.set(now);
              expect(visible(host)).toBe(now ? on : off);
              expect(visible(server(template, { C, b: signal(now) }))).toBe(
                now ? on : off
              );
            }
          }
        }
      });

      it('swaps with @placeholder as the slot fills and empties', async () => {
        keepObservers();
        for (const [rest, blank] of [
          [`"'text'"`, 'text'],
          ['"Skeleton"', 'SK'],
        ]) {
          const template = `<main><div @defer="visible" @load="C" @placeholder=${rest}>${loop}</div></main>`;
          for (const start of [[], [1, 2]]) {
            skeletons = [];
            const xs = signal<number[]>(start);
            const host = client(template, { C, Skeleton, xs });
            for (const now of [start, [], [1, 2], [], [3]]) {
              xs.set(now);
              await vi.waitFor(() =>
                expect(visible(host)).toBe(now.join('') || blank)
              );
            }
            unmount(host);
            expect(skeletons).toEqual(
              blank === 'SK' ? ['create', 'destroy'] : []
            );
          }
        }
      });

      it('keeps the cases of a @switch on the host live', () => {
        const template =
          '<main><div @defer="visible" @load="C" @switch="b()"><b @case="true" slot="placeholder">A</b><i @default slot="placeholder">B</i></div></main>';
        for (const start of [true, false]) {
          const b = signal(start);
          const host = client(template, { C, b });
          for (const now of [start, !start, start]) {
            b.set(now);
            expect(visible(host)).toBe(now ? 'A' : 'B');
            expect(visible(server(template, { C, b: signal(now) }))).toBe(
              now ? 'A' : 'B'
            );
          }
        }
      });

      it.each([
        '<b @case="true" slot="placeholder">A</b><i @default>B</i>',
        '<b @case="true">A</b><i @default>B</i>',
      ])('shows no case while @when is false: %s', cases => {
        const template = `<main><div @error="err"><Boom></Boom><div @fallback @defer="when" @when="false" @load="C" @switch="b()">${cases}</div></div></main>`;
        for (const start of [true, false]) {
          const b = signal(start);
          const err = () => signal<Error | null>(null);
          const host = client(template, { C, b, err: err() });
          for (const now of [start, !start, start]) {
            b.set(now);
            expect(visible(host)).toBe('');
            expect(
              visible(server(template, { C, b: signal(now), err: err() }))
            ).toBe('');
          }
        }
      });

      it.each(['resolves', 'rejects'])(
        'keeps the outcome when a placeholder fails to clean up, load %s',
        async end => {
          for (const from of ['setup', 'destroy', 'both']) {
            let finish = () => {};
            const slow = lazy(
              () =>
                new Promise<() => Rendered>((resolve, reject) => {
                  finish = () =>
                    end === 'rejects'
                      ? reject(new Error('load failed'))
                      : resolve(() => ({
                          el: node('u', 'done'),
                          destroy() {},
                        }));
                }),
              { key: `ssr-clean-${dev}-${end}-${from}` }
            );
            const disposed = vi.fn();
            const Sk = (): Rendered => {
              onCleanup(() => {
                disposed();
                if (from !== 'destroy') throw new Error('cleanup failed');
              });
              return {
                el: node('b', 'SK'),
                destroy() {
                  if (from !== 'setup') throw new Error('destroy failed');
                },
              };
            };
            const host = client(
              '<main><div @defer="when" @when="true" @defer-priority="high" @load="slow" @placeholder="Sk"><i slot="error">failed</i></div></main>',
              { slow, Sk }
            );
            const errors: string[] = [];
            host.addEventListener('error', event =>
              errors.push(
                (event as unknown as CustomEvent).detail.error.message
              )
            );
            await vi.waitFor(() => expect(visible(host)).toBe('SK'));
            finish();
            await vi.waitFor(() => expect(visible(host)).not.toBe('SK'));
            const failed = end === 'rejects';
            expect(visible(host)).toBe(failed ? 'failed' : 'done');
            expect(errors).toEqual(failed ? ['load failed'] : []);
            expect(disposed).toHaveBeenCalledTimes(1);
          }
        }
      );

      it('keeps the display of a component that swaps with the slot', async () => {
        keepObservers();
        const Grid = (display: string) => (): Rendered => {
          const el = node('b', 'SK');
          el.style.display = display;
          return { el, destroy: () => {} };
        };
        for (const display of ['grid', 'none'])
          for (const start of [true, false]) {
            const show = signal(start);
            const host = client(
              '<main><div @defer="visible" @load="C" @placeholder="Sk"><i @if="show()" slot="placeholder">busy</i></div></main>',
              { C, show, Sk: Grid(display) }
            );
            for (const now of [start, false, true, false]) {
              show.set(now);
              const want = now ? 'busy' : display === 'none' ? '' : 'SK';
              await vi.waitFor(() => expect(visible(host)).toBe(want));
            }
            await vi.waitFor(() =>
              expect(host.querySelector('b')?.style.display).toBe(display)
            );
          }
      });

      it.each(['resolves', 'rejects', 'is destroyed'])(
        'stops the effects of a placeholder the slot mounted, load %s',
        async end => {
          keepObservers();
          const tick = signal(0);
          const show = signal(true);
          const seen = { runs: 0, destroyed: 0 };
          let finish = () => {};
          const slow = lazy(
            () =>
              new Promise<() => Rendered>((resolve, reject) => {
                finish = () =>
                  end === 'rejects'
                    ? reject(new Error('no'))
                    : resolve(() => ({
                        el: node('u', 'done'),
                        destroy: () => {},
                      }));
              }),
            { key: `ssr-slow-${dev}-${end}` }
          );
          const Sk = (): Rendered => {
            onDestroy(() => seen.destroyed++);
            effect(() => {
              tick();
              seen.runs++;
            });
            return parity.renderAot('<b>SK</b>', {});
          };
          const host = client(
            '<main><div @defer="when" @when="true" @defer-priority="high" @load="slow" @placeholder="Sk"><b @if="show()" slot="placeholder">busy</b></div></main>',
            { slow, show, Sk }
          );
          await vi.waitFor(() => expect(visible(host)).toBe('busy'));
          show.set(false);
          await vi.waitFor(() => expect(visible(host)).toBe('SK'));
          expect(seen).toEqual({ runs: 1, destroyed: 0 });
          if (end === 'is destroyed') unmount(host);
          else {
            finish();
            await vi.waitFor(() => expect(visible(host)).not.toBe('SK'));
          }
          tick.set(1);
          expect(seen).toEqual({ runs: 1, destroyed: 1 });
        }
      );

      it('stops the effects of a placeholder that renders nothing', () => {
        const tick = signal(0);
        const runs = vi.fn();
        const Sk = () => {
          effect(() => runs(tick()));
          return null;
        };
        client(
          '<main><div @defer="visible" @load="C" @placeholder="Sk"></div></main>',
          { C, Sk }
        );
        tick.set(1);
        expect(runs).toHaveBeenCalledTimes(1);
      });

      it('shows a component whose text starts empty', () => {
        const compiled = lazyOf();
        for (const template of [
          '<main><div @defer="visible" @load="C"><Label slot="placeholder"></Label></div></main>',
          '<main><CompiledLazy load="C"><Label slot="placeholder"></Label></CompiledLazy></main>',
        ])
          for (const start of ['', '  ', 'wait']) {
            const message = signal(start);
            const Label = (): Rendered => {
              const el = document.createTextNode('');
              return { el, destroy: effect(() => void (el.data = message())) };
            };
            const p = createParity({ ...compiled, Label });
            const host = mount(p.renderAot(template, { C }));
            expect(visible(host)).toBe(start.trim());
            message.set('loading');
            expect(visible(host)).toBe('loading');
          }
      });
    });

    // Parsed as a browser does, which moves an element its parent cannot contain.
    it('needs no element that a table or a paragraph cannot contain', () => {
      const inside = (tag: string, defer: string, slots: string) =>
        `<main><div @error="err"><p>ok</p><${tag} @fallback ${defer} @load="C">${slots}</${tag}></div></main>`;
      const rows =
        '<tr slot="placeholder"><td>loading</td></tr><tr slot="error"><td>error</td></tr>';
      const table = (defer: string) =>
        `<main><table @error="err"><tbody><tr><td>ok</td></tr></tbody><tbody @fallback ${defer} @load="C">${rows}</tbody></table></main>`;
      const text =
        '<b slot="placeholder">loading</b>plain<i slot="error">error</i>';
      const visibleDefer = '@defer="visible"';
      const when = '@defer="when" @when="false"';
      for (const [template, want] of [
        [table(visibleDefer), 'loading'],
        [table(when), ''],
        [inside('p', visibleDefer, text), 'loading'],
        [inside('p', when, text), ''],
        [
          `<main><table><tbody ${visibleDefer} @load="C"><tr slot="placeholder" @for="x of [1, 2]"><td>r{{ x() }}</td></tr><tr slot="error"><td>error</td></tr></tbody></table></main>`,
          'r1r2',
        ],
        [
          `<main><table><tbody ${when} @load="C"><tr slot="placeholder" @for="x of [1, 2]"><td>r{{ x() }}</td></tr></tbody></table></main>`,
          '',
        ],
      ]) {
        const scope = (err: Error | null) => ({
          C,
          err: signal<Error | null>(err),
        });
        const host = server(template, scope(new Error('x')));
        const page = reparsed(host);
        expect(visible(page)).toBe(want);
        expect(
          page.querySelector('table')?.previousElementSibling ?? null
        ).toBeNull();
        expect(page.querySelectorAll('td')).toHaveLength(
          host.querySelectorAll('td').length
        );
        expect(visible(host)).toBe(want);
        if (template.includes('@fallback'))
          for (const el of [
            server(template, scope(null)),
            reparsed(server(template, scope(null))),
          ])
            expect(visible(el)).toBe('ok');
      }
    });

    it.each(['caption', 'colgroup'])(
      'keeps a <%s> a component renders in a table when parsed',
      tag => {
        const Part = (): Rendered => ({ el: node(tag, ''), destroy() {} });
        const page = reparsed(
          server(
            '<main><table @defer="visible" @load="C" @placeholder="Part"></table></main>',
            { C, Part }
          )
        );
        const tables = page.querySelectorAll('main > table');
        expect(tables).toHaveLength(2);
        expect(page.querySelector(tag)?.parentElement).toBe(tables[0]);
      }
    );

    it.each([
      ['a row', '<table><tbody><tr DEFER></tr></tbody></table>'],
      ['a section', '<table><tbody DEFER></tbody></table>'],
      ['a cell', '<table><tbody><tr><td DEFER></td></tr></tbody></table>'],
      ['a table', '<table DEFER></table>'],
      [
        'a section in a fallback',
        '<table @error="err"><tbody @fallback DEFER></tbody></table>',
      ],
    ])('keeps the cells a component renders for %s', (_name, table) => {
      for (const tag of ['td', 'th'])
        for (const [cells, want] of [
          [`<${tag}>one</${tag}>`, ['one']],
          [`<${tag}>one</${tag}><${tag}>two</${tag}>`, ['one', 'two']],
          [`<${tag}>one</${tag}><b>two</b>`, ['one', 'two']],
          [`<b>one</b><${tag}>two</${tag}>`, ['one', 'two']],
          [
            `<b>one</b><${tag}>two</${tag}><b>three</b>`,
            ['one', 'two', 'three'],
          ],
        ] as const) {
          // Built directly: a template parser would drop a bare cell.
          const Cell = (): Rendered => {
            const el = document.createDocumentFragment();
            for (const [, name, text] of cells.matchAll(/<(\w+)>(\w+)/g))
              el.append(node(name, text));
            return { el, destroy() {} };
          };
          const host = server(
            `<main>${table.replace('DEFER', '@defer="visible" @load="C" @placeholder="Cell"')}</main>`,
            { C, Cell, err: signal<Error | null>(new Error('x')) }
          );
          const page = reparsed(host);
          const row = page.querySelector(tag)?.parentElement;
          expect(row?.localName).toBe('tr');
          expect(
            Array.from(row?.children ?? [])
              .filter(el => (el as HTMLElement).style.display !== 'none')
              .map(el => el.textContent)
          ).toEqual(want);
          expect(visible(page)).toBe(want.join(''));
          expect(page.querySelectorAll('td, th')).toHaveLength(
            host.querySelectorAll('td, th').length
          );
        }
    });

    it('starts a new row for a cell after a row', () => {
      const Rows = (): Rendered => {
        const el = document.createDocumentFragment();
        const tr = document.createElement('tr');
        tr.append(node('td', 'two'));
        el.append(node('td', 'one'), tr, node('td', 'three'));
        return { el, destroy() {} };
      };
      const page = reparsed(
        server(
          '<main><table><tbody @defer="visible" @load="C" @placeholder="Rows"></tbody></table></main>',
          { C, Rows }
        )
      );
      expect(
        Array.from(page.querySelectorAll('tr'), el => el.textContent)
      ).toEqual(['one', 'two', 'three']);
    });

    describe('a placeholder the parser would move out of a hidden fallback', () => {
      /** Renders `template` with the error clear and active, as a browser parses it. */
      const pages = (template: string, roots: string[] = []) => {
        const Part = (): Rendered => {
          const el = document.createDocumentFragment();
          // Built directly: a template parser would drop a bare table part.
          for (const tag of roots) {
            const root = node(tag, '');
            el.append(root);
            let at = root;
            if (/^t(?:body|head)$/.test(tag))
              at = at.appendChild(document.createElement('tr'));
            if (at.localName === 'tr')
              at = at.appendChild(document.createElement('td'));
            if (tag !== 'col') at.append('wait');
          }
          return { el, destroy() {} };
        };
        const p = createParity({ Part });
        return [null, new Error('x')].map(err => {
          const host = onServer(() =>
            mount(
              p.renderAot(`<main>${template}</main>`, {
                C,
                Part,
                err: signal<Error | null>(err),
              })
            )
          );
          expect(visible(reparsed(host))).toBe(visible(host));
          expect(crashes()).toEqual([]);
          return reparsed(host);
        });
      };
      const defer = '@fallback @defer="visible" @load="C"';
      const hosts: Record<string, string> = {
        td: `<table><tbody><tr @error="err"><td>ok</td><td ${defer} REST</td></tr></tbody></table>`,
        tr: `<table><tbody @error="err"><tr><td>ok</td></tr><tr ${defer} REST</tr></tbody></table>`,
        tbody: `<table @error="err"><tbody><tr><td>ok</td></tr></tbody><tbody ${defer} REST</tbody></table>`,
        li: `<ul @error="err"><li>ok</li><li ${defer} REST</li></ul>`,
        dd: `<dl @error="err"><dd>ok</dd><dd ${defer} REST</dd></dl>`,
        p: `<div @error="err"><p>ok</p><p ${defer} REST</p></div>`,
        h2: `<div @error="err"><h2>ok</h2><h2 ${defer} REST</h2></div>`,
        button: `<div @error="err"><button>ok</button><button ${defer} REST</button></div>`,
      };
      const component = '@placeholder="Part">';
      const slot = '><Part slot="placeholder"></Part>';
      // A row or a section cannot hold a component tag in a template.
      const forms = (host: string) =>
        /^t(?:r|body)$/.test(host) ? [component] : [component, slot];

      it.each([
        ['td', 'td'],
        ['td', 'th'],
        ['tr', 'tr'],
        ['tbody', 'tbody'],
        ['tbody', 'thead'],
        ['li', 'li'],
        ['dd', 'dt'],
        ['p', 'p'],
        ['h2', 'h3'],
        ['button', 'button'],
      ])('puts what a <%s> renders, a <%s>, in its place', (host, root) => {
        for (const rest of forms(host)) {
          const [healthy, failed] = pages(hosts[host].replace('REST', rest), [
            root,
          ]);
          expect(visible(healthy)).toBe('ok');
          expect(visible(failed)).toBe('wait');
          const shown = Array.from(failed.querySelectorAll(root)).filter(
            el => el.textContent === 'wait'
          );
          expect(shown).toHaveLength(1);
          // Nothing else in the row, section or list takes up space.
          expect(
            Array.from(shown[0].parentElement!.children).filter(
              el => (el as HTMLElement).style.display !== 'none'
            )
          ).toEqual([shown[0]]);
          expect(shown[0].closest('td, th, li, dd, p, button')).toBe(
            /^(?:td|li|p|button)$/.test(root) || root === 'th' ? shown[0] : null
          );
        }
      });

      it.each([
        ['td', ['td', 'td']],
        ['td', ['tr']],
        ['td', ['tbody', 'b']],
        ['td', ['caption']],
        ['tr', ['tr', 'tr']],
        ['tr', ['tbody']],
        ['tr', ['td', 'tr']],
        ['tbody', ['tbody', 'tbody']],
        ['tbody', ['caption', 'b']],
        ['td', ['col', 'b']],
      ])(
        'keeps what a <%s> cannot hold in a table of its own: %s',
        (host, roots) => {
          for (const rest of forms(host)) {
            const [healthy, failed] = pages(
              hosts[host].replace('REST', rest),
              roots
            );
            expect(visible(healthy)).toBe('ok');
            expect(visible(failed)).toBe(
              'wait'.repeat(roots.filter(tag => tag !== 'col').length)
            );
            for (const root of roots)
              expect(
                failed.querySelector(root)?.closest('table')
              ).not.toBeNull();
          }
        }
      );

      it.each([
        ['a slot', '><b slot="placeholder">wait</b>', []],
        ['a component slot', slot, ['b']],
        ['text', `@placeholder="'wait'">`, []],
        ['a component', component, ['b']],
        ['a caption', component, ['caption']],
        ['a row', component, ['tr']],
      ])(
        'keeps %s of a deferred <caption> in its table',
        (_name, rest, roots) => {
          const caption = `<caption @defer="visible" @load="C" ${rest}</caption><tbody><tr><td>content</td></tr></tbody>`;
          const [healthy, failed] = pages(
            `<div @error="err"><p>ok</p><table @fallback>${caption}</table></div>`,
            roots
          );
          expect(visible(healthy)).toBe('ok');
          expect(visible(failed)).toBe('waitcontent');
          const captions = Array.from(
            failed.querySelectorAll('caption')
          ).filter(el => el.style.display !== 'none');
          expect(captions.map(el => el.textContent)).toEqual(['wait']);
          const plain = pages(`<table>${caption}</table>`, roots)[0];
          expect(visible(plain)).toBe('waitcontent');
        }
      );
    });

    describe('several roots or slots the parser would move out', () => {
      const defer = '@fallback @defer="visible" @load="C"';
      const hosts: Record<string, string> = {
        td: `<table><tbody><tr @error="err"><td>ok</td><td ${defer} REST</td></tr></tbody></table>`,
        li: `<ul @error="err"><li>ok</li><li ${defer} REST</li></ul>`,
        dd: `<dl @error="err"><dd>ok</dd><dd ${defer} REST</dd></dl>`,
        p: `<div @error="err"><p>ok</p><p ${defer} REST</p></div>`,
        h2: `<div @error="err"><h2>ok</h2><h2 ${defer} REST</h2></div>`,
        button: `<div @error="err"><button>ok</button><button ${defer} REST</button></div>`,
      };
      /** `ab` as elements: `li:a` is an `<li>`, `div>li:a` has one inside, `:a` is text. */
      const part = (roots: string[]) => (): Rendered => {
        const el = document.createDocumentFragment();
        for (const root of roots) {
          const [path, text] = root.split(':');
          let at: Node = el;
          for (const tag of path ? path.split('>') : [])
            at = at.appendChild(document.createElement(tag.replace('!', '')));
          at.appendChild(document.createTextNode(text));
          if (path.endsWith('!')) (at as HTMLElement).style.display = 'none';
        }
        return { el, destroy() {} };
      };
      const render = (
        template: string,
        wait: string[],
        failed: string[],
        err: ReturnType<typeof signal<Error | null>>
      ) => {
        const scope = { C, Wait: part(wait), Failed: part(failed), err };
        const p = createParity({ Wait: scope.Wait, Failed: scope.Failed });
        const host = onServer(() =>
          mount(p.renderAot(`<main>${template}</main>`, scope))
        );
        return host;
      };
      const check = (host: Element, want: string) => {
        const page = reparsed(host);
        expect(visible(host)).toBe(want);
        expect(visible(page)).toBe(want);
        expect(crashes()).toEqual([]);
        return page;
      };
      const both =
        '><Wait slot="placeholder"></Wait><Failed slot="error"></Failed>';
      const error = () => signal<Error | null>(new Error('x'));
      const clear = () => signal<Error | null>(null);
      const siblings = (page: Element, tag: string) =>
        Array.from(page.querySelectorAll<HTMLElement>(tag))
          .filter(el => el.style.display !== 'none')
          .map(el => el.textContent);

      it.each([
        ['td', 'td'],
        ['td', 'tr>td'],
        ['li', 'li'],
        ['li', 'div>li'],
        ['dd', 'dt'],
        ['p', 'p'],
        ['p', 'div'],
        ['h2', 'h3'],
        ['button', 'button'],
      ])('hides the error slot of a <%s>, a <%s>', (host, tag) => {
        const wait = [`${host}:wait`];
        for (const failed of [
          [`${tag}:failed`],
          [`${tag}:failed`, ':text', `${tag}:again`],
        ]) {
          const page = hosts[host].replace('REST', both);
          expect(
            siblings(check(render(page, wait, failed, clear()), 'ok'), host)
          ).toEqual(['ok']);
          expect(
            siblings(check(render(page, wait, failed, error()), 'wait'), host)
          ).toEqual(['wait']);
          const plain = (rest: string) =>
            hosts[host].replace(defer, rest).replace('REST', both);
          check(
            render(
              plain('@defer="when" @when="false" @load="C"'),
              wait,
              failed,
              clear()
            ),
            'ok'
          );
          check(
            render(plain('@defer="visible" @load="C"'), wait, failed, clear()),
            'okwait'
          );
        }
      });

      it('hides what follows an error root the parser moves', () => {
        const Failed = (): Rendered => {
          const el = node('div', '');
          el.append('before', node('li', 'failed'), 'after');
          return { el, destroy() {} };
        };
        const p = createParity({ Failed });
        const host = onServer(() =>
          mount(
            p.renderAot(
              '<main><ul><li @defer="visible" @load="C"><Failed slot="error"></Failed></li></ul></main>',
              { C, Failed }
            )
          )
        );
        check(host, '');
      });

      const component = '@placeholder="Wait">';
      const slot = '><Wait slot="placeholder"></Wait>';
      it.each([
        ['li', ['li:a', 'li:b'], ['a', 'b']],
        ['li', ['li:a', 'li:b', 'li:c'], ['a', 'b', 'c']],
        ['li', ['b:a', 'li:b', ':c', 'i:d'], ['a', 'b', 'cd']],
        ['li', ['li!:x', 'li:a', 'li!:y', 'li:b'], ['a', 'b']],
        ['li', ['li!:x', 'li!:y'], []],
        ['li', ['li!:x'], []],
        ['p', ['p!:x', 'p!:y'], []],
        ['dd', ['dd:a', 'dd:b'], ['a', 'b']],
        ['p', ['p:a', 'p:b'], ['a', 'b']],
        ['h2', ['h2:a', 'h2:b'], ['a', 'b']],
        ['button', ['button:a', 'button:b'], ['a', 'b']],
      ])('shows each root in place of a <%s>: %s', (tag, roots, want) => {
        for (const rest of [
          component,
          slot,
          slot + '<Failed slot="error"></Failed>',
        ]) {
          const template = hosts[tag].replace('REST', rest);
          const failed = [`${tag}:failed`];
          const err = clear();
          const host = render(template, roots, failed, err);
          expect(siblings(check(host, 'ok'), tag)).toEqual(['ok']);
          expect(
            siblings(
              check(render(template, roots, failed, error()), want.join('')),
              tag
            )
          ).toEqual(want);
          // The boundary still controls them after the render.
          onServer(() => err.set(new Error('late')));
          expect(siblings(check(host, want.join('')), tag)).toEqual(want);
          onServer(() => err.set(null));
          expect(siblings(check(host, 'ok'), tag)).toEqual(['ok']);
        }
      });

      it.each([
        ['one', ['grid']],
        ['two', ['grid', 'inline-flex']],
        ['important', ['flex', 'grid !important', '']],
        ['hidden', ['none', 'inline-flex', 'none !important']],
      ])('keeps the inline display of each root: %s', (_name, displays) => {
        const Wait = (): Rendered => {
          const el = document.createDocumentFragment();
          for (const display of displays) {
            const li = node('li', 'wait');
            li.setAttribute(
              'style',
              `color: red;${display && ` display: ${display};`}`
            );
            el.append(li);
          }
          return { el, destroy() {} };
        };
        // `[style.display]` and a whole-style binding, which own the property.
        const Bound = (): Rendered => {
          const el = document.createDocumentFragment();
          for (const display of displays) {
            const [value, important] = display.split(' ');
            el.append(
              parity.renderAot(
                important
                  ? '<li [style]="all">wait</li>'
                  : '<li style="color: red" [style.display]="own">wait</li>',
                { all: `color: red; display: ${display}`, own: value || null }
              ).el
            );
          }
          return { el, destroy() {} };
        };
        const shown = (host: Element) =>
          Array.from(reparsed(host).querySelectorAll('li'))
            .filter(li => li.textContent === 'wait' && !li.children.length)
            .map(li =>
              [
                li.style.getPropertyValue('display'),
                li.style.getPropertyPriority('display'),
              ]
                .filter(Boolean)
                .join(' !')
            );
        for (const Part of [Wait, Bound])
          for (const rest of [
            '@placeholder="Part">',
            '><Part slot="placeholder"></Part>',
          ]) {
            const p = createParity({ Part });
            const mounted = (err: ReturnType<typeof clear>) =>
              onServer(() =>
                mount(
                  p.renderAot(
                    `<main>${hosts.li.replace('REST', rest)}</main>`,
                    { C, Part, err }
                  )
                )
              );
            const hidden = displays.map(() => 'none');
            expect(shown(mounted(error()))).toEqual(displays);
            const err = clear();
            const host = mounted(err);
            for (let cycle = 0; cycle < 2; cycle++) {
              expect(shown(host)).toEqual(hidden);
              onServer(() => err.set(new Error('late')));
              expect(shown(host)).toEqual(displays);
              onServer(() => err.set(null));
            }
            expect(shown(host)).toEqual(hidden);
          }
      });

      describe.each([
        ['[style.display]', '[style.display]="own()"'],
        ['both', '[style]="\'color: red\'" [style.display]="own()"'],
        ['[style]', '[style]="\'color: red; display: \' + own()"'],
      ])('roots bound with %s', (_name, binding) => {
        const setup = (rest: string, after = '') => {
          const own = signal<string>('grid');
          const Part = (): Rendered => {
            const el = document.createDocumentFragment();
            for (const text of ['a', 'b'])
              el.append(
                parity.renderAot(`<li ${binding}>${text}</li>`, { own }).el
              );
            return { el, destroy() {} };
          };
          const Later = (): Rendered => {
            own.set('flex');
            return { el: node('i', ''), destroy() {} };
          };
          const err = clear();
          const p = createParity({ Part, Later });
          const host = onServer(() =>
            mount(
              p.renderAot(
                `<main>${hosts.li.replace('REST', rest)}${after}</main>`,
                { C, Part, err }
              )
            )
          );
          const displays = () =>
            Array.from(host.querySelectorAll('li'))
              .filter(li => /^[ab]$/.test(li.textContent ?? ''))
              .map(li => li.style.display);
          return { own, err, host, displays };
        };

        it.each([
          ['a component', '@placeholder="Part">'],
          ['a slot', '><Part slot="placeholder"></Part>'],
        ])('stay hidden and show their display now: %s', (_form, rest) => {
          const { own, err, host, displays } = setup(rest);
          const set = (error: Error | null) => onServer(() => err.set(error));
          const hidden = () => {
            expect(displays()).toEqual(['none', 'none']);
            check(host, 'ok');
          };
          hidden();
          for (const [whileHidden, whileShown] of [
            ['flex', 'grid'],
            ['none', 'inline-flex'],
          ]) {
            own.set(whileHidden);
            hidden();
            set(new Error('x'));
            expect(displays()).toEqual([whileHidden, whileHidden]);
            check(host, whileHidden === 'none' ? '' : 'ab');
            own.set(whileShown);
            expect(displays()).toEqual([whileShown, whileShown]);
            set(null);
            hidden();
          }
        });

        it('stay hidden when a later component updates them', () => {
          const { err, host, displays } = setup(
            '@placeholder="Part">',
            '<Later></Later>'
          );
          check(host, 'ok');
          onServer(() => err.set(new Error('x')));
          expect(displays()).toEqual(['flex', 'flex']);
        });
      });

      it.each([
        ['button', '@defer="when" @when="false" @load="C"', 0],
        ['button', '@defer="visible" @load="C"', 0],
        ['li', '@defer="when" @when="false" @load="C"', 0],
        ['li', `@defer="visible" @load="C" @placeholder="'wait'"`, 1],
      ])(
        'does not show the host of a @defer inside: <%s %s>',
        (tag, attrs, count) => {
          const Part = childOf(
            `<${tag} class="inner" style="display: grid" ${attrs}></${tag}>`,
            { C }
          );
          for (const rest of [
            '@placeholder="Part">',
            '><Part slot="placeholder"></Part>',
          ]) {
            const p = createParity({ Part });
            const mounted = (err: ReturnType<typeof clear>) =>
              onServer(() =>
                mount(
                  p.renderAot(
                    `<main>${hosts[tag].replace('REST', rest)}</main>`,
                    { C, Part, err }
                  )
                )
              );
            const inner = (host: Element) => {
              const el = reparsed(host).querySelector<HTMLElement>('.inner');
              expect(el?.style.display).toBe('none');
            };
            const text = count ? 'wait' : '';
            const active = mounted(error());
            inner(active);
            expect(siblings(check(active, text), tag)).toHaveLength(count);
            const err = clear();
            const host = mounted(err);
            for (let cycle = 0; cycle < 2; cycle++) {
              inner(host);
              expect(siblings(check(host, 'ok'), tag)).toEqual(['ok']);
              onServer(() => err.set(new Error('late')));
              inner(host);
              expect(siblings(check(host, text), tag)).toHaveLength(count);
              onServer(() => err.set(null));
            }
          }
        }
      );

      it('keeps the host of a @defer hidden when it is the fallback itself', () => {
        const Part = childOf(
          '<button class="inner" @defer="when" @when="false" @load="C"></button>',
          { C }
        );
        const p = createParity({ Part });
        const draw = () => {
          const err = clear();
          const host = mount(
            p.renderAot(
              '<main><div @error="err"><p>ok</p><Part @fallback></Part></div></main>',
              { C, Part, err }
            )
          );
          return { host, err };
        };
        for (const on of [onServer, <T>(fn: () => T) => fn()]) {
          const { host, err } = on(draw);
          const inner = host.querySelector<HTMLElement>('.inner');
          for (const next of [new Error('x'), null, new Error('y')]) {
            on(() => err.set(next));
            expect(inner?.style.display).toBe('none');
          }
        }
      });

      it('keeps an error root hidden when its display is updated', () => {
        const own = signal('grid');
        const Failed = (): Rendered =>
          parity.renderAot('<li [style.display]="own()">failed</li>', { own });
        const p = createParity({ Failed });
        const host = onServer(() =>
          mount(
            p.renderAot(
              '<main><ul><li @defer="visible" @load="C" [style.display]="own()"><Failed slot="error"></Failed></li></ul></main>',
              { C, Failed, own }
            )
          )
        );
        expect(siblings(check(host, ''), 'li')).toEqual([]);
        own.set('flex');
        expect(siblings(check(host, ''), 'li')).toEqual([]);
      });

      it('gives each root its display back when a second boundary hid it again', () => {
        const err = clear();
        const host = render(
          hosts.li.replace('REST', component),
          ['li:a', 'li:b'],
          [],
          err
        );
        const list = host.querySelector('ul')!;
        list.setAttribute('data-error', 'again');
        const again = clear();
        const disposers: (() => void)[] = [];
        registerBoundary(list, { again }, disposers);
        check(host, 'ok');
        again.set(new Error('x'));
        check(host, 'ab');
        disposers.forEach(dispose => dispose());
      });

      it('keeps a root with an item inside it out of the fallback item', () => {
        for (const rest of [component, slot]) {
          const template = hosts.li.replace('REST', rest);
          check(render(template, ['div>li:a'], [], clear()), 'ok');
          check(render(template, ['div>li:a'], [], error()), 'a');
          check(render(template, ['ul>li:a', 'b:b'], [], clear()), 'ok');
          const page = check(
            render(template, ['ul>li:a', 'b:b'], [], error()),
            'ab'
          );
          expect(page.querySelector('ul ul')?.parentElement?.localName).toBe(
            'li'
          );
        }
      });

      it('shows them in a branch of the boundary', () => {
        const template = `<ul @error="err"><li>ok</li><li @if="true" ${defer} ${component}</li></ul>`;
        check(render(template, ['li:a', 'li:b'], [], clear()), 'ok');
        check(render(template, ['li:a', 'li:b'], [], error()), 'ab');
      });
    });

    it('keeps the spaces between inline roots in their cell', () => {
      const Words = (): Rendered => {
        const el = document.createDocumentFragment();
        el.append(node('b', 'please'), ' ', node('i', 'wait'));
        return { el, destroy() {} };
      };
      for (const table of [
        '<table><tbody><tr DEFER></tr></tbody></table>',
        '<table><tbody DEFER></tbody></table>',
      ]) {
        const page = reparsed(
          server(
            `<main>${table.replace('DEFER', '@defer="visible" @load="C" @placeholder="Words"')}</main>`,
            { C, Words }
          )
        );
        expect(page.querySelector('td')?.textContent).toBe('please wait');
      }
    });

    const row = '<tr><td>ok</td></tr>';
    const Span = (): Rendered => ({ el: node('span', 'SP'), destroy() {} });
    const Section = (): Rendered =>
      parity.renderAot('<tbody><tr><td>TB</td></tr></tbody>', {});
    const fallbackTable = (rest: string) =>
      `<table @error="err"><tbody>${row}</tbody><tbody @fallback @defer="visible" @load="C" ${rest}</tbody></table>`;
    const text = `@placeholder="'loading'">`;
    it.each([
      ['text in a fallback', fallbackTable(text), 'loading', 2],
      ['a component in one', fallbackTable('@placeholder="Span">'), 'SP', 2],
      [
        'a single section of a table',
        `<table @defer="visible" @load="C"><tbody slot="placeholder"><tr><td>load</td></tr></tbody><tbody slot="error"><tr><td>error</td></tr></tbody></table>`,
        'load',
        1,
      ],
      [
        'a component that renders a section',
        '<table @defer="visible" @load="C" @placeholder="Section"></table>',
        'TB',
        1,
      ],
      [
        'text for a section',
        `<table><tbody @defer="visible" @load="C" ${text}</tbody></table>`,
        'loading',
        1,
      ],
      [
        'text for a row',
        `<table><tbody><tr @defer="visible" @load="C" ${text}</tr></tbody></table>`,
        'loading',
        1,
      ],
      [
        'a slot of a cell',
        '<table><tbody><tr><td @defer="visible" @load="C"><b slot="placeholder">cell</b></td></tr></tbody></table>',
        'cell',
        1,
      ],
    ])('keeps %s in the table when parsed', (_name, table, want, cells) => {
      const render = (err: Error | null) => {
        const p = createParity({ Span });
        const scope = { C, Span, Section, err: signal<Error | null>(err) };
        return reparsed(
          onServer(() => mount(p.renderAot(`<main>${table}</main>`, scope)))
        );
      };
      const page = render(new Error('x'));
      const shown = Array.from(page.querySelectorAll('td')).filter(
        td => td.textContent === want
      );
      expect(visible(page)).toBe(want);
      expect(shown).toHaveLength(1);
      expect(page.querySelector('main')?.firstElementChild?.localName).toBe(
        'table'
      );
      if (cells === 2) expect(visible(render(null))).toBe('ok');
      if (!table.includes('@placeholder="S'))
        expect(shown[0].closest('[data-defer-placeholder]')).not.toBeNull();
    });

    describe('a nested @defer', () => {
      const inner = '<i slot="placeholder">inner</i>';
      const nested = (slot: string, rest = inner) =>
        `<div ${slot} @defer="visible" @load="C">${rest}</div>`;
      it.each([
        [
          'under a false trigger',
          `<div @error="err"><Boom></Boom><div @fallback @defer="when" @when="false" @load="C">${nested('slot="placeholder"')}</div></div>`,
          '',
        ],
        [
          'in the error slot',
          `<div @error="err"><Boom></Boom><div @fallback @defer="visible" @load="C"><u slot="placeholder">outer</u>${nested('slot="error"')}</div></div>`,
          'outer',
        ],
        [
          'in a branch',
          `<div @defer="visible" @load="C"><div @if="true" slot="placeholder" @defer="visible" @load="C" @placeholder="'wait'"></div></div>`,
          'wait',
        ],
        [
          'in rows',
          `<div @defer="visible" @load="C"><div @for="x of [1, 2]" slot="placeholder" @defer="visible" @load="C" @placeholder="'wait'"></div></div>`,
          'waitwait',
        ],
        [
          'in a branch, with a component',
          `<div @defer="visible" @load="C"><div @if="true" slot="placeholder" @defer="visible" @load="C" @placeholder="Skeleton"></div></div>`,
          'SK',
        ],
        [
          'that is not a slot',
          `<div @defer="visible" @load="C">${nested('', '<Skeleton slot="placeholder"></Skeleton>')}</div>`,
          '',
        ],
        [
          'that is not a slot, in a branch',
          `<div @defer="visible" @load="C"><section @if="true">${nested('', '<Skeleton slot="placeholder"></Skeleton>')}</section></div>`,
          '',
        ],
      ])('%s', (_name, template, want) => {
        const p = createParity({ Boom, Skeleton });
        const render = () =>
          visible(
            mount(
              p.renderAot(`<main>${template}</main>`, {
                C,
                err: signal<Error | null>(null),
              })
            )
          );
        expect(onServer(render)).toBe(want);
        expect(render()).toBe(want);
      });
    });

    describe('a slot decides whether the component placeholder runs', () => {
      const Sk = vi.fn(Skeleton);
      const render = (template: string, components = {}, extra = {}) => {
        const p = createParity({ Boom, ...components });
        return visible(
          mount(
            p.renderAot(`<main>${template}</main>`, {
              C,
              Sk,
              err: signal<Error | null>(null),
              ...extra,
            })
          )
        );
      };
      beforeEach(() => {
        Sk.mockClear();
      });

      it.each([
        ['false', 'SK', 1],
        ['true', 'busy', 0],
      ])('a component slot, @if="%s"', (on, want, calls) => {
        const Label = childOf(`<b @if="${on}">busy</b>`, {});
        const template =
          '<div @defer="visible" @load="C" @placeholder="Sk"><Label slot="placeholder"></Label></div>';
        expect(onServer(() => render(template, { Label }))).toBe(want);
        expect(Sk).toHaveBeenCalledTimes(calls);
        expect(render(template, { Label })).toBe(want);
      });

      it.each([
        '<b @if="err()" slot="placeholder">wait</b>',
        '<b @for="x of err() ? [1] : []" slot="placeholder">wait</b>',
        '<div @switch="!!err()"><b @case="true" slot="placeholder">wait</b></div>',
      ])('in a fallback: %s', slot => {
        const template = `<div @error="err"><Boom></Boom><div @fallback><div @defer="visible" @load="C" @placeholder="Sk">${slot}</div></div></div>`;
        expect(onServer(() => render(template))).toBe('wait');
        expect(Sk).not.toHaveBeenCalled();
      });

      it.each([
        ['<b>busy</b>', 'busy', 0],
        ['<b @if="true">busy</b>', 'busy', 0],
        ['<b @if="false">busy</b>', 'SK', 1],
      ])('a default slot at the root: %s', (content, want, calls) => {
        const template = `<div @defer="visible" @load="C" @placeholder="Sk"><slot name="placeholder">${content}</slot></div>`;
        expect(onServer(() => render(template))).toBe(want);
        expect(Sk).toHaveBeenCalledTimes(calls);
        expect(render(template)).toBe(want);
      });

      it.each([
        [
          '<b slot="placeholder">wait</b><section slot="error"><slot name="placeholder"><i>failed</i></slot></section>',
          'wait',
        ],
        [
          '<section slot="error"><slot name="placeholder"><i>failed</i></slot></section><b slot="placeholder">wait</b>',
          'wait',
        ],
        [
          '<section slot="error"><b slot="placeholder">failed</b></section>',
          '',
        ],
        [
          '<section slot="placeholder"><slot name="error"><i>wait</i></slot></section><b slot="error">failed</b>',
          'wait',
        ],
        [
          '<b slot="placeholder">wa</b><section slot="placeholder"><slot name="error"><i>it</i></slot></section><b slot="error">failed</b>',
          'wait',
        ],
        [
          '<b slot="placeholder">wait</b><Failure slot="error"></Failure>',
          'wait',
        ],
        [
          '<Failure slot="error"></Failure><b slot="placeholder">wait</b>',
          'wait',
        ],
        [
          '<b slot="placeholder">wait</b><Failure slot="error"><i slot="placeholder">failed</i></Failure>',
          'wait',
        ],
        [
          '<Loading slot="placeholder"></Loading><b slot="error">failed</b>',
          'wait',
        ],
        ['<Failure></Failure><b slot="error">failed</b>', ''],
      ])('leaves each slot its own content: %s', async (slots, pending) => {
        let fail = () => {};
        const slow = lazy(
          () =>
            new Promise<never>((_resolve, reject) => {
              fail = () => reject(new Error('no'));
            }),
          { key: `ssr-own-${dev}-${slots}` }
        );
        const Failure = childOf(
          '<slot name="placeholder"><i>failed</i></slot>',
          {}
        );
        const Loading = childOf('<slot name="error"><i>wait</i></slot>', {});
        const p = createParity({ Failure, Loading });
        const draw = (markup: string) => mount(p.renderAot(markup, { slow }));
        const template = `<main><div @defer="visible" @load="slow">${slots}</div></main>`;
        expect(visible(onServer(() => draw(template)))).toBe(pending);
        const eager = template.replace(
          '"visible"',
          '"when" @when="true" @defer-priority="high"'
        );
        const host = draw(eager);
        await vi.waitFor(() => expect(visible(host)).toBe(pending));
        await vi.waitFor(() => {
          fail();
          expect(visible(host)).toBe('failed');
        });
      });

      const plain =
        '<i slot="placeholder" [style.display]="own()">wait</i><i slot="error" [style.display]="own()">failed</i>';
      it.each([
        [
          'renderAot',
          '<Loading slot="placeholder"></Loading><Failure slot="error"></Failure>',
        ],
        ['renderAot', plain],
        ['renderJit', plain],
      ] as const)(
        'shows a bound slot only in its state, with its display now: %s %s',
        async (renderer, slots) => {
          const own = signal('grid');
          const on = signal(false);
          let fail = () => {};
          const slow = lazy(
            () =>
              new Promise<never>((_resolve, reject) => {
                fail = () => reject(new Error('no'));
              }),
            { key: `ssr-bound-${dev}-${renderer}-${slots}` }
          );
          const bound = (text: string) =>
            childOf(`<i [style.display]="own()">${text}</i>`, { own });
          const p = createParity({
            Loading: bound('wait'),
            Failure: bound('failed'),
          });
          const host = mount(
            p[renderer](
              `<main><div @defer="when" @when="on()" @load="slow" @defer-priority="high">${slots}</div></main>`,
              { slow, on, own }
            )
          );
          let retry = () => {};
          host.addEventListener('error', (event: Event) => {
            retry = (event as CustomEvent<{ retry: () => void }>).detail.retry;
          });
          /** What shows, also after an update of the display. */
          const shows = async (text: string) => {
            await vi.waitFor(() => expect(visible(host)).toBe(text));
            for (const display of ['flex', 'none', 'grid']) {
              own.set(display);
              expect(visible(host)).toBe(display === 'none' ? '' : text);
              for (const el of host.querySelectorAll('i'))
                expect(el.style.display).toBe(
                  el.textContent === text ? display : 'none'
                );
            }
          };
          await shows('');
          own.set('flex');
          on.set(true);
          await shows('wait');
          fail();
          await shows('failed');
          retry();
          await shows('');
          fail();
          await shows('failed');
        }
      );

      it.each([
        // The component's own root slot is named for the other one.
        '<slot name="placeholder"><Label></Label></slot><b slot="error">failed</b>',
        // A slot of any other name leaves the assignment to its content.
        '<slot><b slot="placeholder">wait</b></slot><b slot="error">failed</b>',
        '<slot name="x"><Label slot="placeholder"></Label></slot><b slot="error">failed</b>',
      ])('takes the slot given last: %s', slots => {
        const Label = childOf('<slot name="error"><i>wait</i></slot>', {});
        // A build passes on only the components used outside default slots.
        const template = `<Label @if="false"></Label><div @defer="visible" @load="C">${slots}</div>`;
        expect(onServer(() => render(template, { Label }))).toBe('wait');
        expect(render(template, { Label })).toBe('wait');
      });

      it.each([
        ['<b @if="err()">{{ err()?.message }}</b>', 'boom'],
        ['<b @for="x of err() ? [1] : []">wait</b>', 'wait'],
        ['<i @switch="!!err()"><b @case="true">wait</b></i>', 'wait'],
        [
          '<div @defer="visible" @load="C" @placeholder="err() ? Sk : Boom"></div>',
          'SK',
        ],
      ])('a default slot in a fallback: %s', (content, want) => {
        // A second slot of a name has an anchor of its own.
        for (const first of ['', '<slot name="error"></slot>']) {
          const template = `${first}<div @error="err"><Boom></Boom><section @fallback><slot name="error">${content}</slot></section></div>`;
          expect(onServer(() => render(template, {}, { Boom }))).toBe(want);
          expect(crashes()).toEqual([]);
          // The browser builds a default slot, and reads a placeholder, once.
          if (want !== 'SK') expect(render(template, {}, { Boom })).toBe(want);
        }
      });

      it('is chosen once the error is known', () => {
        const Good = (): Rendered => ({ el: node('b', 'right'), destroy() {} });
        const template =
          '<div @error="err"><div @if="true"><Boom></Boom></div><section @fallback><div @defer="visible" @load="C" @placeholder="err() ? Good : Boom"></div>/ {{ err()?.message }}</section></div>';
        expect(onServer(() => render(template, {}, { Good, Boom }))).toBe(
          'right/ boom'
        );
        expect(crashes()).toEqual([]);
      });
    });

    it('renders an outer fallback once an inner one has failed', () => {
      const Bad = () => {
        throw new Error('bad');
      };
      const outer =
        '<p @fallback><b @if="outer()">{{ outer()?.message }}</b></p>';
      const inner =
        '<div @error="inner"><Boom></Boom><section @fallback><Bad></Bad></section></div>';
      const { renderAot } = createParity({ Boom, Bad });
      for (const body of [outer + inner, inner + outer])
        for (const run of [onServer, <T>(fn: () => T) => fn()])
          expect(
            run(() =>
              visible(
                mount(
                  renderAot(`<main><div @error="outer">${body}</div></main>`, {
                    outer: signal<Error | null>(null),
                    inner: signal<Error | null>(null),
                  })
                )
              )
            )
          ).toBe('bad');
    });

    it.each([
      ['p', 'section', true],
      ['p', 'span', false],
      ['div', 'section', false],
    ])('warns when a <%s> fallback holds a <%s>', (tag, root, warns) => {
      const Block = (): Rendered => ({ el: node(root, 'x'), destroy() {} });
      const p = createParity({ Block });
      for (const rest of [
        '@placeholder="Block">',
        '><Block slot="placeholder"></Block>',
      ]) {
        log = [];
        const host = onServer(() =>
          mount(
            p.renderAot(
              `<main><div @error="err"><i>ok</i><${tag} @fallback @defer="visible" @load="C" ${rest}</${tag}></div></main>`,
              { C, Block, err: signal<Error | null>(null) }
            )
          )
        );
        expect(log).toEqual(
          warns && dev ? [expect.stringContaining(`renders <${root}>`)] : []
        );
        expect(visible(reparsed(host))).toBe(warns ? 'okx' : 'ok');
      }
    });

    describe('what a fallback renders from the error', () => {
      const Notice = ({ error }: { error?: Error | null }): Rendered => ({
        el: document.createTextNode(error?.message ?? 'not set'),
        destroy: () => {},
      });
      const boom = '<Boom></Boom>';
      const defer =
        '<div @defer="visible" @load="C" @placeholder="Boom"></div>';
      const notice = '<Notice error="err()"';
      it.each(
        [boom, defer, `<i @if="true">${boom}</i>`].flatMap(content => [
          [content, `${notice} @if="true"></Notice>`, 'boom'],
          [content, `${notice} @if="err()"></Notice>`, 'boom'],
          [
            content,
            '<span @if="err()">error</span><span @else>no error</span>',
            'error',
          ],
          [
            content,
            '<b @for="e of err() ? [err()] : []">{{ e().message }}</b>',
            'boom',
          ],
          [
            content,
            '<b @switch="err()?.message"><i @case="\'boom\'">yes</i><i @default>no</i></b>',
            'yes',
          ],
        ])
      )('%s then %s', (content, fallback, want) => {
        const p = createParity({ Boom, Notice });
        const after = `<p @fallback>${fallback} / {{ err()?.message }}</p>`;
        for (const body of [content + after, after + content]) {
          const template = `<main><div @error="err">${body}</div></main>`;
          const render = (wrapped: boolean) => {
            const own = () =>
              p.renderAot(template, {
                C,
                Boom,
                err: signal<Error | null>(null),
              });
            return onServer(() =>
              mount(
                wrapped
                  ? createParity({ Own: own }).renderAot('<Own></Own>', {})
                  : own()
              )
            );
          };
          for (const wrapped of [false, true]) {
            expect(visible(render(wrapped))).toBe(`${want} / boom`);
            expect(crashes()).toEqual([]);
          }
        }
      });

      it('stays hidden, and fails the route, when it should', () => {
        const p = createParity({ Boom });
        const render = (content: string) =>
          visible(
            onServer(() =>
              mount(
                p.renderAot(
                  `<main><div @error="err">${content}<p @fallback><i @if="err()"><Boom></Boom></i>caught</p></div></main>`,
                  { err: signal<Error | null>(null) }
                )
              )
            )
          );
        expect(render('ok')).toBe('ok');
        expect(crashes()).toEqual([]);
        render(boom);
        expect(crashes().map(c => c.tag)).toEqual(['Boom']);
      });
    });

    it('orders the components without comparing every pair', () => {
      const compare = vi.spyOn(Node.prototype, 'compareDocumentPosition');
      const count = (rest: string) => {
        compare.mockClear();
        server(
          `<main>${`<Row label="1"></Row><div @defer="visible" @load="C"${rest}></div>`.repeat(20)}</main>`,
          { C, Skeleton }
        );
        return compare.mock.calls.length;
      };
      expect(count('')).toBeLessThan(100);
      expect(count(' @placeholder="Skeleton"')).toBeLessThan(100);
    });

    it('is not created for a host a boundary has detached', () => {
      const host = server(
        '<main><div @error="err"><Boom></Boom><div @defer="visible" @load="C" @placeholder="Skeleton"></div><p @fallback>caught</p></div></main>',
        { C, Skeleton, err: signal<Error | null>(null) }
      );
      expect(visible(host)).toBe('caught');
      unmount(host);
      expect(skeletons).toEqual([]);
    });

    it.each(parents)('%s: does not get the page children', parent => {
      const mounts = vi.fn();
      const Tracked = (): Rendered => {
        mounts();
        return { el: node('i', 'Page'), destroy: () => {} };
      };
      const Slotted = () =>
        parity.renderAot('<aside><slot>Loading</slot></aside>', {});
      const Child = childOf(
        '<article><slot></slot><div @defer="visible" @load="C" @placeholder="Slotted"></div></article>',
        { C, Slotted }
      );
      const p = createParity({ Child, Tracked });
      const host = onServer(() =>
        mount(p[parent]('<main><Child><Tracked></Tracked></Child></main>', {}))
      );
      expect(visible(host)).toBe('PageLoading');
      expect(mounts).toHaveBeenCalledTimes(1);
    });

    it('does not run while `when` waits', () => {
      const text = vi.fn(() => ({ el: document.createTextNode('wait') }));
      const host = server(
        '<main><div @defer="when" @when="false" @load="C" @placeholder="text"></div><div @defer="when" @when="false" @load="C"><svg slot="placeholder"><text>svg</text></svg></div></main>',
        { C, text }
      );
      expect(visible(host)).toBe('');
      expect(text).not.toHaveBeenCalled();
    });

    it.each([
      ['a slot', '><b slot="placeholder">fallback</b>'],
      ['a component', ' @placeholder="Skeleton">'],
    ])('stays inside a fallback: %s', (_name, rest) => {
      const template = `<main><div @error="err"><p>ok</p><div @fallback @defer="visible" @load="C"${rest}<u slot="error">Failed</u></div></div></main>`;
      const want = rest.includes('Skeleton') ? 'SK' : 'fallback';
      for (const render of [server, client]) {
        const scope = (err: Error | null) => ({
          C,
          Skeleton,
          err: signal<Error | null>(err),
        });
        expect(visible(render(template, scope(null)))).toBe('ok');
        expect(visible(render(template, scope(new Error('x'))))).toBe(want);
      }
    });

    it('numbers defers per page, across both compilers', () => {
      const page = () => {
        resetSSRRenderCrashes();
        const p = createParity(lazyOf());
        const host = onServer(() =>
          mount(
            p.renderJit(
              '<main><div @defer="visible" @load="C"></div><CompiledLazy load="C"></CompiledLazy></main>',
              { C }
            )
          )
        );
        return Array.from(host.querySelectorAll('[data-defer-id]'), el =>
          el.getAttribute('data-defer-id')
        );
      };
      const first = page();
      expect(new Set(first).size).toBe(2);
      expect(page()).toEqual(first);
    });
  });

  describe('an error that escapes a branch or a row (BUG-241)', () => {
    const inner = '<i @if="user.show">x</i>OK';
    const scope = () => ({
      on: () => true,
      user: null,
      xs: [1],
      err: signal<Error | null>(null),
    });
    const outers = [
      ['@if', `<p @if="on()">${inner}</p>`],
      ['@switch', `<div @switch="1"><p @case="1">${inner}</p></div>`],
      ['@for', `<p @for="x of xs">${inner}</p>`],
    ];

    it.each(outers)('fails the render: %s', (_name, outer) => {
      expect(() => server(`<main>T${outer}</main>`, scope())).toThrow(/show/);
    });

    it.each(outers)(
      'fails it inside a boundary in the same template: %s',
      (_name, outer) => {
        expect(() =>
          server(
            `<main>T<div @error="err">${outer}<p @fallback>caught</p></div></main>`,
            scope()
          )
        ).toThrow(/show/);
      }
    );

    // The receiving component renders the slot, so the error leaves that one.
    it('is handled by a boundary in the same template through a slot', () => {
      const Wrap = () =>
        parity.renderAot('<section>[<slot></slot>]</section>', {});
      const { renderAot } = createParity({ Wrap });
      const slotted = `<Wrap>${outers[0][1]}</Wrap>`;
      const render = (template: string) =>
        onServer(() => visible(mount(renderAot(template, scope()))));
      expect(
        render(
          `<main>T<div @error="err">${slotted}<p @fallback>caught</p></div>U</main>`
        )
      ).toBe('TcaughtU');
      expect(crashes()).toEqual([]);
      render(`<main>T${slotted}U</main>`);
      expect(crashes().map(c => c.tag)).toEqual(['Wrap']);
    });

    it.each(outers)(
      'is handled by a boundary around the component: %s',
      (_name, outer) => {
        const { renderAot } = createParity({
          Child: childOf(`<section>${outer}</section>`, scope()),
        });
        const render = (template: string, s: Scope) =>
          onServer(() => visible(mount(renderAot(template, s))));

        expect(
          render(
            '<main>T<div @error="err"><Child></Child><p @fallback>caught</p></div></main>',
            scope()
          )
        ).toBe('Tcaught');
        expect(crashes()).toEqual([]);

        render('<main>T<Child></Child></main>', scope());
        expect(crashes().map(c => c.error.message)).toEqual([
          expect.stringMatching(/show/),
        ]);
      }
    );

    it('disposes what the failed render had built', () => {
      const destroyed = vi.fn();
      const Tracked = (): Rendered => {
        onDestroy(destroyed);
        return html('<b>t</b>', {});
      };
      const { renderAot } = createParity({ Tracked });
      expect(() =>
        onServer(() =>
          renderAot(
            '<main><p @for="x of xs"><Tracked></Tracked><i @if="x().user.show">x</i></p></main>',
            { xs: [{ user: { show: true } }, { user: null }] }
          )
        )
      ).toThrow(/show/);
      expect(destroyed).toHaveBeenCalledTimes(1);
    });

    it('leaves a component crash to the boundary in the same template', () => {
      const host = server(
        '<main>T<div @error="err"><p @if="on()">c<Boom></Boom></p><p @fallback>caught</p></div></main>',
        scope()
      );
      expect(visible(host)).toBe('Tcaught');
      expect(crashes()).toEqual([]);
    });

    it.each([
      ['options.value', 'match'],
      ['undefined', 'match'],
      ['true', 'default'],
    ])('reads a throwing @switch as undefined: @case="%s"', (value, text) => {
      const template = `<div @switch="user.show"><p @case="${value}">match</p><p @default>default</p></div>`;
      const all = { user: null, options: {} };
      expect(visible(server(template, all))).toBe(text);
      expect(visible(client(template, all))).toBe(text);
    });
  });
});

it('a compiled <Lazy> under a JIT parent shows only its placeholder', () => {
  const { renderAot } = parity;
  const CompiledLazy = ({ load }: { load?: unknown }) =>
    renderAot(
      '<div @defer="visible" @load="load"><slot name="placeholder"></slot><slot name="error"></slot></div>',
      { load }
    );
  const { renderJit } = createParity({ CompiledLazy });
  const host = onServer(() =>
    mount(
      renderJit(
        '<main><CompiledLazy load="C"><p slot="placeholder">Loading</p><p slot="error">Failed</p></CompiledLazy></main>',
        { C: lazy((() => new Promise(() => {})) as never, { key: 'ssr-jit' }) }
      )
    )
  );
  expect(visible(host)).toBe('Loading');
});
