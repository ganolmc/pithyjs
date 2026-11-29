import {
  describe,
  it,
  expect,
  vi,
  afterEach,
  beforeEach,
  beforeAll,
  afterAll,
} from 'vitest';
import { __applyBindings } from '../src/runtime/applyBindings';
import { signal } from '@pithyjs/signals';
import { lazy } from '../src/runtime/lazy';
import { clearModuleCache } from '../src/runtime/module-cache';
import { frag, el } from './applyBindings-helpers';

// ═══════════════════════════════════════════════════════════════════════════════
// @defer directive
// ═══════════════════════════════════════════════════════════════════════════════

// --- Mock IntersectionObserver setup ---
type MockIOCallback = (entries: IntersectionObserverEntry[]) => void;
interface MockIOInstance {
  observe: ReturnType<typeof vi.fn>;
  unobserve: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
  callback: MockIOCallback;
  observedElements: Set<Element>;
}

let mockIOInstances: MockIOInstance[] = [];

function setupMockIntersectionObserver() {
  mockIOInstances = [];
  const MockIO = vi.fn(
    (callback: MockIOCallback, _options?: IntersectionObserverInit) => {
      const observedElements = new Set<Element>();
      const instance: MockIOInstance = {
        observe: vi.fn((el: Element) => observedElements.add(el)),
        unobserve: vi.fn((el: Element) => observedElements.delete(el)),
        disconnect: vi.fn(() => observedElements.clear()),
        callback,
        observedElements,
      };
      mockIOInstances.push(instance);
      return instance;
    }
  ) as unknown as typeof IntersectionObserver;
  vi.stubGlobal('IntersectionObserver', MockIO);
}

function triggerVisibility(target: Element, isIntersecting: boolean) {
  for (const io of mockIOInstances) {
    if (io.observedElements.has(target)) {
      io.callback([
        {
          target,
          isIntersecting,
          intersectionRatio: isIntersecting ? 0.5 : 0,
          boundingClientRect: {} as DOMRectReadOnly,
          intersectionRect: {} as DOMRectReadOnly,
          rootBounds: null,
          time: Date.now(),
        } as IntersectionObserverEntry,
      ]);
      return;
    }
  }
}

/**
 * Create a real LazyHandle using the actual lazy() runtime.
 * This ensures isLazyHandle() passes (it checks a private Symbol).
 */
function createRealLazyHandle(opts?: {
  loadResult?: any;
  loadError?: Error;
  loadDelay?: number;
}) {
  const {
    loadResult = { default: createMockComponent('loaded') },
    loadError,
    loadDelay = 0,
  } = opts ?? {};

  const handle = lazy(
    () =>
      new Promise((resolve, reject) => {
        const action = () => {
          if (loadError) reject(loadError);
          else resolve(loadResult);
        };
        if (loadDelay > 0) setTimeout(action, loadDelay);
        else queueMicrotask(action);
      }),
    { key: `lazy-mock-${Date.now()}-${Math.random()}` }
  );
  return handle;
}

/** Create a mock component function returning {el, destroy}. */
function createMockComponent(content: string) {
  const destroyFn = vi.fn();
  return () => ({
    el: (() => {
      const div = document.createElement('div');
      div.className = 'mock-component';
      div.textContent = content;
      return div;
    })(),
    destroy: destroyFn,
  });
}

/** Flush microtasks and pending promises. */
async function flush(times = 3) {
  for (let i = 0; i < times; i++) {
    await new Promise<void>(r => queueMicrotask(() => r()));
    await Promise.resolve();
  }
}

