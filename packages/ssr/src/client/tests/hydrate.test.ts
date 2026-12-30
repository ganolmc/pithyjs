/**
 * @pithyjs/ssr - Client Hydration Tests
 *
 * Comprehensive TDD test suite for Task 9: Client Hydration.
 *
 * Tests cover all public APIs:
 *   - hydrate()      — main hydration function
 *   - readState()    — read serialized state from window
 *   - isHydrating()  — check if hydration is in progress
 *   - isHydrated()   — check if hydration is complete
 *
 * Following TDD: these tests are written FIRST, then implementation follows.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { signal } from '@pithyjs/signals';
import { html, type Component } from '@pithyjs/core';
import {
  STATE_VAR_NAME,
  HYDRATED_FLAG,
  SSR_VERSION,
  type SerializedState,
} from '../../shared/types.js';

// Import from the client entry (the module under test)
import { hydrate, readState, isHydrating, isHydrated } from '../index.js';
import { hasStarted } from '../hydrate.js';

// =============================================================================
// Helpers
// =============================================================================

/** Create a minimal valid SerializedState */
function createState(
  overrides: Partial<SerializedState> = {}
): SerializedState {
  return {
    url: '/',
    params: {},
    query: {},
    loaderData: {},
    timestamp: Date.now(),
    version: SSR_VERSION,
    ...overrides,
  };
}

/** Create a simple App component that renders static HTML */
function createSimpleApp(content = 'Hello World'): Component {
  return () => html(`<div class="app">${content}</div>`);
}

/** Set up a target element in the DOM with optional SSR content */
function createTarget(id = 'app', ssrContent = ''): HTMLElement {
  const el = document.createElement('div');
  el.id = id;
  if (ssrContent) {
    el.innerHTML = ssrContent;
  }
  document.body.appendChild(el);
  return el;
}

// =============================================================================
// Setup / Teardown
// =============================================================================

beforeEach(() => {
  // Clean up globals before each test
  delete (window as any)[STATE_VAR_NAME];
  delete (window as any)[HYDRATED_FLAG];
  delete (window as any).__PITHY_HYDRATION_PENDING__;
  delete (globalThis as any).__PITHY_HYDRATING__;
  // Clean up DOM
  document.body.innerHTML = '';
});

afterEach(() => {
  // Ensure no leftover state
  delete (window as any)[STATE_VAR_NAME];
  delete (window as any)[HYDRATED_FLAG];
  delete (globalThis as any).__PITHY_HYDRATING__;
  document.body.innerHTML = '';
});

// =============================================================================
// readState() Tests
// =============================================================================

describe('readState', () => {
  it('should return undefined when no state exists on window', () => {
    expect(readState()).toBeUndefined();
  });

  it('should return the serialized state from window', () => {
    const state = createState({ url: '/test' });
    (window as any)[STATE_VAR_NAME] = state;

    const result = readState();
    expect(result).toBeDefined();
    expect(result?.url).toBe('/test');
  });

  it('should return the full state structure', () => {
    const state = createState({
      url: '/users/123',
      params: { id: '123' },
      query: { tab: 'settings' },
      loaderData: { user: { name: 'Alice' } },
    });
    (window as any)[STATE_VAR_NAME] = state;

    const result = readState();
    expect(result).toEqual(state);
  });

  it('should return state even if it has unexpected extra properties', () => {
    const state = { ...createState(), extra: 'value' };
    (window as any)[STATE_VAR_NAME] = state;

    const result = readState();
    expect(result).toBeDefined();
    expect(result?.url).toBe('/');
  });
});

// =============================================================================
// isHydrating() Tests
// =============================================================================

describe('isHydrating', () => {
  it('should return false when no SSR state exists', () => {
    expect(isHydrating()).toBe(false);
  });

  it('should return true when SSR state exists but not yet hydrated', () => {
    (window as any)[STATE_VAR_NAME] = createState();
    expect(isHydrating()).toBe(true);
  });

  it('should return false after hydration is complete', () => {
    (window as any)[STATE_VAR_NAME] = createState();
    (window as any)[HYDRATED_FLAG] = true;
    expect(isHydrating()).toBe(false);
  });

  it('should return false when hydrated flag is true even without state', () => {
    (window as any)[HYDRATED_FLAG] = true;
    expect(isHydrating()).toBe(false);
  });
});

