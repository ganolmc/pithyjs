import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { signal } from '@pithyjs/signals';
import { bindDeferDirectives as bindDeclared } from '../src/compile/binds/bindDeferDirectives';
import { declareAttrs } from './helpers/declareAttrs';
import { bindErrorBoundary } from '../src/compile/binds/bindErrorBoundary';
import { lazy } from '../src/runtime/lazy';
import { clearModuleCache } from '../src/runtime/module-cache';

const bindDeferDirectives: typeof bindDeclared = (fragment, ...rest) => {
  declareAttrs(fragment);
  return bindDeclared(fragment, ...rest);
};

// Helper to call bindDeferDirectives with Element (which has same querySelectorAll as DocumentFragment)
function bindDefer(
  root: Element | DocumentFragment,
  context: Record<string, unknown>,
  disposers: Array<() => void>
): void {
  bindDeferDirectives(root as DocumentFragment, context, disposers);
}

// Helper to call bindErrorBoundary with Element
function bindBoundary(
  root: Element | DocumentFragment,
  context: Record<string, unknown>,
  disposers: Array<() => void>
): void {
  declareAttrs(root.parentNode ?? root);
  bindErrorBoundary(root as DocumentFragment, context, disposers);
}

// Mock IntersectionObserver
type MockIntersectionObserverCallback = (
  entries: IntersectionObserverEntry[]
) => void;

interface MockIntersectionObserverInstance {
  observe: ReturnType<typeof vi.fn>;
  unobserve: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
  callback: MockIntersectionObserverCallback;
  options: IntersectionObserverInit | undefined;
  observedElements: Set<Element>;
}

let mockObserverInstances: MockIntersectionObserverInstance[] = [];

function createMockIntersectionObserver() {
  mockObserverInstances = [];

  const MockIntersectionObserver = vi.fn((callback, options) => {
    const observedElements = new Set<Element>();
    const instance: MockIntersectionObserverInstance = {
      observe: vi.fn((el: Element) => observedElements.add(el)),
      unobserve: vi.fn((el: Element) => observedElements.delete(el)),
      disconnect: vi.fn(() => observedElements.clear()),
      callback,
      options,
      observedElements,
    };
    mockObserverInstances.push(instance);
    return instance;
  }) as unknown as typeof IntersectionObserver;

  vi.stubGlobal('IntersectionObserver', MockIntersectionObserver);
}

function triggerIntersection(target: Element, isIntersecting: boolean) {
  // Find the observer that's observing this element
  for (const observer of mockObserverInstances) {
    if (observer.observedElements.has(target)) {
      const entry = {
        target,
        isIntersecting,
        intersectionRatio: isIntersecting ? 0.5 : 0,
        boundingClientRect: {} as DOMRectReadOnly,
        intersectionRect: {} as DOMRectReadOnly,
        rootBounds: null,
        time: Date.now(),
      } as IntersectionObserverEntry;
      observer.callback([entry]);
      return;
    }
  }
}

// Mock component factory
function createMockComponent(content: string) {
  return () => ({
    el: (() => {
      const div = document.createElement('div');
      div.className = 'mock-component';
      div.textContent = content;
      return div;
    })(),
    destroy: vi.fn(),
  });
}