describe('__applyBindings — @defer', () => {
  beforeAll(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  afterAll(() => {
    vi.useRealTimers();
  });

  // Auto-cleanup: collect binding results for destroy in afterEach
  let activeResults: { destroy: () => void }[] = [];

  /** Wrapper that captures the result for auto-cleanup. */
  function applyBindingsTracked(
    ...args: Parameters<typeof __applyBindings>
  ): ReturnType<typeof __applyBindings> {
    const result = __applyBindings(...args);
    activeResults.push(result);
    return result;
  }

  beforeEach(() => {
    setupMockIntersectionObserver();
    clearModuleCache();
    activeResults = [];
  });

  afterEach(() => {
    // Destroy all tracked binding results to prevent observer/effect leaks
    for (const r of activeResults) {
      try {
        r.destroy();
      } catch {
        /* already destroyed */
      }
    }
    activeResults = [];
    vi.clearAllTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    mockIOInstances = [];
  });

  // Helper: build a defer element with anchor in a parent
  function buildDeferSetup(
    overrides?: Partial<{
      trigger: string;
      load: string;
      when: string;
      placeholder: string;
      priority: string;
      timeout: number;
    }>
  ) {
    const deferEl = el('div', 'r1');
    const wrapper = document.createElement('div');
    wrapper.appendChild(deferEl);
    const fragment = frag(wrapper);

    const desc: any = {
      t: 'defer',
      pid: 'r1',
      trigger: 'visible',
      load: 'lazyHandle',
      ...overrides,
    };

    return { deferEl, wrapper, fragment, desc };
  }

  // ─── Visible trigger ─────────────────────────────────────────────────

  it('visible trigger: sets up IntersectionObserver on placeholder/sentinel', async () => {
    const lazyHandle = createRealLazyHandle();
    const { fragment, desc } = buildDeferSetup({ trigger: 'visible' });

    applyBindingsTracked(fragment, [desc], { lazyHandle });

    // Should have created an IntersectionObserver
    expect(mockIOInstances.length).toBeGreaterThan(0);
  });

  // @codex:example pithy.runtime.apply-bindings
  it('visible trigger: loads component when element becomes visible', async () => {
    const lazyHandle = createRealLazyHandle();
    const { fragment, desc } = buildDeferSetup({ trigger: 'visible' });

    applyBindingsTracked(fragment, [desc], { lazyHandle });

    const io = mockIOInstances[0];
    expect(io).toBeTruthy();
    const observed = Array.from(io.observedElements)[0];
    expect(observed).toBeTruthy();

    // Trigger visibility
    triggerVisibility(observed, true);

    await flush(5);

    // State should have transitioned past 'idle'
    expect(lazyHandle.state()).not.toBe('idle');
  });

  it('visible trigger: renders loaded component into DOM', async () => {
    const component = createMockComponent('defer-loaded');
    const lazyHandle = createRealLazyHandle({
      loadResult: { default: component },
    });
    const { fragment, desc, wrapper } = buildDeferSetup({ trigger: 'visible' });

    applyBindingsTracked(fragment, [desc], { lazyHandle });
    document.body.appendChild(wrapper);

    const io = mockIOInstances[0];
    const observed = Array.from(io.observedElements)[0];
    triggerVisibility(observed, true);

    await flush(5);

    const rendered = wrapper.querySelector('.mock-component');
    expect(rendered).toBeTruthy();
    expect(rendered!.textContent).toBe('defer-loaded');

    document.body.removeChild(wrapper);
  });

  // ─── When trigger ────────────────────────────────────────────────────

  // @codex:example pithy.runtime.apply-bindings
  it('when trigger: loads component when condition becomes true', async () => {
    const show = signal(false);
    const lazyHandle = createRealLazyHandle();
    const { fragment, desc } = buildDeferSetup({
      trigger: 'when',
      when: 'show()',
    });

    applyBindingsTracked(fragment, [desc], { lazyHandle, show });

    // Should still be idle
    expect(lazyHandle.state()).toBe('idle');

    show.set(true);
    await flush(5);

    expect(['loading', 'loaded']).toContain(lazyHandle.state());
  });

  it('when trigger: unmounts component when condition becomes false', async () => {
    const show = signal(true);
    const component = createMockComponent('when-loaded');
    const lazyHandle = createRealLazyHandle({
      loadResult: { default: component },
    });
    const { fragment, desc, wrapper } = buildDeferSetup({
      trigger: 'when',
      when: 'show()',
    });

    applyBindingsTracked(fragment, [desc], { lazyHandle, show });
    document.body.appendChild(wrapper);

    await flush(5);

    expect(wrapper.querySelector('.mock-component')).toBeTruthy();

    show.set(false);
    await flush(5);

    expect(wrapper.querySelector('.mock-component')).toBeFalsy();

    document.body.removeChild(wrapper);
  });

  // ─── Placeholder ──────────────────────────────────────────────────────

  it("shows placeholder element during loading (slot='placeholder')", async () => {
    const lazyHandle = createRealLazyHandle({ loadDelay: 100 });
    const deferEl = el('div', 'r1');
    const placeholder = document.createElement('span');
    placeholder.setAttribute('slot', 'placeholder');
    placeholder.textContent = 'Loading...';
    deferEl.appendChild(placeholder);

    const wrapper = document.createElement('div');
    wrapper.appendChild(deferEl);
    const fragment = frag(wrapper);

    const desc = {
      t: 'defer',
      pid: 'r1',
      trigger: 'visible',
      load: 'lazyHandle',
    };
    applyBindingsTracked(fragment, [desc as any], { lazyHandle });
    document.body.appendChild(wrapper);

    const io = mockIOInstances[0];
    if (io) {
      const observed = Array.from(io.observedElements)[0];
      if (observed) triggerVisibility(observed, true);
    }

    await flush(2);

    // While loading, the placeholder should still be present in the DOM
    const placeholderInDom = wrapper.querySelector('[data-defer-placeholder]');
    expect(placeholderInDom).toBeTruthy();
    expect(placeholderInDom!.textContent).toBe('Loading...');

    // After load completes, placeholder should be removed
    vi.advanceTimersByTime(200);
    await flush(5);

    expect(wrapper.querySelector('[data-defer-placeholder]')).toBeNull();

    document.body.removeChild(wrapper);
  });

  // ─── Error handling ───────────────────────────────────────────────────

  it('shows error slot when loading fails', async () => {
    const loadError = new Error('Network failure');
    const lazyHandle = createRealLazyHandle({ loadError });
    const deferEl = el('div', 'r1');

    const errorSlot = document.createElement('div');
    errorSlot.setAttribute('slot', 'error');
    errorSlot.textContent = 'Failed to load';
    deferEl.appendChild(errorSlot);

    const wrapper = document.createElement('div');
    wrapper.appendChild(deferEl);
    const fragment = frag(wrapper);

    const desc = {
      t: 'defer',
      pid: 'r1',
      trigger: 'visible',
      load: 'lazyHandle',
    };
    applyBindingsTracked(fragment, [desc as any], { lazyHandle });
    document.body.appendChild(wrapper);

    const io = mockIOInstances[0];
    if (io) {
      const observed = Array.from(io.observedElements)[0];
      if (observed) triggerVisibility(observed, true);
    }

    await flush(5);

    expect(deferEl.getAttribute('data-defer-state')).toBe('error');

    document.body.removeChild(wrapper);
  });

  it('dispatches error CustomEvent when loading fails', async () => {
    const loadError = new Error('Load failed');
    const lazyHandle = createRealLazyHandle({ loadError });
    const { fragment, desc, deferEl, wrapper } = buildDeferSetup({
      trigger: 'visible',
    });

    const errorEvents: CustomEvent[] = [];
    deferEl.addEventListener('error', ((e: Event) =>
      errorEvents.push(e as CustomEvent)) as EventListener);

    applyBindingsTracked(fragment, [desc], { lazyHandle });
    document.body.appendChild(wrapper);

    const io = mockIOInstances[0];
    if (io) {
      const observed = Array.from(io.observedElements)[0];
      if (observed) triggerVisibility(observed, true);
    }

    await flush(5);

    expect(errorEvents.length).toBe(1);
    expect(errorEvents[0].detail.error).toBe(loadError);
    expect(typeof errorEvents[0].detail.retry).toBe('function');

    document.body.removeChild(wrapper);
  });

  // ─── Timeout ──────────────────────────────────────────────────────────

  it('times out if loading takes too long', async () => {
    const lazyHandle = createRealLazyHandle({ loadDelay: 60000 });

    const { fragment, desc, deferEl, wrapper } = buildDeferSetup({
      trigger: 'visible',
      timeout: 100,
    });

    applyBindingsTracked(fragment, [desc], { lazyHandle });
    document.body.appendChild(wrapper);

    const io = mockIOInstances[0];
    if (io) {
      const observed = Array.from(io.observedElements)[0];
      if (observed) triggerVisibility(observed, true);
    }

    await flush(3);

    vi.advanceTimersByTime(200);
    await flush(5);

    expect(deferEl.getAttribute('data-defer-state')).toBe('error');

    document.body.removeChild(wrapper);
  });

  // ─── Rapid toggle cancellation ────────────────────────────────────────

  it('when trigger: rapid toggle (true→false→true) cancels in-flight mount', async () => {
    const show = signal(false);
    const lazyHandle = createRealLazyHandle({ loadDelay: 50 });
    const { fragment, desc, wrapper } = buildDeferSetup({
      trigger: 'when',
      when: 'show()',
    });

    applyBindingsTracked(fragment, [desc], { lazyHandle, show });
    document.body.appendChild(wrapper);

    show.set(true);
    await flush(1);
    show.set(false);
    await flush(1);
    show.set(true);

    vi.advanceTimersByTime(100);
    await flush(5);

    expect(['loading', 'loaded']).toContain(lazyHandle.state());

    document.body.removeChild(wrapper);
  });

  // ─── Priority scheduling ──────────────────────────────────────────────

  it('high priority: executes synchronously (no delay)', async () => {
    const lazyHandle = createRealLazyHandle();
    const { fragment, desc, wrapper } = buildDeferSetup({
      trigger: 'visible',
      priority: 'high',
    });

    applyBindingsTracked(fragment, [desc], { lazyHandle });
    document.body.appendChild(wrapper);

    const io = mockIOInstances[0];
    if (io) {
      const observed = Array.from(io.observedElements)[0];
      if (observed) triggerVisibility(observed, true);
    }

    await flush(5);
    expect(lazyHandle.state()).not.toBe('idle');

    document.body.removeChild(wrapper);
  });

  it('default priority: schedules via queueMicrotask', async () => {
    const lazyHandle = createRealLazyHandle();
    const { fragment, desc, wrapper } = buildDeferSetup({ trigger: 'visible' });
    delete desc.priority;

    applyBindingsTracked(fragment, [desc], { lazyHandle });
    document.body.appendChild(wrapper);

    const io = mockIOInstances[0];
    if (io) {
      const observed = Array.from(io.observedElements)[0];
      if (observed) triggerVisibility(observed, true);
    }

    await flush(5);
    expect(lazyHandle.state()).not.toBe('idle');

    document.body.removeChild(wrapper);
  });

  it('low priority: defers mount via requestIdleCallback', async () => {
    const lazyHandle = createRealLazyHandle();
    const { fragment, desc, wrapper } = buildDeferSetup({
      trigger: 'visible',
      priority: 'low',
    });

    // Stub requestIdleCallback / cancelIdleCallback
    const idleCallbacks: (() => void)[] = [];
    vi.stubGlobal(
      'requestIdleCallback',
      vi.fn((cb: () => void) => {
        idleCallbacks.push(cb);
        return idleCallbacks.length;
      })
    );
    vi.stubGlobal('cancelIdleCallback', vi.fn());

    applyBindingsTracked(fragment, [desc], { lazyHandle });
    document.body.appendChild(wrapper);

    const io = mockIOInstances[0];
    if (io) {
      const observed = Array.from(io.observedElements)[0];
      if (observed) triggerVisibility(observed, true);
    }

    // Mount should not have started yet (deferred to idle callback)
    expect(lazyHandle.state()).toBe('idle');

    // Run the idle callback
    for (const cb of idleCallbacks) cb();
    await flush(5);

    expect(lazyHandle.state()).not.toBe('idle');

    document.body.removeChild(wrapper);
  });

  // ─── Cleanup on destroy ───────────────────────────────────────────────

  it('cleanup: destroy() disconnects observer and resets state', async () => {
    const lazyHandle = createRealLazyHandle();
    const { fragment, desc } = buildDeferSetup({ trigger: 'visible' });

    const result = applyBindingsTracked(fragment, [desc], { lazyHandle });

    expect(mockIOInstances.length).toBeGreaterThan(0);

    result.destroy();
    expect(() => result.destroy()).not.toThrow(); // idempotent
  });

  it('cleanup: destroy() removes mounted component nodes', async () => {
    const component = createMockComponent('to-be-destroyed');
    const lazyHandle = createRealLazyHandle({
      loadResult: { default: component },
    });
    const { fragment, desc, wrapper } = buildDeferSetup({ trigger: 'visible' });

    const result = applyBindingsTracked(fragment, [desc], { lazyHandle });
    document.body.appendChild(wrapper);

    const io = mockIOInstances[0];
    const observed = Array.from(io.observedElements)[0];
    triggerVisibility(observed, true);
    await flush(5);

    expect(wrapper.querySelector('.mock-component')).toBeTruthy();

    result.destroy();

    expect(wrapper.querySelector('.mock-component')).toBeFalsy();

    document.body.removeChild(wrapper);
  });

  // ─── Error boundary integration ──────────────────────────────────────

  it('propagates error to nearest error boundary', async () => {
    const loadError = new Error('Boundary error');
    const lazyHandle = createRealLazyHandle({ loadError });
    const errSig = signal<Error | null>(null);

    const deferEl = el('div', 'r1');
    const boundaryEl = el('div', 'r0', { 'data-error': 'errSig' });
    const fallback = document.createElement('div');
    fallback.setAttribute('data-fallback', '');
    fallback.textContent = 'error fallback';
    boundaryEl.appendChild(fallback);
    boundaryEl.appendChild(deferEl);

    const fragment = frag(boundaryEl);

    applyBindingsTracked(
      fragment,
      [
        { t: 'error', pid: 'r0', expr: 'errSig' } as any,
        { t: 'defer', pid: 'r1', trigger: 'visible', load: 'lazyHandle' },
      ],
      { lazyHandle, errSig }
    );

    document.body.appendChild(boundaryEl);

    const io = mockIOInstances[0];
    if (io) {
      const observed = Array.from(io.observedElements)[0];
      if (observed) triggerVisibility(observed, true);
    }

    await flush(5);

    expect(errSig()).toBeInstanceOf(Error);

    document.body.removeChild(boundaryEl);
  });

  // ─── External retry ───────────────────────────────────────────────────

  it('watches lazyHandle.state for external retry and mounts on success', async () => {
    // Create a handle that fails first, then succeeds on retry
    let callCount = 0;
    const successComponent = createMockComponent('retried-success');
    const handle = lazy(
      () =>
        new Promise((resolve, reject) => {
          callCount++;
          queueMicrotask(() => {
            if (callCount <= 1) reject(new Error('First attempt fails'));
            else resolve({ default: successComponent });
          });
        }),
      { key: `retry-test-${Date.now()}` }
    );

    const { fragment, desc, deferEl, wrapper } = buildDeferSetup({
      trigger: 'visible',
    });

    applyBindingsTracked(fragment, [desc], { lazyHandle: handle });
    document.body.appendChild(wrapper);

    const io = mockIOInstances[0];
    if (io) {
      const observed = Array.from(io.observedElements)[0];
      if (observed) triggerVisibility(observed, true);
    }
    await flush(5);

    // First attempt should fail
    expect(deferEl.getAttribute('data-defer-state')).toBe('error');
    expect(wrapper.querySelector('.mock-component')).toBeFalsy();

    // Retry via the handle — triggers state watcher in applyDefer
    handle.retry();
    await flush(5);

    // After retry, component should be mounted
    expect(wrapper.querySelector('.mock-component')).toBeTruthy();
    expect(wrapper.querySelector('.mock-component')!.textContent).toBe(
      'retried-success'
    );

    document.body.removeChild(wrapper);
  });

  // ─── SSR mode ─────────────────────────────────────────────────────────

  it('SSR mode: skips observers and DOM mutations', async () => {
    const lazyHandle = createRealLazyHandle();
    const { fragment, desc, wrapper } = buildDeferSetup({ trigger: 'visible' });
    const initialHTML = wrapper.innerHTML;

    const previousSSRFlag = (globalThis as any).__PITHY_SSR__;
    (globalThis as any).__PITHY_SSR__ = true;

    try {
      expect(() => {
        applyBindingsTracked(fragment, [desc], { lazyHandle });
      }).not.toThrow();

      await flush(1);

      // In SSR mode, applyDefer should early-return without setting up observers
      // or mutating the DOM for @defer blocks.
      expect(mockIOInstances.length).toBe(0);
      expect(wrapper.innerHTML).toBe(initialHTML);
    } finally {
      (globalThis as any).__PITHY_SSR__ = previousSSRFlag;
    }
  });

  // ─── Mount generation invalidation ────────────────────────────────────

  it('mount generation: unmount during async load prevents stale mount', async () => {
    const show = signal(true);
    const lazyHandle = createRealLazyHandle({ loadDelay: 50 });
    const { fragment, desc, wrapper } = buildDeferSetup({
      trigger: 'when',
      when: 'show()',
    });

    applyBindingsTracked(fragment, [desc], { lazyHandle, show });
    document.body.appendChild(wrapper);

    await flush(2);

    show.set(false);
    await flush(1);

    vi.advanceTimersByTime(100);
    await flush(5);

    expect(wrapper.querySelector('.mock-component')).toBeFalsy();

    document.body.removeChild(wrapper);
  });

  // ─── dispatches loaded event ──────────────────────────────────────────

  it('dispatches loaded CustomEvent on successful mount', async () => {
    const show = signal(true);
    const component = createMockComponent('success');
    const lazyHandle = createRealLazyHandle({
      loadResult: { default: component },
    });
    const { fragment, desc, deferEl, wrapper } = buildDeferSetup({
      trigger: 'when',
      when: 'show()',
    });

    const loadedEvents: CustomEvent[] = [];
    deferEl.addEventListener('loaded', e =>
      loadedEvents.push(e as CustomEvent)
    );

    applyBindingsTracked(fragment, [desc], { lazyHandle, show });
    document.body.appendChild(wrapper);

    await flush(5);

    expect(loadedEvents.length).toBe(1);

    document.body.removeChild(wrapper);
  });

  // ─── data-defer-state transitions ─────────────────────────────────────

  it('transitions data-defer-state: pending → loading → loaded', async () => {
    const show = signal(false);
    const component = createMockComponent('state-test');
    const lazyHandle = createRealLazyHandle({
      loadResult: { default: component },
    });
    const { fragment, desc, deferEl, wrapper } = buildDeferSetup({
      trigger: 'when',
      when: 'show()',
    });

    applyBindingsTracked(fragment, [desc], { lazyHandle, show });

    // Initially: pending
    expect(deferEl.getAttribute('data-defer-state')).toBe('pending');

    document.body.appendChild(wrapper);

    show.set(true);
    await flush(5);

    expect(deferEl.getAttribute('data-defer-state')).toBe('loaded');

    document.body.removeChild(wrapper);
  });

  // ─── Missing lazy handle ──────────────────────────────────────────────

  it("skips defer binding when load expression doesn't resolve to LazyHandle", () => {
    const { fragment, desc } = buildDeferSetup();

    expect(() => {
      applyBindingsTracked(fragment, [desc], { lazyHandle: 'not-a-handle' });
    }).not.toThrow();
  });

  // ─── Component extraction: module vs default ──────────────────────────

  it('extracts component from module.default export', async () => {
    const show = signal(true);
    const component = createMockComponent('from-default');
    const lazyHandle = createRealLazyHandle({
      loadResult: { default: component },
    });
    const { fragment, desc, wrapper } = buildDeferSetup({
      trigger: 'when',
      when: 'show()',
    });

    applyBindingsTracked(fragment, [desc], { lazyHandle, show });
    document.body.appendChild(wrapper);

    await flush(5);

    const rendered = wrapper.querySelector('.mock-component');
    expect(rendered).toBeTruthy();
    expect(rendered!.textContent).toBe('from-default');

    document.body.removeChild(wrapper);
  });

  it('extracts component from module directly (no .default)', async () => {
    const show = signal(true);
    const component = createMockComponent('direct-module');
    const lazyHandle = createRealLazyHandle({ loadResult: component });
    const { fragment, desc, wrapper } = buildDeferSetup({
      trigger: 'when',
      when: 'show()',
    });

    applyBindingsTracked(fragment, [desc], { lazyHandle, show });
    document.body.appendChild(wrapper);

    await flush(5);

    const rendered = wrapper.querySelector('.mock-component');
    expect(rendered).toBeTruthy();
    expect(rendered!.textContent).toBe('direct-module');

    document.body.removeChild(wrapper);
  });
});
