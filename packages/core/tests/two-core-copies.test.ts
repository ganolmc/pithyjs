import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseFragment } from 'parse5';

type Core = typeof import('../src');
type Binder = typeof import('../src/runtime/applyBindings');
type Signals = typeof import('@pithyjs/signals');

// An app and a package can resolve two physical copies of core; per-render
// state they must agree on lives on `pithyGlobals()`.
async function loadCopy(): Promise<{
  core: Core;
  signals: Signals;
  binder: Binder;
}> {
  vi.resetModules();
  const [core, signals, parser, binder] = await Promise.all([
    import('../src'),
    import('@pithyjs/signals'),
    import('../src/compile/parseHtml'),
    import('../src/runtime/applyBindings'),
  ]);
  parser.setParseFragment(parseFragment);
  return { core, signals, binder };
}

describe('two physical copies of core', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.replaceChildren();
  });

  // Review of #520: copy B did not see copy A's open branch, so it did not
  // mark a failed child, and copy A rendered it again (BUG-161, BUG-090).
  it("renders a child that failed in the other copy's branch once", async () => {
    const a = await loadCopy();
    const b = await loadCopy();
    expect(a.core.html).not.toBe(b.core.html);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    let calls = 0;
    let destroyed = 0;
    const Flaky = () => {
      if (calls++ === 0) return {};
      return {
        el: document.createElement('strong'),
        destroy: () => destroyed++,
      };
    };
    const Wrapper = () =>
      b.core.html('<div><Flaky /></div>', {
        Flaky,
        __importedIdentifiers: new Set(['Flaky']),
      } as Record<string, unknown>);
    const on = a.signals.signal(true);
    const res = a.core.html('<div><Wrapper @if="on()" /></div>', {
      Wrapper,
      Flaky,
      on,
      __importedIdentifiers: new Set(['Wrapper', 'Flaky']),
    } as Record<string, unknown>);
    const host = document.createElement('div');
    host.appendChild(res.el as Node);
    document.body.appendChild(host);

    expect(calls).toBe(1);
    expect(host.querySelector('strong')).toBeNull();
    expect(
      warn.mock.calls.filter(c =>
        String(c[0]).includes('Invalid render result')
      )
    ).toHaveLength(1);
    on.set(false);
    expect(host.querySelector('flaky, strong')).toBeNull();
    expect(destroyed).toBe(0);
  });

  for (const target of ['connected', 'attached later'] as const)
    it(`finishes a static retry pass the other copy drains, target ${target}`, async () => {
      const a = await loadCopy();
      const b = await loadCopy();
      const g = globalThis as Record<string, unknown>;
      const previous = g.__PITHY_SSR__;
      g.__PITHY_SSR__ = true;
      vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      try {
        a.core.resetSSRRenderCrashes();
        const { html, renderChildren, bindComponentTags } = a.core;
        const { signal } = a.signals;
        const top = signal<Error | null>(null);
        const outer = signal<Error | null>(null);
        const inner = signal<Error | null>(new Error('inner'));
        let attempt = 0;
        const RetryCard = () => {
          if (++attempt < 3) throw new Error(`failure ${attempt}`);
          const el = document.createElement('strong');
          el.textContent = 'Recovered';
          return { el, destroy() {} };
        };
        const app = document.createElement('div');
        document.body.appendChild(app);
        const outerTarget = document.createElement('aside');
        const innerTarget = document.createElement('aside');
        const OuterReceiver = () => {
          const res = html(
            '<div data-error="outer"><slot></slot><p data-fallback>Outer</p></div>',
            { outer }
          );
          const outerEl = (res.el as ParentNode).firstElementChild as Element;
          const innerEl = outerEl.querySelector(
            '[data-error="inner"]'
          ) as Element;
          if (target === 'connected') app.append(outerTarget, innerTarget);
          outerTarget.append(outerEl);
          innerTarget.append(innerEl);
          bindComponentTags(innerTarget, { RetryCard }, []);
          innerEl.append(outerEl);
          b.core.html('<Wrap></Wrap>', {
            Wrap: () => ({ el: innerEl, destroy() {} }),
            __importedIdentifiers: new Set(['Wrap']),
          } as Record<string, unknown>);
          innerTarget.append(innerEl);
          outerTarget.append(outerEl);
          bindComponentTags(innerTarget, { RetryCard }, []);
          if (target === 'attached later') app.append(outerTarget, innerTarget);
          return { el: document.createComment('receiver'), destroy() {} };
        };

        const res = html(
          '<main data-error="top"><Forward><OuterReceiver><div data-error="inner"><p data-fallback><RetryCard></RetryCard></p></div></OuterReceiver></Forward><p data-fallback>Top fallback</p></main>',
          {
            Forward: () => renderChildren(),
            OuterReceiver,
            RetryCard,
            top,
            inner,
            __importedIdentifiers: new Set([
              'Forward',
              'OuterReceiver',
              'RetryCard',
            ]),
          } as Record<string, unknown>
        );
        app.prepend(res.el as Node);

        expect(attempt).toBe(2);
        expect(top()?.message).toBe('failure 2');
        expect(a.core.collectUnhandledSSRRenderCrashes()).toEqual([]);
      } finally {
        if (previous === undefined) delete g.__PITHY_SSR__;
        else g.__PITHY_SSR__ = previous;
        a.core.resetSSRRenderCrashes();
      }
    }, 15_000);

  for (const parent of ['jit', 'aot'] as const)
    for (const child of ['component', 'placeholder'] as const)
      it(`a ${child} crash in one copy reaches the boundary of the other, ${parent} parent`, async () => {
        const a = await loadCopy();
        const b = await loadCopy();
        const g = globalThis as Record<string, unknown>;
        const previous = g.__PITHY_SSR__;
        g.__PITHY_SSR__ = true;
        vi.spyOn(console, 'error').mockImplementation(() => {});
        const fragment = (markup: string) =>
          document.createRange().createContextualFragment(markup);
        const Boom = () => {
          throw new Error('boom');
        };
        const Child = () =>
          b.binder.__applyBindings(
            fragment(
              child === 'component'
                ? '<div><boom data-pid="1"></boom></div>'
                : '<div><div data-pid="1"></div></div>'
            ),
            [
              child === 'component'
                ? { t: 'comp', pid: '1', tag: 'Boom', props: {} }
                : {
                    t: 'defer',
                    pid: '1',
                    trigger: 'visible',
                    load: 'C',
                    placeholder: 'Boom',
                  },
            ],
            { Boom }
          );
        try {
          a.core.resetSSRRenderCrashes();
          const err = a.signals.signal<Error | null>(null);
          const ctx = {
            err,
            Child,
            __importedIdentifiers: new Set(['Child']),
          } as Record<string, unknown>;
          const res =
            parent === 'jit'
              ? a.core.html(
                  '<main><div data-error="err"><Child></Child><p data-fallback>caught</p></div></main>',
                  ctx
                )
              : a.binder.__applyBindings(
                  fragment(
                    '<main><div data-pid="1" data-error="err"><child data-pid="2"></child><p data-fallback="">caught</p></div></main>'
                  ),
                  [
                    { t: 'error', pid: '1', expr: 'err' },
                    { t: 'comp', pid: '2', tag: 'Child', props: {} },
                  ],
                  ctx
                );
          document.body.append(res.el as Node);
          expect(err()?.message).toBe('boom');
          expect(document.body.textContent).toBe('caught');
          expect(a.core.collectUnhandledSSRRenderCrashes()).toEqual([]);
        } finally {
          if (previous === undefined) delete g.__PITHY_SSR__;
          else g.__PITHY_SSR__ = previous;
          a.core.resetSSRRenderCrashes();
        }
      }, 15_000);

  const fragment = (markup: string) =>
    document.createRange().createContextualFragment(markup);

  // Each copy of core with its own copy of signals: an effect of one cannot
  // track a signal of the other.
  for (const parent of ['jit', 'aot'] as const)
    for (const child of ['component', 'placeholder'] as const)
      it(`shows the fallback for a signal of the other copy: ${child}, ${parent} parent`, async () => {
        const a = await loadCopy();
        const b = await loadCopy();
        const g = globalThis as Record<string, unknown>;
        g.__PITHY_SSR__ = true;
        vi.spyOn(console, 'error').mockImplementation(() => {});
        const Boom = () => {
          throw new Error('boom');
        };
        const inner =
          child === 'component'
            ? '<boom data-pid="2"></boom>'
            : '<div data-pid="2"></div>';
        const Child = ({ e }: { e: unknown }) =>
          b.binder.__applyBindings(
            fragment(
              `<div data-pid="1" data-error="e">${inner}<p>normal</p><p data-fallback="">caught</p></div>`
            ),
            [
              { t: 'error', pid: '1', expr: 'e' },
              child === 'component'
                ? { t: 'comp', pid: '2', tag: 'Boom', props: {} }
                : {
                    t: 'defer',
                    pid: '2',
                    trigger: 'visible',
                    load: 'C',
                    placeholder: 'Boom',
                  },
            ],
            { Boom, e }
          );
        try {
          a.core.resetSSRRenderCrashes();
          const err = a.signals.signal<Error | null>(null);
          const ctx = {
            err,
            Child,
            __importedIdentifiers: new Set(['Child']),
          } as Record<string, unknown>;
          const res =
            parent === 'jit'
              ? a.core.html('<main><Child e="err"></Child></main>', ctx)
              : a.binder.__applyBindings(
                  fragment('<main><child data-pid="1"></child></main>'),
                  [{ t: 'comp', pid: '1', tag: 'Child', props: { e: 'err' } }],
                  ctx
                );
          document.body.append(res.el as Node);
          const shown = () =>
            Array.from(document.body.querySelectorAll('p'))
              .filter(p => p.style.display !== 'none')
              .map(p => p.textContent);
          expect(err()?.message).toBe('boom');
          expect(shown()).toEqual(['caught']);
          expect(a.core.collectUnhandledSSRRenderCrashes()).toEqual([]);

          err.set(null);
          expect(shown()).toEqual(['normal']);
          a.signals.batch(() => {
            err.set(new Error('x'));
            err.set(null);
          });
          expect(shown()).toEqual(['normal']);
          res.destroy();
          err.set(new Error('after'));
          expect(shown()).toEqual(['normal']);
        } finally {
          delete g.__PITHY_SSR__;
          a.core.resetSSRRenderCrashes();
        }
      }, 15_000);

  for (const binder of ['jit', 'aot'] as const)
    it(`mounts after a retry of the other copy's handle, ${binder}`, async () => {
      const a = await loadCopy();
      const b = await loadCopy();
      vi.spyOn(console, 'error').mockImplementation(() => {});
      let calls = 0;
      const C = a.core.lazy(
        async () => {
          if (++calls === 1) throw new Error('first');
          return () => {
            const el = document.createElement('b');
            el.textContent = 'done';
            return { el, destroy() {} };
          };
        },
        { key: `retry-${binder}` }
      );
      const slots =
        '<span slot="placeholder">wait</span><span slot="error">failed</span>';
      const res =
        binder === 'jit'
          ? b.core.html(
              `<main><div data-defer="when" data-when="true" data-defer-priority="high" data-load="C">${slots}</div></main>`,
              { C }
            )
          : b.binder.__applyBindings(
              fragment(`<main><div data-pid="1">${slots}</div></main>`),
              [
                {
                  t: 'defer',
                  pid: '1',
                  trigger: 'when',
                  when: 'true',
                  load: 'C',
                  priority: 'high',
                },
              ],
              { C }
            );
      document.body.append(res.el as Node);
      await vi.waitFor(() =>
        expect(
          document.querySelector('[data-defer-state="error"]')
        ).toBeTruthy()
      );
      await C.retry();
      await vi.waitFor(() =>
        expect(
          document.querySelector('[data-defer-state="loaded"]')
        ).toBeTruthy()
      );
      expect(calls).toBe(2);
      expect(document.querySelector('b')?.textContent).toBe('done');
      expect(document.body.textContent).not.toContain('failed');
      res.destroy();
    }, 15_000);

  for (const binder of ['jit', 'aot'] as const)
    for (const priority of ['high', 'normal'] as const)
      for (const [retries, owner, when] of [
        ['handle', 'own', 'on()'],
        ['event', 'own', 'on()'],
        ['during', 'own', 'on()'],
        ['handle', 'other', 'on()'],
        ['event', 'other', 'on()'],
        ['during', 'other', 'on()'],
        ['handle', 'other', 'on() && yes'],
        ['handle', 'own', 'on() && yes'],
      ] as const)
        it(`does not mount on a retry while @when is false, ${binder}, ${priority}, ${retries}, ${when} of its ${owner} copy`, async () => {
          const a = await loadCopy();
          const b = await loadCopy();
          vi.spyOn(console, 'error').mockImplementation(() => {});
          let calls = 0;
          let mounts = 0;
          const C = a.core.lazy(
            async () => {
              if (++calls === 1) throw new Error('first');
              return () => {
                mounts++;
                const el = document.createElement('b');
                el.textContent = 'done';
                return { el, destroy() {} };
              };
            },
            { key: `off-${binder}-${priority}-${retries}-${owner}-${when}` }
          );
          const on = (owner === 'own' ? b : a).signals.signal(true);
          const yes = true;
          const slots = '<span slot="error">failed</span>';
          const res =
            binder === 'jit'
              ? b.core.html(
                  `<main><div data-defer="when" data-when="${when}" data-defer-priority="${priority}" data-load="C">${slots}</div></main>`,
                  { C, on, yes }
                )
              : b.binder.__applyBindings(
                  fragment(`<main><div data-pid="1">${slots}</div></main>`),
                  [
                    {
                      t: 'defer',
                      pid: '1',
                      trigger: 'when',
                      when,
                      load: 'C',
                      priority,
                    },
                  ],
                  { C, on, yes }
                );
          document.body.append(res.el as Node);
          let again = () => {};
          document.body.addEventListener(
            'error',
            (event: Event) => {
              again = (event as CustomEvent<{ retry: () => void }>).detail
                .retry;
            },
            { once: true }
          );
          await vi.waitFor(() =>
            expect(
              document.querySelector('[data-defer-state="error"]')
            ).toBeTruthy()
          );
          if (retries === 'during') {
            const retried = C.retry();
            on.set(false);
            await retried;
          } else {
            on.set(false);
            if (retries === 'handle') await C.retry();
            else again();
          }
          await new Promise(resolve => setTimeout(resolve, 20));
          expect(document.querySelector('b')).toBeNull();
          expect(mounts).toBe(0);
          // An effect cannot track a compound of another copy's signals.
          if (owner === 'other' && when !== 'on()') return res.destroy();
          expect(
            document.querySelector<HTMLElement>('[data-defer-error]')?.style
              .display
          ).toBe('none');

          on.set(true);
          await vi.waitFor(() =>
            expect(document.querySelectorAll('b')).toHaveLength(1)
          );
          await new Promise(resolve => setTimeout(resolve, 20));
          expect(mounts).toBe(1);
          expect(calls).toBe(2);
          res.destroy();
        }, 15_000);

  for (const binder of ['jit', 'aot'] as const)
    it(`asks again on a retry after a request that never ends, ${binder}`, async () => {
      const { core, binder: aot } = await loadCopy();
      vi.spyOn(console, 'error').mockImplementation(() => {});
      let calls = 0;
      let finish = (_component: unknown) => {};
      const component = (text: string) => () => {
        const el = document.createElement('b');
        el.textContent = text;
        return { el, destroy() {} };
      };
      const C = core.lazy(
        () =>
          ++calls === 1
            ? new Promise<unknown>(resolve => (finish = resolve))
            : Promise.resolve(component('new')),
        { key: `stuck-${binder}`, timeoutMs: 0 }
      );
      const signals = await import('@pithyjs/signals');
      const on = signals.signal(true);
      const res =
        binder === 'jit'
          ? core.html(
              '<main><div data-defer="when" data-when="on()" data-defer-priority="high" data-defer-timeout="10" data-load="C"></div></main>',
              { C, on }
            )
          : aot.__applyBindings(
              fragment('<main><div data-pid="1"></div></main>'),
              [
                {
                  t: 'defer',
                  pid: '1',
                  trigger: 'when',
                  when: 'on()',
                  load: 'C',
                  priority: 'high',
                  timeout: 10,
                },
              ],
              { C, on }
            );
      let retry = () => {};
      (res.el as Node).firstChild?.addEventListener('error', (event: Event) => {
        retry = (event as CustomEvent<{ retry: () => void }>).detail.retry;
      });
      document.body.append(res.el as Node);
      await vi.waitFor(() =>
        expect(
          document.querySelector('[data-defer-state="error"]')
        ).toBeTruthy()
      );
      retry();
      await vi.waitFor(() =>
        expect(document.querySelector('b')?.textContent).toBe('new')
      );
      expect(calls).toBe(2);
      // The first answer comes late, and must not replace the second.
      finish(component('old'));
      await new Promise(resolve => setTimeout(resolve, 0));
      expect(await C.load()).toBe(C.module);
      expect((C.module as () => { el: Element })().el.textContent).toBe('new');
      expect(document.querySelectorAll('b')).toHaveLength(1);
      res.destroy();
    }, 15_000);

  describe.each(['jit', 'aot'] as const)('@defer="when", %s', binder => {
    type Copy = Awaited<ReturnType<typeof loadCopy>>;
    const text = (value: string) => () => {
      const el = document.createElement('b');
      el.textContent = value;
      return { el, destroy() {} };
    };
    /** Renders a `@defer` with an error slot; `retry` is its error event's. */
    const defer = (
      { core, binder: aot }: Copy,
      scope: Record<string, unknown>,
      { when = 'true', priority = 'high', timeout = 1000 } = {}
    ) => {
      const slot = '<span slot="error">failed</span>';
      const res =
        binder === 'jit'
          ? core.html(
              `<main><div data-defer="when" data-when="${when}" data-defer-priority="${priority}" data-defer-timeout="${timeout}" data-load="C">${slot}</div></main>`,
              scope
            )
          : aot.__applyBindings(
              fragment(`<main><div data-pid="1">${slot}</div></main>`),
              [
                {
                  t: 'defer',
                  pid: '1',
                  trigger: 'when',
                  when,
                  load: 'C',
                  priority: priority as 'high',
                  timeout,
                },
              ],
              scope
            );
      const host = document.createElement('section');
      host.append(res.el as Node);
      document.body.append(host);
      const made = { host, retry: () => {}, state: () => '', res };
      host.addEventListener('error', (event: Event) => {
        made.retry = (event as CustomEvent<{ retry: () => void }>).detail.retry;
      });
      made.state = () =>
        host
          .querySelector('[data-defer-state]')
          ?.getAttribute('data-defer-state') ?? '';
      return made;
    };

    it.each([true, false])(
      'gives two hosts of one handle the result of a retry, succeeds: %s',
      async succeeds => {
        const copy = await loadCopy();
        vi.spyOn(console, 'error').mockImplementation(() => {});
        const all: {
          resolve: (value: unknown) => void;
          reject: (error: Error) => void;
        }[] = [];
        const C = copy.core.lazy(
          () =>
            new Promise<unknown>((resolve, reject) =>
              all.push({ resolve, reject })
            ),
          { key: `shared-${binder}-${succeeds}`, timeoutMs: 0 }
        );
        const short = defer(copy, { C }, { timeout: 10 });
        const long = defer(copy, { C }, { timeout: 5000 });
        await vi.waitFor(() => expect(short.state()).toBe('error'));
        expect(long.state()).toBe('loading');
        short.retry();
        expect(all).toHaveLength(2);
        if (succeeds) all[1].resolve(text('new'));
        else {
          all[1].reject(new Error('again'));
          await vi.waitFor(() => expect(long.state()).toBe('error'));
          all[0].resolve(text('old'));
        }
        const state = succeeds ? 'loaded' : 'error';
        await vi.waitFor(() =>
          expect([short.state(), long.state()]).toEqual([state, state])
        );
        await new Promise(resolve => setTimeout(resolve, 20));
        for (const { host, state: now, res } of [short, long]) {
          expect(now()).toBe(state);
          expect(host.querySelector('b')?.textContent).toBe(
            succeeds ? 'new' : undefined
          );
          res.destroy();
        }
      },
      15_000
    );

    it('gives two hosts one result when a subscriber throws', async () => {
      const copy = await loadCopy();
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const C = copy.core.lazy(() => Promise.resolve(text('done')), {
        key: `observer-hosts-${binder}`,
        timeoutMs: 0,
      });
      C.state.subscribe(state => {
        if (state === 'loaded') throw new Error('observer');
      });
      const hosts = [
        defer(copy, { C }),
        defer(copy, { C }, { priority: 'normal' }),
      ];
      await vi.waitFor(() =>
        expect(hosts.map(host => host.state())).toEqual(['error', 'error'])
      );
      for (const { host, res } of hosts) {
        expect(host.querySelector('b')).toBeNull();
        res.destroy();
      }
    }, 15_000);

    it('shows the fresh module after a cancelled load of an old one', async () => {
      const copy = await loadCopy();
      const { invalidateModule } = await import('../src/runtime/module-cache');
      const all: ((value: unknown) => void)[] = [];
      const C = copy.core.lazy(
        () => new Promise<unknown>(resolve => all.push(resolve)),
        { key: `replaced-host-${binder}`, timeoutMs: 0 }
      );
      const first = defer(copy, { C });
      await vi.waitFor(() => expect(all).toHaveLength(1));
      first.res.destroy();
      C.cancel();
      invalidateModule(C.key);
      const next = defer(copy, { C });
      await vi.waitFor(() => expect(all).toHaveLength(2));
      all[0](text('old'));
      await new Promise(resolve => setTimeout(resolve, 10));
      expect(next.host.querySelector('b')).toBeNull();
      all[1](text('fresh'));
      await vi.waitFor(() =>
        expect(next.host.querySelector('b')?.textContent).toBe('fresh')
      );
      next.res.destroy();
    }, 15_000);

    it.each(['high', 'normal'])(
      'follows a signal that its object replaces, %s priority',
      async priority => {
        const copy = await loadCopy();
        const { signal } = copy.signals;
        const C = copy.core.lazy(async () => text('done'), {
          key: `getter-${binder}-${priority}`,
        });
        const first = signal(true);
        const current = signal({ ready: first });
        const flags = {
          get ready() {
            return current().ready;
          },
        };
        const { host, res } = defer(
          copy,
          { C, flags },
          { when: 'flags.ready()', priority }
        );
        const shows = (count: number) =>
          vi.waitFor(() =>
            expect(host.querySelectorAll('b')).toHaveLength(count)
          );
        await shows(1);
        const second = signal(false);
        current.set({ ready: second });
        await shows(0);
        first.set(false);
        first.set(true);
        await new Promise(resolve => setTimeout(resolve, 10));
        await shows(0);
        second.set(true);
        await shows(1);
        current.set({ ready: signal(false) });
        await shows(0);
        current.set({ ready: signal(true) });
        await shows(1);
        res.destroy();
      },
      15_000
    );

    it('follows the signals of another copy its object is switched between', async () => {
      const a = await loadCopy();
      const b = await loadCopy();
      const C = b.core.lazy(async () => text('done'), {
        key: `getter-other-${binder}`,
      });
      const first = a.signals.signal(true);
      const second = a.signals.signal(false);
      const current = b.signals.signal(first);
      const flags = {
        get ready() {
          return current();
        },
      };
      const { host, res } = defer(b, { C, flags }, { when: 'flags.ready()' });
      const shows = (count: number) =>
        vi.waitFor(() =>
          expect(host.querySelectorAll('b')).toHaveLength(count)
        );
      await shows(1);
      current.set(() => second);
      await shows(0);
      second.set(true);
      await shows(1);
      second.set(false);
      await shows(0);
      res.destroy();
    }, 15_000);
  });

  it('leaves the signal it was switched away from', async () => {
    const a = await loadCopy();
    const b = await loadCopy();
    const { watchFrom } = await import('../src/compile/watchSignal');
    const first = a.signals.signal(1);
    const second = a.signals.signal(2);
    const current = b.signals.signal({ source: first });
    const seen: number[] = [];
    const stop = watchFrom(
      () => current().source,
      () => current().source(),
      value => seen.push(value)
    );
    current.set({ source: second });
    first.set(10);
    second.set(3);
    stop();
    second.set(4);
    expect(seen).toEqual([1, 2, 3]);

    const unsubscribe = vi.fn();
    const source = { subscribe: () => unsubscribe };
    watchFrom(
      () => source,
      () => 1,
      () => {}
    )();
    expect(unsubscribe).toHaveBeenCalledOnce();
  });

  it('runs once for a batch of its own copy', async () => {
    const { signals } = await loadCopy();
    const { watchSignal } = await import('../src/compile/watchSignal');
    const source = signals.signal(0);
    const seen: number[] = [];
    const off = vi.fn();
    const subscribe = source.subscribe;
    source.subscribe = fn => {
      const unsubscribe = subscribe(fn);
      return () => {
        off();
        unsubscribe();
      };
    };
    const stop = watchSignal(source, value => seen.push(value));
    source.set(1);
    signals.batch(() => {
      source.set(2);
      source.set(3);
    });
    stop();
    source.set(4);
    expect(seen).toEqual([0, 1, 3]);
    expect(off).toHaveBeenCalledTimes(1);
  });
});
