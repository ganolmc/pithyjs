/**
 * BUG-018 — a component crash during a server render must reach the caller.
 *
 * The binders deliberately do NOT throw. Under `isSSRMode()` they degrade as
 * they always have and additionally record the crash; `renderToString` then
 * calls `collectUnhandledSSRRenderCrashes()` once the tree is finished and
 * throws on whatever is still recorded. That unit-level half — what gets
 * recorded, and what retracts a record — lives in
 * `packages/core/tests/component-crash-ssr.test.ts`.
 *
 * This file proves the other half: that a recorded crash actually becomes a
 * rejection, and that nothing between the collector and `renderToString`'s
 * caller swallows it. `vite-ssg.ts` wraps its `renderToString` call in a per-route
 * try/catch that pushes onto `failed[]`, and `cli-exit.ts` turns a non-empty
 * `failed[]` into exit code 1 — so a rejecting `renderToString` is exactly what
 * makes a broken static export fail the build instead of shipping.
 */

import { describe, it, expect } from 'vitest';
import { html, type Component } from '@pithyjs/core';
import { signal } from '@pithyjs/signals';
import { __applyBindings } from '@pithyjs/core/runtime/applyBindings';
import { renderToString } from '../render.js';
import { isEnvironmentSetup } from '../environment.js';

const CRASH_MESSAGE = 'BUG-018 SSR render probe';

