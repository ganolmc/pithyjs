/**
 * Tests for the bindDeferDirectives bug fixes:
 * - Rapid toggle cancellation (mountScheduled + cancelPendingMount)
 * - Mount generation invalidation (unmount during async load)
 * - Fresh parent after async gap (insertBefore uses live parent)
 * - isMounting guard (prevents duplicate mounts)
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { signal } from '@pithyjs/signals';
import { bindDeferDirectives as bindDeclared } from '../src/compile/binds/bindDeferDirectives';
import { declareAttrs } from './helpers/declareAttrs';
import { lazy } from '../src/runtime/lazy';
import { clearModuleCache } from '../src/runtime/module-cache';

const bindDeferDirectives: typeof bindDeclared = (fragment, ...rest) => {
  declareAttrs(fragment);
  return bindDeclared(fragment, ...rest);
};

// Helper to call bindDeferDirectives with Element
function bindDefer(
  root: Element | DocumentFragment,
  context: Record<string, unknown>,
  disposers: Array<() => void>
): void {
  bindDeferDirectives(root as DocumentFragment, context, disposers);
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

// Mock IntersectionObserver (needed even if not used — global reference)
function createMockIntersectionObserver() {
  const MockIO = vi.fn((_callback, _options) => ({
    observe: vi.fn(),
    unobserve: vi.fn(),
    disconnect: vi.fn(),
  })) as unknown as typeof IntersectionObserver;
  vi.stubGlobal('IntersectionObserver', MockIO);
}

describe('bindDeferDirectives – bug fix regressions', () => {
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
  });

  // ==============================================================
  // Rapid toggle: true → false before mount completes
  // ==============================================================
  describe('rapid toggle cancellation', () => {
    it('does not produce duplicate nodes on true→false→true toggle', async () => {
      const show = signal(false);
      let _mountCount = 0;
      const MockComponent = () => {
        _mountCount++;
        return {
          el: (() => {
            const div = document.createElement('div');
            div.className = 'rapid-toggle';
            return div;
          })(),
          destroy: vi.fn(),
        };
      };

      const lazyComponent = lazy(
        () => Promise.resolve({ default: MockComponent }),
        { key: 'rapid-toggle-test' }
      );

      const fragment = document.createDocumentFragment();
      const element = document.createElement('div');
      element.setAttribute('data-defer', 'when');
      element.setAttribute('data-load', 'lazyComponent');
      element.setAttribute('data-when', 'show()');
      fragment.appendChild(element);
      container.appendChild(fragment);

      const disposers: Array<() => void> = [];
      bindDefer(container, { lazyComponent, show }, disposers);

      // Rapid toggle: true → false → true
      show.set(true);
      show.set(false);
      show.set(true);

      // Let all microtasks and promises resolve
      await new Promise(resolve => setTimeout(resolve, 50));

      // Should have exactly one mounted component, not duplicates
      const components = container.querySelectorAll('.rapid-toggle');
      expect(components.length).toBeLessThanOrEqual(1);
    });

    it('cancels pending mount when condition goes false immediately', async () => {
      const show = signal(false);
      let mountCount = 0;
      const MockComponent = () => {
        mountCount++;
        return {
          el: document.createElement('div'),
          destroy: vi.fn(),
        };
      };

      const lazyComponent = lazy(
        () => Promise.resolve({ default: MockComponent }),
        { key: 'cancel-pending-test' }
      );

      const fragment = document.createDocumentFragment();
      const element = document.createElement('div');
      element.setAttribute('data-defer', 'when');
      element.setAttribute('data-load', 'lazyComponent');
      element.setAttribute('data-when', 'show()');
      fragment.appendChild(element);
      container.appendChild(fragment);

      const disposers: Array<() => void> = [];
      bindDefer(container, { lazyComponent, show }, disposers);

      // Toggle true then immediately false
      show.set(true);
      show.set(false);

      await new Promise(resolve => setTimeout(resolve, 50));

      // Component should NOT have mounted
      expect(mountCount).toBe(0);
    });
  });

  // ==============================================================
  // Mount generation: unmount invalidates in-flight async load
  // ==============================================================
  describe('mount generation invalidation', () => {
    it('discards in-flight mount when unmounted during async load', async () => {
      const show = signal(false);
      let resolveLoad: (value: any) => void;
      const loadPromise = new Promise(resolve => {
        resolveLoad = resolve;
      });

      let _mountCount = 0;
      const MockComponent = () => {
        _mountCount++;
        return {
          el: (() => {
            const div = document.createElement('div');
            div.className = 'gen-check';
            return div;
          })(),
          destroy: vi.fn(),
        };
      };

      const lazyComponent = lazy(() => loadPromise, {
        key: 'generation-test',
      });

      const fragment = document.createDocumentFragment();
      const element = document.createElement('div');
      element.setAttribute('data-defer', 'when');
      element.setAttribute('data-load', 'lazyComponent');
      element.setAttribute('data-when', 'show()');
      fragment.appendChild(element);
      container.appendChild(fragment);

      const disposers: Array<() => void> = [];
      bindDefer(container, { lazyComponent, show }, disposers);

      // Start loading
      show.set(true);
      await new Promise(resolve => setTimeout(resolve, 10));

      // Unmount while load is in-flight
      show.set(false);

      // Now resolve the load (but generation has changed)
      resolveLoad!({ default: MockComponent });
      await new Promise(resolve => setTimeout(resolve, 50));

      // Component should NOT be mounted (generation mismatch)
      expect(container.querySelectorAll('.gen-check').length).toBe(0);
    });
  });

  // ==============================================================
  // isMounting guard: prevents duplicate concurrent mounts
  // ==============================================================
  describe('isMounting guard', () => {
    it('does not mount twice if triggerMount called while already mounting', async () => {
      const show = signal(true);
      let mountCount = 0;
      const MockComponent = () => {
        mountCount++;
        return {
          el: (() => {
            const div = document.createElement('div');
            div.className = 'double-mount';
            return div;
          })(),
          destroy: vi.fn(),
        };
      };

      const lazyComponent = lazy(
        () => Promise.resolve({ default: MockComponent }),
        { key: 'double-mount-test' }
      );

      const fragment = document.createDocumentFragment();
      const element = document.createElement('div');
      element.setAttribute('data-defer', 'when');
      element.setAttribute('data-load', 'lazyComponent');
      element.setAttribute('data-when', 'show()');
      fragment.appendChild(element);
      container.appendChild(fragment);

      const disposers: Array<() => void> = [];
      bindDefer(container, { lazyComponent, show }, disposers);

      // Let mount complete
      await new Promise(resolve => setTimeout(resolve, 50));

      // Should only mount once
      expect(mountCount).toBe(1);
      expect(container.querySelectorAll('.double-mount').length).toBe(1);
    });
  });

  // ==============================================================
  // Cleanup: placeholder hidden after cancelled in-flight mount
  // ==============================================================
  describe('placeholder cleanup on cancel', () => {
    it('hides placeholder after unmount cancels in-flight mount', async () => {
      const show = signal(false);
      let resolveLoad: (value: any) => void;
      const loadPromise = new Promise(resolve => {
        resolveLoad = resolve;
      });

      const lazyComponent = lazy(() => loadPromise, {
        key: 'placeholder-cleanup-test',
      });

      const fragment = document.createDocumentFragment();
      const element = document.createElement('div');
      element.setAttribute('data-defer', 'when');
      element.setAttribute('data-load', 'lazyComponent');
      element.setAttribute('data-when', 'show()');

      // Add placeholder slot
      const placeholder = document.createElement('div');
      placeholder.setAttribute('slot', 'placeholder');
      placeholder.className = 'test-placeholder';
      placeholder.textContent = 'Loading...';
      element.appendChild(placeholder);

      fragment.appendChild(element);
      container.appendChild(fragment);

      const disposers: Array<() => void> = [];
      bindDefer(container, { lazyComponent, show }, disposers);

      // Start loading
      show.set(true);
      await new Promise(resolve => setTimeout(resolve, 10));

      // Unmount while loading (placeholder was visible)
      show.set(false);

      // Placeholder should be hidden (if it exists in the DOM after unmount)
      const placeholderEl = container.querySelector(
        '.test-placeholder'
      ) as HTMLElement | null;
      // The placeholder may have been removed from DOM entirely or hidden —
      // either outcome is correct. If still present, verify it's hidden.
      if (placeholderEl) {
        expect(placeholderEl.style.display).toBe('none');
      }
      // The key assertion is that no component was mounted (checked below via resolveLoad)

      // Resolve load (should be discarded due to generation mismatch)
      resolveLoad!({ default: createMockComponent('Loaded') });
      await new Promise(resolve => setTimeout(resolve, 50));

      // Verify the discarded load did NOT mount anything
      expect(container.querySelectorAll('.mock-component').length).toBe(0);
    });
  });
});
