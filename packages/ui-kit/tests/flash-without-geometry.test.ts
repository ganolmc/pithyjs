// @vitest-environment jsdom
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { signal } from '@pithyjs/signals';
import { defaultConfig } from '../../core/src/config';
import { createParity, mount } from './helpers/aotParity';

// jsdom's Range has no getBoundingClientRect.
describe('the DEV update flash where a Range has no geometry', () => {
  const { renderAot, renderDev } = createParity({});
  let saved: boolean | undefined;

  beforeAll(() => {
    saved = defaultConfig.devHighlightDomUpdates;
    defaultConfig.devHighlightDomUpdates = true;
  });
  afterAll(() => {
    defaultConfig.devHighlightDomUpdates = saved;
  });

  it('runs in a DOM without Range geometry', () => {
    expect(typeof document.createRange().getBoundingClientRect).not.toBe(
      'function'
    );
  });

  describe.each([
    ['build', renderAot],
    ['JIT', renderDev],
  ] as const)('%s', (_, render) => {
    it('keeps a {{ }} value on first render and on update', () => {
      const msg = signal('hello');
      const host = mount(render('<p>{{ msg() }}</p>', { msg }));
      expect(host.querySelector('p')!.textContent).toBe('hello');

      msg.set('updated');

      expect(host.querySelector('p')!.textContent).toBe('updated');
    });

    it('swaps an @if branch', async () => {
      const on = signal(true);
      const host = mount(
        render('<b @if="on()">yes</b><i @else>no</i>', { on })
      );
      on.set(false);
      await Promise.resolve();

      expect(host.textContent).toBe('no');
    });
  });
});
