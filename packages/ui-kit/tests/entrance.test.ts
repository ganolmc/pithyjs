import {
  describe,
  it,
  expect,
  vi,
  beforeEach,
  afterEach,
  afterAll,
} from 'vitest';
import { observeEntrance, ENTRANCE_CLASSES } from '../src/sections/entrance';
import type { EntrancePreset } from '../src/shared/entrance-config';

/* ------------------------------------------------------------------ */
/*  IntersectionObserver mock                                          */
/* ------------------------------------------------------------------ */

let observerCallback: IntersectionObserverCallback;
const mockObserve = vi.fn();
const mockUnobserve = vi.fn();
const mockDisconnect = vi.fn();

vi.stubGlobal(
  'IntersectionObserver',
  vi.fn((cb: IntersectionObserverCallback, opts?: IntersectionObserverInit) => {
    observerCallback = cb;
    return {
      observe: mockObserve,
      unobserve: mockUnobserve,
      disconnect: mockDisconnect,
      thresholds: [opts?.threshold ?? 0],
    };
  })
);

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

/** Flush pending microtasks so deferred observe() calls run */
async function flushMicrotasks() {
  await Promise.resolve();
}

/**
 * Toggle the static-render signal `@pithyjs/ssr` sets in `setupEnvironment()`.
 * Saved at module load and restored in `afterEach` — leaking it corrupts every
 * other ui-kit test file in the same worker.
 */
function setSSR(value: boolean | undefined): void {
  const g = globalThis as Record<string, unknown>;
  if (value === undefined) delete g.__PITHY_SSR__;
  else g.__PITHY_SSR__ = value;
}

const previousSSRFlag = (globalThis as Record<string, unknown>)
  .__PITHY_SSR__ as boolean | undefined;

const ALL_PRESETS: readonly EntrancePreset[] = [
  'none',
  'subtle',
  'standard',
  'expressive',
];

/** Set the global preset the way `setEntranceConfig()` does. */
function setPreset(preset: EntrancePreset): void {
  document.documentElement.setAttribute('data-entrance', preset);
}

/* ------------------------------------------------------------------ */
/*  Tests                                                              */
/* ------------------------------------------------------------------ */

