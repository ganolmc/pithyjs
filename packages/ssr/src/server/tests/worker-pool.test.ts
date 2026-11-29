/**
 * Unit tests for SSR Worker Pool
 *
 * Tests the worker pool API for concurrent SSR rendering.
 * Note: Integration tests with actual rendering are skipped as they require
 * compiled worker files and full SSR setup.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { availableParallelism } from 'os';

const cpuCount = availableParallelism();

// Hoist the mock worker setup so it's available to both mock and tests
const mockWorkerFn = vi.hoisted(() => {
  const mockWorker = {
    on: vi.fn(),
    postMessage: vi.fn(),
    terminate: vi.fn().mockResolvedValue(0),
  };
  return vi.fn(() => mockWorker);
});

// Mock worker_threads - provide all needed exports without importOriginal
// to prevent real Worker threads from being created
vi.mock('worker_threads', () => ({
  Worker: mockWorkerFn,
  parentPort: null,
  isMainThread: true,
  workerData: null,
  threadId: 0,
  // Provide default export to satisfy vitest ESM requirements
  default: {
    Worker: mockWorkerFn,
    parentPort: null,
    isMainThread: true,
    workerData: null,
    threadId: 0,
  },
}));

// Re-export the mock for tests to use
const Worker = mockWorkerFn;

// Import after mocking
import {
  SSRWorkerPool,
  createSSRWorkerPool,
  type SSRWorkerPoolOptions,
  type WorkerRenderOptions,
} from '../worker-pool.js';

describe('SSRWorkerPool', () => {
  let mockWorkerInstance: {
    on: ReturnType<typeof vi.fn>;
    postMessage: ReturnType<typeof vi.fn>;
    terminate: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    vi.clearAllMocks();

    // Get reference to the mock worker instance
    mockWorkerInstance = {
      on: vi.fn(),
      postMessage: vi.fn(),
      terminate: vi.fn().mockResolvedValue(0),
    };

    (Worker as unknown as ReturnType<typeof vi.fn>).mockImplementation(
      () => mockWorkerInstance
    );
  });

  afterEach(async () => {
    vi.clearAllMocks();
  });

  describe('createSSRWorkerPool()', () => {
    it('should create a pool with default options', () => {
      const pool = createSSRWorkerPool();

      expect(pool).toBeInstanceOf(SSRWorkerPool);
      // Default pool size matches available CPU parallelism
      expect(Worker).toHaveBeenCalledTimes(cpuCount);
    });

    it('should create a pool with custom poolSize', () => {
      const pool = createSSRWorkerPool({ poolSize: 2 });

      expect(pool).toBeInstanceOf(SSRWorkerPool);
      expect(Worker).toHaveBeenCalledTimes(2);
    });

    it('should create a pool with custom options', () => {
      const options: SSRWorkerPoolOptions = {
        poolSize: 3,
        renderTimeout: 5000,
        maxRendersPerWorker: 100,
      };

      const pool = createSSRWorkerPool(options);

      expect(pool).toBeInstanceOf(SSRWorkerPool);
      expect(Worker).toHaveBeenCalledTimes(3);
    });
  });

  describe('constructor', () => {
    it('should use default values when no options provided', () => {
      const pool = new SSRWorkerPool();

      const stats = pool.getStats();
      expect(stats.totalWorkers).toBe(cpuCount); // default poolSize
    });

    it('should register event handlers on workers', () => {
      new SSRWorkerPool({ poolSize: 1 });

      expect(mockWorkerInstance.on).toHaveBeenCalledWith(
        'message',
        expect.any(Function)
      );
      expect(mockWorkerInstance.on).toHaveBeenCalledWith(
        'error',
        expect.any(Function)
      );
      expect(mockWorkerInstance.on).toHaveBeenCalledWith(
        'exit',
        expect.any(Function)
      );
    });

    it('should throw on poolSize of 0', () => {
      expect(() => new SSRWorkerPool({ poolSize: 0 })).toThrow(
        'Invalid poolSize'
      );
    });

    it('should throw on negative poolSize', () => {
      expect(() => new SSRWorkerPool({ poolSize: -1 })).toThrow(
        'Invalid poolSize'
      );
    });

    it('should throw on non-integer poolSize', () => {
      expect(() => new SSRWorkerPool({ poolSize: 2.5 })).toThrow(
        'Invalid poolSize'
      );
    });
  });

  describe('getStats()', () => {
    it('should return correct initial stats', () => {
      const pool = new SSRWorkerPool({ poolSize: 3 });

      const stats = pool.getStats();

      expect(stats).toEqual({
        totalWorkers: 3,
        availableWorkers: 3,
        pendingRequests: 0,
        queuedRequests: 0,
      });
    });

    it('should reflect available workers after render request', async () => {
      const pool = new SSRWorkerPool({ poolSize: 2 });

      // Start a render (won't complete since worker is mocked)
      // Catch expected rejection from shutdown to avoid unhandled promise warning
      const renderPromise = pool.render({
        url: '/test',
        componentPath: './App.js',
      });
      renderPromise.catch(() => {});

      const stats = pool.getStats();

      expect(stats.totalWorkers).toBe(2);
      expect(stats.availableWorkers).toBe(1); // one worker taken
      expect(stats.pendingRequests).toBe(1);
      expect(stats.queuedRequests).toBe(0);

      await pool.shutdown();
    });

    it('should show queued requests when all workers busy', async () => {
      const pool = new SSRWorkerPool({ poolSize: 1 });

      // First request takes the only worker
      // Catch expected rejections from shutdown to avoid unhandled promise warnings
      const render1 = pool.render({ url: '/test1', componentPath: './App.js' });
      render1.catch(() => {});
      // Second request should be queued
      const render2 = pool.render({ url: '/test2', componentPath: './App.js' });
      render2.catch(() => {});

      const stats = pool.getStats();

      expect(stats.totalWorkers).toBe(1);
      expect(stats.availableWorkers).toBe(0);
      expect(stats.pendingRequests).toBe(1);
      expect(stats.queuedRequests).toBe(1);

      await pool.shutdown();
    });
  });

  describe('render()', () => {
    it('should return a promise', async () => {
      const pool = new SSRWorkerPool({ poolSize: 1 });

      const result = pool.render({
        url: '/test',
        componentPath: './App.js',
      });
      // Catch expected rejection from shutdown to avoid unhandled promise warning
      result.catch(() => {});

      expect(result).toBeInstanceOf(Promise);

      await pool.shutdown();
    });

    it('should post message to worker with correct format', async () => {
      const pool = new SSRWorkerPool({ poolSize: 1 });

      const options: WorkerRenderOptions = {
        url: '/dashboard',
        componentPath: './src/App.js',
        context: { user: 'test' },
        appId: 'root',
      };

      // Catch expected rejection from shutdown to avoid unhandled promise warning
      pool.render(options).catch(() => {});

      // componentPath is normalized to file:// URL before sending to worker
      expect(mockWorkerInstance.postMessage).toHaveBeenCalledWith({
        id: expect.any(Number),
        type: 'render',
        options: {
          ...options,
          componentPath: expect.stringMatching(/^file:\/\//),
        },
      });

      await pool.shutdown();
    });

    it('should resolve routeManifestPath to file:// URL', async () => {
      const pool = new SSRWorkerPool({ poolSize: 1 });

      const options: WorkerRenderOptions = {
        url: '/users/123',
        componentPath: './dist/App.js',
        routeManifestPath: './dist/route-manifest.js',
      };

      pool.render(options).catch(() => {});

      const sentMessage = mockWorkerInstance.postMessage.mock.calls[0][0];
      expect(sentMessage.options.componentPath).toMatch(/^file:\/\//);
      expect(sentMessage.options.routeManifestPath).toMatch(/^file:\/\//);

      await pool.shutdown();
    });

    it('should not double-resolve pre-resolved file:// componentPath', async () => {
      const pool = new SSRWorkerPool({ poolSize: 1 });

      const fileUrl = 'file:///absolute/path/App.js';
      pool.render({ url: '/test', componentPath: fileUrl }).catch(() => {});

      const sentMessage = mockWorkerInstance.postMessage.mock.calls[0][0];
      expect(sentMessage.options.componentPath).toBe(fileUrl);

      await pool.shutdown();
    });

    it('should not double-resolve pre-resolved file:// routeManifestPath', async () => {
      const pool = new SSRWorkerPool({ poolSize: 1 });

      const fileUrl = 'file:///absolute/path/routes.js';
      pool
        .render({
          url: '/test',
          componentPath: 'file:///App.js',
          routeManifestPath: fileUrl,
        })
        .catch(() => {});

      const sentMessage = mockWorkerInstance.postMessage.mock.calls[0][0];
      expect(sentMessage.options.routeManifestPath).toBe(fileUrl);

      await pool.shutdown();
    });

    it('should pass routeManifestPath as undefined when not provided', async () => {
      const pool = new SSRWorkerPool({ poolSize: 1 });

      pool.render({ url: '/test', componentPath: './App.js' }).catch(() => {});

      const sentMessage = mockWorkerInstance.postMessage.mock.calls[0][0];
      expect(sentMessage.options.routeManifestPath).toBeUndefined();

      await pool.shutdown();
    });

    it('should pass pipeline options through to worker', async () => {
      const pool = new SSRWorkerPool({ poolSize: 1 });

      const options: WorkerRenderOptions = {
        url: '/test',
        componentPath: './App.js',
        routeManifestPath: './routes.js',
        loaderTimeout: 5000,
        continueOnError: true,
        defaultHead: { title: 'Test' },
        status: 201,
      };

      pool.render(options).catch(() => {});

      const sentMessage = mockWorkerInstance.postMessage.mock.calls[0][0];
      expect(sentMessage.options.loaderTimeout).toBe(5000);
      expect(sentMessage.options.continueOnError).toBe(true);
      expect(sentMessage.options.defaultHead).toEqual({ title: 'Test' });
      expect(sentMessage.options.status).toBe(201);

      await pool.shutdown();
    });

    it('should reject after shutdown', async () => {
      const pool = new SSRWorkerPool({ poolSize: 1 });

      await pool.shutdown();

      await expect(
        pool.render({ url: '/test', componentPath: './App.js' })
      ).rejects.toThrow('Worker pool is shutdown');
    });

    it('should queue requests when no workers available', async () => {
      const pool = new SSRWorkerPool({ poolSize: 1 });

      // First render takes the worker
      // Catch expected rejections from shutdown to avoid unhandled promise warnings
      const render1 = pool.render({ url: '/test1', componentPath: './App.js' });
      render1.catch(() => {});

      // postMessage called once
      expect(mockWorkerInstance.postMessage).toHaveBeenCalledTimes(1);

      // Second render should be queued, not sent
      const render2 = pool.render({ url: '/test2', componentPath: './App.js' });
      render2.catch(() => {});

      // Still only called once (second is queued)
      expect(mockWorkerInstance.postMessage).toHaveBeenCalledTimes(1);

      const stats = pool.getStats();
      expect(stats.queuedRequests).toBe(1);

      await pool.shutdown();
    });

    it('should reject with timeout error when renderTimeout expires', async () => {
      vi.useFakeTimers();

      try {
        const pool = new SSRWorkerPool({ poolSize: 1, renderTimeout: 500 });

        const renderPromise = pool.render({
          url: '/slow',
          componentPath: './App.js',
        });

        // Advance past the timeout
        vi.advanceTimersByTime(501);

        await expect(renderPromise).rejects.toThrow(
          'SSR render timeout after 500ms'
        );

        await pool.shutdown();
      } finally {
        vi.useRealTimers();
      }
    });
  });

  describe('shutdown()', () => {
    it('should return a promise', async () => {
      const pool = new SSRWorkerPool({ poolSize: 1 });

      const result = pool.shutdown();

      expect(result).toBeInstanceOf(Promise);
      await result;
    });

    it('should terminate all workers', async () => {
      const pool = new SSRWorkerPool({ poolSize: 3 });

      await pool.shutdown();

      expect(mockWorkerInstance.terminate).toHaveBeenCalledTimes(3);
    });

    it('should clear all workers from pool', async () => {
      const pool = new SSRWorkerPool({ poolSize: 2 });

      await pool.shutdown();

      const stats = pool.getStats();
      expect(stats.totalWorkers).toBe(0);
      expect(stats.availableWorkers).toBe(0);
    });

    it('should reject pending requests', async () => {
      const pool = new SSRWorkerPool({ poolSize: 1 });

      const renderPromise = pool.render({
        url: '/test',
        componentPath: './App.js',
      });

      await pool.shutdown();

      await expect(renderPromise).rejects.toThrow('Worker pool shutdown');
    });

    it('should reject queued requests', async () => {
      const pool = new SSRWorkerPool({ poolSize: 1 });

      // First request takes the worker
      const firstRender = pool.render({
        url: '/test1',
        componentPath: './App.js',
      });

      // Second request is queued
      const secondRender = pool.render({
        url: '/test2',
        componentPath: './App.js',
      });

      await pool.shutdown();

      await expect(firstRender).rejects.toThrow('Worker pool shutdown');
      await expect(secondRender).rejects.toThrow('Worker pool shutdown');
    });

    it('should clear request queue', async () => {
      const pool = new SSRWorkerPool({ poolSize: 1 });

      // Create promises but don't await - they will be rejected
      const render1 = pool.render({ url: '/test1', componentPath: './App.js' });
      const render2 = pool.render({ url: '/test2', componentPath: './App.js' });

      // Catch expected rejections to avoid unhandled rejection errors
      render1.catch(() => {});
      render2.catch(() => {});

      await pool.shutdown();

      const stats = pool.getStats();
      expect(stats.queuedRequests).toBe(0);
      expect(stats.pendingRequests).toBe(0);
    });
  });

  describe('worker message handling', () => {
    it('should resolve render promise on success response', async () => {
      // Clear mocks first, then set up the mock implementation
      // (vi.clearAllMocks resets mockImplementation, so we must set it after)
      vi.clearAllMocks();

      // Capture the message handler
      let messageHandler: ((response: unknown) => void) | undefined;
      mockWorkerInstance.on.mockImplementation(
        (event: string, handler: (response: unknown) => void) => {
          if (event === 'message') {
            messageHandler = handler;
          }
        }
      );

      const pool = new SSRWorkerPool({ poolSize: 1 });

      const renderPromise = pool.render({
        url: '/test',
        componentPath: './App.js',
      });

      // Simulate worker response
      const mockResult = {
        html: '<div>Test</div>',
        head: { title: 'Test' },
        state: { url: '/test' },
        status: 200,
        timing: { total: 10 },
      };

      // Get the request ID from the postMessage call
      const sentMessage = mockWorkerInstance.postMessage.mock.calls[0][0];

      messageHandler?.({
        id: sentMessage.id,
        type: 'result',
        result: mockResult,
      });

      const result = await renderPromise;
      expect(result).toEqual(mockResult);
    });

    it('should resolve render promise with RenderRouteResult fields', async () => {
      vi.clearAllMocks();

      let messageHandler: ((response: unknown) => void) | undefined;
      mockWorkerInstance.on.mockImplementation(
        (event: string, handler: (response: unknown) => void) => {
          if (event === 'message') {
            messageHandler = handler;
          }
        }
      );

      const pool = new SSRWorkerPool({ poolSize: 1 });

      const renderPromise = pool.render({
        url: '/users/123',
        componentPath: './App.js',
        routeManifestPath: './routes.js',
      });

      // Simulate worker response with RenderRouteResult fields
      const mockResult = {
        html: '<div>User 123</div>',
        head: { title: 'User Profile' },
        state: { url: '/users/123' },
        status: 200,
        timing: {
          total: 15,
          routeMatch: 2,
          loaders: 8,
          render: 4,
          serialize: 1,
        },
        routeMatch: {
          matched: true,
          params: { id: '123' },
          pattern: '/users/:id',
        },
        loaderResult: { success: true, loaderData: { user: { name: 'Test' } } },
        cacheControl: 'public, max-age=60',
      };

      const sentMessage = mockWorkerInstance.postMessage.mock.calls[0][0];
      messageHandler?.({
        id: sentMessage.id,
        type: 'result',
        result: mockResult,
      });

      const result = await renderPromise;
      expect(result.html).toBe('<div>User 123</div>');
      expect(result.routeMatch).toEqual(mockResult.routeMatch);
      expect(result.loaderResult).toEqual(mockResult.loaderResult);
      expect(result.cacheControl).toBe('public, max-age=60');
    });

    it('should reject render promise on error response', async () => {
      // Clear mocks first, then set up the mock implementation
      // (vi.clearAllMocks resets mockImplementation, so we must set it after)
      vi.clearAllMocks();

      // Capture the message handler
      let messageHandler: ((response: unknown) => void) | undefined;
      mockWorkerInstance.on.mockImplementation(
        (event: string, handler: (response: unknown) => void) => {
          if (event === 'message') {
            messageHandler = handler;
          }
        }
      );

      const pool = new SSRWorkerPool({ poolSize: 1 });

      const renderPromise = pool.render({
        url: '/test',
        componentPath: './App.js',
      });

      const sentMessage = mockWorkerInstance.postMessage.mock.calls[0][0];

      messageHandler?.({
        id: sentMessage.id,
        type: 'error',
        error: 'Component not found',
      });

      await expect(renderPromise).rejects.toThrow('Component not found');
    });
  });
});

describe('WorkerRenderOptions', () => {
  it('should accept minimal options', () => {
    const options: WorkerRenderOptions = {
      url: '/test',
      componentPath: './App.js',
    };

    expect(options.url).toBe('/test');
    expect(options.componentPath).toBe('./App.js');
  });

  it('should accept full options', () => {
    const options: WorkerRenderOptions = {
      url: '/dashboard',
      componentPath: './src/App.js',
      context: { user: { id: 1, name: 'Test' } },
      appId: 'root',
    };

    expect(options.url).toBe('/dashboard');
    expect(options.componentPath).toBe('./src/App.js');
    expect(options.context).toEqual({ user: { id: 1, name: 'Test' } });
    expect(options.appId).toBe('root');
  });

  it('should accept renderRoute pipeline options', () => {
    const options: WorkerRenderOptions = {
      url: '/users/123',
      componentPath: './dist/App.js',
      routeManifestPath: './dist/route-manifest.js',
      loaderTimeout: 5000,
      continueOnError: true,
      defaultHead: { title: 'My App' },
      status: 200,
    };

    expect(options.routeManifestPath).toBe('./dist/route-manifest.js');
    expect(options.loaderTimeout).toBe(5000);
    expect(options.continueOnError).toBe(true);
    expect(options.defaultHead).toEqual({ title: 'My App' });
    expect(options.status).toBe(200);
  });
});

describe('SSRWorkerPoolOptions', () => {
  it('should accept empty options', () => {
    const options: SSRWorkerPoolOptions = {};
    expect(options).toEqual({});
  });

  it('should accept all options', () => {
    const options: SSRWorkerPoolOptions = {
      poolSize: 8,
      renderTimeout: 60000,
      maxRendersPerWorker: 500,
    };

    expect(options.poolSize).toBe(8);
    expect(options.renderTimeout).toBe(60000);
    expect(options.maxRendersPerWorker).toBe(500);
  });
});
