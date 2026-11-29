import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// We need to mock IntersectionObserver before importing the module
let mockCallback: IntersectionObserverCallback | null = null;
let mockObserve: ReturnType<typeof vi.fn>;
let mockUnobserve: ReturnType<typeof vi.fn>;
let mockDisconnect: ReturnType<typeof vi.fn>;
let mockOptions: IntersectionObserverInit | undefined;

// Create mock IntersectionObserver
class MockIntersectionObserver {
  constructor(
    callback: IntersectionObserverCallback,
    options?: IntersectionObserverInit
  ) {
    mockCallback = callback;
    mockOptions = options;
  }
  observe = mockObserve;
  unobserve = mockUnobserve;
  disconnect = mockDisconnect;
  root = null;
  rootMargin = '';
  thresholds = [];
  takeRecords = () => [];
}

// Reset mocks before each test
beforeEach(() => {
  mockObserve = vi.fn();
  mockUnobserve = vi.fn();
  mockDisconnect = vi.fn();
  mockCallback = null;
  mockOptions = undefined;

  // Assign fresh mocks to the class prototype
  MockIntersectionObserver.prototype.observe = mockObserve;
  MockIntersectionObserver.prototype.unobserve = mockUnobserve;
  MockIntersectionObserver.prototype.disconnect = mockDisconnect;

  vi.stubGlobal('IntersectionObserver', MockIntersectionObserver);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

// Helper to simulate intersection
function triggerIntersection(target: Element, isIntersecting: boolean) {
  if (mockCallback) {
    mockCallback(
      [
        {
          target,
          isIntersecting,
          intersectionRatio: isIntersecting ? 0.5 : 0,
          boundingClientRect: {} as DOMRectReadOnly,
          intersectionRect: {} as DOMRectReadOnly,
          rootBounds: null,
          time: Date.now(),
        },
      ],
      {} as IntersectionObserver
    );
  }
}

describe('Visibility Trigger', () => {
  describe('DEFAULT_VISIBILITY_MARGIN', () => {
    it('should be 200px', async () => {
      const { DEFAULT_VISIBILITY_MARGIN } = await import(
        '../src/runtime/visibility-trigger'
      );
      expect(DEFAULT_VISIBILITY_MARGIN).toBe('200px');
    });
  });

  describe('observeVisibilityOnce', () => {
    it('should create an IntersectionObserver', async () => {
      const { observeVisibilityOnce } = await import(
        '../src/runtime/visibility-trigger'
      );
      const element = document.createElement('div');
      const callback = vi.fn();

      observeVisibilityOnce(element, callback);

      expect(mockCallback).not.toBeNull();
    });

    it('should observe the element', async () => {
      const { observeVisibilityOnce } = await import(
        '../src/runtime/visibility-trigger'
      );
      const element = document.createElement('div');
      const callback = vi.fn();

      observeVisibilityOnce(element, callback);

      expect(mockObserve).toHaveBeenCalledWith(element);
    });

    it('should use default config values', async () => {
      const { observeVisibilityOnce } = await import(
        '../src/runtime/visibility-trigger'
      );
      const element = document.createElement('div');
      const callback = vi.fn();

      observeVisibilityOnce(element, callback);

      expect(mockOptions).toMatchObject({
        root: null,
        rootMargin: '200px',
        threshold: 0.1,
      });
    });

    it('should use custom config values', async () => {
      const { observeVisibilityOnce } = await import(
        '../src/runtime/visibility-trigger'
      );
      const element = document.createElement('div');
      const callback = vi.fn();
      const customRoot = document.createElement('div');

      observeVisibilityOnce(element, callback, {
        rootMargin: '100px',
        threshold: 0.5,
        root: customRoot,
      });

      expect(mockOptions).toMatchObject({
        root: customRoot,
        rootMargin: '100px',
        threshold: 0.5,
      });
    });

    it('should call callback when element becomes visible', async () => {
      const { observeVisibilityOnce } = await import(
        '../src/runtime/visibility-trigger'
      );
      const element = document.createElement('div');
      const callback = vi.fn();

      observeVisibilityOnce(element, callback);
      triggerIntersection(element, true);

      expect(callback).toHaveBeenCalledTimes(1);
    });

    it('should not call callback when element is not visible', async () => {
      const { observeVisibilityOnce } = await import(
        '../src/runtime/visibility-trigger'
      );
      const element = document.createElement('div');
      const callback = vi.fn();

      observeVisibilityOnce(element, callback);
      triggerIntersection(element, false);

      expect(callback).not.toHaveBeenCalled();
    });

    it('should only call callback once (first visibility)', async () => {
      const { observeVisibilityOnce } = await import(
        '../src/runtime/visibility-trigger'
      );
      const element = document.createElement('div');
      const callback = vi.fn();

      observeVisibilityOnce(element, callback);

      // Trigger visibility multiple times
      triggerIntersection(element, true);
      triggerIntersection(element, false);
      triggerIntersection(element, true);

      expect(callback).toHaveBeenCalledTimes(1);
    });

    it('should stop observing after first visibility', async () => {
      const { observeVisibilityOnce } = await import(
        '../src/runtime/visibility-trigger'
      );
      const element = document.createElement('div');
      const callback = vi.fn();

      observeVisibilityOnce(element, callback);
      triggerIntersection(element, true);

      expect(mockUnobserve).toHaveBeenCalledWith(element);
    });

    it('should return a cleanup function', async () => {
      const { observeVisibilityOnce } = await import(
        '../src/runtime/visibility-trigger'
      );
      const element = document.createElement('div');
      const callback = vi.fn();

      const cleanup = observeVisibilityOnce(element, callback);

      expect(typeof cleanup).toBe('function');
    });

    it('should stop observing when cleanup is called', async () => {
      const { observeVisibilityOnce } = await import(
        '../src/runtime/visibility-trigger'
      );
      const element = document.createElement('div');
      const callback = vi.fn();

      const cleanup = observeVisibilityOnce(element, callback);
      cleanup();

      expect(mockUnobserve).toHaveBeenCalledWith(element);
    });

    it('should not call callback if cleaned up before visible', async () => {
      const { observeVisibilityOnce } = await import(
        '../src/runtime/visibility-trigger'
      );
      const element = document.createElement('div');
      const callback = vi.fn();

      const cleanup = observeVisibilityOnce(element, callback);
      cleanup();

      // Try to trigger visibility after cleanup
      triggerIntersection(element, true);

      expect(callback).not.toHaveBeenCalled();
    });
  });

  describe('Edge cases', () => {
    it('should handle cleanup being called multiple times', async () => {
      const { observeVisibilityOnce } = await import(
        '../src/runtime/visibility-trigger'
      );
      const element = document.createElement('div');
      const callback = vi.fn();

      const cleanup = observeVisibilityOnce(element, callback);

      // Call cleanup multiple times
      cleanup();
      cleanup();
      cleanup();

      // Should not throw
      expect(mockUnobserve).toHaveBeenCalled();
    });

    it('should handle cleanup after visibility triggered', async () => {
      const { observeVisibilityOnce } = await import(
        '../src/runtime/visibility-trigger'
      );
      const element = document.createElement('div');
      const callback = vi.fn();

      const cleanup = observeVisibilityOnce(element, callback);

      // Trigger visibility first
      triggerIntersection(element, true);
      expect(callback).toHaveBeenCalledTimes(1);

      // Then cleanup (should be safe)
      expect(() => cleanup()).not.toThrow();
    });
  });
});
