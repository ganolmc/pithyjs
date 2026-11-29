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
});
