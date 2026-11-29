import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { bootstrap } from '../src/runtime/bootstrap';

// Mock @pithyjs/design-system
vi.mock('@pithyjs/design-system', () => ({
  initDesignSystem: vi.fn(),
}));

import { initDesignSystem } from '@pithyjs/design-system';

// Injected router factory mock (core no longer imports @pithyjs/router)
const mockMount = vi.fn();
const mockRouter = { mount: mockMount };
const createRouter = vi.fn(
  (..._args: unknown[]): { mount: (el: HTMLElement) => void } => mockRouter
);

function createMockApp() {
  const el = document.createElement('div');
  el.textContent = 'App';
  return () => ({ el, destroy: vi.fn() });
}

function createMockRoutes() {
  return [{ id: 'root', pattern: '/', imports: {} }] as any;
}

describe('bootstrap()', () => {
  let appContainer: HTMLDivElement;

  beforeEach(() => {
    vi.clearAllMocks();
    createRouter.mockReturnValue(mockRouter);
    appContainer = document.createElement('div');
    appContainer.id = 'app';
    document.body.appendChild(appContainer);
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  // @codex:example pithy.runtime.bootstrap
  it('mounts App component into #app container', async () => {
    const App = createMockApp();
    await bootstrap({
      App,
      routes: createMockRoutes(),
      config: {},
      createRouter,
    });

    expect(appContainer.children.length).toBe(1);
    expect(appContainer.children[0].textContent).toBe('App');
  });

  // @codex:example pithy.runtime.bootstrap
  it('creates router with routes and config', async () => {
    const routes = createMockRoutes();
    const routerConfig = { trailingSlash: 'never', a11y: true };
    await bootstrap({
      App: createMockApp(),
      routes,
      config: { router: routerConfig },
      createRouter,
    });

    expect(createRouter).toHaveBeenCalledWith(routes, routerConfig);
  });

  // @codex:example pithy.runtime.bootstrap
  it('mounts router on the app container', async () => {
    await bootstrap({
      App: createMockApp(),
      routes: createMockRoutes(),
      config: {},
      createRouter,
    });

    expect(mockMount).toHaveBeenCalledWith(appContainer);
  });

  it('initializes design system when configured', async () => {
    const dsConfig = { colors: true, typography: true };
    await bootstrap({
      App: createMockApp(),
      routes: createMockRoutes(),
      config: { designSystem: dsConfig },
      createRouter,
    });

    expect(initDesignSystem).toHaveBeenCalledWith(dsConfig);
  });

  it('skips design system init when not configured', async () => {
    await bootstrap({
      App: createMockApp(),
      routes: createMockRoutes(),
      config: {},
      createRouter,
    });

    expect(initDesignSystem).not.toHaveBeenCalled();
  });

  it('uses custom appId from config', async () => {
    appContainer.id = 'custom-root';
    await bootstrap({
      App: createMockApp(),
      routes: createMockRoutes(),
      config: { appId: 'custom-root' },
      createRouter,
    });

    expect(appContainer.children.length).toBe(1);
  });

  it('throws when container element is not found', async () => {
    document.body.innerHTML = ''; // remove #app

    await expect(
      bootstrap({
        App: createMockApp(),
        routes: createMockRoutes(),
        config: {},
        createRouter,
      })
    ).rejects.toThrow('[pithy] Container element #app not found');
  });

  it('throws an actionable error when createRouter is omitted (untyped caller)', async () => {
    await expect(
      // Cast away the required `createRouter` to simulate an untyped JS caller.
      bootstrap({
        App: createMockApp(),
        routes: createMockRoutes(),
        config: {},
      } as unknown as Parameters<typeof bootstrap>[0])
    ).rejects.toThrow(/requires a 'createRouter' option/);
    // Fail fast: the guard runs before App mounts, so nothing is left in the DOM.
    expect(appContainer.children.length).toBe(0);
  });

  it('throws with custom appId in error message', async () => {
    document.body.innerHTML = '';

    await expect(
      bootstrap({
        App: createMockApp(),
        routes: createMockRoutes(),
        config: { appId: 'my-app' },
        createRouter,
      })
    ).rejects.toThrow('[pithy] Container element #my-app not found');
  });

  it('passes empty object as router config when none provided', async () => {
    await bootstrap({
      App: createMockApp(),
      routes: createMockRoutes(),
      config: {},
      createRouter,
    });

    expect(createRouter).toHaveBeenCalledWith(expect.anything(), {});
  });

  it('calls operations in correct order: design system → mount app → router → mount router', async () => {
    const callOrder: string[] = [];

    (initDesignSystem as any).mockImplementation(() =>
      callOrder.push('designSystem')
    );
    createRouter.mockImplementation(() => {
      callOrder.push('createRouter');
      return { mount: () => callOrder.push('routerMount') };
    });

    const App = () => {
      callOrder.push('appRender');
      return { el: document.createElement('div'), destroy: vi.fn() };
    };

    await bootstrap({
      App,
      routes: createMockRoutes(),
      config: { designSystem: { colors: true } },
      createRouter,
    });

    // App renders before router creation — if App() throws,
    // no router listeners are leaked
    expect(callOrder).toEqual([
      'designSystem',
      'appRender',
      'createRouter',
      'routerMount',
    ]);
  });
});