describe('observeEntrance()', () => {
  let el: HTMLElement;

  beforeEach(() => {
    el = document.createElement('div');
    document.body.appendChild(el);
    mockObserve.mockClear();
    mockUnobserve.mockClear();
    mockDisconnect.mockClear();
    (IntersectionObserver as unknown as ReturnType<typeof vi.fn>).mockClear();
  });

  afterEach(() => {
    document.body.innerHTML = '';
    document.documentElement.removeAttribute('data-entrance');
    setSSR(previousSSRFlag);
    vi.clearAllMocks();
  });

  afterAll(() => vi.unstubAllGlobals());

  // ================================================================
  // Below-the-fold path (normal observer path)
  // ================================================================
  describe('Observer path', () => {
    it('adds ui-section-enter class to element', () => {
      observeEntrance(el);
      expect(el.classList.contains('ui-section-enter')).toBe(true);
    });

    it('adds ui-section-stagger class when stagger option is true', () => {
      observeEntrance(el, { stagger: true });
      expect(el.classList.contains('ui-section-stagger')).toBe(true);
    });

    it('does not add stagger class when option not provided', () => {
      observeEntrance(el);
      expect(el.classList.contains('ui-section-stagger')).toBe(false);
    });

    it('creates IntersectionObserver and defers observe to microtask', async () => {
      observeEntrance(el);
      expect(IntersectionObserver).toHaveBeenCalledTimes(1);
      expect(mockObserve).not.toHaveBeenCalled();
      await flushMicrotasks();
      expect(mockObserve).toHaveBeenCalledWith(el);
    });

    it('passes custom threshold to IntersectionObserver', () => {
      observeEntrance(el, { threshold: 0.5 });
      expect(IntersectionObserver).toHaveBeenCalledWith(expect.any(Function), {
        threshold: 0.5,
      });
    });

    it('uses default threshold of 0.15', () => {
      observeEntrance(el);
      expect(IntersectionObserver).toHaveBeenCalledWith(expect.any(Function), {
        threshold: 0.15,
      });
    });

    it('returns cleanup function that disconnects observer', () => {
      const cleanup = observeEntrance(el);
      expect(typeof cleanup).toBe('function');
      cleanup();
      expect(mockDisconnect).toHaveBeenCalledTimes(1);
    });

    it('cleanup before microtask prevents observe', async () => {
      const cleanup = observeEntrance(el);
      cleanup();
      await flushMicrotasks();
      expect(mockObserve).not.toHaveBeenCalled();
    });

    it('when entry.isIntersecting is true, adds ui-section-visible class', async () => {
      observeEntrance(el);
      await flushMicrotasks();

      observerCallback(
        [
          {
            isIntersecting: true,
            target: el,
          } as unknown as IntersectionObserverEntry,
        ],
        {} as IntersectionObserver
      );

      expect(el.classList.contains('ui-section-visible')).toBe(true);
    });

    it('disconnects observer after becoming visible', async () => {
      observeEntrance(el);
      await flushMicrotasks();

      observerCallback(
        [
          {
            isIntersecting: true,
            target: el,
          } as unknown as IntersectionObserverEntry,
        ],
        {} as IntersectionObserver
      );

      expect(mockDisconnect).toHaveBeenCalled();
    });

    it('does not add visible class when not intersecting', async () => {
      observeEntrance(el);
      await flushMicrotasks();

      observerCallback(
        [
          {
            isIntersecting: false,
            target: el,
          } as unknown as IntersectionObserverEntry,
        ],
        {} as IntersectionObserver
      );

      expect(el.classList.contains('ui-section-visible')).toBe(false);
    });
  });

  // ================================================================
  // SSR guard
  // ================================================================
  describe('SSR guard', () => {
    it('returns no-op when IntersectionObserver is not defined', () => {
      const origIO = globalThis.IntersectionObserver;
      // @ts-expect-error — testing undefined
      delete globalThis.IntersectionObserver;
      try {
        const cleanup = observeEntrance(el);
        expect(typeof cleanup).toBe('function');
        cleanup();
      } finally {
        globalThis.IntersectionObserver = origIO;
      }
    });
  });

  // ================================================================
  // BUG-010 — static-render guard.
  //
  // `@pithyjs/ssr`'s setupEnvironment() copies a happy-dom window onto
  // globalThis, `IntersectionObserver` and `requestAnimationFrame` included,
  // so the two `typeof` checks above cannot see a static render. The observer
  // is then constructed, `.ui-section-enter` (opacity: 0) is baked into the
  // emitted markup, and `.ui-section-visible` never arrives on a zero-script
  // page — a permanently invisible band. Gate on the explicit
  // `globalThis.__PITHY_SSR__` signal instead.
  // ================================================================
  describe('static-render guard (__PITHY_SSR__)', () => {
    for (const preset of ALL_PRESETS) {
      // NOTE: preset "none" already short-circuits before any class is added
      // or any observer is constructed, so its four assertions below pass with
      // or without the guard. They are regression guards, not mutation-
      // sensitive evidence. The same caveat is stated verbatim over the
      // per-section preset loop in sections-ssr-entrance.test.ts; "subtle",
      // "standard" and "expressive" are the presets that actually fail
      // without the guard.
      describe(`preset "${preset}"`, () => {
        beforeEach(() => setPreset(preset));

        it('adds no entrance class to the element', () => {
          setSSR(true);
          observeEntrance(el);
          for (const cls of ENTRANCE_CLASSES) {
            expect(el.classList.contains(cls)).toBe(false);
          }
        });

        it('adds no entrance class when stagger is requested', () => {
          setSSR(true);
          observeEntrance(el, { stagger: true });
          for (const cls of ENTRANCE_CLASSES) {
            expect(el.classList.contains(cls)).toBe(false);
          }
        });

        it('constructs no IntersectionObserver and never observes', async () => {
          setSSR(true);
          observeEntrance(el);
          expect(IntersectionObserver).not.toHaveBeenCalled();
          await flushMicrotasks();
          expect(mockObserve).not.toHaveBeenCalled();
        });

        it('returns a callable no-op cleanup', () => {
          setSSR(true);
          const cleanup = observeEntrance(el);
          expect(typeof cleanup).toBe('function');
          expect(() => cleanup()).not.toThrow();
          expect(mockDisconnect).not.toHaveBeenCalled();
        });
      });
    }

    it('reads the flag at CALL time — never hoisted to module scope', () => {
      // setupEnvironment()/teardown flips this per render while the module
      // stays cached in one process. A module-level `const isSSR = ...` would
      // freeze the first answer and silently reintroduce BUG-010.
      setPreset('standard');

      setSSR(true);
      const serverEl = document.createElement('div');
      observeEntrance(serverEl);
      expect(serverEl.classList.contains('ui-section-enter')).toBe(false);

      setSSR(undefined);
      const browserEl = document.createElement('div');
      observeEntrance(browserEl);
      expect(browserEl.classList.contains('ui-section-enter')).toBe(true);
    });

    it('does not narrow the browser path — animation survives when the flag is absent', () => {
      setPreset('standard');
      setSSR(undefined);
      observeEntrance(el, { stagger: true });
      expect(el.classList.contains('ui-section-enter')).toBe(true);
      expect(el.classList.contains('ui-section-stagger')).toBe(true);
      expect(IntersectionObserver).toHaveBeenCalledTimes(1);
    });

    it('does not narrow the browser path when the flag is explicitly false', () => {
      setPreset('expressive');
      setSSR(false);
      observeEntrance(el);
      expect(el.classList.contains('ui-section-enter-expressive')).toBe(true);
      expect(IntersectionObserver).toHaveBeenCalledTimes(1);
    });
  });
});
