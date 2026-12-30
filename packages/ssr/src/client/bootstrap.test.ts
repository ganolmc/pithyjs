import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';

// Use vi.hoisted so mock fns are available inside vi.mock factories (which are hoisted)
const {
  mockCoreBootstrap,
  mockMount,
  mockHydrate,
  mockReadState,
  mockHasStarted,
  mockInitDesignSystem,
  mockCreateRouter,
} = vi.hoisted(() => {
  const mockMount = vi.fn();
  const mockRouter = {
    mount: mockMount,
    ready: () => Promise.resolve(true),
    dispose: vi.fn(),
  };
  return {
    mockCoreBootstrap: vi.fn(),
    mockMount,
    mockRouter,
    mockHydrate: vi.fn(),
    mockReadState: vi.fn(),
    mockHasStarted: vi.fn(() => false),
    mockInitDesignSystem: vi.fn(),
    mockCreateRouter: vi.fn(() => mockRouter),
  };
});

vi.mock('@pithyjs/core', () => ({
  bootstrap: mockCoreBootstrap,
}));

vi.mock('@pithyjs/router', () => ({
  createRouter: mockCreateRouter,
}));

vi.mock('@pithyjs/design-system', () => ({
  initDesignSystem: mockInitDesignSystem,
}));

vi.mock('./hydrate.js', () => ({
  hydrate: mockHydrate,
  readState: mockReadState,
  hasStarted: mockHasStarted,
}));

import { bootstrap } from './bootstrap';

function createMockApp() {
  const el = document.createElement('div');
  el.textContent = 'App';
  return () => ({ el, destroy: vi.fn() });
}

function createMockRoutes() {
  return [{ id: 'root', pattern: '/', imports: {} }] as any;
}

