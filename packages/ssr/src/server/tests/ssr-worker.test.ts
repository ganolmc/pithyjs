/**
 * Unit tests for SSR Worker Thread
 *
 * Tests the ssr-worker.ts dual-mode rendering logic:
 * - Simple mode: renderToString (no routeManifestPath)
 * - Full pipeline: renderRoute (with routeManifestPath)
 *
 * Uses data: URLs for component/manifest imports so the dynamic import()
 * succeeds and we can verify which render function gets called.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

// =============================================================================
// Mock Setup (hoisted)
// =============================================================================

const mockPostMessage = vi.hoisted(() => vi.fn());
const mockOn = vi.hoisted(() => vi.fn());

const mockRenderToString = vi.hoisted(() => vi.fn());
const mockRenderRoute = vi.hoisted(() => vi.fn());

// Mock worker_threads — provide parentPort with on/postMessage
vi.mock('worker_threads', () => ({
  parentPort: {
    on: mockOn,
    postMessage: mockPostMessage,
  },
  isMainThread: false,
  workerData: null,
  threadId: 1,
  default: {
    parentPort: {
      on: mockOn,
      postMessage: mockPostMessage,
    },
    isMainThread: false,
    workerData: null,
    threadId: 1,
  },
}));

// Mock render functions
vi.mock('../render.js', () => ({
  renderToString: mockRenderToString,
}));

vi.mock('../render-route.js', () => ({
  renderRoute: mockRenderRoute,
}));

// =============================================================================
// Test Helpers
// =============================================================================

/** Data URL that exports a valid App component function */
const APP_DATA_URL = 'data:text/javascript,export default function App() {}';

/** Data URL that exports a valid route manifest (empty array) */
const MANIFEST_DATA_URL = 'data:text/javascript,export const routes = [];';

/** Capture the 'message' handler registered by the worker */
function getMessageHandler(): (request: unknown) => Promise<void> {
  const calls = mockOn.mock.calls;
  const messageCall = calls.find((call: unknown[]) => call[0] === 'message');
  if (!messageCall) {
    throw new Error('Worker did not register a message handler');
  }
  return messageCall[1] as (request: unknown) => Promise<void>;
}

/** Create a basic mock RenderResult */
function createMockRenderResult() {
  return {
    html: '<div>Hello</div>',
    head: {
      title: 'Test',
      meta: [],
      link: [],
      script: [],
      htmlAttrs: {},
      bodyAttrs: {},
    },
    state: {
      url: '/test',
      params: {},
      query: {},
      loaderData: {},
      timestamp: Date.now(),
      version: '0.1.0',
    },
    status: 200,
    timing: { total: 5, routeMatch: 0, loaders: 0, render: 4, serialize: 1 },
  };
}

/** Create a mock RenderRouteResult (extends RenderResult) */
function createMockRenderRouteResult() {
  return {
    ...createMockRenderResult(),
    routeMatch: { matched: true, params: { id: '42' }, pattern: '/users/:id' },
    loaderResult: { success: true, loaderData: { user: { name: 'Alice' } } },
    cacheControl: 'public, max-age=300',
    timing: { total: 12, routeMatch: 2, loaders: 5, render: 4, serialize: 1 },
  };
}

// =============================================================================
// Tests
// =============================================================================

