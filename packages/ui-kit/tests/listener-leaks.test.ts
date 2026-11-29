// @vitest-environment jsdom

import { describe, it, expect } from 'vitest';
import { trackListenerLeaks } from './helpers/listener-leaks';

/**
 * The leak detector is itself a gate, so its false positives matter as much as
 * its true ones: a hygiene assertion that goes red for a correct component does
 * not get investigated, it gets deleted, and the real coverage goes with it.
 *
 * Nothing in the kit registers with `{ once: true }` or an `AbortSignal` today,
 * which is exactly why these are here — the first component that does would
 * otherwise arrive at a red `expect(leaks).toEqual([])` it did not cause.
 */
describe('trackListenerLeaks', () => {
  it('reports a listener that was never removed', () => {
    // Guards everything below: a detector that reports nothing at all would
    // pass every "not a leak" case vacuously.
    return trackListenerLeaks(() => {
      document.createElement('div').addEventListener('click', () => {});
    }).then(leaks => {
      expect(leaks).toEqual([{ type: 'click', target: 'div', capture: false }]);
    });
  });

  it('books an explicit removal', async () => {
    const leaks = await trackListenerLeaks(() => {
      const el = document.createElement('div');
      const fn = (): void => {};
      el.addEventListener('click', fn);
      el.removeEventListener('click', fn);
    });
    expect(leaks).toEqual([]);
  });

  it('does not report a { once: true } listener', async () => {
    const leaks = await trackListenerLeaks(() => {
      document
        .createElement('div')
        .addEventListener('animationend', () => {}, { once: true });
    });
    expect(leaks).toEqual([]);
  });

  it('does not report a listener whose AbortController was aborted', async () => {
    const leaks = await trackListenerLeaks(() => {
      const controller = new AbortController();
      document
        .createElement('div')
        .addEventListener('click', () => {}, { signal: controller.signal });
      // This abort IS the removal — the whole point of the idiom.
      controller.abort();
    });
    expect(leaks).toEqual([]);
  });

  it('still reports a listener whose AbortController was never aborted', async () => {
    const leaks = await trackListenerLeaks(() => {
      const controller = new AbortController();
      document
        .createElement('div')
        .addEventListener('click', () => {}, { signal: controller.signal });
    });
    expect(leaks).toEqual([{ type: 'click', target: 'div', capture: false }]);
  });

  it('distinguishes capture from bubble on the same target and type', async () => {
    const leaks = await trackListenerLeaks(() => {
      const el = document.createElement('div');
      const fn = (): void => {};
      el.addEventListener('click', fn, true);
      el.addEventListener('click', fn);
      el.removeEventListener('click', fn);
    });
    expect(leaks).toEqual([{ type: 'click', target: 'div', capture: true }]);
  });

  it('restores the prototype even when the body throws', async () => {
    const before = EventTarget.prototype.addEventListener;
    await expect(
      trackListenerLeaks(() => {
        throw new Error('boom');
      })
    ).rejects.toThrow('boom');
    expect(EventTarget.prototype.addEventListener).toBe(before);
  });
});