describe('SSR client bootstrap()', () => {
  let appContainer: HTMLDivElement;

  beforeEach(() => {
    vi.clearAllMocks();
    appContainer = document.createElement('div');
    appContainer.id = 'app';
    document.body.appendChild(appContainer);
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('delegates to coreBootstrap in fresh-mount path', async () => {
    mockReadState.mockReturnValue(undefined);
    await bootstrap({
      App: createMockApp(),
      routes: createMockRoutes(),
      config: {},
    });

    expect(mockCoreBootstrap).toHaveBeenCalledOnce();
  });

  describe('fresh mount (no SSR state)', () => {
    beforeEach(() => {
      mockReadState.mockReturnValue(undefined);
    });

    // @codex:example pithy.ssr.client-bootstrap
    it('delegates to core bootstrap when no SSR state exists', async () => {
      const App = createMockApp();
      const routes = createMockRoutes();
      const config = { router: { a11y: true } };

      await bootstrap({ App, routes, config });

      // SSR wrapper injects the router factory when delegating to core.
      expect(mockCoreBootstrap).toHaveBeenCalledWith({
        App,
        routes,
        config,
        createRouter: mockCreateRouter,
      });
      expect(mockHydrate).not.toHaveBeenCalled();
    });

    it('does not init design system or router directly', async () => {
      await bootstrap({
        App: createMockApp(),
        routes: createMockRoutes(),
        config: { designSystem: { colors: true } },
      });

      expect(mockInitDesignSystem).not.toHaveBeenCalled();
      expect(mockCreateRouter).not.toHaveBeenCalled();
    });
  });

  describe('hydration path (SSR state present)', () => {
    const mockState = {
      url: '/',
      status: 200,
      timestamp: Date.now(),
      version: '1',
    };

    beforeEach(() => {
      mockReadState.mockReturnValue(mockState);
    });

    // @codex:example pithy.ssr.client-bootstrap
    it('calls hydrate when SSR state exists', async () => {
      const App = createMockApp();
      await bootstrap({ App, routes: createMockRoutes(), config: {} });

      expect(mockHydrate).toHaveBeenCalledWith(
        App,
        expect.objectContaining({
          target: appContainer,
          state: mockState,
          onHydrated: expect.any(Function),
          onError: expect.any(Function),
        })
      );
      expect(mockCoreBootstrap).not.toHaveBeenCalled();
    });

    it('initializes design system before hydration', async () => {
      const dsConfig = { colors: true, typography: true };
      await bootstrap({
        App: createMockApp(),
        routes: createMockRoutes(),
        config: { designSystem: dsConfig },
      });

      expect(mockInitDesignSystem).toHaveBeenCalledWith(dsConfig);
    });

    it('skips design system init when not configured', async () => {
      await bootstrap({
        App: createMockApp(),
        routes: createMockRoutes(),
        config: {},
      });

      expect(mockInitDesignSystem).not.toHaveBeenCalled();
    });

    // @codex:example pithy.ssr.client-bootstrap
    it('creates router with routes and config in onHydrated', async () => {
      const routes = createMockRoutes();
      const routerConfig = { trailingSlash: 'never' };
      await bootstrap({
        App: createMockApp(),
        routes,
        config: { router: routerConfig },
      });

      // Router is deferred until onHydrated to avoid leaking listeners
      expect(mockCreateRouter).not.toHaveBeenCalled();

      const hydrateCall = mockHydrate.mock.calls[0];
      hydrateCall[1].onHydrated();

      expect(mockCreateRouter).toHaveBeenCalledWith(routes, routerConfig);
    });

    it.each([
      ['.view', '.view'],
      // As `Router.mount` reads them.
      ['', '[data-router-outlet]'],
      [undefined, '[data-router-outlet]'],
    ])('names the outlet %j to hydrate as %j', async (given, passed) => {
      await bootstrap({
        App: createMockApp(),
        routes: createMockRoutes(),
        config: { router: { outletSelector: given } },
      });
      expect(mockHydrate).toHaveBeenCalledWith(
        expect.any(Function),
        expect.objectContaining({ outletSelector: passed })
      );
    });

    it('uses custom appId from config', async () => {
      appContainer.id = 'custom-root';
      await bootstrap({
        App: createMockApp(),
        routes: createMockRoutes(),
        config: { appId: 'custom-root' },
      });

      expect(mockHydrate).toHaveBeenCalled();
    });

    it('throws when container element is not found', async () => {
      document.body.innerHTML = '';

      await expect(
        bootstrap({
          App: createMockApp(),
          routes: createMockRoutes(),
          config: {},
        })
      ).rejects.toThrow('[pithy] Container element #app not found');
    });

    it('mounts router in onHydrated callback', async () => {
      await bootstrap({
        App: createMockApp(),
        routes: createMockRoutes(),
        config: {},
      });

      const hydrateCall = mockHydrate.mock.calls[0];
      const options = hydrateCall[1];
      options.onHydrated();

      expect(mockMount).toHaveBeenCalledWith(appContainer);
    });

    it('short-circuits when already hydrated (no duplicate router)', async () => {
      mockHasStarted.mockReturnValueOnce(true);
      await bootstrap({
        App: createMockApp(),
        routes: createMockRoutes(),
        config: {},
      });

      expect(mockCreateRouter).not.toHaveBeenCalled();
      expect(mockHydrate).not.toHaveBeenCalled();
      expect(mockCoreBootstrap).not.toHaveBeenCalled();
    });

    it('onError logs only and does not remount (hydrate owns fallback)', async () => {
      const App = createMockApp();
      await bootstrap({
        App,
        routes: createMockRoutes(),
        config: {},
      });

      const hydrateCall = mockHydrate.mock.calls[0];
      const options = hydrateCall[1];

      // onError should not throw and should not trigger router.mount()
      const mountCallsBefore = mockMount.mock.calls.length;

      options.onError(new Error('hydration failed'));

      // No additional router.mount() — hydrate() owns the fallback
      expect(mockMount).toHaveBeenCalledTimes(mountCallsBefore);
    });
  });
});
