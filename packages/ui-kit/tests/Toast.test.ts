// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { axe } from 'vitest-axe';
import {
  createToaster,
  toast,
  Toast,
  type Toaster,
  type ToastVariant,
} from '../src/organisms/feedback/Toast';

// Must match the exit-animation fallback in Toast.ts (EXIT_MS). Tests advance
// past it because jsdom never fires a real `transitionend`.
const EXIT_MS = 200;

let toaster: Toaster;

const toasts = () => document.querySelectorAll('.ui-toast');
const region = () => document.querySelector<HTMLElement>('.ui-toast-region');
const byId = (id: string) => document.getElementById(id);
const closeBtn = (id: string) =>
  byId(id)!.querySelector<HTMLButtonElement>('.ui-toast-close')!;
const closeName = (id: string) => closeBtn(id).getAttribute('aria-label');

/** Press F6 on the document, the way a keyboard user would. */
const pressF6 = (init: KeyboardEventInit = {}) =>
  document.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'F6',
      bubbles: true,
      cancelable: true,
      ...init,
    })
  );

/** Extra toasters a spec creates, torn down in afterEach even if it throws. */
let extraToasters: Toaster[] = [];
const newToaster = (): Toaster => {
  const t = createToaster();
  extraToasters.push(t);
  return t;
};

beforeEach(() => {
  toaster = createToaster();
  extraToasters = [];
});

afterEach(() => {
  toaster.destroy();
  for (const t of extraToasters) t.destroy();
  extraToasters = [];
  toast.destroy();
  document.body.innerHTML = '';
  vi.useRealTimers();
  // Restore here, not inline: a spec that throws before its own mockRestore()
  // would otherwise leave document.addEventListener spied for every later spec
  // in the file — which, with the module-scope F6 registry, cascades.
  vi.restoreAllMocks();
});

