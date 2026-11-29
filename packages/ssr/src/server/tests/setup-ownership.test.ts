import { describe, it, expect } from 'vitest';
import { signal, computed, onCleanup } from '@pithyjs/signals';
import { html, type Component } from '@pithyjs/core';
import { renderToString } from '../render.js';

/**
 * `renderToString` instantiates the root `App()` per request and calls its
 * `destroy` in a `finally`. Without an owner, a `computed()` created during
 * that setup stayed subscribed to any module-scope signal it read, so each
 * request left one more live computed behind and the Nth update cost N
 * recomputes.
 */
describe('SSR root component setup owns what it creates', () => {
  it('does not accumulate setup computeds across requests', async () => {
    const moduleSignal = signal(0);
    let recomputes = 0;

    const App: Component = () => {
      computed(() => {
        recomputes += 1;
        return moduleSignal();
      }).subscribe(() => {});
      return html(`<div class="probe">hi</div>`);
    };

    await renderToString({ url: '/', App });
    moduleSignal.set(1);
    const afterFirst = recomputes;
    expect(afterFirst, 'the computed never computed at all').toBeGreaterThan(0);

    await renderToString({ url: '/', App });
    const secondMount = recomputes;
    moduleSignal.set(2);

    expect(
      recomputes - secondMount,
      'a finished request left a live computed subscribed to a module signal'
    ).toBe(0);
  });
});

describe('SSR setup-root cleanup failures', () => {
  it('does not fail a rendered response when a setup cleanup throws', async () => {
    const App: Component = () => {
      onCleanup(() => {
        throw new Error('setup cleanup blew up');
      });
      return html(`<div class="probe">hi</div>`);
    };

    const result = await renderToString({ url: '/', App });

    expect(result.status).toBe(200);
    expect(result.html).toContain('probe');
  });
});