// =============================================================================
// isHydrated() Tests
// =============================================================================

describe('isHydrated', () => {
  it('should return false initially', () => {
    expect(isHydrated()).toBe(false);
  });

  it('should return false when only SSR state exists', () => {
    (window as any)[STATE_VAR_NAME] = createState();
    expect(isHydrated()).toBe(false);
  });

  it('should return true when hydration flag is set', () => {
    (window as any)[HYDRATED_FLAG] = true;
    expect(isHydrated()).toBe(true);
  });

  it('should return false when hydration flag is a non-true truthy value', () => {
    (window as any)[HYDRATED_FLAG] = 'yes';
    expect(isHydrated()).toBe(false);
  });
});

// =============================================================================
// hydrate() — Basic Functionality
// =============================================================================

describe('hydrate', () => {
  describe('basic functionality', () => {
    it('should render the App component into the target element', () => {
      const target = createTarget('app', '<div class="app">SSR Content</div>');
      const App = createSimpleApp('Hydrated');
      const state = createState();

      hydrate(App, { target, state });

      expect(target.innerHTML).toContain('Hydrated');
    });

    it('should set the hydrated flag on window after completion', () => {
      const target = createTarget('app');
      const App = createSimpleApp();
      const state = createState();

      hydrate(App, { target, state });

      expect((window as any)[HYDRATED_FLAG]).toBe(true);
    });

    it('should make isHydrated() return true after hydration', () => {
      const target = createTarget('app');
      const App = createSimpleApp();
      const state = createState();

      expect(isHydrated()).toBe(false);
      hydrate(App, { target, state });
      expect(isHydrated()).toBe(true);
    });

    it('should make isHydrating() return false after hydration', () => {
      (window as any)[STATE_VAR_NAME] = createState();
      const target = createTarget('app');
      const App = createSimpleApp();

      expect(isHydrating()).toBe(true);
      hydrate(App, { target, state: (window as any)[STATE_VAR_NAME] });
      expect(isHydrating()).toBe(false);
    });

    it('should read state from window if not provided in options', () => {
      const state = createState({ url: '/from-window' });
      (window as any)[STATE_VAR_NAME] = state;
      const target = createTarget('app');
      const App = createSimpleApp();

      // Call without explicit state
      hydrate(App, { target });

      expect((window as any)[HYDRATED_FLAG]).toBe(true);
    });
  });

  // =============================================================================
  // hydrate() — Callback Tests
  // =============================================================================

  describe('callbacks', () => {
    it('should call onHydrated callback when hydration completes', () => {
      const target = createTarget('app');
      const App = createSimpleApp();
      const state = createState();
      const onHydrated = vi.fn();

      hydrate(App, { target, state, onHydrated });

      expect(onHydrated).toHaveBeenCalledOnce();
    });

    it('should call onError callback when component throws', () => {
      const target = createTarget('app');
      const ThrowingApp: Component = () => {
        throw new Error('Component failed');
      };
      const state = createState();
      const onError = vi.fn();

      hydrate(ThrowingApp, { target, state, onError });

      expect(onError).toHaveBeenCalledOnce();
      expect(onError).toHaveBeenCalledWith(expect.any(Error));
      expect(onError.mock.calls[0][0].message).toBe('Component failed');
    });

    it('should not call onHydrated when hydration fails', () => {
      const target = createTarget('app');
      const ThrowingApp: Component = () => {
        throw new Error('Fail');
      };
      const state = createState();
      const onHydrated = vi.fn();
      const onError = vi.fn();

      hydrate(ThrowingApp, { target, state, onHydrated, onError });

      expect(onHydrated).not.toHaveBeenCalled();
      expect(onError).toHaveBeenCalledOnce();
    });

    it('should not set hydrated flag when hydration fails', () => {
      const target = createTarget('app');
      const ThrowingApp: Component = () => {
        throw new Error('Fail');
      };
      const state = createState();
      const onError = vi.fn();

      hydrate(ThrowingApp, { target, state, onError });

      expect((window as any)[HYDRATED_FLAG]).not.toBe(true);
    });

    it('should still set hydrated flag even when no onHydrated callback is provided', () => {
      const target = createTarget('app');
      const App = createSimpleApp();
      const state = createState();

      hydrate(App, { target, state });

      expect((window as any)[HYDRATED_FLAG]).toBe(true);
    });
  });

  // =============================================================================
  // hydrate() — Event Dispatch
  // =============================================================================

  describe('event dispatch', () => {
    it('should dispatch pithy:hydrated custom event on success', () => {
      const target = createTarget('app');
      const App = createSimpleApp();
      const state = createState();
      const handler = vi.fn();

      window.addEventListener('pithy:hydrated', handler);

      hydrate(App, { target, state });

      expect(handler).toHaveBeenCalledOnce();

      window.removeEventListener('pithy:hydrated', handler);
    });

    it('should not dispatch pithy:hydrated event on failure', () => {
      const target = createTarget('app');
      const ThrowingApp: Component = () => {
        throw new Error('Fail');
      };
      const state = createState();
      const handler = vi.fn();
      const onError = vi.fn();

      window.addEventListener('pithy:hydrated', handler);

      hydrate(ThrowingApp, { target, state, onError });

      expect(handler).not.toHaveBeenCalled();

      window.removeEventListener('pithy:hydrated', handler);
    });
  });

  // =============================================================================
  // hydrate() — Signal Rendering
  // =============================================================================

  describe('signal rendering', () => {
    it('should render signals with their current values', () => {
      const target = createTarget('app', '<div>Count: 0</div>');
      const App: Component = () => {
        const count = signal(0);
        return html(`<div>Count: {{ count() }}</div>`, { count });
      };
      const state = createState();

      hydrate(App, { target, state });

      // Value should be rendered (may have <!--t-->...<!--/t--> markers)
      expect(target.innerHTML).toMatch(
        /Count:\s*(?:<!--t-->)?0(?:<!--\/t-->)?/
      );
    });

    it('should render signals from loader data', () => {
      const target = createTarget('app');
      const App: Component = () => {
        const name = signal('Alice');
        return html(`<div>Hello, {{ name() }}</div>`, { name });
      };
      const state = createState({
        loaderData: { user: { name: 'Alice' } },
      });

      hydrate(App, { target, state });

      expect(target.innerHTML).toMatch(
        /Hello,\s*(?:<!--t-->)?Alice(?:<!--\/t-->)?/
      );
    });
  });

  // =============================================================================
  // hydrate() — DOM Replacement (Replay Hydration)
  // =============================================================================

  describe('DOM replacement (replay hydration)', () => {
    it('should replace SSR content with hydrated content', () => {
      const target = createTarget('app', '<div class="app">SSR Content</div>');
      const App = createSimpleApp('Hydrated Content');
      const state = createState();

      hydrate(App, { target, state });

      expect(target.innerHTML).toContain('Hydrated Content');
      expect(target.innerHTML).not.toContain('SSR Content');
    });

    it('should handle empty target element', () => {
      const target = createTarget('app', '');
      const App = createSimpleApp('Fresh');
      const state = createState();

      hydrate(App, { target, state });

      expect(target.innerHTML).toContain('Fresh');
    });

    it('should handle target with complex SSR content', () => {
      const ssrContent = `
        <div class="header"><h1>Title</h1></div>
        <div class="content"><p>Body</p></div>
        <div class="footer"><small>Footer</small></div>
      `;
      const target = createTarget('app', ssrContent);
      const App: Component = () =>
        html(`
        <div class="header"><h1>Hydrated Title</h1></div>
        <div class="content"><p>Hydrated Body</p></div>
      `);
      const state = createState();

      hydrate(App, { target, state });

      expect(target.innerHTML).toContain('Hydrated Title');
      expect(target.innerHTML).toContain('Hydrated Body');
    });
  });

  // =============================================================================
  // hydrate() — State Management
  // =============================================================================

  describe('state management', () => {
    it('should use explicitly provided state over window state', () => {
      const windowState = createState({ url: '/window-url' });
      const explicitState = createState({ url: '/explicit-url' });
      (window as any)[STATE_VAR_NAME] = windowState;

      const target = createTarget('app');
      let capturedUrl = '';
      const App: Component = () => {
        // App reads state from window during hydration
        const currentState = (window as any)[STATE_VAR_NAME];
        capturedUrl = currentState?.url ?? '';
        return html(`<div>App</div>`);
      };

      hydrate(App, { target, state: explicitState });

      // The explicit state should have been written to window before App ran
      expect(capturedUrl).toBe('/explicit-url');
      expect((window as any)[HYDRATED_FLAG]).toBe(true);
    });

    it('should work when state has loader data', () => {
      const state = createState({
        loaderData: {
          dashboard: { user: 'Alice', role: 'admin' },
          sidebar: { items: ['home', 'settings'] },
        },
      });

      const target = createTarget('app');
      const App = createSimpleApp('Dashboard');

      hydrate(App, { target, state });

      expect((window as any)[HYDRATED_FLAG]).toBe(true);
    });

    it('should work with empty loader data', () => {
      const state = createState({ loaderData: {} });
      const target = createTarget('app');
      const App = createSimpleApp();

      hydrate(App, { target, state });

      expect((window as any)[HYDRATED_FLAG]).toBe(true);
    });

    it('should work when state has route params', () => {
      const state = createState({
        url: '/users/123',
        params: { id: '123' },
      });

      const target = createTarget('app');
      const App = createSimpleApp('User 123');

      hydrate(App, { target, state });

      expect((window as any)[HYDRATED_FLAG]).toBe(true);
    });

    it('should work when state has query params', () => {
      const state = createState({
        url: '/search?q=test&page=2',
        query: { q: 'test', page: '2' },
      });

      const target = createTarget('app');
      const App = createSimpleApp('Search');

      hydrate(App, { target, state });

      expect((window as any)[HYDRATED_FLAG]).toBe(true);
    });
  });

  // =============================================================================
  // hydrate() — Error Handling
  // =============================================================================

  describe('error handling', () => {
    it('should not throw when onError is provided and component fails', () => {
      const target = createTarget('app');
      const ThrowingApp: Component = () => {
        throw new Error('Render error');
      };
      const state = createState();
      const onError = vi.fn();

      expect(() => {
        hydrate(ThrowingApp, { target, state, onError });
      }).not.toThrow();

      expect(onError).toHaveBeenCalledOnce();
    });

    it('should throw when no onError handler and component fails', () => {
      const target = createTarget('app');
      const ThrowingApp: Component = () => {
        throw new Error('Unhandled error');
      };
      const state = createState();

      expect(() => {
        hydrate(ThrowingApp, { target, state });
      }).toThrow('Unhandled error');
    });

    it('should pass Error instances to onError', () => {
      const target = createTarget('app');
      const ThrowingApp: Component = () => {
        throw new TypeError('Type error');
      };
      const state = createState();
      const onError = vi.fn();

      hydrate(ThrowingApp, { target, state, onError });

      const error = onError.mock.calls[0][0];
      expect(error).toBeInstanceOf(Error);
      expect(error.message).toBe('Type error');
    });

    it('should wrap non-Error throws into Error objects in onError', () => {
      const target = createTarget('app');
      const ThrowingApp: Component = () => {
        throw 'string error';
      };
      const state = createState();
      const onError = vi.fn();

      hydrate(ThrowingApp, { target, state, onError });

      const error = onError.mock.calls[0][0];
      expect(error).toBeInstanceOf(Error);
      expect(error.message).toContain('string error');
    });

    it('should attempt full client remount when hydration fails with onError', () => {
      const ssrContent = '<div class="app">SSR Content</div>';
      const target = createTarget('app', ssrContent);
      let callCount = 0;
      const FlakyApp: Component = () => {
        callCount++;
        if (callCount === 1) {
          throw new Error('Hydration fail');
        }
        // Second call succeeds (fallback remount)
        return html(`<div class="app">Recovered</div>`);
      };
      const state = createState();
      const onError = vi.fn();

      hydrate(FlakyApp, { target, state, onError });

      // Should have attempted the fallback remount
      expect(callCount).toBe(2);
      // App should be interactive with recovered content
      expect(target.innerHTML).toContain('Recovered');
      // Hydration should be marked complete after recovery
      expect((window as any)[HYDRATED_FLAG]).toBe(true);
      // onError should still have been called with the original error
      expect(onError).toHaveBeenCalledOnce();
      expect(onError.mock.calls[0][0].message).toBe('Hydration fail');
    });

    it('should restore SSR content when both hydration and fallback fail', () => {
      const ssrContent = '<div class="app">SSR Preserved</div>';
      const target = createTarget('app', ssrContent);
      const AlwaysThrowingApp: Component = () => {
        throw new Error('Always fails');
      };
      const state = createState();
      const onError = vi.fn();

      hydrate(AlwaysThrowingApp, { target, state, onError });

      // SSR content should be restored since both attempts failed
      expect(target.innerHTML).toContain('SSR Preserved');
      // onError called with original hydration error (not fallback error)
      expect(onError).toHaveBeenCalledOnce();
      expect(onError.mock.calls[0][0].message).toBe('Always fails');
      // Hydration should NOT be marked complete
      expect((window as any)[HYDRATED_FLAG]).not.toBe(true);
    });

    it('should dispatch pithy:hydrated event when fallback succeeds', () => {
      const target = createTarget('app');
      let callCount = 0;
      const FlakyApp: Component = () => {
        callCount++;
        if (callCount === 1) throw new Error('Fail');
        return html(`<div>Recovered</div>`);
      };
      const state = createState();
      const onError = vi.fn();
      const handler = vi.fn();

      window.addEventListener('pithy:hydrated', handler);
      hydrate(FlakyApp, { target, state, onError });

      // Event should fire after successful fallback
      expect(handler).toHaveBeenCalledOnce();
      window.removeEventListener('pithy:hydrated', handler);
    });

    it('should call onHydrated when fallback succeeds', () => {
      const target = createTarget('app');
      let callCount = 0;
      const FlakyApp: Component = () => {
        callCount++;
        if (callCount === 1) throw new Error('Fail');
        return html(`<div>OK</div>`);
      };
      const state = createState();
      const onError = vi.fn();
      const onHydrated = vi.fn();

      hydrate(FlakyApp, { target, state, onHydrated, onError });

      // onHydrated should be called after successful fallback
      expect(onHydrated).toHaveBeenCalledOnce();
    });

    it('should clear __PITHY_HYDRATING__ during fallback remount', () => {
      const target = createTarget('app');
      let hydratingDuringFallback: boolean | undefined;
      let callCount = 0;
      const FlakyApp: Component = () => {
        callCount++;
        if (callCount === 1) throw new Error('Fail');
        // On second call (fallback), hydrating flag should NOT be set
        // because this is a fresh client render, not a hydration
        hydratingDuringFallback = (globalThis as any).__PITHY_HYDRATING__;
        return html(`<div>OK</div>`);
      };
      const state = createState();
      const onError = vi.fn();

      hydrate(FlakyApp, { target, state, onError });

      expect(hydratingDuringFallback).toBeUndefined();
    });

    it('should throw when no onError and hydration fails (no fallback without onError)', () => {
      const target = createTarget('app');
      const ThrowingApp: Component = () => {
        throw new Error('Unhandled error');
      };
      const state = createState();

      expect(() => {
        hydrate(ThrowingApp, { target, state });
      }).toThrow('Unhandled error');
    });

    it('should not roll back hydration if onHydrated callback throws', () => {
      const target = createTarget('app', '<div>SSR</div>');
      const App = createSimpleApp('Hydrated');
      const state = createState();

      expect(() => {
        hydrate(App, {
          target,
          state,
          onHydrated: () => {
            throw new Error('callback blew up');
          },
        });
      }).toThrow('callback blew up');

      // Hydration succeeded — DOM should have live content, not SSR rollback
      expect(target.innerHTML).toContain('Hydrated');
      expect(target.innerHTML).not.toContain('SSR');
      expect((window as any)[HYDRATED_FLAG]).toBe(true);
    });

    it('should still attempt fallback remount even if onError callback throws', () => {
      const target = createTarget('app', '<div>SSR</div>');
      let callCount = 0;
      const FlakyApp: Component = () => {
        callCount++;
        if (callCount === 1) throw new Error('Hydration fail');
        return html(`<div>Recovered</div>`);
      };
      const state = createState();
      const throwingOnError = () => {
        throw new Error('onError handler blew up');
      };

      // Should not throw despite onError throwing
      expect(() => {
        hydrate(FlakyApp, { target, state, onError: throwingOnError });
      }).not.toThrow();

      // Fallback should have succeeded
      expect(callCount).toBe(2);
      expect(target.innerHTML).toContain('Recovered');
      expect((window as any)[HYDRATED_FLAG]).toBe(true);
    });
  });

  // =============================================================================
  // hydrate() — Component Destroy
  // =============================================================================

  describe('component lifecycle', () => {
    it('should not prematurely destroy component during hydration', () => {
      const target = createTarget('app');
      const destroyFn = vi.fn();
      const App: Component = () => ({
        el: document.createElement('div'),
        destroy: destroyFn,
      });
      const state = createState();

      hydrate(App, { target, state });

      // destroy should NOT be called — component is still alive after hydration
      expect(destroyFn).not.toHaveBeenCalled();
      expect((window as any)[HYDRATED_FLAG]).toBe(true);
    });

    it('should handle components without destroy function', () => {
      const target = createTarget('app');
      const App: Component = () => ({
        el: document.createElement('div'),
      });
      const state = createState();

      expect(() => {
        hydrate(App, { target, state });
      }).not.toThrow();

      expect((window as any)[HYDRATED_FLAG]).toBe(true);
    });
  });

  // =============================================================================
  // hydrate() — Version Checking
  // =============================================================================

  describe('version compatibility', () => {
    it('should accept state with matching version', () => {
      const target = createTarget('app');
      const App = createSimpleApp();
      const state = createState({ version: SSR_VERSION });

      hydrate(App, { target, state });

      expect((window as any)[HYDRATED_FLAG]).toBe(true);
    });

    it('should warn on version mismatch but still hydrate', () => {
      const target = createTarget('app');
      const App = createSimpleApp();
      const state = createState({ version: '0.0.0-old' });
      const consoleSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

      hydrate(App, { target, state });

      // Should still hydrate despite mismatch
      expect((window as any)[HYDRATED_FLAG]).toBe(true);
      // Should warn about version mismatch
      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringContaining('version mismatch')
      );

      consoleSpy.mockRestore();
    });
  });

  // =============================================================================
  // hydrate() — Stale State
  // =============================================================================

  describe('the exported route content', () => {
    const App: Component = () =>
      html(
        '<div class="shell"><header>New</header><main data-router-outlet></main></div>'
      );
    const outletSelector = '[data-router-outlet]';
    const exported =
      '<div class="shell"><header>Old</header><main data-router-outlet><h1>Docs</h1></main></div>';

    it('stays in the outlet, as the same nodes, until the router replaces it', () => {
      const target = createTarget('app', exported);
      const heading = target.querySelector('h1');
      hydrate(App, { target, state: createState(), outletSelector });

      expect(target.querySelectorAll('.shell')).toHaveLength(1);
      expect(target.querySelector('header')?.textContent).toBe('New');
      expect(target.querySelector('main h1')).toBe(heading);
    });

    it('stays in an outlet the app names itself', () => {
      const custom = (text: string) =>
        `<div><section class="view">${text}</section></div>`;
      const target = createTarget('app', custom('Exported'));
      hydrate(() => html(custom('')), {
        target,
        state: createState(),
        outletSelector: '.view',
      });
      expect(target.querySelector('.view')?.textContent).toBe('Exported');
    });

    it('stays after a first render that threw', () => {
      const target = createTarget('app', exported);
      let calls = 0;
      hydrate(
        () => {
          if (calls++ === 0) throw new Error('once');
          return App();
        },
        { target, state: createState(), outletSelector, onError: () => {} }
      );
      expect(target.querySelector('header')?.textContent).toBe('New');
      expect(target.querySelector('main h1')?.textContent).toBe('Docs');
    });

    const live: Component = () => {
      const { el } = html('<div><main data-router-outlet></main></div>');
      const button = document.createElement('button');
      (el as HTMLElement).querySelector('main')?.append(button);
      return { el };
    };

    it.each([
      ['a first render', 0],
      ['a retry', 1],
    ])(
      'does not replace what the app put in the outlet, on %s',
      (_, throws) => {
        const target = createTarget('app', exported);
        let calls = 0;
        const app: Component = () => {
          if (calls++ < throws) throw new Error('once');
          return live();
        };
        hydrate(app, {
          target,
          state: createState(),
          outletSelector,
          onError: () => {},
        });
        expect(target.querySelector('main button')).not.toBeNull();
        expect(target.querySelector('main h1')).toBeNull();
      }
    );

    describe('hydrated', () => {
      const run = (onHydrated?: () => unknown) => {
        const event = vi.fn();
        window.addEventListener('pithy:hydrated', event, { once: true });
        const target = createTarget('app', exported);
        const options = { target, state: createState(), outletSelector };
        hydrate(App, { ...options, onHydrated });
        return { event, again: () => hydrate(App, { ...options, onHydrated }) };
      };

      it('is not claimed while the exported content still waits for its route', async () => {
        let live = () => {};
        const onHydrated = vi.fn(() => new Promise<void>(r => (live = r)));
        const { event, again } = run(onHydrated);
        expect(isHydrated()).toBe(false);
        expect(isHydrating()).toBe(true);
        expect(event).not.toHaveBeenCalled();

        // A duplicated script must not start a second app meanwhile.
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        again();
        expect(onHydrated).toHaveBeenCalledTimes(1);
        warn.mockRestore();

        live();
        await vi.waitFor(() => expect(event).toHaveBeenCalledTimes(1));
        expect(isHydrated()).toBe(true);
      });

      it('is claimed at once when there is nothing to wait for', () => {
        expect(run().event).toHaveBeenCalledTimes(1);
      });

      it('is claimed at once when the callback returns something else', () => {
        expect(run(() => 1).event).toHaveBeenCalledTimes(1);
      });

      it('is not claimed when the callback throws, and may be tried again', () => {
        expect(() =>
          run(() => {
            throw new Error('callback');
          })
        ).toThrow('callback');
        expect(hasStarted()).toBe(false);
      });

      it('is not claimed when the promise rejects, and the error is reported', async () => {
        const report = vi.spyOn(console, 'error').mockImplementation(() => {});
        const failure = new Error('callback');
        const { event } = run(() => Promise.reject(failure));
        await vi.waitFor(() =>
          expect(report).toHaveBeenCalledWith(expect.any(String), failure)
        );
        expect(event).not.toHaveBeenCalled();
        expect(hasStarted()).toBe(false);
        report.mockRestore();
      });

      it('reports a rejected promise when nothing was waited for', async () => {
        const report = vi.spyOn(console, 'error').mockImplementation(() => {});
        const failure = new Error('callback');
        hydrate(createSimpleApp(), {
          target: createTarget(),
          state: createState(),
          onHydrated: () => Promise.reject(failure),
        });
        expect(isHydrated()).toBe(true);
        await vi.waitFor(() =>
          expect(report).toHaveBeenCalledWith(expect.any(String), failure)
        );
        report.mockRestore();
      });
    });

    it('goes when no router is named to replace it', () => {
      const target = createTarget('app', exported);
      hydrate(App, { target, state: createState() });
      expect(target.querySelector('main')?.childNodes).toHaveLength(0);
    });
  });

  it('does not warn about state in a production build', () => {
    vi.stubEnv('DEV', false);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    hydrate(createSimpleApp(), {
      target: createTarget(),
      state: createState({ timestamp: 1, version: '0.0.0' }),
    });
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
    vi.unstubAllEnvs();
  });

  describe('stale state handling', () => {
    it('should warn when state is very old', () => {
      const target = createTarget('app');
      const App = createSimpleApp();
      // State from 2 hours ago
      const state = createState({
        timestamp: Date.now() - 2 * 60 * 60 * 1000,
      });
      const consoleSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

      hydrate(App, { target, state });

      // Should still hydrate
      expect((window as any)[HYDRATED_FLAG]).toBe(true);
      // Should warn about stale state
      expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining('stale'));

      consoleSpy.mockRestore();
    });

    it('should not warn when state is fresh', () => {
      const target = createTarget('app');
      const App = createSimpleApp();
      const state = createState({ timestamp: Date.now() });
      const consoleSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

      hydrate(App, { target, state });

      // No stale warning
      const staleCalls = consoleSpy.mock.calls.filter(
        call => typeof call[0] === 'string' && call[0].includes('stale')
      );
      expect(staleCalls).toHaveLength(0);

      consoleSpy.mockRestore();
    });
  });

  // =============================================================================
  // hydrate() — Multiple Calls Prevention
  // =============================================================================

  describe('multiple hydration prevention', () => {
    it('should warn and skip if already hydrated', () => {
      const target = createTarget('app');
      const App = createSimpleApp();
      const state = createState();
      const consoleSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

      // First hydration
      hydrate(App, { target, state });
      expect((window as any)[HYDRATED_FLAG]).toBe(true);

      // Second hydration should warn
      hydrate(App, { target, state });
      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringContaining('already hydrated')
      );

      consoleSpy.mockRestore();
    });
  });

  // =============================================================================
  // hydrate() — Nested Components
  // =============================================================================

  describe('nested components', () => {
    it('should hydrate nested component trees', () => {
      const target = createTarget('app');
      const Child: Component = () =>
        html(`<span class="child">Child Content</span>`);
      const Parent: Component = () =>
        html(`<div class="parent"><Child /></div>`, {
          Child,
          __importedIdentifiers: new Set(['Child']),
        });
      const state = createState();

      hydrate(Parent, { target, state });

      expect(target.innerHTML).toContain('class="parent"');
      expect(target.innerHTML).toContain('class="child"');
      expect(target.innerHTML).toContain('Child Content');
    });
  });

  // =============================================================================
  // hydrate() — Edge Cases
  // =============================================================================

  describe('edge cases', () => {
    it('should handle component returning DocumentFragment', () => {
      const target = createTarget('app');
      const App: Component = () =>
        html(`
        <span>Fragment A</span>
        <span>Fragment B</span>
      `);
      const state = createState();

      hydrate(App, { target, state });

      expect(target.innerHTML).toContain('Fragment A');
      expect(target.innerHTML).toContain('Fragment B');
    });

    it('should handle empty component output', () => {
      const target = createTarget('app');
      const App: Component = () => html(``);
      const state = createState();

      hydrate(App, { target, state });

      expect((window as any)[HYDRATED_FLAG]).toBe(true);
    });

    it('should handle component that renders only whitespace', () => {
      const target = createTarget('app');
      const App: Component = () => html(`   `);
      const state = createState();

      hydrate(App, { target, state });

      expect((window as any)[HYDRATED_FLAG]).toBe(true);
    });

    it('should handle state with no loaderData key', () => {
      const target = createTarget('app');
      const App = createSimpleApp();
      // Minimally valid state
      const state: SerializedState = {
        url: '/',
        params: {},
        query: {},
        loaderData: {},
        timestamp: Date.now(),
        version: SSR_VERSION,
      };

      hydrate(App, { target, state });

      expect((window as any)[HYDRATED_FLAG]).toBe(true);
    });

    it('should handle state with complex loaderData', () => {
      const target = createTarget('app');
      const App = createSimpleApp();
      const state = createState({
        loaderData: {
          deeply: { nested: { data: { value: 42 } } },
          array: [1, 2, [3, 4]],
          nullValue: null,
        },
      });

      hydrate(App, { target, state });

      expect((window as any)[HYDRATED_FLAG]).toBe(true);
    });
  });

  // =============================================================================
  // hydrate() — Hydrating Global Flag
  // =============================================================================

  describe('hydrating flag', () => {
    it('should set __PITHY_HYDRATING__ during component execution', () => {
      const target = createTarget('app');
      let wasHydrating = false;

      const App: Component = () => {
        wasHydrating = (globalThis as any).__PITHY_HYDRATING__ === true;
        return html(`<div>Test</div>`);
      };
      const state = createState();

      hydrate(App, { target, state });

      expect(wasHydrating).toBe(true);
    });

    it('should clear __PITHY_HYDRATING__ after hydration completes', () => {
      const target = createTarget('app');
      const App = createSimpleApp();
      const state = createState();

      hydrate(App, { target, state });

      expect((globalThis as any).__PITHY_HYDRATING__).toBeUndefined();
    });

    it('should clear __PITHY_HYDRATING__ even when component throws', () => {
      const target = createTarget('app');
      const ThrowingApp: Component = () => {
        throw new Error('Fail');
      };
      const state = createState();
      const onError = vi.fn();

      hydrate(ThrowingApp, { target, state, onError });

      expect((globalThis as any).__PITHY_HYDRATING__).toBeUndefined();
    });
  });
});

describe('known limitations', () => {
  // @codex:limitation pithy.ssr.client {"id":"ssr-hydration-replaces-dom","severity":"medium","title":"Hydration replaces the server-rendered HTML with a fresh client render, so a large page renders twice on load, and a field loses its focus and anything typed before the app started.","workaround":"For pages that need no interactivity, use the static export without --hydrate, which omits the hydration bundle and serialized state."}
  it.fails('keeps the server-rendered nodes when it hydrates', () => {
    const target = createTarget('app', '<div class="app">Hello World</div>');
    const server = target.firstElementChild;
    hydrate(createSimpleApp(), { target });
    expect(target.firstElementChild).toBe(server);
  });
});