describe('Toast notification organism', () => {
  // @codex:example pithy.ui-kit.toast
  it('show() returns an id and mounts the toast into document.body', async () => {
    const id = toaster.show({ message: 'Saved' });
    expect(id).toMatch(/^toast-/);
    const el = byId(id)!;
    expect(el).not.toBeNull();
    expect(el.classList.contains('ui-toast')).toBe(true);
    expect(el.closest('body')).not.toBeNull();
    // The message is populated on the next task (live-region announcement
    // timing — see the a11y note in Toast.ts), so flush before asserting.
    await new Promise(r => setTimeout(r, 0));
    expect(el.textContent).toContain('Saved');
  });

  it('dismiss(id) removes the toast after the exit animation', () => {
    vi.useFakeTimers();
    const id = toaster.show({ message: 'Bye', duration: 0 });
    expect(byId(id)).not.toBeNull();
    toaster.dismiss(id);
    vi.advanceTimersByTime(EXIT_MS);
    expect(byId(id)).toBeNull();
  });

  it('dismissAll() removes every toast', () => {
    vi.useFakeTimers();
    toaster.show({ message: 'A', duration: 0 });
    toaster.show({ message: 'B', duration: 0 });
    expect(toasts()).toHaveLength(2);
    toaster.dismissAll();
    vi.advanceTimersByTime(EXIT_MS);
    expect(toasts()).toHaveLength(0);
  });

  it('auto-dismisses after the default 5000ms duration', () => {
    vi.useFakeTimers();
    const id = toaster.show({ message: 'Auto' });
    expect(byId(id)).not.toBeNull();
    vi.advanceTimersByTime(5000);
    vi.advanceTimersByTime(EXIT_MS);
    expect(byId(id)).toBeNull();
  });

  it('duration 0 is sticky and never auto-dismisses', () => {
    vi.useFakeTimers();
    const id = toaster.show({ message: 'Sticky', duration: 0 });
    vi.advanceTimersByTime(60_000);
    expect(byId(id)).not.toBeNull();
  });

  it('pauses the auto-dismiss timer while the pointer is over the stack', () => {
    vi.useFakeTimers();
    const id = toaster.show({ message: 'Hover', duration: 1000 });
    vi.advanceTimersByTime(400);
    region()!.dispatchEvent(new Event('pointerenter'));
    vi.advanceTimersByTime(5000);
    expect(byId(id)).not.toBeNull();
    region()!.dispatchEvent(new Event('pointerleave'));
    vi.advanceTimersByTime(600);
    vi.advanceTimersByTime(EXIT_MS);
    expect(byId(id)).toBeNull();
  });

  it('pauses the timer while a toast has focus (focusin/focusout)', () => {
    vi.useFakeTimers();
    const id = toaster.show({ message: 'Focus', duration: 1000 });
    region()!.dispatchEvent(new Event('focusin'));
    vi.advanceTimersByTime(5000);
    expect(byId(id)).not.toBeNull();
    region()!.dispatchEvent(new Event('focusout'));
    vi.advanceTimersByTime(1000);
    vi.advanceTimersByTime(EXIT_MS);
    expect(byId(id)).toBeNull();
  });

  it('stays paused when focus moves between elements inside the stack', () => {
    vi.useFakeTimers();
    const id = toaster.show({
      message: 'Focus',
      duration: 1000,
      action: { label: 'Undo', onClick: () => {} },
    });
    const toastEl = byId(id)!;
    const action = toastEl.querySelector<HTMLElement>('.ui-toast-action')!;
    const close = toastEl.querySelector<HTMLElement>('.ui-toast-close')!;
    action.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    vi.advanceTimersByTime(900);

    action.dispatchEvent(
      new FocusEvent('focusout', { bubbles: true, relatedTarget: close })
    );
    close.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    vi.advanceTimersByTime(900);
    expect(byId(id)).not.toBeNull();

    close.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    vi.advanceTimersByTime(1000 + EXIT_MS);
    expect(byId(id)).toBeNull();
  });

  it('a stray resume does not orphan the auto-dismiss timer (F1)', () => {
    vi.useFakeTimers();
    const id = toaster.show({ message: 'x', duration: 1000 });
    vi.advanceTimersByTime(0); // flush the deferred message-population timer
    expect(vi.getTimerCount()).toBe(1); // only the auto-dismiss timer
    // A stray pointerleave with no matching pointerenter triggers resumeTimers()
    // while a timer is already live. scheduleTimer must clear it, not orphan it.
    region()!.dispatchEvent(new Event('pointerleave'));
    expect(vi.getTimerCount()).toBe(1); // still one — no leaked timer
    vi.advanceTimersByTime(1000 + EXIT_MS);
    expect(byId(id)).toBeNull();
  });

  it('falls back to info for an unknown variant instead of rendering "undefined"', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const id = toaster.show({
      message: 'Bogus',
      duration: 0,
      variant: 'nope' as ToastVariant,
    });
    const el = byId(id)!;
    expect(el.querySelector('.ui-toast-icon')!.innerHTML).not.toContain(
      'undefined'
    );
    expect(
      el.querySelector('.ui-toast-icon')!.querySelector('svg')
    ).not.toBeNull();
    expect(el.getAttribute('data-variant')).toBe('info');
    expect(el.querySelector('.ui-toast-body')!.getAttribute('role')).toBe(
      'status'
    );
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('Invalid variant')
    );
    warn.mockRestore();
  });

  it('falls back to the default duration when duration is not finite', () => {
    vi.useFakeTimers();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const id = toaster.show({ message: 'NaN', duration: Number.NaN });
    vi.advanceTimersByTime(100 + EXIT_MS);
    expect(byId(id)).not.toBeNull();
    vi.advanceTimersByTime(5000 + EXIT_MS);
    expect(byId(id)).toBeNull();
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('Invalid duration')
    );
    warn.mockRestore();
  });

  it('stacks toasts in insertion order (newest last)', () => {
    vi.useFakeTimers();
    toaster.show({ message: 'First', duration: 0 });
    toaster.show({ message: 'Second', duration: 0 });
    vi.advanceTimersByTime(0); // flush deferred message population
    const els = [...toasts()];
    expect(els).toHaveLength(2);
    expect(els[0].textContent).toContain('First');
    expect(els[1].textContent).toContain('Second');
  });

  it('renders a ghost action button that runs onClick then dismisses', () => {
    vi.useFakeTimers();
    const onClick = vi.fn();
    const id = toaster.show({
      message: 'Deleted',
      duration: 0,
      action: { label: 'Undo', onClick },
    });
    const btn = byId(id)!.querySelector<HTMLButtonElement>('.ui-button')!;
    expect(btn).not.toBeNull();
    expect(btn.getAttribute('data-variant')).toBe('ghost');
    expect(btn.textContent).toContain('Undo');
    btn.click();
    expect(onClick).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(EXIT_MS);
    expect(byId(id)).toBeNull();
  });

  it('dismisses even when the action handler throws', () => {
    vi.useFakeTimers();
    // The throw escapes as an uncaught listener error, not out of click().
    const swallow = (e: ErrorEvent) => e.preventDefault();
    window.addEventListener('error', swallow);
    const id = toaster.show({
      message: 'Deleted',
      duration: 0,
      action: {
        label: 'Undo',
        onClick: () => {
          throw new Error('action failed');
        },
      },
    });
    byId(id)!.querySelector<HTMLButtonElement>('.ui-button')!.click();
    vi.advanceTimersByTime(EXIT_MS);
    expect(byId(id)).toBeNull();
    window.removeEventListener('error', swallow);
  });

  it('renders a close button by default and omits it when dismissible is false', () => {
    const id = toaster.show({ message: 'Closable', duration: 0 });
    const close =
      byId(id)!.querySelector<HTMLButtonElement>('.ui-toast-close')!;
    expect(close).not.toBeNull();
    expect(close.getAttribute('aria-label')).toBeTruthy();

    toaster.show({ message: 'No close', dismissible: false, duration: 0 });
    expect(document.querySelectorAll('.ui-toast-close')).toHaveLength(1);
  });

  it('the close button dismisses the toast', () => {
    vi.useFakeTimers();
    const id = toaster.show({ message: 'x', duration: 0 });
    byId(id)!.querySelector<HTMLButtonElement>('.ui-toast-close')!.click();
    vi.advanceTimersByTime(EXIT_MS);
    expect(byId(id)).toBeNull();
  });

  it('moves focus to the previous toast when the focused toast is dismissed', () => {
    vi.useFakeTimers();
    const firstId = toaster.show({ message: 'First', duration: 0 });
    const secondId = toaster.show({ message: 'Second', duration: 0 });
    const firstClose =
      byId(firstId)!.querySelector<HTMLButtonElement>('.ui-toast-close')!;
    const secondClose =
      byId(secondId)!.querySelector<HTMLButtonElement>('.ui-toast-close')!;
    secondClose.focus();
    expect(document.activeElement).toBe(secondClose);
    secondClose.click();
    vi.advanceTimersByTime(EXIT_MS);
    expect(byId(secondId)).toBeNull();
    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement).toBe(firstClose);
  });

  it('moves focus to the adjacent toast, not the newest, when a lower toast is dismissed', () => {
    vi.useFakeTimers();
    const aId = toaster.show({ message: 'A', duration: 0 });
    const bId = toaster.show({ message: 'B', duration: 0 });
    toaster.show({ message: 'C', duration: 0 });
    const aClose =
      byId(aId)!.querySelector<HTMLButtonElement>('.ui-toast-close')!;
    const bClose =
      byId(bId)!.querySelector<HTMLButtonElement>('.ui-toast-close')!;
    aClose.focus();
    aClose.click();
    vi.advanceTimersByTime(EXIT_MS);
    // Adjacent successor (B), not the newest remaining toast (C).
    expect(document.activeElement).toBe(bClose);
  });

  it('falls back to the region when the adjacent toast has no close button', () => {
    vi.useFakeTimers();
    toaster.show({ message: 'Sticky', duration: 0, dismissible: false });
    const bId = toaster.show({ message: 'Closable', duration: 0 });
    const bClose =
      byId(bId)!.querySelector<HTMLButtonElement>('.ui-toast-close')!;
    bClose.focus();
    bClose.click();
    vi.advanceTimersByTime(EXIT_MS);
    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement).toBe(region());
  });

  // role/aria-live live on the message body (.ui-toast-body), not the toast
  // root — see the live-region scoping note in Toast.ts.
  const liveRegion = (id: string) =>
    byId(id)!.querySelector<HTMLElement>('.ui-toast-body')!;

  it('maps danger/warning to role=alert + aria-live=assertive', () => {
    const d = liveRegion(
      toaster.show({ message: 'e', variant: 'danger', duration: 0 })
    );
    expect(d.getAttribute('role')).toBe('alert');
    expect(d.getAttribute('aria-live')).toBe('assertive');
    const w = liveRegion(
      toaster.show({ message: 'w', variant: 'warning', duration: 0 })
    );
    expect(w.getAttribute('role')).toBe('alert');
    expect(w.getAttribute('aria-live')).toBe('assertive');
  });

  it('maps info/success to role=status + aria-live=polite', () => {
    const i = liveRegion(
      toaster.show({ message: 'i', variant: 'info', duration: 0 })
    );
    expect(i.getAttribute('role')).toBe('status');
    expect(i.getAttribute('aria-live')).toBe('polite');
    const s = liveRegion(
      toaster.show({ message: 's', variant: 'success', duration: 0 })
    );
    expect(s.getAttribute('role')).toBe('status');
    expect(s.getAttribute('aria-live')).toBe('polite');
  });

  it('scopes the live region to the message body, keeping controls out of it', () => {
    const el = byId(toaster.show({ message: 'x', duration: 0 }))!;
    // The root is NOT a live region — otherwise aria-atomic would sweep the
    // action/close buttons into the announcement.
    expect(el.hasAttribute('role')).toBe(false);
    expect(el.hasAttribute('aria-live')).toBe(false);
    const body = el.querySelector<HTMLElement>('.ui-toast-body')!;
    expect(body.getAttribute('aria-atomic')).toBe('true');
    // The close button is a sibling of the live region, not inside it.
    expect(body.querySelector('button')).toBeNull();
    expect(el.querySelector('.ui-toast-close')).not.toBeNull();
  });

  it('populates the message after mount and prefixes a visually-hidden severity label', () => {
    vi.useFakeTimers();
    const el = byId(
      toaster.show({ message: 'Gone', variant: 'danger', duration: 0 })
    )!;
    const body = el.querySelector<HTMLElement>('.ui-toast-body')!;
    // Empty at insertion → the SR observes a live-region mutation, not a
    // pre-filled region.
    expect(body.textContent).toBe('');
    vi.advanceTimersByTime(0);
    const prefix = body.querySelector<HTMLElement>('.u-sr-only')!;
    expect(prefix).not.toBeNull();
    // "Error", not the token name "Danger" — it must match the toast.error() API.
    expect(prefix.textContent).toBe('Error: ');
    expect(body.textContent).toContain('Gone');
  });

  it('sugar methods set the matching variant (error → danger)', () => {
    expect(
      byId(toaster.error('boom', { duration: 0 }))!.getAttribute('data-variant')
    ).toBe('danger');
    expect(
      byId(toaster.success('yay', { duration: 0 }))!.getAttribute(
        'data-variant'
      )
    ).toBe('success');
    expect(
      byId(toaster.warning('careful', { duration: 0 }))!.getAttribute(
        'data-variant'
      )
    ).toBe('warning');
    expect(
      byId(toaster.info('fyi', { duration: 0 }))!.getAttribute('data-variant')
    ).toBe('info');
  });

  it('defaults the variant to info', () => {
    const el = byId(toaster.show({ message: 'plain', duration: 0 }))!;
    expect(el.getAttribute('data-variant')).toBe('info');
  });

  it('mounts a single labelled region and carries no aria-live of its own', () => {
    toaster.show({ message: 'x', duration: 0 });
    toaster.show({ message: 'y', duration: 0 });
    const regions = document.querySelectorAll('.ui-toast-region');
    expect(regions).toHaveLength(1);
    const r = regions[0];
    expect(r.getAttribute('role')).toBe('region');
    expect(r.getAttribute('aria-label')).toBe('Notifications');
    // Each toast owns its role/aria-live; a live region on the container too
    // would double-announce and garble severity.
    expect(r.hasAttribute('aria-live')).toBe(false);
  });

  it('destroy() removes the region, clears timers, and is inert afterwards', () => {
    vi.useFakeTimers();
    toaster.show({ message: 'a' });
    toaster.show({ message: 'b' });
    expect(region()).not.toBeNull();
    toaster.destroy();
    expect(region()).toBeNull();
    expect(toasts()).toHaveLength(0);
    expect(() => vi.advanceTimersByTime(10_000)).not.toThrow();
    expect(toasts()).toHaveLength(0);
  });

  it('createToaster() instances are isolated (own container)', () => {
    const other = newToaster();
    toaster.show({ message: 'a', duration: 0 });
    other.show({ message: 'b', duration: 0 });
    expect(document.querySelectorAll('.ui-toast-region')).toHaveLength(2);
  });

  it('ids stay unique across toaster instances sharing a document', () => {
    const other = newToaster();
    const ids = [
      toaster.show({ message: 'a', duration: 0 }),
      other.show({ message: 'b', duration: 0 }),
      toaster.show({ message: 'c', duration: 0 }),
      other.show({ message: 'd', duration: 0 }),
    ];
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) {
      expect(document.querySelectorAll(`[id="${id}"]`)).toHaveLength(1);
    }
  });

  it('exports a singleton `toast` with the full API surface', () => {
    expect(typeof toast.show).toBe('function');
    expect(typeof toast.success).toBe('function');
    expect(typeof toast.error).toBe('function');
    expect(typeof toast.warning).toBe('function');
    expect(typeof toast.info).toBe('function');
    expect(typeof toast.dismiss).toBe('function');
    expect(typeof toast.dismissAll).toBe('function');
    expect(typeof toast.destroy).toBe('function');
  });

  it('Toast() declarative bridge shows via the singleton and dismisses on destroy', () => {
    vi.useFakeTimers();
    const handle = Toast({ message: 'Bridge', duration: 0 });
    vi.advanceTimersByTime(0); // flush deferred message population
    const el = [...document.querySelectorAll('.ui-toast')].find(t =>
      t.textContent?.includes('Bridge')
    )!;
    expect(el).not.toBeUndefined();
    handle.destroy();
    vi.advanceTimersByTime(EXIT_MS);
    expect(
      [...document.querySelectorAll('.ui-toast')].some(t =>
        t.textContent?.includes('Bridge')
      )
    ).toBe(false);
  });

  it('treats a negative duration as invalid and uses the default, not sticky', () => {
    vi.useFakeTimers();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const id = toaster.show({ message: 'neg', duration: -1 });
    // Not sticky (0 is the only sticky sentinel): dismisses at the default.
    vi.advanceTimersByTime(5000 + EXIT_MS);
    expect(byId(id)).toBeNull();
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('Invalid duration')
    );
    warn.mockRestore();
  });

  it('does not populate the live region if dismissed before the announce task', () => {
    vi.useFakeTimers();
    const id = toaster.show({ message: 'Quick', duration: 0 });
    const body = byId(id)!.querySelector<HTMLElement>('.ui-toast-body')!;
    expect(body.textContent).toBe(''); // not yet populated
    toaster.dismiss(id); // dismiss before the setTimeout(0) announce fires
    vi.advanceTimersByTime(0); // announce task runs now
    // A leaving toast must not be populated → no late announcement.
    expect(body.textContent).toBe('');
    vi.advanceTimersByTime(EXIT_MS);
    expect(byId(id)).toBeNull();
  });

  it('gives each toaster region a unique landmark name', () => {
    const other = newToaster();
    toaster.show({ message: 'a', duration: 0 });
    other.show({ message: 'b', duration: 0 });
    const labels = [...document.querySelectorAll('.ui-toast-region')].map(r =>
      r.getAttribute('aria-label')
    );
    expect(labels).toHaveLength(2);
    expect(labels[0]).toBe('Notifications');
    expect(labels[1]).toBe('Notifications 2');
    expect(new Set(labels).size).toBe(2); // no duplicate-named landmarks
  });

  describe('Timing adjustable (WCAG 2.2.1)', () => {
    // @codex:example pithy.ui-kit.toast
    it('defaults an actionable toast to sticky when no duration is given', () => {
      vi.useFakeTimers();
      const id = toaster.show({
        message: 'Page cleared',
        action: { label: 'Undo', onClick: () => {} },
      });
      vi.advanceTimersByTime(60_000 + EXIT_MS);
      expect(byId(id)).not.toBeNull();
    });

    it('treats an explicit `undefined` duration as omitted (sticky with an action)', () => {
      vi.useFakeTimers();
      const id = toaster.show({
        message: 'Page cleared',
        duration: undefined,
        action: { label: 'Undo', onClick: () => {} },
      });
      vi.advanceTimersByTime(60_000 + EXIT_MS);
      expect(byId(id)).not.toBeNull();
    });

    it('honours an explicit duration on an actionable toast, including 5000', () => {
      vi.useFakeTimers();
      const id = toaster.show({
        message: 'Deleted',
        duration: 5000,
        action: { label: 'Undo', onClick: () => {} },
      });
      vi.advanceTimersByTime(4999);
      expect(byId(id)).not.toBeNull();
      vi.advanceTimersByTime(1 + EXIT_MS);
      expect(byId(id)).toBeNull();
    });

    it('honours an explicit short duration on an actionable toast', () => {
      vi.useFakeTimers();
      const id = toaster.show({
        message: 'Deleted',
        duration: 1000,
        action: { label: 'Undo', onClick: () => {} },
      });
      vi.advanceTimersByTime(1000 + EXIT_MS);
      expect(byId(id)).toBeNull();
    });

    it('keeps an invalid negative duration as invalid, not sticky, when an action is set', () => {
      vi.useFakeTimers();
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const id = toaster.show({
        message: 'Deleted',
        duration: -1,
        action: { label: 'Undo', onClick: () => {} },
      });
      vi.advanceTimersByTime(5000 + EXIT_MS);
      expect(byId(id)).toBeNull();
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('Invalid duration')
      );
      warn.mockRestore();
    });

    it('does not make a toast without an action sticky', () => {
      vi.useFakeTimers();
      const id = toaster.show({ message: 'Saved' });
      vi.advanceTimersByTime(5000 + EXIT_MS);
      expect(byId(id)).toBeNull();
    });
  });

  describe('A stack taller than the viewport', () => {
    let report: (
      target: Element,
      isIntersecting: boolean,
      shownPx?: number
    ) => void;
    let resized: () => void;

    beforeEach(() => {
      vi.stubGlobal(
        'ResizeObserver',
        class {
          constructor(private cb: ResizeObserverCallback) {
            resized = () => this.cb([], this as unknown as ResizeObserver);
          }
          observe() {}
          unobserve() {}
          disconnect() {}
        }
      );
      vi.stubGlobal(
        'IntersectionObserver',
        class {
          constructor(private cb: IntersectionObserverCallback) {
            report = (target, isIntersecting, shownPx = 20) =>
              this.cb(
                [
                  {
                    target,
                    isIntersecting,
                    boundingClientRect: { height: 20 },
                    intersectionRect: { height: isIntersecting ? shownPx : 0 },
                  } as unknown as IntersectionObserverEntry,
                ],
                this as unknown as IntersectionObserver
              );
          }
          observe() {}
          unobserve() {}
          disconnect() {}
        }
      );
    });

    afterEach(() => vi.unstubAllGlobals());

    const size = (el: HTMLElement, scroll: number, client: number) => {
      Object.defineProperty(el, 'scrollHeight', {
        configurable: true,
        get: () => scroll,
      });
      Object.defineProperty(el, 'clientHeight', {
        configurable: true,
        get: () => client,
      });
    };

    const textOf = (id: string) =>
      byId(id)!.querySelector('.ui-toast-body > :not(.u-sr-only)')!;

    const scrollTo = (el: HTMLElement, top: number) => {
      el.scrollTop = top;
      el.dispatchEvent(new Event('scroll'));
    };

    it('does not let a toast below the visible stack expire until it is seen', () => {
      vi.useFakeTimers();
      const id = toaster.error('Payment failed.');
      vi.advanceTimersByTime(0);
      report(textOf(id), false);
      region()!.dispatchEvent(new Event('pointerenter'));
      region()!.dispatchEvent(new Event('pointerleave'));
      vi.advanceTimersByTime(60_000 + EXIT_MS);
      expect(byId(id)).not.toBeNull();

      report(textOf(id), true);
      vi.advanceTimersByTime(60_000 + EXIT_MS);
      expect(byId(id)).toBeNull();
    });

    it('waits for the message itself to be seen, not the toast around it', () => {
      vi.useFakeTimers();
      const id = toaster.error('Payment failed.');
      vi.advanceTimersByTime(0);
      report(byId(id)!, true);
      vi.advanceTimersByTime(60_000 + EXIT_MS);
      expect(byId(id)).not.toBeNull();
    });

    it('keeps the deadline when the message stays readable across reports', () => {
      vi.useFakeTimers();
      const id = toaster.error('Payment failed.');
      vi.advanceTimersByTime(0);
      report(textOf(id), true, 20);
      vi.advanceTimersByTime(4_000);
      report(textOf(id), true, 16);
      vi.advanceTimersByTime(1_000 + EXIT_MS);
      expect(byId(id)).toBeNull();
    });

    it('brings the newest toast back into view when the viewport shrinks', () => {
      vi.useFakeTimers();
      toaster.info('First');
      vi.advanceTimersByTime(0);
      const host = region()!;
      size(host, 300, 300);
      host.scrollTop = 0;
      size(host, 300, 200);
      resized();
      expect(host.scrollTop).toBe(300);
    });

    it('keeps a reader who scrolled up in place when the viewport shrinks', () => {
      vi.useFakeTimers();
      toaster.info('First');
      vi.advanceTimersByTime(0);
      const host = region()!;
      size(host, 500, 300);
      scrollTo(host, 200);
      scrollTo(host, 0);
      size(host, 500, 200);
      resized();
      expect(host.scrollTop).toBe(0);
    });

    it('does not count a line whose letters are still clipped', () => {
      vi.useFakeTimers();
      const id = toaster.error('Payment failed.');
      vi.advanceTimersByTime(0);
      report(textOf(id), true, 2);
      vi.advanceTimersByTime(60_000 + EXIT_MS);
      expect(byId(id)).not.toBeNull();
      report(textOf(id), true, 12);
      vi.advanceTimersByTime(60_000 + EXIT_MS);
      expect(byId(id)).toBeNull();
    });

    it('follows new arrivals again once the stack fits', () => {
      vi.useFakeTimers();
      toaster.info('First');
      vi.advanceTimersByTime(0);
      const host = region()!;
      size(host, 500, 300);
      scrollTo(host, 200);
      scrollTo(host, 0);
      size(host, 200, 300);
      resized();
      toaster.info('Second');
      size(host, 500, 300);
      vi.advanceTimersByTime(0);
      expect(host.scrollTop).toBe(500);
    });

    it('reveals an arrival held back by focus once focus leaves the stack', () => {
      vi.useFakeTimers();
      toaster.info('First');
      vi.advanceTimersByTime(0);
      const host = region()!;
      size(host, 300, 300);
      host.scrollTop = 0;
      host.dispatchEvent(new FocusEvent('focusin'));
      toaster.info('Second');
      size(host, 500, 300);
      vi.advanceTimersByTime(0);
      expect(host.scrollTop).toBe(0);
      host.dispatchEvent(new FocusEvent('focusout', { relatedTarget: null }));
      expect(host.scrollTop).toBe(500);
    });

    it('does not start the timer before the first visibility report', () => {
      vi.useFakeTimers();
      const id = toaster.error('Payment failed.');
      vi.advanceTimersByTime(60_000 + EXIT_MS);
      expect(byId(id)).not.toBeNull();
    });

    it('reveals a new arrival when the reader is at the newest toast', () => {
      vi.useFakeTimers();
      toaster.info('First');
      vi.advanceTimersByTime(0);
      const host = region()!;
      size(host, 300, 300);
      host.scrollTop = 0;
      toaster.info('Second');
      size(host, 500, 300);
      vi.advanceTimersByTime(0);
      expect(host.scrollTop).toBe(500);
    });

    it('keeps the scroll position of a reader who scrolled up to an older toast', () => {
      vi.useFakeTimers();
      toaster.info('First');
      vi.advanceTimersByTime(0);
      const host = region()!;
      size(host, 500, 300);
      scrollTo(host, 200);
      scrollTo(host, 0);
      toaster.info('Second');
      size(host, 700, 300);
      vi.advanceTimersByTime(0);
      expect(host.scrollTop).toBe(0);
    });

    it('keeps a focused control in place when a new toast arrives', () => {
      vi.useFakeTimers();
      toaster.info('First');
      vi.advanceTimersByTime(0);
      const host = region()!;
      size(host, 300, 300);
      host.scrollTop = 0;
      host.dispatchEvent(new FocusEvent('focusin'));
      toaster.info('Second');
      size(host, 500, 300);
      vi.advanceTimersByTime(0);
      expect(host.scrollTop).toBe(0);
    });

    it('reveals the last of a burst that overflows before the bodies render', () => {
      vi.useFakeTimers();
      toaster.info('First');
      vi.advanceTimersByTime(0);
      const host = region()!;
      Object.defineProperty(host, 'scrollHeight', {
        configurable: true,
        get: () =>
          100 * toasts().length +
          100 *
            host.querySelectorAll('.ui-toast-body > :not(.u-sr-only)').length,
      });
      Object.defineProperty(host, 'clientHeight', {
        configurable: true,
        get: () => 100,
      });
      host.scrollTop = host.scrollHeight;
      toaster.info('Second');
      toaster.info('Third');
      toaster.info('Fourth');
      vi.advanceTimersByTime(0);
      expect(host.scrollTop).toBe(host.scrollHeight);
    });

    it('rechecks overflow when the toasts change size without a window resize', () => {
      toaster.info('First');
      const host = region()!;
      size(host, 300, 300);
      resized();
      expect(host.hasAttribute('data-scrollable')).toBe(false);
      size(host, 500, 300);
      resized();
      expect(host.hasAttribute('data-scrollable')).toBe(true);
      size(host, 300, 300);
      resized();
      expect(host.hasAttribute('data-scrollable')).toBe(false);
    });

    it('releases the toasts of a region removed without destroy()', () => {
      vi.useFakeTimers();
      toaster.error('Upload failed.');
      vi.advanceTimersByTime(0);
      document.body.innerHTML = '';
      const id = toaster.error('Upload failed.');
      expect(closeName(id)).not.toMatch(/\(2\)$/);
      toaster.dismiss(id);
      vi.advanceTimersByTime(EXIT_MS);
      expect(pressF6()).toBe(true);
    });

    it('takes pointer input only while it overflows, so its scrollbar works', () => {
      vi.useFakeTimers();
      const first = toaster.info('First');
      const host = region()!;
      size(host, 500, 300);
      toaster.info('Second');
      vi.advanceTimersByTime(0);
      expect(host.hasAttribute('data-scrollable')).toBe(true);

      size(host, 200, 300);
      toaster.dismiss(first);
      vi.advanceTimersByTime(EXIT_MS);
      expect(host.hasAttribute('data-scrollable')).toBe(false);
    });
  });

  describe('Keyboard reach (F6)', () => {
    // @codex:example pithy.ui-kit.toast
    it('F6 moves focus to the first control in the notifications region', () => {
      const id = toaster.show({ message: 'Upload failed', duration: 0 });
      expect(document.activeElement).toBe(document.body);
      pressF6();
      expect(document.activeElement).toBe(closeBtn(id));
    });

    it('F6 falls back to the region itself when no toast control is focusable', () => {
      toaster.show({ message: 'x', duration: 0, dismissible: false });
      pressF6();
      expect(document.activeElement).toBe(region());
    });

    it('F6 cycles to the next region when focus is already inside one', () => {
      const other = newToaster();
      const aId = toaster.show({ message: 'a', duration: 0 });
      const bId = other.show({ message: 'b', duration: 0 });
      pressF6();
      expect(document.activeElement).toBe(closeBtn(aId));
      pressF6();
      expect(document.activeElement).toBe(closeBtn(bId));
      pressF6();
      expect(document.activeElement).toBe(closeBtn(aId));
    });

    it('ignores F6 when a modifier is held', () => {
      toaster.show({ message: 'x', duration: 0 });
      pressF6({ ctrlKey: true });
      expect(document.activeElement).toBe(document.body);
    });

    it('registers exactly one document keydown listener while toasts are live', () => {
      vi.useFakeTimers();
      const add = vi.spyOn(document, 'addEventListener');
      const remove = vi.spyOn(document, 'removeEventListener');
      const added = () => add.mock.calls.filter(c => c[0] === 'keydown').length;
      const removed = () =>
        remove.mock.calls.filter(c => c[0] === 'keydown').length;

      expect(added()).toBe(0);
      toaster.show({ message: 'a', duration: 0 });
      expect(added()).toBe(1);
      // A second toast must not add a second listener.
      toaster.show({ message: 'b', duration: 0 });
      expect(added()).toBe(1);
      expect(removed()).toBe(0);

      toaster.dismissAll();
      vi.advanceTimersByTime(EXIT_MS);
      // Last toast gone → listener removed, exactly in balance.
      expect(removed()).toBe(1);
      expect(added()).toBe(1);

      // …and re-registered when a toast comes back.
      toaster.show({ message: 'c', duration: 0 });
      expect(added()).toBe(2);
    });

    it('destroy() removes the F6 listener and F6 becomes inert', () => {
      const add = vi.spyOn(document, 'addEventListener');
      const remove = vi.spyOn(document, 'removeEventListener');
      toaster.show({ message: 'a', duration: 0 });
      toaster.destroy();
      expect(remove.mock.calls.filter(c => c[0] === 'keydown').length).toBe(
        add.mock.calls.filter(c => c[0] === 'keydown').length
      );
      expect(() => pressF6()).not.toThrow();
      expect(document.activeElement).toBe(document.body);
    });

    it('visits regions in DOM order, not registration order', () => {
      vi.useFakeTimers();
      const other = newToaster();
      // Region A is created (and appended) first…
      const first = toaster.show({ message: 'a1', duration: 0 });
      toaster.dismiss(first);
      vi.advanceTimersByTime(EXIT_MS); // …A empties → drops out of the registry
      other.show({ message: 'b', duration: 0 }); // B registers
      const aId = toaster.show({ message: 'a2', duration: 0 }); // A re-registers LAST
      // Registration order is now [B, A]; DOM order is still [A-region, B-region].
      pressF6();
      expect(document.activeElement).toBe(closeBtn(aId));
    });

    it('skips controls inside a leaving toast', () => {
      vi.useFakeTimers();
      const leavingId = toaster.show({ message: 'going', duration: 0 });
      const stayingId = toaster.show({ message: 'staying', duration: 0 });
      toaster.dismiss(leavingId);
      expect(byId(leavingId)!.getAttribute('data-state')).toBe('leaving');
      pressF6();
      // Not the leaving toast's close button — it is about to be torn down.
      expect(document.activeElement).toBe(closeBtn(stayingId));
    });

    it('consumes F6 only when it actually moves focus', () => {
      // Nothing live → no listener at all, so the browser keeps native F6.
      expect(pressF6()).toBe(true);
      toaster.show({ message: 'x', duration: 0 });
      // Focus moved → the key is consumed (dispatchEvent returns false).
      expect(pressF6()).toBe(false);
    });

    it('leaves native F6 alone when focus is already on the target', () => {
      const id = toaster.show({ message: 'x', duration: 0 });
      // First press lands on the close button and consumes the key.
      expect(pressF6()).toBe(false);
      expect(document.activeElement).toBe(closeBtn(id));
      // Second press: one region, focus already exactly where F6 aims, so
      // .focus() is a no-op. Swallowing the key here would make the browser's
      // native pane-cycling dead for as long as any toast is on screen.
      expect(pressF6()).toBe(true);
      expect(document.activeElement).toBe(closeBtn(id));
    });

    it('prunes a region torn out of the DOM without destroy()', () => {
      const remove = vi.spyOn(document, 'removeEventListener');
      toaster.show({ message: 'sticky', duration: 0 });
      // An SPA clearing the page while sticky toasts are live.
      document.body.innerHTML = '';
      // The stale entry must not keep the listener registered forever.
      expect(pressF6()).toBe(true); // nothing focusable → native F6 preserved
      expect(remove.mock.calls.filter(c => c[0] === 'keydown').length).toBe(1);
    });

    it('keeps the F6 listener when one of two live toasters is destroyed', () => {
      const add = vi.spyOn(document, 'addEventListener');
      const remove = vi.spyOn(document, 'removeEventListener');
      const other = newToaster();
      const aId = toaster.show({ message: 'a', duration: 0 });
      other.show({ message: 'b', duration: 0 });
      expect(add.mock.calls.filter(c => c[0] === 'keydown').length).toBe(1);
      other.destroy();
      // The other toaster is still live — the shared listener must survive.
      expect(remove.mock.calls.filter(c => c[0] === 'keydown').length).toBe(0);
      pressF6();
      expect(document.activeElement).toBe(closeBtn(aId));
    });

    it('keeps focus inside the region when it is the only one', () => {
      const id = toaster.show({ message: 'only', duration: 0 });
      pressF6();
      expect(document.activeElement).toBe(closeBtn(id));
      // Wrapping onto itself must not throw or blur to <body>.
      expect(() => pressF6()).not.toThrow();
      expect(document.activeElement).toBe(closeBtn(id));
    });

    it('advertises the shortcut on the region via aria-keyshortcuts', () => {
      toaster.show({ message: 'x', duration: 0 });
      expect(region()!.getAttribute('aria-keyshortcuts')).toBe('F6');
    });
  });

  describe('Close button accessible names', () => {
    // @codex:example pithy.ui-kit.toast
    it('names the close button after the toast message', () => {
      const id = toaster.show({ message: 'Upload failed', duration: 0 });
      expect(closeName(id)).toBe('Dismiss “Upload failed”');
    });

    it('gives simultaneous toasts distinct close-button names', () => {
      const a = toaster.show({ message: 'Upload failed', duration: 0 });
      const b = toaster.show({ message: 'Changes saved', duration: 0 });
      expect(closeName(a)).not.toBe(closeName(b));
      expect(closeName(a)).toContain('Upload failed');
      expect(closeName(b)).toContain('Changes saved');
    });

    it('disambiguates two toasts carrying the SAME message', () => {
      const a = toaster.show({ message: 'Upload failed', duration: 0 });
      const b = toaster.show({ message: 'Upload failed', duration: 0 });
      expect(closeName(a)).toBe('Dismiss “Upload failed”');
      expect(closeName(b)).toBe('Dismiss “Upload failed” (2)');
      expect(closeName(a)).not.toBe(closeName(b));
    });

    it('keeps counting up for three identical messages', () => {
      const ids = [1, 2, 3].map(() =>
        toaster.show({ message: 'Upload failed', duration: 0 })
      );
      const names = ids.map(closeName);
      expect(names).toEqual([
        'Dismiss “Upload failed”',
        'Dismiss “Upload failed” (2)',
        'Dismiss “Upload failed” (3)',
      ]);
      expect(new Set(names).size).toBe(3);
    });

    it('does not rename toasts that are already on screen', () => {
      const a = toaster.show({ message: 'Upload failed', duration: 0 });
      const before = closeName(a);
      toaster.show({ message: 'Upload failed', duration: 0 });
      // Renaming a button mid-read would be worse than the clash it fixes.
      expect(closeName(a)).toBe(before);
    });

    it('reuses an ordinal freed by a dismissed toast', () => {
      vi.useFakeTimers();
      const a = toaster.show({ message: 'Upload failed', duration: 0 });
      const b = toaster.show({ message: 'Upload failed', duration: 0 });
      expect(closeName(b)).toBe('Dismiss “Upload failed” (2)');
      toaster.dismiss(b);
      vi.advanceTimersByTime(EXIT_MS);
      // (2) is free again — a dismissed toast must not hold it hostage.
      const c = toaster.show({ message: 'Upload failed', duration: 0 });
      expect(closeName(c)).toBe('Dismiss “Upload failed” (2)');
      expect(closeName(a)).toBe('Dismiss “Upload failed”');
    });

    it('collapses internal whitespace and newlines', () => {
      const id = toaster.show({
        message: '  Upload\n   failed  ',
        duration: 0,
      });
      expect(closeName(id)).toBe('Dismiss “Upload failed”');
    });

    it('truncates a long message with a single-character ellipsis', () => {
      const id = toaster.show({ message: 'A'.repeat(60), duration: 0 });
      expect(closeName(id)).toBe(`Dismiss “${'A'.repeat(40)}…”`);
    });

    it('trims trailing whitespace before appending the ellipsis', () => {
      const id = toaster.show({
        message: `${'x'.repeat(39)}   tail`,
        duration: 0,
      });
      expect(closeName(id)).toBe(`Dismiss “${'x'.repeat(39)}…”`);
    });

    it('normalises double quotes so the quoted name is never ambiguous', () => {
      const id = toaster.show({ message: 'He said "hi"', duration: 0 });
      expect(closeName(id)).toBe('Dismiss “He said ’hi’”');
      // Only the two delimiters remain as double-quote characters.
      expect(closeName(id)!.match(/["“”]/g)).toHaveLength(2);
    });

    it('passes apostrophes through untouched', () => {
      const id = toaster.show({ message: "It's saved", duration: 0 });
      expect(closeName(id)).toBe("Dismiss “It's saved”");
    });

    it('falls back to the generic name for a whitespace-only message', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const id = toaster.show({ message: '   ', duration: 0 });
      expect(closeName(id)).toBe('Dismiss notification');
      warn.mockRestore();
    });

    it('clips by code point so a surrogate pair is never split', () => {
      // 40 code points of emoji: a UTF-16 slice(0, 40) would cut mid-pair and
      // leave a lone surrogate in the accessible name.
      const id = toaster.show({ message: '🎉'.repeat(45), duration: 0 });
      const label = closeName(id)!;
      expect(label).toBe(`Dismiss “${'🎉'.repeat(40)}…”`);
      expect(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/.test(label)).toBe(false);
    });
  });

  describe('Accessibility (axe-core)', () => {
    it('a rendered toast stack has no axe violations', async () => {
      toaster.show({
        message: 'Saved successfully',
        variant: 'success',
        duration: 0,
      });
      toaster.show({
        message: 'Upload failed',
        variant: 'danger',
        duration: 0,
        action: { label: 'Retry', onClick: () => {} },
      });
      const results = await axe(document.body);
      expect(results.violations).toEqual([]);
    });
  });
});
