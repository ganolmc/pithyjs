import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { signal } from '@pithyjs/signals';
import { html, lazy as createLazy, clearModuleCache } from '@pithyjs/core';
import { Lazy } from '../src/structural/Lazy';

/* ------------------------------------------------------------------ */
/*  Mock IntersectionObserver                                          */
/* ------------------------------------------------------------------ */

type MockIOCallback = (entries: IntersectionObserverEntry[]) => void;

interface MockObserverInstance {
  observe: ReturnType<typeof vi.fn>;
  unobserve: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
  callback: MockIOCallback;
  observedElements: Set<Element>;
}

let mockObservers: MockObserverInstance[] = [];

function installMockIntersectionObserver() {
  mockObservers = [];

  const Mock = vi.fn((callback: MockIOCallback) => {
    const observed = new Set<Element>();
    const instance: MockObserverInstance = {
      observe: vi.fn((el: Element) => observed.add(el)),
      unobserve: vi.fn((el: Element) => observed.delete(el)),
      disconnect: vi.fn(() => observed.clear()),
      callback,
      observedElements: observed,
    };
    mockObservers.push(instance);
    return instance;
  }) as unknown as typeof IntersectionObserver;

  vi.stubGlobal('IntersectionObserver', Mock);
}

function triggerVisibility(target: Element, visible = true) {
  for (const obs of mockObservers) {
    if (obs.observedElements.has(target)) {
      obs.callback([
        {
          target,
          isIntersecting: visible,
          intersectionRatio: visible ? 1 : 0,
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

/** Find the first element being observed by any mock observer. */
function getObservedElement(): Element | undefined {
  for (const obs of mockObservers) {
    const first = obs.observedElements.values().next().value;
    if (first) return first;
  }
  return undefined;
}

/** The visible trigger observes the placeholder paired with this defer element. */
function expectObservedPlaceholder(deferEl: Element | null) {
  const observed = getObservedElement();
  expect(observed).toBeDefined();
  expect(observed?.getAttribute('data-defer-placeholder')).toBe(
    deferEl?.getAttribute('data-defer-id')
  );
  expect(deferEl?.getAttribute('data-defer-id')).toBeTruthy();
}

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

function createMockComponent(text: string) {
  return () => ({
    el: (() => {
      const div = document.createElement('div');
      div.className = 'mock-component';
      div.textContent = text;
      return div;
    })(),
    destroy: vi.fn(),
  });
}

const tick = (ms = 15) => new Promise(r => setTimeout(r, ms));

/** Collect destroy callbacks so afterEach can dispose effects/observers. */
let destroyers: (() => void)[] = [];

function mount(fragment: HTMLElement | DocumentFragment) {
  const container = document.createElement('div');
  container.appendChild(fragment);
  document.body.appendChild(container);
  return container;
}

/* ------------------------------------------------------------------ */
/*  Tests                                                              */
/* ------------------------------------------------------------------ */

describe('<Lazy> Structural Component', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    clearModuleCache();
    installMockIntersectionObserver();
  });

  afterEach(() => {
    // Dispose effects/observers before clearing DOM so cleanup can
    // interact with the still-present elements (unobserve, removeChild, etc.)
    for (const destroy of destroyers) destroy();
    destroyers = [];

    document.body.innerHTML = '';
    vi.unstubAllGlobals();
    mockObservers = [];
  });

  // ================================================================
  // Basic rendering — component produces correct DOM shell
  // ================================================================
  describe('Basic rendering', () => {
    it('renders placeholder slot content', () => {
      const handle = createLazy(
        () => Promise.resolve({ default: createMockComponent('Chart') }),
        { key: 'basic-render' }
      );

      const { el, destroy } = html`
        <Lazy load="handle" trigger="'visible'">
          <span slot="placeholder" class="ph">Loading…</span>
        </Lazy>
      `;
      destroyers.push(destroy);

      const container = mount(el);

      expect(container.querySelector('.ph')).not.toBeNull();
      expect(container.querySelector('.ph')?.textContent).toBe('Loading…');
    });

    it('renders error slot (hidden initially)', () => {
      const handle = createLazy(
        () => Promise.resolve({ default: createMockComponent('Chart') }),
        { key: 'error-slot-render' }
      );

      const { el, destroy } = html`
        <Lazy load="handle" trigger="'visible'">
          <span slot="placeholder" class="ph">Loading…</span>
          <span slot="error" class="err">Failed</span>
        </Lazy>
      `;
      destroyers.push(destroy);

      const container = mount(el);

      const errEl = container.querySelector('.err') as HTMLElement;
      expect(errEl).not.toBeNull();
      expect(errEl?.style.display).toBe('none');
    });

    it('observes a pending defer element for the visible trigger', () => {
      const handle = createLazy(
        () => Promise.resolve({ default: createMockComponent('X') }),
        { key: 'defer-el' }
      );

      const { el, destroy } = html`
        <Lazy load="handle" trigger="'visible'">
          <span slot="placeholder">…</span>
        </Lazy>
      `;
      destroyers.push(destroy);

      const container = mount(el);

      const deferEl = container.querySelector('[data-defer-state]');
      expect(deferEl).not.toBeNull();
      expect(deferEl?.getAttribute('data-defer-id')).toBeTruthy();
      expect(deferEl?.getAttribute('data-defer-state')).toBe('pending');
      expectObservedPlaceholder(deferEl);
    });

    it("defaults trigger to 'visible' when omitted", () => {
      const handle = createLazy(
        () => Promise.resolve({ default: createMockComponent('Default') }),
        { key: 'default-trigger' }
      );

      const { el, destroy } = html`
        <Lazy load="handle">
          <span slot="placeholder">Wait…</span>
        </Lazy>
      `;
      destroyers.push(destroy);

      const container = mount(el);

      const deferEl = container.querySelector('[data-defer-state]');
      expect(deferEl?.getAttribute('data-defer-state')).toBe('pending');
      expectObservedPlaceholder(deferEl);
    });
  });

  // ================================================================
  // Visibility trigger — loads on viewport entry
  // ================================================================
  describe('trigger="visible"', () => {
    it('does not eagerly load the component', async () => {
      const loader = vi
        .fn()
        .mockResolvedValue({ default: createMockComponent('Test') });
      const handle = createLazy(loader, { key: 'no-premature' });

      const { el, destroy } = html`
        <Lazy load="handle" trigger="'visible'">
          <span slot="placeholder">Wait</span>
        </Lazy>
      `;
      destroyers.push(destroy);

      mount(el);
      await tick();

      expect(loader).not.toHaveBeenCalled();
    });

    // @codex:example pithy.ui-kit.lazy
    it('loads component when element enters viewport', async () => {
      const handle = createLazy(
        () =>
          Promise.resolve({ default: createMockComponent('Visible Content') }),
        { key: 'visible-load' }
      );

      const { el, destroy } = html`
        <Lazy load="handle" trigger="'visible'">
          <span slot="placeholder" class="ph">Loading…</span>
        </Lazy>
      `;
      destroyers.push(destroy);

      const container = mount(el);

      // Not loaded yet
      expect(container.querySelector('.mock-component')).toBeNull();

      // The mock IntersectionObserver must be observing the placeholder/sentinel.
      // If this fails, the observer setup is broken — don't fall back to handle.load().
      const observed = getObservedElement();
      expect(observed).toBeDefined();

      triggerVisibility(observed!, true);
      await tick();
      expect(container.querySelector('.mock-component')).not.toBeNull();
      expect(container.querySelector('.mock-component')?.textContent).toBe(
        'Visible Content'
      );
    });

    it('sets up IntersectionObserver after mount', () => {
      const handle = createLazy(
        () => Promise.resolve({ default: createMockComponent('X') }),
        { key: 'observer-setup' }
      );

      const { el, destroy } = html`
        <Lazy load="handle" trigger="'visible'">
          <span slot="placeholder" class="ph">…</span>
        </Lazy>
      `;
      destroyers.push(destroy);

      mount(el);

      const deferEl = document.querySelector("[data-defer-state='pending']");
      expect(deferEl).not.toBeNull();
      expectObservedPlaceholder(deferEl);
    });
  });

  // ================================================================
  // Conditional trigger — loads/unloads on signal
  // ================================================================
  describe('trigger="when"', () => {
    // @codex:example pithy.ui-kit.lazy
    it('loads component when condition becomes true', async () => {
      const show = signal(false);
      const handle = createLazy(
        () => Promise.resolve({ default: createMockComponent('Conditional') }),
        { key: 'when-load' }
      );

      const { el, destroy } = html`
        <Lazy load="handle" trigger="'when'" when="show">
          <span slot="placeholder" class="ph">…</span>
        </Lazy>
      `;
      destroyers.push(destroy);

      const container = mount(el);
      expect(container.querySelector('.mock-component')).toBeNull();

      show.set(true);
      await tick();

      expect(container.querySelector('.mock-component')).not.toBeNull();
      expect(container.querySelector('.mock-component')?.textContent).toBe(
        'Conditional'
      );
    });

    it('unmounts component when condition becomes false', async () => {
      const show = signal(false);
      const destroyFn = vi.fn();
      const MockComponent = () => ({
        el: (() => {
          const div = document.createElement('div');
          div.className = 'toggle-cmp';
          return div;
        })(),
        destroy: destroyFn,
      });

      const handle = createLazy(
        () => Promise.resolve({ default: MockComponent }),
        { key: 'when-unmount' }
      );

      const { el, destroy } = html`
        <Lazy load="handle" trigger="'when'" when="show">
          <span slot="placeholder" class="ph">…</span>
        </Lazy>
      `;
      destroyers.push(destroy);

      const container = mount(el);

      // Mount
      show.set(true);
      await tick();
      expect(container.querySelector('.toggle-cmp')).not.toBeNull();

      // Unmount
      show.set(false);
      expect(destroyFn).toHaveBeenCalled();
      expect(container.querySelector('.toggle-cmp')).toBeNull();
    });

    it('remounts component when condition toggles back to true', async () => {
      const show = signal(false);
      let mountCount = 0;
      const MockComponent = () => {
        mountCount++;
        const div = document.createElement('div');
        div.className = 'remount-cmp';
        return { el: div, destroy: vi.fn() };
      };

      const handle = createLazy(
        () => Promise.resolve({ default: MockComponent }),
        { key: 'when-remount' }
      );

      const { el, destroy } = html`
        <Lazy load="handle" trigger="'when'" when="show">
          <span slot="placeholder">…</span>
        </Lazy>
      `;
      destroyers.push(destroy);

      const container = mount(el);

      // Mount
      show.set(true);
      await tick();
      expect(mountCount).toBe(1);

      // Unmount
      show.set(false);
      expect(container.querySelector('.remount-cmp')).toBeNull();

      // Remount — module cached, component factory called again
      show.set(true);
      await tick();
      expect(mountCount).toBe(2);
    });

    it('does not load when condition is false', async () => {
      const show = signal(false);
      const loader = vi
        .fn()
        .mockResolvedValue({ default: createMockComponent('X') });
      const handle = createLazy(loader, { key: 'when-no-load' });

      const { el, destroy } = html`
        <Lazy load="handle" trigger="'when'" when="show">
          <span slot="placeholder">…</span>
        </Lazy>
      `;
      destroyers.push(destroy);

      mount(el);
      await tick();

      expect(loader).not.toHaveBeenCalled();
    });

    it('hides placeholder initially when condition is false', () => {
      const show = signal(false);
      const handle = createLazy(
        () => Promise.resolve({ default: createMockComponent('X') }),
        { key: 'when-ph-hidden' }
      );

      const { el, destroy } = html`
        <Lazy load="handle" trigger="'when'" when="show">
          <span slot="placeholder" class="ph">Loading…</span>
        </Lazy>
      `;
      destroyers.push(destroy);

      const container = mount(el);
      const ph = container.querySelector('.ph') as HTMLElement;
      expect(ph?.style.display).toBe('none');
    });

    it('stays pending and unobserved while when is false', () => {
      const show = signal(false);
      const handle = createLazy(
        () => Promise.resolve({ default: createMockComponent('X') }),
        { key: 'when-attr' }
      );

      const { el, destroy } = html`
        <Lazy load="handle" trigger="'when'" when="show">
          <span slot="placeholder">…</span>
        </Lazy>
      `;
      destroyers.push(destroy);

      const container = mount(el);
      const deferEl = container.querySelector('[data-defer-state]');
      expect(deferEl?.getAttribute('data-defer-state')).toBe('pending');
      expect(getObservedElement()).toBeUndefined();
    });
  });

  // ================================================================
  // Error handling
  // ================================================================
  describe('Error handling', () => {
    it('shows error slot when load fails', async () => {
      const show = signal(false);
      const handle = createLazy(
        () => Promise.reject(new Error('Network error')),
        { key: 'err-show' }
      );

      const { el, destroy } = html`
        <Lazy load="handle" trigger="'when'" when="show">
          <span slot="placeholder" class="ph">Loading…</span>
          <span slot="error" class="err">Something went wrong</span>
        </Lazy>
      `;
      destroyers.push(destroy);

      const container = mount(el);

      show.set(true);
      await tick(50);

      const errEl = container.querySelector('.err') as HTMLElement;
      expect(errEl).not.toBeNull();
      expect(errEl?.style.display).not.toBe('none');
    });

    it('dispatches error event on load failure', async () => {
      const show = signal(false);
      const handle = createLazy(
        () => Promise.reject(new Error('Dispatch test')),
        { key: 'err-event' }
      );

      const { el, destroy } = html`
        <Lazy load="handle" trigger="'when'" when="show">
          <span slot="placeholder">…</span>
        </Lazy>
      `;
      destroyers.push(destroy);

      const container = mount(el);
      const handler = vi.fn();
      container.addEventListener('error', handler);

      show.set(true);
      await tick(50);

      expect(handler).toHaveBeenCalled();
      expect(handler.mock.calls[0][0].detail.error).toBeInstanceOf(Error);
    });
  });

  // ================================================================
  // Cleanup
  // ================================================================
  describe('Cleanup', () => {
    it('stops reacting to signal changes after destroy()', async () => {
      const show = signal(false);
      const handle = createLazy(
        () => Promise.resolve({ default: createMockComponent('Ghost') }),
        { key: 'cleanup-signal' }
      );

      const { el, destroy } = html`
        <Lazy load="handle" trigger="'when'" when="show">
          <span slot="placeholder">…</span>
        </Lazy>
      `;

      const container = mount(el);
      destroy();

      // Should not load after destroy
      show.set(true);
      await tick();

      expect(container.querySelector('.mock-component')).toBeNull();
    });

    it('cleans up loaded component on destroy()', async () => {
      const show = signal(false);
      const destroyFn = vi.fn();
      const MockCmp = () => ({
        el: (() => {
          const d = document.createElement('div');
          d.className = 'cleanup-cmp';
          return d;
        })(),
        destroy: destroyFn,
      });

      const handle = createLazy(() => Promise.resolve({ default: MockCmp }), {
        key: 'cleanup-cmp',
      });

      const { el, destroy } = html`
        <Lazy load="handle" trigger="'when'" when="show">
          <span slot="placeholder">…</span>
        </Lazy>
      `;

      const container = mount(el);

      show.set(true);
      await tick();
      expect(container.querySelector('.cleanup-cmp')).not.toBeNull();

      destroy();
      expect(destroyFn).toHaveBeenCalled();
    });
  });

  // ================================================================
  // Edge cases
  // ================================================================
  describe('Edge cases', () => {
    it('handles component returning DocumentFragment', async () => {
      const show = signal(false);
      const FragComponent = () => {
        const frag = document.createDocumentFragment();
        const a = document.createElement('div');
        a.className = 'frag-a';
        const b = document.createElement('div');
        b.className = 'frag-b';
        frag.appendChild(a);
        frag.appendChild(b);
        return { el: frag, destroy: vi.fn() };
      };

      const handle = createLazy(
        () => Promise.resolve({ default: FragComponent }),
        { key: 'frag-cmp' }
      );

      const { el, destroy } = html`
        <Lazy load="handle" trigger="'when'" when="show">
          <span slot="placeholder">…</span>
        </Lazy>
      `;
      destroyers.push(destroy);

      const container = mount(el);

      show.set(true);
      await tick();

      expect(container.querySelector('.frag-a')).not.toBeNull();
      expect(container.querySelector('.frag-b')).not.toBeNull();
    });

    it('renders without any slots', () => {
      const handle = createLazy(
        () => Promise.resolve({ default: createMockComponent('No Slots') }),
        { key: 'no-slots' }
      );

      const { el, destroy } = html`
        <Lazy load="handle" trigger="'visible'"></Lazy>
      `;
      destroyers.push(destroy);

      const container = mount(el);

      // Should have a defer element even without slots
      const deferEl = container.querySelector('[data-defer-state]');
      expect(deferEl).not.toBeNull();
    });

    it('works with signal-based when condition', async () => {
      const show = signal(false);
      const handle = createLazy(
        () => Promise.resolve({ default: createMockComponent('Signal When') }),
        { key: 'signal-when' }
      );

      const { el, destroy } = html`
        <Lazy load="handle" trigger="'when'" when="show">
          <span slot="placeholder">…</span>
        </Lazy>
      `;
      destroyers.push(destroy);

      const container = mount(el);

      show.set(true);
      await tick();
      expect(container.querySelector('.mock-component')).not.toBeNull();

      show.set(false);
      expect(container.querySelector('.mock-component')).toBeNull();

      show.set(true);
      await tick();
      expect(container.querySelector('.mock-component')).not.toBeNull();
    });
  });
});