describe('ssr-worker', () => {
  let handleMessage: (request: unknown) => Promise<void>;

  beforeEach(async () => {
    vi.clearAllMocks();

    // Reset module cache to re-execute worker registration
    vi.resetModules();

    // Dynamically import the worker (triggers parentPort.on('message', ...))
    await import('../ssr-worker.js');

    handleMessage = getMessageHandler();
  });

  describe('message handler registration', () => {
    it('should register a message handler on parentPort', () => {
      expect(mockOn).toHaveBeenCalledWith('message', expect.any(Function));
    });
  });

  describe('simple render mode (no routeManifestPath)', () => {
    it('should call renderToString when no routeManifestPath provided', async () => {
      const mockResult = createMockRenderResult();
      mockRenderToString.mockResolvedValueOnce(mockResult);

      await handleMessage({
        id: 1,
        type: 'render',
        options: {
          url: '/test',
          componentPath: APP_DATA_URL,
        },
      });

      expect(mockRenderToString).toHaveBeenCalledTimes(1);
      expect(mockRenderRoute).not.toHaveBeenCalled();

      const response = mockPostMessage.mock.calls[0][0];
      expect(response.id).toBe(1);
      expect(response.type).toBe('result');
      expect(response.result.html).toBe('<div>Hello</div>');
    });

    it('should wrap renderToString result as RenderRouteResult with undefined route fields', async () => {
      const mockResult = createMockRenderResult();
      mockRenderToString.mockResolvedValueOnce(mockResult);

      await handleMessage({
        id: 2,
        type: 'render',
        options: {
          url: '/page',
          componentPath: APP_DATA_URL,
        },
      });

      const response = mockPostMessage.mock.calls[0][0];
      expect(response.type).toBe('result');
      expect(response.result.routeMatch).toBeUndefined();
      expect(response.result.loaderResult).toBeUndefined();
      expect(response.result.cacheControl).toBeUndefined();
      expect(response.result.html).toBe(mockResult.html);
    });

    it('should pass options to renderToString correctly', async () => {
      mockRenderToString.mockResolvedValueOnce(createMockRenderResult());

      await handleMessage({
        id: 3,
        type: 'render',
        options: {
          url: '/about',
          componentPath: APP_DATA_URL,
          context: { user: 'test' },
          appId: 'root',
          defaultHead: { title: 'About' },
          status: 200,
        },
      });

      expect(mockRenderToString).toHaveBeenCalledWith(
        expect.objectContaining({
          url: '/about',
          context: { user: 'test' },
          appId: 'root',
          head: { title: 'About' },
          status: 200,
        })
      );
    });
  });

  describe('full pipeline mode (with routeManifestPath)', () => {
    it('should call renderRoute when routeManifestPath is provided', async () => {
      const mockResult = createMockRenderRouteResult();
      mockRenderRoute.mockResolvedValueOnce(mockResult);

      await handleMessage({
        id: 10,
        type: 'render',
        options: {
          url: '/users/42',
          componentPath: APP_DATA_URL,
          routeManifestPath: MANIFEST_DATA_URL,
        },
      });

      expect(mockRenderRoute).toHaveBeenCalledTimes(1);
      expect(mockRenderToString).not.toHaveBeenCalled();

      const response = mockPostMessage.mock.calls[0][0];
      expect(response.id).toBe(10);
      expect(response.type).toBe('result');
      expect(response.result.routeMatch).toEqual(mockResult.routeMatch);
      expect(response.result.loaderResult).toEqual(mockResult.loaderResult);
      expect(response.result.cacheControl).toBe('public, max-age=300');
    });

    it('should pass pipeline options to renderRoute', async () => {
      mockRenderRoute.mockResolvedValueOnce(createMockRenderRouteResult());

      await handleMessage({
        id: 11,
        type: 'render',
        options: {
          url: '/dashboard',
          componentPath: APP_DATA_URL,
          routeManifestPath: MANIFEST_DATA_URL,
          loaderTimeout: 5000,
          continueOnError: true,
          defaultHead: { title: 'Dashboard' },
          status: 201,
        },
      });

      expect(mockRenderRoute).toHaveBeenCalledWith(
        expect.objectContaining({
          url: '/dashboard',
          loaderTimeout: 5000,
          continueOnError: true,
          head: { title: 'Dashboard' },
          status: 201,
        })
      );
      // Should also pass routes array from manifest
      expect(mockRenderRoute).toHaveBeenCalledWith(
        expect.objectContaining({
          routes: expect.any(Array),
        })
      );
    });

    it('should cache route manifest across requests to the same path', async () => {
      mockRenderRoute.mockResolvedValue(createMockRenderRouteResult());

      // Two requests with the same manifest path
      await handleMessage({
        id: 12,
        type: 'render',
        options: {
          url: '/page1',
          componentPath: APP_DATA_URL,
          routeManifestPath: MANIFEST_DATA_URL,
        },
      });

      await handleMessage({
        id: 13,
        type: 'render',
        options: {
          url: '/page2',
          componentPath: APP_DATA_URL,
          routeManifestPath: MANIFEST_DATA_URL,
        },
      });

      // Both should succeed with renderRoute
      expect(mockRenderRoute).toHaveBeenCalledTimes(2);
      expect(mockPostMessage.mock.calls[0][0].type).toBe('result');
      expect(mockPostMessage.mock.calls[1][0].type).toBe('result');

      // Cache proof: both calls receive the same routes array reference
      const routes1 = mockRenderRoute.mock.calls[0][0].routes;
      const routes2 = mockRenderRoute.mock.calls[1][0].routes;
      expect(routes1).toBe(routes2);
    });
  });

  describe('error handling', () => {
    it('should post error for unknown request type', async () => {
      await handleMessage({
        id: 99,
        type: 'unknown',
        options: { url: '/test', componentPath: './App.js' },
      });

      expect(mockPostMessage).toHaveBeenCalledTimes(1);
      const response = mockPostMessage.mock.calls[0][0];
      expect(response.id).toBe(99);
      expect(response.type).toBe('error');
      expect(response.error).toContain('Unknown request type');
    });

    it('should post error when component import fails', async () => {
      await handleMessage({
        id: 20,
        type: 'render',
        options: {
          url: '/test',
          componentPath: 'file:///nonexistent/module.js',
        },
      });

      expect(mockPostMessage).toHaveBeenCalledTimes(1);
      const response = mockPostMessage.mock.calls[0][0];
      expect(response.id).toBe(20);
      expect(response.type).toBe('error');
      expect(typeof response.error).toBe('string');
    });

    it('should post error when renderToString rejects', async () => {
      mockRenderToString.mockRejectedValueOnce(new Error('Render failed'));

      await handleMessage({
        id: 21,
        type: 'render',
        options: {
          url: '/broken',
          componentPath: APP_DATA_URL,
        },
      });

      const response = mockPostMessage.mock.calls[0][0];
      expect(response.type).toBe('error');
      expect(response.error).toBe('Render failed');
    });

    it('should post error when renderRoute rejects', async () => {
      mockRenderRoute.mockRejectedValueOnce(new Error('Route render failed'));

      await handleMessage({
        id: 22,
        type: 'render',
        options: {
          url: '/broken',
          componentPath: APP_DATA_URL,
          routeManifestPath: MANIFEST_DATA_URL,
        },
      });

      const response = mockPostMessage.mock.calls[0][0];
      expect(response.type).toBe('error');
      expect(response.error).toBe('Route render failed');
    });
  });

  describe('request/response contract', () => {
    it('should include request id in response', async () => {
      mockRenderToString.mockResolvedValueOnce(createMockRenderResult());

      await handleMessage({
        id: 42,
        type: 'render',
        options: {
          url: '/test',
          componentPath: APP_DATA_URL,
        },
      });

      const response = mockPostMessage.mock.calls[0][0];
      expect(response.id).toBe(42);
    });

    it('should set type to error when render fails', async () => {
      await handleMessage({
        id: 5,
        type: 'render',
        options: {
          url: '/test',
          componentPath: 'file:///does-not-exist.js',
        },
      });

      const response = mockPostMessage.mock.calls[0][0];
      expect(response.type).toBe('error');
      expect(response.error).toBeDefined();
      expect(response.result).toBeUndefined();
    });
  });
});
