import { describe, it, expect, afterEach, vi } from 'vitest';
import {
  publishHeaderOffset,
  HEADER_OFFSET_PROPERTY,
} from '../src/shared/headerOffset';

/**
 * A sticky header hides whatever scrolls to the top of the viewport. These
 * tests pin the contract the rest of the kit relies on: the height is published
 * as a custom property, the document's scroll padding is inset by it, and both
 * are put back exactly as they were on teardown.
 */

const root = document.documentElement;
const cleanups: Array<() => void> = [];

/** jsdom reports every box as 0×0, so height has to be faked per element. */
function headerOf(height: number): HTMLElement {
  const el = document.createElement('nav');
  el.getBoundingClientRect = (() => ({ height })) as unknown as () => DOMRect;
  document.body.appendChild(el);
  return el;
}

afterEach(() => {
  cleanups.forEach(c => c());
  cleanups.length = 0;
  document.body.innerHTML = '';
  root.style.removeProperty(HEADER_OFFSET_PROPERTY);
  root.style.scrollPaddingBlockStart = '';
  vi.unstubAllGlobals();
});

describe('publishHeaderOffset', () => {
  it('publishes the measured height as a custom property', () => {
    cleanups.push(publishHeaderOffset(headerOf(64)));
    expect(root.style.getPropertyValue(HEADER_OFFSET_PROPERTY)).toBe('64px');
  });

  it('rounds sub-pixel heights', () => {
    cleanups.push(publishHeaderOffset(headerOf(60.4)));
    expect(root.style.getPropertyValue(HEADER_OFFSET_PROPERTY)).toBe('60px');
  });

  it('insets the document scroll padding by the offset', () => {
    // This is the whole point: scroll-padding on the scrolling element is what
    // makes the browser inset EVERY scroll it performs — scrollIntoView and
    // native #hash navigation included — with no cooperation from the target.
    cleanups.push(publishHeaderOffset(headerOf(64)));
    expect(root.style.scrollPaddingBlockStart).toContain(
      HEADER_OFFSET_PROPERTY
    );
  });

  it('re-publishes when the header resizes', () => {
    // Height changes with density, an announcement bar and link wrapping, so a
    // one-shot measurement goes stale on the first resize.
    let observed: (() => void) | undefined;
    vi.stubGlobal(
      'ResizeObserver',
      vi.fn((cb: () => void) => {
        observed = cb;
        return { observe: vi.fn(), disconnect: vi.fn(), unobserve: vi.fn() };
      })
    );

    const header = headerOf(64);
    cleanups.push(publishHeaderOffset(header));
    expect(root.style.getPropertyValue(HEADER_OFFSET_PROPERTY)).toBe('64px');

    header.getBoundingClientRect = (() => ({
      height: 120,
    })) as unknown as () => DOMRect;
    observed?.();
    expect(root.style.getPropertyValue(HEADER_OFFSET_PROPERTY)).toBe('120px');
  });

  it('disconnects its ResizeObserver on cleanup', () => {
    const disconnect = vi.fn();
    vi.stubGlobal(
      'ResizeObserver',
      vi.fn(() => ({ observe: vi.fn(), disconnect, unobserve: vi.fn() }))
    );
    publishHeaderOffset(headerOf(64))();
    expect(disconnect).toHaveBeenCalledTimes(1);
  });

  it('removes the property it added', () => {
    publishHeaderOffset(headerOf(64))();
    expect(root.style.getPropertyValue(HEADER_OFFSET_PROPERTY)).toBe('');
  });

  it('restores a pre-existing offset rather than blanking it', () => {
    // Another layer may own the value; teardown must not clobber it.
    root.style.setProperty(HEADER_OFFSET_PROPERTY, '10px');
    publishHeaderOffset(headerOf(64))();
    expect(root.style.getPropertyValue(HEADER_OFFSET_PROPERTY)).toBe('10px');
  });

  it('restores pre-existing scroll padding rather than blanking it', () => {
    root.style.scrollPaddingBlockStart = '5px';
    publishHeaderOffset(headerOf(64))();
    expect(root.style.scrollPaddingBlockStart).toBe('5px');
  });

  it('works without ResizeObserver', () => {
    // Absent in some embedded engines; the offset must still be published once.
    vi.stubGlobal('ResizeObserver', undefined);
    expect(() =>
      cleanups.push(publishHeaderOffset(headerOf(48)))
    ).not.toThrow();
    expect(root.style.getPropertyValue(HEADER_OFFSET_PROPERTY)).toBe('48px');
  });

  it('does not publish a height while the element is still detached', () => {
    // Navbar() publishes during construction, before the caller mounts it. A
    // detached box measures 0, and publishing that would assert "no header" —
    // worse than publishing nothing, since the 0px fallback already covers it.
    const raf: Array<() => void> = [];
    vi.stubGlobal('requestAnimationFrame', (cb: () => void) => {
      raf.push(cb);
      return raf.length;
    });
    const el = document.createElement('nav');
    el.getBoundingClientRect = (() => ({
      height: 64,
    })) as unknown as () => DOMRect;

    cleanups.push(publishHeaderOffset(el)); // never appended
    expect(root.style.getPropertyValue(HEADER_OFFSET_PROPERTY)).toBe('');

    document.body.appendChild(el);
    raf.forEach(cb => cb());
    expect(root.style.getPropertyValue(HEADER_OFFSET_PROPERTY)).toBe('64px');
  });

  it('leaves an app-authored scroll padding alone', () => {
    // An inline write beats the app stylesheet at every specificity for the
    // header's whole lifetime; an app with a fixed toolbar outside the nav sets
    // a deliberately larger value and must keep it.
    const root_ = document.documentElement;
    root_.style.scrollPaddingBlockStart = '4.5rem';
    cleanups.push(publishHeaderOffset(headerOf(64)));

    expect(root_.style.scrollPaddingBlockStart).toBe('4.5rem');
    // The offset is still published, so the app can opt in via calc().
    expect(root_.style.getPropertyValue(HEADER_OFFSET_PROPERTY)).toBe('64px');
  });

  it('publishes the tallest of several concurrent headers', () => {
    // Registered TALLEST FIRST on purpose. With the shorter one last, a naive
    // "last publisher wins" implementation returns the same answer as
    // "tallest wins" and the assertion proves nothing.
    cleanups.push(publishHeaderOffset(headerOf(90)));
    cleanups.push(publishHeaderOffset(headerOf(40)));
    expect(root.style.getPropertyValue(HEADER_OFFSET_PROPERTY)).toBe('90px');
  });

  it('does not blank a live publisher when another is destroyed', () => {
    // The HMR/announcement-banner case: the outgoing header is destroyed AFTER
    // the incoming one published. Per-caller capture-and-restore would restore
    // the empty value it captured and wipe the live header's offset.
    const first = publishHeaderOffset(headerOf(40));
    cleanups.push(publishHeaderOffset(headerOf(90)));

    first(); // destroy the older publisher

    expect(root.style.getPropertyValue(HEADER_OFFSET_PROPERTY)).toBe('90px');
  });

  it('restores the baseline only once the last publisher goes', () => {
    const a = publishHeaderOffset(headerOf(40));
    const bb = publishHeaderOffset(headerOf(90));
    a();
    expect(root.style.getPropertyValue(HEADER_OFFSET_PROPERTY)).toBe('90px');
    bb();
    expect(root.style.getPropertyValue(HEADER_OFFSET_PROPERTY)).toBe('');
  });

  it('does not recurse when requestAnimationFrame runs synchronously', () => {
    // Vitest suites stub rAF to invoke inline. A guard based on the handle rAF
    // RETURNS is still unset while the callback runs, so a detached element
    // re-schedules from inside its own callback — this blew the stack in
    // Navbar's suite. At most one deferred attempt is ever made.
    let calls = 0;
    vi.stubGlobal('requestAnimationFrame', (cb: () => void) => {
      calls += 1;
      cb();
      return calls;
    });
    const el = document.createElement('nav'); // deliberately never mounted
    el.getBoundingClientRect = (() => ({
      height: 64,
    })) as unknown as () => DOMRect;

    expect(() => cleanups.push(publishHeaderOffset(el))).not.toThrow();
    expect(calls).toBe(1);
  });
});
