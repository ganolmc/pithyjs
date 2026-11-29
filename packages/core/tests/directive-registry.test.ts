import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  registerDirectiveBinder,
  unregisterDirectiveBinder,
  executeCustomDirectiveBinders,
  type DirectiveBinder,
} from '../src/compile/binds/directiveRegistry';
import { __applyBindings } from '../src/runtime/applyBindings';

describe('Directive Registry', () => {
  // Track registered binders for cleanup
  const registeredBinders: DirectiveBinder[] = [];

  // Helper to register binder and track for cleanup
  function registerAndTrack(binder: DirectiveBinder) {
    registerDirectiveBinder(binder);
    registeredBinders.push(binder);
  }

  beforeEach(() => {
    // Unregister all tracked binders before each test
    for (const binder of registeredBinders) {
      unregisterDirectiveBinder(binder);
    }
    registeredBinders.length = 0;
  });

  describe('registerDirectiveBinder', () => {
    // @codex:example pithy.core.directive-registry
    it('should register a directive binder', () => {
      const binder = vi.fn();
      registerAndTrack(binder);

      const root = document.createElement('div');
      const context = {};
      const disposers: Array<() => void> = [];

      executeCustomDirectiveBinders(root, context, disposers);

      expect(binder).toHaveBeenCalledWith(root, context, disposers);
    });

    it('should not register the same binder twice', () => {
      const binder = vi.fn();
      registerAndTrack(binder);
      registerDirectiveBinder(binder); // Try to register again

      const root = document.createElement('div');
      const context = {};
      const disposers: Array<() => void> = [];

      executeCustomDirectiveBinders(root, context, disposers);

      // Should only be called once, not twice
      expect(binder).toHaveBeenCalledTimes(1);
    });

    // @codex:example pithy.core.directive-registry
    it('should allow registering multiple different binders', () => {
      const binder1 = vi.fn();
      const binder2 = vi.fn();
      const binder3 = vi.fn();

      registerAndTrack(binder1);
      registerAndTrack(binder2);
      registerAndTrack(binder3);

      const root = document.createElement('div');
      const context = {};
      const disposers: Array<() => void> = [];

      executeCustomDirectiveBinders(root, context, disposers);

      expect(binder1).toHaveBeenCalledTimes(1);
      expect(binder2).toHaveBeenCalledTimes(1);
      expect(binder3).toHaveBeenCalledTimes(1);
    });
  });

  describe('unregisterDirectiveBinder', () => {
    // @codex:example pithy.core.directive-registry
    it('should unregister a directive binder', () => {
      const binder = vi.fn();
      registerDirectiveBinder(binder);

      // Unregister it
      unregisterDirectiveBinder(binder);

      const root = document.createElement('div');
      const context = {};
      const disposers: Array<() => void> = [];

      executeCustomDirectiveBinders(root, context, disposers);

      expect(binder).not.toHaveBeenCalled();
    });

    it('should handle unregistering non-existent binder gracefully', () => {
      const binder = vi.fn();

      // Should not throw
      expect(() => {
        unregisterDirectiveBinder(binder);
      }).not.toThrow();
    });

    it('should only unregister the specified binder', () => {
      const binder1 = vi.fn();
      const binder2 = vi.fn();

      registerAndTrack(binder1);
      registerAndTrack(binder2);

      // Unregister only binder1 and remove from tracking
      unregisterDirectiveBinder(binder1);
      const idx = registeredBinders.indexOf(binder1);
      if (idx !== -1) registeredBinders.splice(idx, 1);

      const root = document.createElement('div');
      const context = {};
      const disposers: Array<() => void> = [];

      executeCustomDirectiveBinders(root, context, disposers);

      expect(binder1).not.toHaveBeenCalled();
      expect(binder2).toHaveBeenCalledTimes(1);
    });
  });

  describe('executeCustomDirectiveBinders', () => {
    it('should pass correct arguments to binders', () => {
      const binder = vi.fn();
      registerAndTrack(binder);

      const root = document.createElement('section');
      root.id = 'test-root';
      const context = { foo: 'bar', signal: () => 42 };
      const disposers: Array<() => void> = [];

      executeCustomDirectiveBinders(root, context, disposers);

      expect(binder).toHaveBeenCalledWith(root, context, disposers);
      expect(binder.mock.calls[0][0]).toBe(root);
      expect(binder.mock.calls[0][1]).toBe(context);
      expect(binder.mock.calls[0][2]).toBe(disposers);
    });

    it('should execute binders in registration order', () => {
      const executionOrder: number[] = [];

      const binder1 = vi.fn(() => executionOrder.push(1));
      const binder2 = vi.fn(() => executionOrder.push(2));
      const binder3 = vi.fn(() => executionOrder.push(3));

      registerAndTrack(binder1);
      registerAndTrack(binder2);
      registerAndTrack(binder3);

      executeCustomDirectiveBinders(document.createElement('div'), {}, []);

      expect(executionOrder).toEqual([1, 2, 3]);
    });

    it('should work with DocumentFragment', () => {
      const binder = vi.fn();
      registerAndTrack(binder);

      const fragment = document.createDocumentFragment();
      fragment.appendChild(document.createElement('div'));
      const context = {};
      const disposers: Array<() => void> = [];

      executeCustomDirectiveBinders(fragment, context, disposers);

      expect(binder).toHaveBeenCalledWith(fragment, context, disposers);
    });

    // @codex:example pithy.core.directive-registry
    it('should allow binders to add disposers', () => {
      const cleanup = vi.fn();
      const binder: DirectiveBinder = (_root, _context, disposers) => {
        disposers.push(cleanup);
      };
      registerAndTrack(binder);

      const disposers: Array<() => void> = [];
      executeCustomDirectiveBinders(
        document.createElement('div'),
        {},
        disposers
      );

      expect(disposers.length).toBe(1);
      expect(disposers[0]).toBe(cleanup);
    });

    it('should do nothing when no binders registered', () => {
      // Ensure no binders are registered
      for (const binder of registeredBinders) {
        unregisterDirectiveBinder(binder);
      }
      registeredBinders.length = 0;

      const root = document.createElement('div');
      const context = {};
      const disposers: Array<() => void> = [];

      // Should not throw
      expect(() => {
        executeCustomDirectiveBinders(root, context, disposers);
      }).not.toThrow();
    });
  });

  describe('Integration with router-like usage', () => {
    it('should support router directive binding pattern', () => {
      const mockRouter = { navigate: vi.fn(), currentRoute: () => '/' };
      let globalRouter: typeof mockRouter | null = null;

      // Simulate router's directive binder
      const routerDirectiveBinder: DirectiveBinder = (
        root,
        _context,
        disposers
      ) => {
        if (!globalRouter) return;

        const links = root.querySelectorAll('a[data-router-link]');
        links.forEach(_link => {
          const cleanup = () => {
            // Cleanup logic
          };
          disposers.push(cleanup);
        });
      };

      // Simulate setGlobalRouter
      function setGlobalRouter(router: typeof mockRouter) {
        globalRouter = router;
        registerDirectiveBinder(routerDirectiveBinder);
        registeredBinders.push(routerDirectiveBinder);
      }

      // Register router
      setGlobalRouter(mockRouter);

      // Create a template with router links
      const template = document.createElement('div');
      template.innerHTML = `
        <a href="/home" data-router-link>Home</a>
        <a href="/about" data-router-link>About</a>
      `;

      const disposers: Array<() => void> = [];
      executeCustomDirectiveBinders(template, {}, disposers);

      // Should have added cleanup functions
      expect(disposers.length).toBe(2);
    });

    it('should skip binding when router not initialized', () => {
      const routerInitialized = false;

      const routerDirectiveBinder: DirectiveBinder = vi.fn(
        (_root, _context, _disposers) => {
          if (!routerInitialized) return;
          // Binding logic here
        }
      );

      registerAndTrack(routerDirectiveBinder);

      const template = document.createElement('div');
      const disposers: Array<() => void> = [];

      executeCustomDirectiveBinders(template, {}, disposers);

      expect(routerDirectiveBinder).toHaveBeenCalled();
      // But no actual bindings should happen since router not initialized
      expect(disposers.length).toBe(0);
    });
  });

  describe('Error handling', () => {
    it('should propagate errors from binders', () => {
      const error = new Error('Binder error');
      const failingBinder: DirectiveBinder = () => {
        throw error;
      };

      registerAndTrack(failingBinder);

      expect(() => {
        executeCustomDirectiveBinders(document.createElement('div'), {}, []);
      }).toThrow('Binder error');
    });
  });
  describe('AOT runtime (__applyBindings)', () => {
    it('runs registered binders on the fragment and disposes on destroy', () => {
      const dispose = vi.fn();
      const binder = vi.fn<DirectiveBinder>((_root, _ctx, disposers) => {
        disposers.push(dispose);
      });
      registerAndTrack(binder);

      for (const bindings of [
        [],
        [{ t: 'interp' as const, pid: '', parts: [{ s: 'x' }] }],
      ]) {
        binder.mockClear();
        dispose.mockClear();
        const fragment = document.createDocumentFragment();
        fragment.append(document.createElement('a'));
        const { destroy } = __applyBindings(fragment, bindings as never, {});

        expect(binder).toHaveBeenCalledTimes(1);
        expect(binder.mock.calls[0][0]).toBe(fragment);
        expect(dispose).not.toHaveBeenCalled();
        destroy();
        expect(dispose).toHaveBeenCalledTimes(1);
      }
    });

    it('unwinds earlier disposers and onDestroy work when a binder throws', () => {
      const dispose = vi.fn();
      registerAndTrack((_root, _ctx, disposers) => {
        disposers.push(dispose);
        throw new Error('binder failed');
      });

      expect(() =>
        __applyBindings(document.createDocumentFragment(), [], {})
      ).toThrow('binder failed');
      expect(dispose).toHaveBeenCalledTimes(1);
    });

    // A template holding only a custom directive emits no descriptor; its
    // binder must still see the inherited parent-component context.
    it('hands binders the merged context with or without descriptors', () => {
      const seen: Array<Record<string, unknown>> = [];
      registerAndTrack((_root, ctx) => {
        seen.push(ctx);
      });
      const onParent = (): void => {};
      const g = globalThis as Record<string, unknown>;
      const previous = g.__pithyComponentContext;
      g.__pithyComponentContext = { onParent };
      try {
        for (const bindings of [
          [],
          [{ t: 'interp' as const, pid: '', parts: [{ s: 'x' }] }],
        ]) {
          __applyBindings(
            document.createDocumentFragment(),
            bindings as never,
            { own: 1 }
          ).destroy();
        }
      } finally {
        g.__pithyComponentContext = previous;
      }

      expect(seen).toHaveLength(2);
      for (const ctx of seen) {
        expect(ctx).toMatchObject({ own: 1, onParent });
      }
    });
  });
});
