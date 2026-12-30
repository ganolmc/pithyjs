import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { html } from '@pithyjs/core';
import { getGlobalRouter } from '@pithyjs/router';
import { HYDRATED_FLAG, SSR_VERSION, STATE_VAR_NAME } from '../../shared/types';
import { bootstrap } from '../bootstrap';
import { hasStarted, isHydrated } from '../hydrate';

/** `bootstrap()` with the real router, over an exported page. */
describe('bootstrap() over an exported page', () => {
  const clicked = vi.fn();
  const hydrated = vi.fn();
  let release: Array<() => void>;
  let allowed: boolean;

  const key = vi.fn();
  const destroyed = vi.fn();
  const listeners: Array<() => void> = [];
  const App = () => {
    const { el } = html('<div><main data-router-outlet></main></div>');
    const listener = () => key();
    document.addEventListener('keydown', listener);
    listeners.push(listener);
    return {
      el,
      destroy: () => {
        document.removeEventListener('keydown', listener);
        destroyed();
      },
    };
  };
  const page = (id: string) => async () => ({
    default: () => {
      const el = document.createElement('button');
      el.id = id;
      el.addEventListener('click', () => clicked(id));
      return { el };
    },
  });
  const held = () => new Promise<boolean>(r => release.push(() => r(true)));
  const route = (pattern: string, guard: () => unknown) => ({
    id: pattern,
    pattern,
    path: `/pages${pattern}`,
    segments: pattern.split('/').filter(Boolean),
    params: [],
    children: [],
    metadata: {
      isStatic: true,
      isDynamic: false,
      isCatchAll: false,
      isGroup: false,
    },
    imports: {
      page: page(pattern.slice(1)),
      config: async () => ({ guards: [guard] }),
    },
  });
  const start = () =>
    bootstrap({
      App,
      routes: [
        route('/first', held),
        route('/denied', () => allowed),
        {
          ...route('/broken', () => true),
          imports: { page: () => Promise.reject(new Error('chunk')) },
        },
        {
          ...route('/throws', () => true),
          imports: {
            page: async () => ({
              default: () => {
                throw new Error('factory');
              },
            }),
          },
        },
        route('/redirects', () => ({ redirect: '/denied' })),
        route('/second', () => true),
        route('/leaves', () => {
          void router().navigate('/denied');
          return true;
        }),
      ],
      config: {},
    } as unknown as Parameters<typeof bootstrap>[0]);
  const router = () => getGlobalRouter()!;
  const click = () =>
    document.querySelector<HTMLElement>('main button')!.click();

  beforeEach(() => {
    release = [];
    allowed = false;
    clicked.mockClear();
    hydrated.mockClear();
    key.mockClear();
    destroyed.mockClear();
    window.history.replaceState(null, '', '/first');
    document.body.innerHTML =
      '<div id="app"><div><main data-router-outlet><button>Exported</button></main></div></div>';
    Reflect.set(window, STATE_VAR_NAME, {
      url: '/first',
      params: {},
      query: {},
      loaderData: {},
      timestamp: Date.now(),
      version: SSR_VERSION,
    });
    window.addEventListener('pithy:hydrated', hydrated);
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    getGlobalRouter()?.dispose();
    listeners
      .splice(0)
      .forEach(l => document.removeEventListener('keydown', l));
    window.removeEventListener('pithy:hydrated', hydrated);
    Reflect.deleteProperty(window, STATE_VAR_NAME);
    Reflect.deleteProperty(window, HYDRATED_FLAG);
    Reflect.deleteProperty(window, '__PITHY_HYDRATION_PENDING__');
    document.body.innerHTML = '';
    window.history.replaceState(null, '', '/');
    vi.restoreAllMocks();
  });

  it('resolves only once the page works', async () => {
    const done = vi.fn();
    const booted = start().then(done);
    await vi.waitFor(() => expect(release).toHaveLength(1));
    expect(done).not.toHaveBeenCalled();

    release[0]!();
    await booted;
    expect(isHydrated()).toBe(true);
    click();
    expect(clicked).toHaveBeenCalledWith('first');
  });

  it('opens the first page after a denied navigation replaced it', async () => {
    const booted = start();
    await vi.waitFor(() => expect(release).toHaveLength(1));
    expect(await router().navigate('/denied')).toBe(false);
    release[0]!();
    await vi.waitFor(() => expect(release).toHaveLength(2));
    expect(hydrated).not.toHaveBeenCalled();

    release[1]!();
    await booted;
    expect(hydrated).toHaveBeenCalledTimes(1);
    click();
    expect(clicked).toHaveBeenCalledWith('first');
    expect(window.location.pathname).toBe('/first');
  });

  it('lets another bootstrap start after the router is disposed early', async () => {
    const booted = start();
    await vi.waitFor(() => expect(release).toHaveLength(1));
    router().dispose();
    await booted;
    release[0]!();
    expect(hydrated).not.toHaveBeenCalled();
    expect(hasStarted()).toBe(false);

    const again = start();
    await vi.waitFor(() => expect(release).toHaveLength(2));
    release[1]!();
    await again;
    expect(hydrated).toHaveBeenCalledTimes(1);
    click();
    expect(clicked).toHaveBeenCalledWith('first');

    expect(destroyed).toHaveBeenCalledTimes(1);
    document.dispatchEvent(new Event('keydown'));
    expect(key).toHaveBeenCalledTimes(1);
  });

  it('is not claimed when the first page never gets to show', async () => {
    window.history.replaceState(null, '', '/leaves');
    await start();
    expect(document.querySelector('main')?.textContent).toBe('Exported');
    expect(hydrated).not.toHaveBeenCalled();
    expect(hasStarted()).toBe(false);

    // The router still runs, so a restart must replace it, not add a second.
    const abandoned = vi.spyOn(router(), 'dispose');
    window.history.replaceState(null, '', '/first');
    const again = start();
    await vi.waitFor(() => expect(release).toHaveLength(1));
    release[0]!();
    await again;
    expect(abandoned).toHaveBeenCalled();
    expect(hydrated).toHaveBeenCalledTimes(1);
  });

  it('still opens the next page after the first never got to show', async () => {
    window.history.replaceState(null, '', '/leaves');
    await start();
    expect(await router().navigate('/second')).toBe(true);
    click();
    expect(clicked).toHaveBeenCalledWith('second');
  });

  it.each(['/denied', '/redirects'])(
    'is not claimed when a guard denies the first page, and may be tried again: %s',
    async path => {
      window.history.replaceState(null, '', path);
      await start();
      expect(document.querySelector('main')?.textContent).toBe('Exported');
      expect(hydrated).not.toHaveBeenCalled();
      expect(hasStarted()).toBe(false);

      allowed = true;
      await start();
      expect(hydrated).toHaveBeenCalledTimes(1);
      click();
      expect(clicked).toHaveBeenCalledWith('denied');
    }
  );

  it.each(['/broken', '/throws'])(
    'shows an error in place of the exported page when the first page fails: %s',
    async path => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      window.history.replaceState(null, '', path);
      await start();
      expect(document.querySelector('main')?.textContent).toContain(
        'Could not load'
      );
    }
  );

  it('is claimed over a static page no route matches', async () => {
    window.history.replaceState(null, '', '/nothing-here');
    await start();
    expect(document.querySelector('main')?.textContent).toBe('Exported');
    expect(hydrated).toHaveBeenCalledTimes(1);
  });

  it('makes a second caller wait for the first', async () => {
    const done = vi.fn();
    const both = [start(), start()].map(p => p.then(done));
    await vi.waitFor(() => expect(release).toHaveLength(1));
    await new Promise(r => setTimeout(r, 20));
    expect(done).not.toHaveBeenCalled();

    release[0]!();
    await Promise.all(both);
    expect(release).toHaveLength(1);
    expect(hydrated).toHaveBeenCalledTimes(1);
    click();
    expect(clicked).toHaveBeenCalledTimes(1);
  });
});