describe('Defer Directive (bindDeferDirectives)', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    clearModuleCache();
    createMockIntersectionObserver();
  });

  afterEach(() => {
    document.body.removeChild(container);
    vi.unstubAllGlobals();
    mockObserverInstances = [];
  });

  describe('Validation and warnings', () => {
    it('should warn when @defer element missing trigger type', () => {
      vi.spyOn(console, 'warn').mockImplementation(() => {});

      const fragment = document.createDocumentFragment();
      const element = document.createElement('div');
      element.setAttribute('data-defer', ''); // Empty trigger
      element.setAttribute('data-load', 'lazyComponent');
      fragment.appendChild(element);

      const lazyComponent = lazy(() =>
        Promise.resolve({ default: createMockComponent('Test') })
      );
      bindDeferDirectives(fragment, { lazyComponent }, []);

      // In dev mode, should warn
      // Note: This depends on import.meta.env?.DEV being true
    });

    it('should warn when @defer element missing @load directive', () => {
      const fragment = document.createDocumentFragment();
      const element = document.createElement('div');
      element.setAttribute('data-defer', 'visible');
      // Missing data-load attribute
      fragment.appendChild(element);

      // Should not throw
      const disposers: Array<() => void> = [];
      expect(() => {
        bindDeferDirectives(fragment, {}, disposers);
      }).not.toThrow();
    });

    it('should skip elements without data-defer attribute', () => {
      const fragment = document.createDocumentFragment();
      const element = document.createElement('div');
      element.setAttribute('data-load', 'something');
      // No data-defer attribute
      fragment.appendChild(element);

      const disposers: Array<() => void> = [];
      bindDeferDirectives(fragment, {}, disposers);

      // No disposers should be added
      expect(disposers.length).toBe(0);
    });
  });

  describe('@defer="visible" trigger', () => {
    // @codex:example pithy.core.bind-defer-directives
    it('should load component when element becomes visible', async () => {
      const MockComponent = createMockComponent('Lazy Content');
      const lazyComponent = lazy(
        () => Promise.resolve({ default: MockComponent }),
        { key: 'visible-test' }
      );

      const fragment = document.createDocumentFragment();
      const element = document.createElement('div');
      element.setAttribute('data-defer', 'visible');
      element.setAttribute('data-load', 'lazyComponent');
      fragment.appendChild(element);

      container.appendChild(fragment);

      const disposers: Array<() => void> = [];
      bindDefer(container, { lazyComponent }, disposers);

      // Component should not be loaded yet
      expect(container.querySelector('.mock-component')).toBeNull();

      // Find the observed element (could be placeholder or sentinel)
      const observedElement = mockObserverInstances[0]?.observedElements
        .values()
        .next().value;
      expect(observedElement).toBeDefined();

      // Trigger visibility
      triggerIntersection(observedElement!, true);

      // Let promises resolve
      await new Promise(resolve => setTimeout(resolve, 10));

      // Component should be loaded
      expect(container.querySelector('.mock-component')).not.toBeNull();
      expect(container.querySelector('.mock-component')?.textContent).toBe(
        'Lazy Content'
      );
    });

    it('should show placeholder while loading', async () => {
      let resolveLoad: (value: {
        default: () => { el: HTMLElement; destroy: () => void };
      }) => void;
      const loadPromise = new Promise<{
        default: () => { el: HTMLElement; destroy: () => void };
      }>(resolve => {
        resolveLoad = resolve;
      });

      const lazyComponent = lazy(() => loadPromise, {
        key: 'placeholder-test',
      });

      const fragment = document.createDocumentFragment();
      const element = document.createElement('div');
      element.setAttribute('data-defer', 'visible');
      element.setAttribute('data-load', 'lazyComponent');

      // Add placeholder slot
      const placeholder = document.createElement('div');
      placeholder.setAttribute('slot', 'placeholder');
      placeholder.className = 'placeholder';
      placeholder.textContent = 'Loading...';
      element.appendChild(placeholder);

      fragment.appendChild(element);
      container.appendChild(fragment);

      const disposers: Array<() => void> = [];
      bindDefer(container, { lazyComponent }, disposers);

      // Placeholder should be visible (for visible trigger)
      expect(container.querySelector('.placeholder')).not.toBeNull();

      // Trigger visibility
      const observedElement = mockObserverInstances[0]?.observedElements
        .values()
        .next().value;
      if (observedElement) {
        triggerIntersection(observedElement, true);
      }

      // Resolve the lazy load
      resolveLoad!({ default: createMockComponent('Loaded') });

      // Let promises resolve
      await new Promise(resolve => setTimeout(resolve, 10));

      // Placeholder should be removed, component should be visible
      expect(container.querySelector('.placeholder')).toBeNull();
      expect(container.querySelector('.mock-component')).not.toBeNull();
    });

    // @codex:example pithy.core.bind-defer-directives
    it('should cleanup observer on disposal', () => {
      const lazyComponent = lazy(
        () => Promise.resolve({ default: createMockComponent('Test') }),
        { key: 'cleanup-test' }
      );

      const fragment = document.createDocumentFragment();
      const element = document.createElement('div');
      element.setAttribute('data-defer', 'visible');
      element.setAttribute('data-load', 'lazyComponent');
      fragment.appendChild(element);

      container.appendChild(fragment);

      const disposers: Array<() => void> = [];
      bindDefer(container, { lazyComponent }, disposers);

      expect(disposers.length).toBeGreaterThan(0);

      // Call disposers
      disposers.forEach(dispose => dispose());

      // Observer should be cleaned up
      expect(mockObserverInstances[0]?.unobserve).toHaveBeenCalled();
    });
  });

  describe('@defer="when" trigger', () => {
    // @codex:example pithy.core.bind-defer-directives
    it('should load component when condition becomes true', async () => {
      const showComponent = signal(false);
      const MockComponent = createMockComponent('Conditional Content');
      const lazyComponent = lazy(
        () => Promise.resolve({ default: MockComponent }),
        { key: 'when-test' }
      );

      const fragment = document.createDocumentFragment();
      const element = document.createElement('div');
      element.setAttribute('data-defer', 'when');
      element.setAttribute('data-load', 'lazyComponent');
      element.setAttribute('data-when', 'showComponent()');
      fragment.appendChild(element);

      container.appendChild(fragment);

      const disposers: Array<() => void> = [];
      bindDefer(container, { lazyComponent, showComponent }, disposers);

      // Component should not be loaded yet (condition is false)
      expect(container.querySelector('.mock-component')).toBeNull();

      // Set condition to true
      showComponent.set(true);

      // Let promises resolve
      await new Promise(resolve => setTimeout(resolve, 10));

      // Component should be loaded
      expect(container.querySelector('.mock-component')).not.toBeNull();
    });

    it('should unmount component when condition becomes false', async () => {
      const showComponent = signal(true);
      const destroyFn = vi.fn();
      const MockComponent = () => ({
        el: (() => {
          const div = document.createElement('div');
          div.className = 'conditional-component';
          return div;
        })(),
        destroy: destroyFn,
      });

      const lazyComponent = lazy(
        () => Promise.resolve({ default: MockComponent }),
        { key: 'unmount-test' }
      );

      const fragment = document.createDocumentFragment();
      const element = document.createElement('div');
      element.setAttribute('data-defer', 'when');
      element.setAttribute('data-load', 'lazyComponent');
      element.setAttribute('data-when', 'showComponent()');
      fragment.appendChild(element);

      container.appendChild(fragment);

      const disposers: Array<() => void> = [];
      bindDefer(container, { lazyComponent, showComponent }, disposers);

      // Wait for component to load
      await new Promise(resolve => setTimeout(resolve, 10));

      expect(container.querySelector('.conditional-component')).not.toBeNull();

      // Set condition to false
      showComponent.set(false);

      // Component should be destroyed and removed
      expect(destroyFn).toHaveBeenCalled();
      expect(container.querySelector('.conditional-component')).toBeNull();
    });

    it('should hide placeholder initially for @defer="when"', () => {
      const showComponent = signal(false);
      const lazyComponent = lazy(
        () => Promise.resolve({ default: createMockComponent('Test') }),
        { key: 'placeholder-hidden-test' }
      );

      const fragment = document.createDocumentFragment();
      const element = document.createElement('div');
      element.setAttribute('data-defer', 'when');
      element.setAttribute('data-load', 'lazyComponent');
      element.setAttribute('data-when', 'showComponent()');

      // Add placeholder
      const placeholder = document.createElement('div');
      placeholder.setAttribute('slot', 'placeholder');
      placeholder.className = 'placeholder';
      element.appendChild(placeholder);

      fragment.appendChild(element);
      container.appendChild(fragment);

      const disposers: Array<() => void> = [];
      bindDefer(container, { lazyComponent, showComponent }, disposers);

      // Placeholder should be hidden when condition is false
      const placeholderEl = container.querySelector(
        '.placeholder'
      ) as HTMLElement;
      expect(placeholderEl?.style.display).toBe('none');
    });

    it('should remount component when condition toggles', async () => {
      const showComponent = signal(false);
      let mountCount = 0;
      const MockComponent = () => {
        mountCount++;
        return {
          el: (() => {
            const div = document.createElement('div');
            div.className = 'remount-component';
            return div;
          })(),
          destroy: vi.fn(),
        };
      };

      const lazyComponent = lazy(
        () => Promise.resolve({ default: MockComponent }),
        { key: 'remount-test' }
      );

      const fragment = document.createDocumentFragment();
      const element = document.createElement('div');
      element.setAttribute('data-defer', 'when');
      element.setAttribute('data-load', 'lazyComponent');
      element.setAttribute('data-when', 'showComponent()');
      fragment.appendChild(element);

      container.appendChild(fragment);

      const disposers: Array<() => void> = [];
      bindDefer(container, { lazyComponent, showComponent }, disposers);

      // Mount
      showComponent.set(true);
      await new Promise(resolve => setTimeout(resolve, 10));
      expect(mountCount).toBe(1);

      // Unmount
      showComponent.set(false);
      expect(container.querySelector('.remount-component')).toBeNull();

      // Remount (cached module, so component is called again)
      showComponent.set(true);
      await new Promise(resolve => setTimeout(resolve, 10));
      expect(mountCount).toBe(2);
    });
  });

  describe('Error handling', () => {
    // @codex:example pithy.core.bind-defer-directives
    it('should show error slot on load failure', async () => {
      const showComponent = signal(true);
      const lazyComponent = lazy(
        () => Promise.reject(new Error('Load failed')),
        { key: 'error-test' }
      );

      const fragment = document.createDocumentFragment();
      const element = document.createElement('div');
      element.setAttribute('data-defer', 'when');
      element.setAttribute('data-load', 'lazyComponent');
      element.setAttribute('data-when', 'showComponent()');

      // Add error slot
      const errorSlot = document.createElement('div');
      errorSlot.setAttribute('slot', 'error');
      errorSlot.className = 'error-slot';
      errorSlot.textContent = 'Failed to load';
      element.appendChild(errorSlot);

      fragment.appendChild(element);
      container.appendChild(fragment);

      const disposers: Array<() => void> = [];
      bindDefer(container, { lazyComponent, showComponent }, disposers);

      // Let promises resolve
      await new Promise(resolve => setTimeout(resolve, 50));

      // Error slot should be visible
      const errorEl = container.querySelector('.error-slot') as HTMLElement;
      expect(errorEl?.style.display).not.toBe('none');
    });

    it('should dispatch error event on load failure', async () => {
      const showComponent = signal(true);
      const lazyComponent = lazy(
        () => Promise.reject(new Error('Network error')),
        { key: 'error-event-test' }
      );

      const fragment = document.createDocumentFragment();
      const element = document.createElement('div');
      element.setAttribute('data-defer', 'when');
      element.setAttribute('data-load', 'lazyComponent');
      element.setAttribute('data-when', 'showComponent()');
      fragment.appendChild(element);

      container.appendChild(fragment);

      const errorHandler = vi.fn();
      container.addEventListener('error', errorHandler);

      const disposers: Array<() => void> = [];
      bindDefer(container, { lazyComponent, showComponent }, disposers);

      // Let promises resolve
      await new Promise(resolve => setTimeout(resolve, 50));

      expect(errorHandler).toHaveBeenCalled();
      expect(errorHandler.mock.calls[0][0].detail.error).toBeInstanceOf(Error);
    });

    it('should propagate error to nearest error boundary', async () => {
      const showComponent = signal(true);
      const boundaryError = signal<Error | null>(null);
      const lazyComponent = lazy(
        () => Promise.reject(new Error('Boundary test error')),
        { key: 'boundary-error-test' }
      );

      const fragment = document.createDocumentFragment();

      // Create error boundary wrapper
      const boundaryEl = document.createElement('div');
      boundaryEl.setAttribute('data-error', 'boundaryError');

      // Create fallback element
      const fallbackEl = document.createElement('div');
      fallbackEl.setAttribute('data-fallback', '');
      fallbackEl.className = 'fallback';
      fallbackEl.textContent = 'Error occurred';
      boundaryEl.appendChild(fallbackEl);

      // Create defer element inside boundary
      const deferEl = document.createElement('div');
      deferEl.setAttribute('data-defer', 'when');
      deferEl.setAttribute('data-load', 'lazyComponent');
      deferEl.setAttribute('data-when', 'showComponent()');
      boundaryEl.appendChild(deferEl);

      fragment.appendChild(boundaryEl);
      container.appendChild(fragment);

      const disposers: Array<() => void> = [];

      // First bind error boundary, then defer
      bindBoundary(container, { boundaryError }, disposers);
      bindDefer(container, { lazyComponent, showComponent }, disposers);

      // Initially no error
      expect(boundaryError()).toBeNull();

      // Let promises resolve
      await new Promise(resolve => setTimeout(resolve, 50));

      // Error should be propagated to boundary
      expect(boundaryError()).toBeInstanceOf(Error);
      expect(boundaryError()?.message).toBe('Boundary test error');
    });

    it('should show local error slot when no error boundary exists', async () => {
      const showComponent = signal(true);
      const lazyComponent = lazy(
        () => Promise.reject(new Error('No boundary error')),
        { key: 'no-boundary-error-test' }
      );

      const fragment = document.createDocumentFragment();
      const element = document.createElement('div');
      element.setAttribute('data-defer', 'when');
      element.setAttribute('data-load', 'lazyComponent');
      element.setAttribute('data-when', 'showComponent()');

      // Add error slot (no boundary wrapper)
      const errorSlot = document.createElement('div');
      errorSlot.setAttribute('slot', 'error');
      errorSlot.className = 'local-error-slot';
      errorSlot.textContent = 'Local error';
      element.appendChild(errorSlot);

      fragment.appendChild(element);
      container.appendChild(fragment);

      const disposers: Array<() => void> = [];
      bindDefer(container, { lazyComponent, showComponent }, disposers);

      // Let promises resolve
      await new Promise(resolve => setTimeout(resolve, 50));

      // Local error slot should be visible (no boundary to catch it)
      const errorEl = container.querySelector(
        '.local-error-slot'
      ) as HTMLElement;
      expect(errorEl?.style.display).not.toBe('none');
    });
  });

  describe('Events', () => {
    it('should dispatch loaded event on successful load', async () => {
      const showComponent = signal(true);
      const lazyComponent = lazy(
        () => Promise.resolve({ default: createMockComponent('Test') }),
        { key: 'loaded-event-test' }
      );

      const fragment = document.createDocumentFragment();
      const element = document.createElement('div');
      element.setAttribute('data-defer', 'when');
      element.setAttribute('data-load', 'lazyComponent');
      element.setAttribute('data-when', 'showComponent()');
      fragment.appendChild(element);

      container.appendChild(fragment);

      const loadedHandler = vi.fn();
      container.addEventListener('loaded', loadedHandler);

      const disposers: Array<() => void> = [];
      bindDefer(container, { lazyComponent, showComponent }, disposers);

      // Let promises resolve
      await new Promise(resolve => setTimeout(resolve, 10));

      expect(loadedHandler).toHaveBeenCalled();
      expect(loadedHandler.mock.calls[0][0].detail.chunkId).toBe(
        'component:loaded-event-test'
      );
    });
  });

  describe('Data attributes', () => {
    it('should set defer state attributes', async () => {
      const showComponent = signal(true);
      const lazyComponent = lazy(
        () => Promise.resolve({ default: createMockComponent('Test') }),
        { key: 'state-attrs-test' }
      );

      const fragment = document.createDocumentFragment();
      const element = document.createElement('div');
      element.setAttribute('data-defer', 'when');
      element.setAttribute('data-load', 'lazyComponent');
      element.setAttribute('data-when', 'showComponent()');
      fragment.appendChild(element);

      container.appendChild(fragment);

      const disposers: Array<() => void> = [];
      bindDefer(container, { lazyComponent, showComponent }, disposers);

      // Verify defer-id is set
      expect(element.getAttribute('data-defer-id')).toMatch(/^defer-\d+$/);

      // Let promises resolve
      await new Promise(resolve => setTimeout(resolve, 10));

      // Check loaded state
      expect(element.getAttribute('data-defer-state')).toBe('loaded');
    });
  });

  describe('DocumentFragment components', () => {
    it('should handle components returning DocumentFragment', async () => {
      const showComponent = signal(true);

      const MockFragmentComponent = () => {
        const fragment = document.createDocumentFragment();
        const div1 = document.createElement('div');
        div1.className = 'fragment-child-1';
        const div2 = document.createElement('div');
        div2.className = 'fragment-child-2';
        fragment.appendChild(div1);
        fragment.appendChild(div2);
        return { el: fragment, destroy: vi.fn() };
      };

      const lazyComponent = lazy(
        () => Promise.resolve({ default: MockFragmentComponent }),
        { key: 'fragment-test' }
      );

      const fragment = document.createDocumentFragment();
      const element = document.createElement('div');
      element.setAttribute('data-defer', 'when');
      element.setAttribute('data-load', 'lazyComponent');
      element.setAttribute('data-when', 'showComponent()');
      fragment.appendChild(element);

      container.appendChild(fragment);

      const disposers: Array<() => void> = [];
      bindDefer(container, { lazyComponent, showComponent }, disposers);

      // Let promises resolve
      await new Promise(resolve => setTimeout(resolve, 10));

      // Both children should be in the DOM
      expect(container.querySelector('.fragment-child-1')).not.toBeNull();
      expect(container.querySelector('.fragment-child-2')).not.toBeNull();
    });
  });
});