describe('renderToString — component render crash', () => {
  it('rejects when a component with no error boundary throws during render', async () => {
    const Boom = () => {
      throw new Error(CRASH_MESSAGE);
    };
    const App: Component = () =>
      html(`<main><Boom></Boom></main>`, {
        Boom,
        __importedIdentifiers: new Set(['Boom']),
      });

    await expect(renderToString({ url: '/', App })).rejects.toThrow(
      CRASH_MESSAGE
    );
  });

  it('rejects when an expression throws in a branch of an AOT template (BUG-241)', async () => {
    const App: Component = () => {
      const fragment = document.createDocumentFragment();
      fragment.append(document.createComment('if:r1'));
      return __applyBindings(
        fragment,
        [
          {
            t: 'if',
            pid: 'r1',
            branches: [
              {
                expr: 'true',
                factory: () => {
                  throw new Error(CRASH_MESSAGE);
                },
              },
            ],
          },
        ],
        {}
      );
    };

    await expect(renderToString({ url: '/', App })).rejects.toThrow(
      CRASH_MESSAGE
    );
  });

  it('a nested render that never owns the environment cannot clear the records', async () => {
    // `setupEnvironment` throws when one is already active. The reset used to
    // run BEFORE it, so a nested or overlapping call wiped the in-flight
    // render's crash records on its way to that error — and the outer render
    // then passed its own assertion and reported success.
    //
    // The nested call is made from a component rendered AFTER the crashing one,
    // so there is genuinely a record present to lose.
    const Boom = () => {
      throw new Error(CRASH_MESSAGE);
    };
    const Nester = () => {
      void renderToString({
        url: '/nested',
        App: (() => html('<i></i>', {})) as Component,
      }).catch(() => {
        /* expected: environment already active */
      });
      return { el: document.createElement('span'), destroy: () => {} };
    };

    const App: Component = () =>
      html('<main><Boom></Boom><Nester></Nester></main>', {
        Boom,
        Nester,
        __importedIdentifiers: new Set(['Boom', 'Nester']),
      });

    await expect(renderToString({ url: '/', App })).rejects.toThrow(
      CRASH_MESSAGE
    );
  });

  it('still tears the SSR environment down after the crash propagates', async () => {
    const Boom = () => {
      throw new Error(CRASH_MESSAGE);
    };
    const App: Component = () =>
      html(`<main><Boom></Boom></main>`, {
        Boom,
        __importedIdentifiers: new Set(['Boom']),
      });

    await expect(renderToString({ url: '/', App })).rejects.toThrow();

    // renderToString's `finally` must have run — otherwise the next route in
    // the SSG loop inherits a half-torn-down happy-dom global.
    expect(isEnvironmentSetup()).toBe(false);
  });

  // The component moves its crashed child somewhere, then fails itself and is
  // handled. Whether the child counts depends on where it is at the end.
  describe.each(['jit', 'aot'] as const)('a crash moved elsewhere, %s', by => {
    const render = async (
      place: 'staged' | 'body' | 'detached',
      end: 'published' | 'removed' | 'left'
    ) => {
      const Boom = () => {
        throw new Error(CRASH_MESSAGE);
      };
      const App: Component = () => {
        const err = signal<Error | null>(null);
        const aside = document.createElement('aside');
        err.subscribe(error => {
          if (error && end === 'removed') aside.remove();
        });
        const Portal = () => {
          const host = document.createElement('i');
          const { el } = html('<section><Boom></Boom></section>', {
            Boom,
            __importedIdentifiers: new Set(['Boom']),
          });
          host.append(el);
          aside.append(host);
          if (place === 'body') document.body.append(aside);
          if (place === 'staged') tag()?.append(aside);
          throw new Error('portal');
        };
        const Persist = () => ({
          el: end === 'published' ? aside : document.createElement('i'),
          destroy() {},
        });
        const context = { err, Portal, Persist };
        let root: ParentNode;
        const tag = () => root?.querySelector('portal');
        if (by === 'aot') {
          const fragment = document.createDocumentFragment();
          const main = document.createElement('main');
          main.innerHTML =
            '<div data-pid="1" data-error="err"><portal data-pid="2"></portal><p data-fallback="">caught</p></div><persist data-pid="3"></persist>';
          fragment.append(main);
          root = main;
          return __applyBindings(
            fragment,
            [
              { t: 'error', pid: '1', expr: 'err' },
              { t: 'comp', pid: '2', tag: 'Portal', props: {} },
              { t: 'comp', pid: '3', tag: 'Persist', props: {} },
            ],
            context
          );
        }
        const found = signal<HTMLElement | null>(null);
        root = { querySelector: () => found()?.firstElementChild } as never;
        return html(
          '<main><div @error="err"><div @ref="found"><Portal></Portal></div><p @fallback>caught</p></div><Persist></Persist></main>',
          {
            ...context,
            found,
            __importedIdentifiers: new Set(['Portal', 'Persist']),
          }
        );
      };
      return (await renderToString({ url: '/', App })).html;
    };

    it.each([
      ['staged', 'published'],
      ['detached', 'published'],
      ['body', 'published'],
      ['body', 'left'],
    ] as const)('fails the render: %s, then %s', async (place, end) => {
      await expect(render(place, end)).rejects.toThrow(CRASH_MESSAGE);
    });

    it.each([
      ['staged', 'left'],
      ['detached', 'left'],
      ['body', 'removed'],
    ] as const)('renders the fallback: %s, then %s', async (place, end) => {
      const out = await render(place, end);
      expect(out).toContain('caught');
      expect(out).not.toContain('<boom');
    });
  });

  // A `@defer` whose slot component renders nothing, or something.
  it.each([
    ['empty', false],
    ['filled', true],
  ])(
    'runs a component @placeholder only for a slot that is %s',
    async (_name, filled) => {
      const Boom = () => {
        throw new Error(CRASH_MESSAGE);
      };
      const Label = () => ({
        el: filled
          ? document.createTextNode('busy')
          : document.createComment('empty'),
        destroy() {},
      });
      const App: Component = () => {
        const fragment = document.createDocumentFragment();
        const main = document.createElement('main');
        main.innerHTML =
          '<div data-pid="1"><label-x data-pid="2" slot="placeholder"></label-x></div>';
        fragment.append(main);
        return __applyBindings(
          fragment,
          [
            { t: 'comp', pid: '2', tag: 'Label', props: {} },
            {
              t: 'defer',
              pid: '1',
              trigger: 'visible',
              load: 'C',
              placeholder: 'Boom',
            },
          ],
          { Boom, Label }
        );
      };
      const result = renderToString({ url: '/', App });
      if (filled) expect((await result).html).toContain('busy');
      else await expect(result).rejects.toThrow(CRASH_MESSAGE);
    }
  );
});
