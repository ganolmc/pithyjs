/**
 * @pithyjs/ssr - Environment Tests
 *
 * Tests for SSR DOM environment setup and cleanup.
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  setupEnvironment,
  isEnvironmentSetup,
  withEnvironment,
  withEnvironmentAsync,
} from '../environment.js';

// =============================================================================
// Test Setup
// =============================================================================

// Ensure clean state between tests
beforeEach(() => {
  // If environment was left active from a failed test, clean it up
  if (isEnvironmentSetup()) {
    // Force cleanup by calling setupEnvironment's cleanup
    // This is a safety measure for tests
  }
});

afterEach(() => {
  // Clean up any lingering environment
  if (isEnvironmentSetup()) {
    // Try to find and call cleanup - but since we don't have reference,
    // this is just a check that tests cleaned up properly
    expect.fail('Test left environment active - cleanup was not called');
  }
});

// =============================================================================
// Basic Setup/Cleanup Tests
// =============================================================================

describe('setupEnvironment', () => {
  it('should create environment with window and document', () => {
    const env = setupEnvironment();

    try {
      expect(env.window).toBeDefined();
      expect(env.document).toBeDefined();
      expect(env.cleanup).toBeInstanceOf(Function);
    } finally {
      env.cleanup();
    }
  });

  it('should set global document', () => {
    const env = setupEnvironment();

    try {
      expect(globalThis.document).toBeDefined();
      expect(globalThis.document).toBe(env.document);
    } finally {
      env.cleanup();
    }
  });

  it('should set global window', () => {
    const env = setupEnvironment();

    try {
      expect(globalThis.window).toBeDefined();
      expect(globalThis.window).toBe(env.window);
    } finally {
      env.cleanup();
    }
  });

  it('should create app container element', () => {
    const env = setupEnvironment();

    try {
      const appElement = env.document.getElementById('app');
      expect(appElement).toBeDefined();
      expect(appElement?.tagName.toLowerCase()).toBe('div');
    } finally {
      env.cleanup();
    }
  });

  it('should use custom app ID', () => {
    const env = setupEnvironment({ appId: 'root' });

    try {
      const rootElement = env.document.getElementById('root');
      expect(rootElement).toBeDefined();
    } finally {
      env.cleanup();
    }
  });

  it('should use custom URL', () => {
    const env = setupEnvironment({ url: 'https://example.com/page' });

    try {
      expect(env.document.location?.href).toContain('example.com');
    } finally {
      env.cleanup();
    }
  });

  it('should throw if environment already active', () => {
    const env = setupEnvironment();

    try {
      expect(() => setupEnvironment()).toThrow(/already active/);
    } finally {
      env.cleanup();
    }
  });

  it('should allow setup after cleanup', () => {
    const env1 = setupEnvironment();
    env1.cleanup();

    const env2 = setupEnvironment();
    try {
      expect(env2.document).toBeDefined();
    } finally {
      env2.cleanup();
    }
  });

  it('should set __PITHY_SSR__ flag to true', () => {
    expect((globalThis as any).__PITHY_SSR__).toBeUndefined();

    const env = setupEnvironment();

    try {
      expect((globalThis as any).__PITHY_SSR__).toBe(true);
    } finally {
      env.cleanup();
    }
  });
});

// =============================================================================
// Cleanup Tests
// =============================================================================

describe('cleanup', () => {
  it('should remove global document', () => {
    const originalDocument = globalThis.document;
    const env = setupEnvironment();

    env.cleanup();

    // Should be restored to original (likely undefined in Node)
    expect(globalThis.document).toBe(originalDocument);
  });

  it('should remove global window', () => {
    const originalWindow = globalThis.window;
    const env = setupEnvironment();

    env.cleanup();

    expect(globalThis.window).toBe(originalWindow);
  });

  it('should remove global HTMLElement', () => {
    const originalHTMLElement = globalThis.HTMLElement;
    const env = setupEnvironment();

    env.cleanup();

    expect(globalThis.HTMLElement).toBe(originalHTMLElement);
  });

  it('should remove global Element', () => {
    const originalElement = globalThis.Element;
    const env = setupEnvironment();

    env.cleanup();

    expect(globalThis.Element).toBe(originalElement);
  });

  it('should remove global Node', () => {
    const originalNode = globalThis.Node;
    const env = setupEnvironment();

    env.cleanup();

    expect(globalThis.Node).toBe(originalNode);
  });

  it('should remove global Text', () => {
    const originalText = globalThis.Text;
    const env = setupEnvironment();

    env.cleanup();

    expect(globalThis.Text).toBe(originalText);
  });

  it('should remove global DocumentFragment', () => {
    const originalDocumentFragment = globalThis.DocumentFragment;
    const env = setupEnvironment();

    env.cleanup();

    expect(globalThis.DocumentFragment).toBe(originalDocumentFragment);
  });

  it('should remove global Event', () => {
    const originalEvent = globalThis.Event;
    const env = setupEnvironment();

    env.cleanup();

    expect(globalThis.Event).toBe(originalEvent);
  });

  it('should be idempotent (safe to call multiple times)', () => {
    const env = setupEnvironment();

    expect(() => {
      env.cleanup();
      env.cleanup();
      env.cleanup();
    }).not.toThrow();
  });

  it('should mark environment as inactive', () => {
    const env = setupEnvironment();

    expect(isEnvironmentSetup()).toBe(true);
    env.cleanup();
    expect(isEnvironmentSetup()).toBe(false);
  });

  it('should clear __PITHY_SSR__ flag', () => {
    const env = setupEnvironment();
    expect((globalThis as any).__PITHY_SSR__).toBe(true);

    env.cleanup();
    expect((globalThis as any).__PITHY_SSR__).toBeUndefined();
  });

  it('should restore original document after cleanup', () => {
    // Capture the original document from vitest's happy-dom environment
    const originalDocument = globalThis.document;

    const env = setupEnvironment();

    // Verify setupEnvironment created a different document
    expect(globalThis.document).not.toBe(originalDocument);
    expect(env.document.createElement('div')).toBeDefined();

    env.cleanup();

    // After cleanup, original document should be restored
    // (vitest's happy-dom environment provides document, so it won't be undefined)
    expect(globalThis.document).toBe(originalDocument);
  });

  it('should restore original window after cleanup', () => {
    // Capture the original window from vitest's happy-dom environment
    const originalWindow = globalThis.window;

    const env = setupEnvironment();

    // Verify setupEnvironment created a different window
    expect(globalThis.window).not.toBe(originalWindow);

    env.cleanup();

    // After cleanup, original window should be restored
    expect(globalThis.window).toBe(originalWindow);
  });

  it('should allow new setup immediately after cleanup', () => {
    const env1 = setupEnvironment();
    env1.cleanup();

    // Should work immediately
    const env2 = setupEnvironment();
    expect(isEnvironmentSetup()).toBe(true);
    expect(globalThis.document).toBeDefined();

    env2.cleanup();
  });

  it('should not affect other globals during cleanup', () => {
    // Set a custom global
    (globalThis as Record<string, unknown>).myCustomGlobal = 'test-value';

    const env = setupEnvironment();
    env.cleanup();

    // Custom global should still exist
    expect((globalThis as Record<string, unknown>).myCustomGlobal).toBe(
      'test-value'
    );

    // Clean up our test global
    delete (globalThis as Record<string, unknown>).myCustomGlobal;
  });

  it('should restore original global if it existed before setup', () => {
    // Simulate a pre-existing global (rare but possible in some test environments)
    const mockDocument = { mock: true };
    (globalThis as Record<string, unknown>).document = mockDocument;

    const env = setupEnvironment();

    // During setup, document should be happy-dom's document
    expect(globalThis.document).not.toBe(mockDocument);

    env.cleanup();

    // After cleanup, should restore original
    expect(globalThis.document).toBe(mockDocument);

    // Clean up our mock
    delete (globalThis as Record<string, unknown>).document;
  });
});

// =============================================================================
// DOM API Tests
// =============================================================================

describe('DOM APIs', () => {
  it('should support createElement', () => {
    const env = setupEnvironment();

    try {
      const div = document.createElement('div');
      expect(div).toBeDefined();
      expect(div.tagName.toLowerCase()).toBe('div');
    } finally {
      env.cleanup();
    }
  });

  it('should support appendChild', () => {
    const env = setupEnvironment();

    try {
      const parent = document.createElement('div');
      const child = document.createElement('span');

      parent.appendChild(child);

      expect(parent.children.length).toBe(1);
      expect(parent.firstChild).toBe(child);
    } finally {
      env.cleanup();
    }
  });

  it('should support getElementById', () => {
    const env = setupEnvironment();

    try {
      const div = document.createElement('div');
      div.id = 'test-element';
      document.body.appendChild(div);

      const found = document.getElementById('test-element');
      expect(found).toBe(div);
    } finally {
      env.cleanup();
    }
  });

  it('should support querySelector', () => {
    const env = setupEnvironment();

    try {
      const div = document.createElement('div');
      div.className = 'test-class';
      document.body.appendChild(div);

      const found = document.querySelector('.test-class');
      expect(found).toBe(div);
    } finally {
      env.cleanup();
    }
  });

  it('should support innerHTML', () => {
    const env = setupEnvironment();

    try {
      const div = document.createElement('div');
      div.innerHTML = '<span>Hello</span>';

      expect(div.innerHTML).toBe('<span>Hello</span>');
      expect(div.children.length).toBe(1);
    } finally {
      env.cleanup();
    }
  });

  it('should support textContent', () => {
    const env = setupEnvironment();

    try {
      const div = document.createElement('div');
      div.textContent = 'Hello World';

      expect(div.textContent).toBe('Hello World');
    } finally {
      env.cleanup();
    }
  });

  it('should support setAttribute/getAttribute', () => {
    const env = setupEnvironment();

    try {
      const div = document.createElement('div');
      div.setAttribute('data-test', 'value');

      expect(div.getAttribute('data-test')).toBe('value');
    } finally {
      env.cleanup();
    }
  });

  it('should support classList', () => {
    const env = setupEnvironment();

    try {
      const div = document.createElement('div');
      div.classList.add('foo', 'bar');

      expect(div.classList.contains('foo')).toBe(true);
      expect(div.classList.contains('bar')).toBe(true);
      expect(div.className).toBe('foo bar');
    } finally {
      env.cleanup();
    }
  });

  it('should support style property', () => {
    const env = setupEnvironment();

    try {
      const div = document.createElement('div');
      div.style.color = 'red';
      div.style.fontSize = '16px';

      expect(div.style.color).toBe('red');
      expect(div.style.fontSize).toBe('16px');
    } finally {
      env.cleanup();
    }
  });

  it('should support addEventListener (no-op for SSR)', () => {
    const env = setupEnvironment();

    try {
      const button = document.createElement('button');

      // Should not throw - events are collected but not executed in SSR
      expect(() => {
        button.addEventListener('click', () => {});
      }).not.toThrow();
    } finally {
      env.cleanup();
    }
  });

  it('should support createTextNode', () => {
    const env = setupEnvironment();

    try {
      const text = document.createTextNode('Hello');
      expect(text.textContent).toBe('Hello');
    } finally {
      env.cleanup();
    }
  });

  it('should support createDocumentFragment', () => {
    const env = setupEnvironment();

    try {
      const fragment = document.createDocumentFragment();
      const div1 = document.createElement('div');
      const div2 = document.createElement('div');

      fragment.appendChild(div1);
      fragment.appendChild(div2);

      expect(fragment.childNodes.length).toBe(2);
    } finally {
      env.cleanup();
    }
  });

  it('should support cloneNode', () => {
    const env = setupEnvironment();

    try {
      const div = document.createElement('div');
      div.innerHTML = '<span>Child</span>';

      const clone = div.cloneNode(true) as HTMLElement;
      expect(clone.innerHTML).toBe('<span>Child</span>');
      expect(clone).not.toBe(div);
    } finally {
      env.cleanup();
    }
  });
});

// =============================================================================
// Global Constructor Tests
// =============================================================================

describe('Global Constructors', () => {
  // Regression guard for `ResizeObserver`, which was missing from the allowlist
  // while both other observers were on it. A bare `new ResizeObserver(...)`
  // threw, and `bindComponentsTags` swallows that into a dropped subtree, so the
  // build stayed green while pages shipped incomplete (BUG-018).
  //
  // The two obvious formulations both guard nothing here, which is why this is
  // the only spec: `typeof ResizeObserver === 'function'` passes with the entry
  // removed, because this suite runs in happy-dom and the ambient global is
  // already there; and identity against `env.window.ResizeObserver` passes too,
  // because happy-dom shares one constructor across every Window. Replacing the
  // global with a sentinel is what actually distinguishes "the allowlist copied
  // it" from "vitest's environment happened to supply it".
  it('should restore the prior ResizeObserver on cleanup', () => {
    const sentinel = function PriorResizeObserver(): void {};
    const had = 'ResizeObserver' in globalThis;
    const original = (globalThis as Record<string, unknown>).ResizeObserver;
    (globalThis as Record<string, unknown>).ResizeObserver = sentinel;

    // Two nested `finally`s, both load-bearing. The outer one starts *before*
    // `setupEnvironment()`, which throws if an environment is already active —
    // so if an earlier spec leaks one, the sentinel would otherwise stay on
    // `globalThis` and every later spec touching ResizeObserver would see it.
    // The inner one releases the environment even when the assertion fails,
    // since a leaked environment fails every subsequent spec in this file.
    // Either omission turns one real failure into a wall of noise.
    try {
      const env = setupEnvironment();
      try {
        expect((globalThis as Record<string, unknown>).ResizeObserver).not.toBe(
          sentinel
        );
      } finally {
        env.cleanup();
      }

      expect((globalThis as Record<string, unknown>).ResizeObserver).toBe(
        sentinel
      );
    } finally {
      if (had) {
        (globalThis as Record<string, unknown>).ResizeObserver = original;
      } else {
        delete (globalThis as Record<string, unknown>).ResizeObserver;
      }
    }
  });

  it('should provide HTMLElement', () => {
    const env = setupEnvironment();

    try {
      expect(globalThis.HTMLElement).toBeDefined();
      const div = document.createElement('div');
      expect(div instanceof HTMLElement).toBe(true);
    } finally {
      env.cleanup();
    }
  });

  it('should provide Element', () => {
    const env = setupEnvironment();

    try {
      expect(globalThis.Element).toBeDefined();
      const div = document.createElement('div');
      expect(div instanceof Element).toBe(true);
    } finally {
      env.cleanup();
    }
  });

  it('should provide Node', () => {
    const env = setupEnvironment();

    try {
      expect(globalThis.Node).toBeDefined();
      const text = document.createTextNode('test');
      expect(text instanceof Node).toBe(true);
    } finally {
      env.cleanup();
    }
  });

  it('should provide Text', () => {
    const env = setupEnvironment();

    try {
      expect(globalThis.Text).toBeDefined();
      const text = document.createTextNode('test');
      expect(text instanceof Text).toBe(true);
    } finally {
      env.cleanup();
    }
  });

  it('should provide DocumentFragment', () => {
    const env = setupEnvironment();

    try {
      expect(globalThis.DocumentFragment).toBeDefined();
      const fragment = document.createDocumentFragment();
      expect(fragment instanceof DocumentFragment).toBe(true);
    } finally {
      env.cleanup();
    }
  });
});

// =============================================================================
// withEnvironment Tests
// =============================================================================

describe('withEnvironment', () => {
  it('should execute function with environment', () => {
    const result = withEnvironment(env => {
      const div = env.document.createElement('div');
      div.textContent = 'Hello';
      return div.textContent;
    });

    expect(result).toBe('Hello');
  });

  it('should cleanup even if function throws', () => {
    expect(() => {
      withEnvironment(() => {
        throw new Error('Test error');
      });
    }).toThrow('Test error');

    // Environment should be cleaned up
    expect(isEnvironmentSetup()).toBe(false);
  });

  it('should cleanup after successful execution', () => {
    withEnvironment(() => {
      // Do nothing
    });

    expect(isEnvironmentSetup()).toBe(false);
  });

  it('should pass environment to function', () => {
    withEnvironment(env => {
      expect(env.document).toBeDefined();
      expect(env.window).toBeDefined();
      expect(env.cleanup).toBeInstanceOf(Function);
    });
  });
});

// =============================================================================
// withEnvironmentAsync Tests
// =============================================================================

describe('withEnvironmentAsync', () => {
  it('should execute async function with environment', async () => {
    const result = await withEnvironmentAsync(async env => {
      await Promise.resolve(); // Simulate async work
      const div = env.document.createElement('div');
      div.textContent = 'Async Hello';
      return div.textContent;
    });

    expect(result).toBe('Async Hello');
  });

  it('should cleanup even if async function throws', async () => {
    await expect(
      withEnvironmentAsync(async () => {
        await Promise.resolve();
        throw new Error('Async test error');
      })
    ).rejects.toThrow('Async test error');

    // Environment should be cleaned up
    expect(isEnvironmentSetup()).toBe(false);
  });

  it('should cleanup after successful async execution', async () => {
    await withEnvironmentAsync(async () => {
      await Promise.resolve();
    });

    expect(isEnvironmentSetup()).toBe(false);
  });
});

// =============================================================================
// isEnvironmentSetup Tests
// =============================================================================

describe('isEnvironmentSetup', () => {
  it('should return false when no environment', () => {
    expect(isEnvironmentSetup()).toBe(false);
  });

  it('should return true when environment active', () => {
    const env = setupEnvironment();

    try {
      expect(isEnvironmentSetup()).toBe(true);
    } finally {
      env.cleanup();
    }
  });

  it('should return false after cleanup', () => {
    const env = setupEnvironment();
    env.cleanup();

    expect(isEnvironmentSetup()).toBe(false);
  });
});

// =============================================================================
// No Global Leaks Tests
// =============================================================================

describe('No Global Leaks', () => {
  it('should not leak DOM globals after cleanup', () => {
    // Save original state
    const hadDocument = 'document' in globalThis;
    const hadWindow = 'window' in globalThis;
    const hadHTMLElement = 'HTMLElement' in globalThis;

    const env = setupEnvironment();
    env.cleanup();

    // Verify globals are restored to original state
    if (!hadDocument) {
      expect('document' in globalThis).toBe(false);
    }
    if (!hadWindow) {
      expect('window' in globalThis).toBe(false);
    }
    if (!hadHTMLElement) {
      expect('HTMLElement' in globalThis).toBe(false);
    }
  });

  it('should isolate DOM state between environments', () => {
    // First environment
    const env1 = setupEnvironment();
    const div1 = document.createElement('div');
    div1.id = 'first-env';
    document.body.appendChild(div1);
    env1.cleanup();

    // Second environment
    const env2 = setupEnvironment();

    try {
      // Element from first environment should not exist
      const found = document.getElementById('first-env');
      expect(found).toBeNull();
    } finally {
      env2.cleanup();
    }
  });
});

// =============================================================================
// Performance Tests (basic sanity checks)
// =============================================================================

describe('Performance', () => {
  it('sets up without a pathological regression (smoke bound, <250ms)', () => {
    const start = performance.now();
    const env = setupEnvironment();
    const setupTime = performance.now() - start;

    env.cleanup();

    // A SMOKE BOUND, not a benchmark.
    //
    // This runs on shared CI whose wall clock reflects whatever else the runner
    // is doing, so a tight bound measures the machine's mood rather than this
    // code — the sibling assertion below failed CI at 7.82ms against a 5ms
    // bound while passing locally every time. A test that goes red for reasons
    // unrelated to the change under review trains people to ignore red, which
    // costs more than the regression it was meant to catch.
    //
    // The bound therefore catches PATHOLOGICAL regressions — an accidental
    // O(n^2), a sync filesystem call sneaking in — and nothing finer. Real
    // performance work belongs in a benchmark that reports numbers, not in a
    // correctness suite that gates merges.
    expect(setupTime).toBeLessThan(250);
  });

  it('cleans up without a pathological regression (smoke bound, <250ms)', () => {
    const env = setupEnvironment();

    const start = performance.now();
    env.cleanup();
    const cleanupTime = performance.now() - start;

    // Smoke bound, same reasoning as setup above: this exact assertion failed
    // CI at 7.82ms against 5ms while passing 3/3 locally.
    expect(cleanupTime).toBeLessThan(250);
  });
});
