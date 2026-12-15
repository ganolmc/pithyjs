/** @codex
{
  "id": "pithy.ui-kit.toast",
  "title": "Toast Notification Organism",
  "category": "feature",
  "risk": "medium"
}
*/

import { html, onKeyboardShortcut, refSignal } from '@pithyjs/core';
import { Button } from '../../atoms/actions/button/Button';
import { IconButton } from '../../atoms/actions/icon-button/IconButton';
import { Icon } from '../../atoms/content/icon/Icon';
import { Text } from '../../atoms/content/text/Text';
import { getFirstFocusable } from '../../shared/focusable';
import {
  TONES,
  TONE_ICON,
  TONE_LABEL,
  resolveTone,
  type Tone,
} from '../../shared/feedback-tone';

/** Last-resort exit timeout (ms) when the computed transition duration is
 *  unavailable (jsdom) or zero (reduced motion). A leaving toast is normally
 *  removed on `transitionend`; this timer only catches the case it never fires. */
const EXIT_MS = 200;

/** Longest transition duration applied to `el`, in ms, plus a small buffer.
 *  Falls back to {@link EXIT_MS} when no transition runs (reduced motion) or
 *  styles are unresolved (jsdom). */
const exitTimeout = (el: HTMLElement): number => {
  if (typeof getComputedStyle !== 'function') return EXIT_MS;
  const durations = getComputedStyle(el).transitionDuration;
  const ms = durations.split(',').reduce((max, raw) => {
    const v = raw.trim();
    const n = parseFloat(v);
    if (!Number.isFinite(n)) return max;
    return Math.max(max, v.endsWith('ms') ? n : n * 1000);
  }, 0);
  return ms > 0 ? ms + 50 : EXIT_MS;
};

const DEFAULT_DURATION = 5000;

/** The sticky sentinel — a toast with this duration never auto-dismisses. */
const STICKY_DURATION = 0;

/** Max characters of the message echoed into a close button's accessible name. */
const CLOSE_LABEL_MAX = 40;

/** Close-button name used when the message is empty or whitespace-only. */
const CLOSE_LABEL_FALLBACK = 'Dismiss notification';

/** Module-scoped so ids stay unique across toaster instances — the `toast`
 *  singleton and any `createToaster()` instance share one document. */
let seq = 0;

/**
 * Unique accessible name for a toast's close button. Every close button reading
 * "Dismiss notification" gives a screen-reader user no way to tell a stack of
 * toasts apart, so the message is folded into the name.
 *
 * The message is normalised (whitespace runs collapsed, trimmed) and clipped to
 * {@link CLOSE_LABEL_MAX} characters with a single-character ellipsis, so a long
 * message can never produce an unreadable button name. Straight and typographic
 * DOUBLE quotes inside the message are folded to a typographic apostrophe: they
 * would otherwise be indistinguishable from the “…” delimiters, and a name like
 * `Dismiss "He said "hi""` cannot be parsed by ear. Apostrophes pass through.
 *
 * The label is computed synchronously from the caller's message — it must NOT
 * depend on the deferred live-region population, or the button would be
 * unnamed for the first task after mount.
 *
 * Clipping is by code point, which keeps surrogate pairs intact but can still
 * split a multi-code-point grapheme cluster (a ZWJ emoji sequence). Segmenting
 * properly would need Intl.Segmenter for a cosmetic edge case in a button name;
 * not worth the API surface.
 */
function closeButtonLabel(message: string): string {
  // String() rather than a bare cast: `message` is typed, but a runtime caller
  // can still pass a non-string and a throw here would break show() entirely.
  const flat = String(message ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!flat) return CLOSE_LABEL_FALLBACK;
  // Clip by code point, not UTF-16 unit — slicing mid-surrogate would leave a
  // lone surrogate (an emoji rendered as U+FFFD) in the accessible name.
  const chars = Array.from(flat);
  const clipped =
    chars.length > CLOSE_LABEL_MAX
      ? `${chars.slice(0, CLOSE_LABEL_MAX).join('').trimEnd()}…`
      : flat;
  return `Dismiss “${clipped.replace(/["“”]/g, '’')}”`;
}

/**
 * Sources of regions that currently hold at least one live toast. Each entry
 * returns its toaster's container while that toaster has toasts, and `null`
 * otherwise. Set order is registration order, which is NOT visual order — see
 * {@link liveRegions}, which sorts by DOM position instead.
 */
const liveRegionSources = new Set<() => HTMLElement | null>();

/** Cleanup for the single shared F6 listener; `null` while no toast is live. */
let f6Cleanup: (() => void) | null = null;

/**
 * The currently-visible notification regions, in DOM order.
 *
 * Deliberately not Set-insertion order: a toaster is removed from
 * `liveRegionSources` when its last toast goes and re-added when a new one
 * arrives, so a toaster that empties and refills moves to the END of the Set.
 * F6 would then visit regions in an order unrelated to what the user sees.
 *
 * Also prunes stale entries — a region can be torn out of the DOM without
 * `destroy()` (an SPA clearing `document.body` while sticky toasts are live),
 * which would otherwise keep the F6 listener registered forever.
 */
function liveRegions(): HTMLElement[] {
  const regions: HTMLElement[] = [];
  let pruned = false;
  for (const source of [...liveRegionSources]) {
    const el = source();
    if (el?.isConnected) regions.push(el);
    else {
      liveRegionSources.delete(source);
      pruned = true;
    }
  }
  if (pruned) syncF6Listener();
  return regions.sort((a, b) =>
    a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1
  );
}

/**
 * First focusable control in `region` that belongs to a toast which is not on
 * its way out. Focusing a control inside a leaving toast would tear down under
 * the user a moment later and bounce focus a second time.
 */
function firstLiveControl(region: HTMLElement): HTMLElement | null {
  const live = region.querySelectorAll<HTMLElement>(
    '.ui-toast:not([data-state="leaving"])'
  );
  for (const el of live) {
    const control = getFirstFocusable(el);
    if (control) return control;
  }
  return null;
}

/**
 * F6 handler — move focus into the notifications region.
 *
 * The region is `tabindex="-1"` and portaled to the end of `<body>`, so without
 * a shortcut a keyboard or screen-reader user must Tab across the whole page to
 * reach a toast (and an auto-dismissing one is long gone by then). F6 is the
 * ARIA APG convention for cycling panes, so when focus is already inside a
 * region this advances to the next one that has live toasts, wrapping back to
 * the same region when it is the only one. That wrap is a no-op if focus is
 * already on the element it targets, in which case the key is left to the
 * browser (see the preventDefault note below).
 *
 * Known interaction — FocusTrap: `@pithyjs/core`'s focus trap intercepts Tab on
 * keydown and has no `focusin` re-capture, so once F6 has moved focus to a
 * toast control outside an open dialog, a subsequent Tab walks out of the modal.
 * F6 is deliberately NOT suppressed while a trap is active: a user who gets an
 * error toast while inside a modal is exactly who needs to reach it. Tracked as
 * a FocusTrap fix in docs/BACKLOG.md.
 */
function focusNotificationRegion(event: KeyboardEvent): void {
  const regions = liveRegions();
  // Nothing to focus → leave the browser's native F6 (pane cycling) alone.
  if (regions.length === 0) return;
  const before = document.activeElement;
  const from = regions.findIndex(r => r.contains(before));
  const target = regions[from === -1 ? 0 : (from + 1) % regions.length];
  // The region itself is focusable (tabindex="-1"), so this always lands
  // somewhere — never back on <body>.
  (firstLiveControl(target) ?? target).focus();
  // Consume the key only if focus actually moved. It does not when the press
  // was already on the element we target (a single region, focus on its first
  // control) or when the element refuses focus — swallowing F6 there would make
  // the browser's native pane-cycling dead for as long as any toast is on
  // screen, which is a worse trade than one wasted keypress.
  if (document.activeElement !== before) event.preventDefault();
}

/**
 * Register/unregister the single shared F6 listener on the 0 ⇄ ≥1 live-toast
 * transition. One listener for the whole module, not one per toaster: several
 * regions can coexist (`createToaster()` instances each add one) and N
 * listeners would all fire on the same F6 and fight over focus.
 *
 * Deliberately NOT guarded against text entry: F6 is not a text-entry key, and
 * skipping it while an input has focus would defeat the primary use case — a
 * user typing in a form who receives an error toast is exactly who needs to
 * reach it.
 */
function syncF6Listener(): void {
  // SSR: `toast` is constructed at import time, so `document` is never touched
  // unguarded (matching createToaster()/ensureContainer()/Toast()).
  if (typeof document === 'undefined') return;
  const wanted = liveRegionSources.size > 0;
  if (wanted && !f6Cleanup) {
    // preventDefault is decided inside the handler, which consumes the key only
    // when focus actually moved — an unconditional one here would swallow the
    // browser's native F6 on a press that focuses nothing.
    f6Cleanup = onKeyboardShortcut('F6', focusNotificationRegion, {
      preventDefault: false,
    });
  } else if (!wanted && f6Cleanup) {
    f6Cleanup();
    f6Cleanup = null;
  }
}

/**
 * Toast's supported variants — the shared feedback-tone vocabulary minus `tip`
 * (a docs-aside suggestion tone; transient status uses `success`). Derived from
 * TONES rather than restated, so a tone added to the foundation can never be
 * type-legal here while the runtime check rejects it.
 */
const TOAST_VARIANTS: readonly ToastVariant[] = TONES.filter(
  (t): t is ToastVariant => t !== 'tip'
);

/** @codexApi {"parent":"pithy.ui-kit.toast","name":"ToastVariant","stability":"stable","signature":"type ToastVariant = 'info' | 'success' | 'warning' | 'danger'"} */
export type ToastVariant = Exclude<Tone, 'tip'>;

/** @codexApi {"parent":"pithy.ui-kit.toast","name":"ToastAction","stability":"stable","signature":"interface ToastAction"} */
export interface ToastAction {
  /** Button label, e.g. "Undo". */
  label: string;
  /** Runs on click; the toast is dismissed immediately after. */
  onClick: () => void;
}

/** @codexApi {"parent":"pithy.ui-kit.toast","name":"ToastOptions","stability":"stable","signature":"interface ToastOptions"} */
export interface ToastOptions {
  /** The notification text. */
  message: string;
  /** Semantic variant — drives icon, accent color, and live-region politeness (default: "info"). */
  variant?: ToastVariant;
  /**
   * Auto-dismiss delay in ms. `0` makes the toast sticky. Omitted, it defaults
   * to 5000 — or to sticky when `action` is set, so an Undo/Retry control
   * cannot time out (WCAG 2.2.1). An explicit value is always honoured as
   * given, including an explicit `5000` alongside an action.
   */
  duration?: number;
  /** Optional action button (ghost) — runs its handler then dismisses. */
  action?: ToastAction;
  /** Show the X close button (default: true). */
  dismissible?: boolean;
}

/** Options for the variant sugar methods — everything except `message`/`variant`. */
/** @codexApi {"parent":"pithy.ui-kit.toast","name":"ToastSugarOptions","stability":"stable","signature":"type ToastSugarOptions = Omit<ToastOptions, 'message' | 'variant'>"} */
export type ToastSugarOptions = Omit<ToastOptions, 'message' | 'variant'>;

/** @codexApi {"parent":"pithy.ui-kit.toast","name":"Toaster","stability":"stable","signature":"interface Toaster"} */
export interface Toaster {
  /** Show a toast; returns its id (usable with `dismiss`). */
  show(options: ToastOptions): string;
  /** Sugar for `show({ variant: 'success' })`. */
  success(message: string, options?: ToastSugarOptions): string;
  /** Sugar for `show({ variant: 'danger' })`. */
  error(message: string, options?: ToastSugarOptions): string;
  /** Sugar for `show({ variant: 'warning' })`. */
  warning(message: string, options?: ToastSugarOptions): string;
  /** Sugar for `show({ variant: 'info' })`. */
  info(message: string, options?: ToastSugarOptions): string;
  /** Dismiss a single toast by id. */
  dismiss(id: string): void;
  /** Dismiss every visible toast. */
  dismissAll(): void;
  /** Tear down the toaster: clear timers, remove listeners, and detach the container. */
  destroy(): void;
}

/**
 * Announced severity prefix, defaulting to the shared TONE_LABEL. `danger` is
 * overridden to "Error" because the public API method is `toast.error()` — the
 * spoken severity must match what the caller asked for, and a design-token
 * colour name ("Danger") should not surface in user-facing a11y copy.
 */
const TOAST_LABEL: Record<ToastVariant, string> = {
  ...(TONE_LABEL as Record<ToastVariant, string>),
  danger: 'Error',
};

/** Which variants announce assertively (role=alert / aria-live=assertive) vs
 *  politely (role=status / aria-live=polite). Toast-specific policy. */
const ASSERTIVE: Record<ToastVariant, boolean> = {
  info: false,
  success: false,
  warning: true,
  danger: true,
};

interface ToastRecord {
  id: string;
  el: HTMLElement;
  /** Resolved close-button accessible name — kept so a later toast with the
   *  same message can pick an ordinal that is not already taken. */
  closeLabel: string;
  duration: number;
  remaining: number;
  startTs: number;
  timer: ReturnType<typeof setTimeout> | null;
  exitTimer: ReturnType<typeof setTimeout> | null;
  leaving: boolean;
  visible: boolean;
  text: HTMLElement | null;
  onEnd: ((e: Event) => void) | null;
  cleanups: Array<() => void>;
}

/**
 * Create an isolated toaster. Each instance owns its own container and
 * timers, so instances never share state — this is what tests use to avoid
 * leaking through the shared `toast` singleton.
 *
 * @returns A {@link Toaster} with `show`/sugar/`dismiss`/`dismissAll`/`destroy`.
 */
/** @codexApi {"parent":"pithy.ui-kit.toast","name":"createToaster","stability":"stable","signature":"() => Toaster"} */
export function createToaster(): Toaster {
  const records = new Map<string, ToastRecord>();
  let container: HTMLElement | null = null;
  let pointerInside = false;
  let focusInside = false;
  let visibility: IntersectionObserver | null = null;
  let resizing: ResizeObserver | null = null;
  let follow = true;
  let lastTop = 0;
  let revealPending = false;

  const isPaused = () => pointerInside || focusInside;

  const scheduleTimer = (rec: ToastRecord): void => {
    if (rec.duration <= 0 || rec.leaving || !rec.visible || isPaused()) return;
    // Idempotency guard (F1): never leave a previous timer pending. Without
    // this, an unmatched resume (a stray pointerleave/focusout with no prior
    // enter/focusin) would overwrite rec.timer and orphan the old setTimeout.
    if (rec.timer != null) {
      clearTimeout(rec.timer);
      rec.timer = null;
    }
    if (rec.remaining <= 0) {
      dismiss(rec.id);
      return;
    }
    rec.startTs = Date.now();
    rec.timer = setTimeout(() => dismiss(rec.id), rec.remaining);
  };

  const pauseTimer = (rec: ToastRecord): void => {
    if (rec.timer == null) return;
    clearTimeout(rec.timer);
    rec.timer = null;
    rec.remaining = Math.max(0, rec.remaining - (Date.now() - rec.startTs));
  };

  const pauseTimers = (): void => {
    for (const rec of records.values()) pauseTimer(rec);
  };

  const isFollowing = (): boolean =>
    !container ||
    container.scrollTop + container.clientHeight >= container.scrollHeight - 1;

  const syncScrollable = (): void => {
    if (!container) return;
    const overflows = container.scrollHeight > container.clientHeight;
    container.toggleAttribute('data-scrollable', overflows);
    if (!overflows) {
      follow = true;
      lastTop = 0;
    }
  };

  const onScroll = (): void => {
    if (!container) return;
    const top = container.scrollTop;
    if (isFollowing()) follow = true;
    else if (top < lastTop) {
      follow = false;
      revealPending = false;
    }
    lastTop = top;
  };

  const revealNewest = (): void => {
    if (!container || !follow) return;
    if (focusInside) {
      revealPending = true;
      return;
    }
    revealPending = false;
    container.scrollTop = container.scrollHeight;
    lastTop = container.scrollTop;
  };

  const onResize = (): void => {
    syncScrollable();
    if (!isFollowing()) revealNewest();
  };

  const seen = (entry: IntersectionObserverEntry): boolean => {
    if (!entry.isIntersecting) return false;
    const height = entry.boundingClientRect.height;
    const line = parseFloat(getComputedStyle(entry.target).lineHeight);
    const needed = Math.min(height, Number.isFinite(line) ? line : height) / 2;
    return entry.intersectionRect.height >= needed;
  };

  const onVisibility = (entries: IntersectionObserverEntry[]): void => {
    for (const entry of entries) {
      const rec = [...records.values()].find(r => r.text === entry.target);
      if (!rec) continue;
      const visible = seen(entry);
      if (visible === rec.visible) continue;
      rec.visible = visible;
      if (rec.visible) scheduleTimer(rec);
      else pauseTimer(rec);
    }
  };

  const resumeTimers = (): void => {
    for (const rec of records.values()) scheduleTimer(rec);
  };

  const onPointerEnter = () => {
    pointerInside = true;
    pauseTimers();
  };
  const onPointerLeave = () => {
    pointerInside = false;
    if (!isPaused()) resumeTimers();
  };
  const onFocusIn = () => {
    focusInside = true;
    pauseTimers();
  };
  const onFocusOut = (e: FocusEvent) => {
    // focusout bubbles, so it also fires when focus moves between toasts.
    const related = e.relatedTarget as Node | null;
    if (related && container?.contains(related)) return;
    focusInside = false;
    if (revealPending) revealNewest();
    if (!isPaused()) resumeTimers();
  };

  /** This toaster's region while it has live toasts — the F6 registry's view. */
  const liveRegionSource = (): HTMLElement | null =>
    records.size > 0 ? container : null;

  /** Keep this toaster's entry in the shared F6 registry in step with `records`. */
  const syncF6Registration = (): void => {
    if (records.size > 0) liveRegionSources.add(liveRegionSource);
    else liveRegionSources.delete(liveRegionSource);
    syncF6Listener();
  };

  const releaseContainer = (): void => {
    for (const rec of [...records.values()]) teardown(rec);
    if (container) {
      container.removeEventListener('pointerenter', onPointerEnter);
      container.removeEventListener('pointerleave', onPointerLeave);
      container.removeEventListener('focusin', onFocusIn);
      container.removeEventListener('focusout', onFocusOut);
      container.removeEventListener('scroll', onScroll);
      container.remove();
      container = null;
    }
    visibility?.disconnect();
    visibility = null;
    resizing?.disconnect();
    resizing = null;
    if (typeof window !== 'undefined') {
      window.removeEventListener('resize', onResize);
    }
    pointerInside = false;
    focusInside = false;
    follow = true;
    lastTop = 0;
    revealPending = false;
  };

  const ensureContainer = (): HTMLElement | null => {
    if (typeof document === 'undefined') return null;
    if (container && container.isConnected) return container;
    if (container) releaseContainer();
    const el = document.createElement('div');
    el.className = 'ui-toast-region';
    el.setAttribute('role', 'region');
    // A region landmark needs a UNIQUE accessible name. A real app has one
    // toaster (the shared singleton) → "Notifications". Additional toasters
    // (e.g. isolated test instances) each add another region to the same
    // document, so number the extras to avoid duplicate-named landmarks.
    const regionCount = document.querySelectorAll('.ui-toast-region').length;
    el.setAttribute(
      'aria-label',
      regionCount === 0 ? 'Notifications' : `Notifications ${regionCount + 1}`
    );
    el.setAttribute('tabindex', '-1');
    // Expose the F6 affordance programmatically, not just in prose docs, so AT
    // can announce how to reach the region.
    el.setAttribute('aria-keyshortcuts', 'F6');
    el.addEventListener('pointerenter', onPointerEnter);
    el.addEventListener('pointerleave', onPointerLeave);
    el.addEventListener('focusin', onFocusIn);
    el.addEventListener('focusout', onFocusOut);
    el.addEventListener('scroll', onScroll);
    document.body.appendChild(el);
    container = el;
    if (typeof IntersectionObserver === 'function') {
      visibility = new IntersectionObserver(onVisibility, {
        root: el,
        threshold: Array.from({ length: 101 }, (_, i) => i / 100),
      });
    }
    if (typeof ResizeObserver === 'function') {
      resizing = new ResizeObserver(onResize);
      resizing.observe(el);
    }
    window.addEventListener('resize', onResize);
    return el;
  };

  const teardown = (rec: ToastRecord): void => {
    // A real browser fires `transitionend` once per animated property
    // (opacity + transform), so this can be invoked twice — delete from
    // `records` first so the guard trips on the second call.
    if (!records.has(rec.id)) return;
    const order = [...records.keys()];
    const pos = order.indexOf(rec.id);
    records.delete(rec.id);
    if (rec.timer != null) {
      clearTimeout(rec.timer);
      rec.timer = null;
    }
    if (rec.exitTimer != null) {
      clearTimeout(rec.exitTimer);
      rec.exitTimer = null;
    }
    if (rec.onEnd) {
      rec.el.removeEventListener('transitionend', rec.onEnd);
      rec.onEnd = null;
    }
    const hadFocus = rec.el.contains(document.activeElement);
    for (const fn of rec.cleanups) fn();
    if (rec.text) visibility?.unobserve(rec.text);
    resizing?.unobserve(rec.el);
    rec.el.remove();
    syncScrollable();
    if (hadFocus) {
      // Move focus to the nearest still-present toast (successor first, then
      // predecessor) so a keyboard user keeps their place in the stack;
      // skip toasts that are themselves leaving.
      let neighbour: ToastRecord | undefined;
      for (let d = 1; d < order.length && !neighbour; d++) {
        for (const j of [pos + d, pos - d]) {
          const other =
            j >= 0 && j < order.length ? records.get(order[j]) : undefined;
          if (other && !other.leaving) {
            neighbour = other;
            break;
          }
        }
      }
      const fallback: HTMLElement | null =
        neighbour?.el.querySelector<HTMLElement>('.ui-toast-close') ??
        // The toast root has no tabindex; land on the container (tabindex=-1)
        // rather than a non-focusable div so focus never escapes to <body>.
        container;
      if (
        fallback &&
        fallback.isConnected &&
        typeof fallback.focus === 'function'
      ) {
        fallback.focus();
      }
    }
    // The last toast may have just gone — drop the F6 listener if so.
    syncF6Registration();
  };

  function dismiss(id: string): void {
    const rec = records.get(id);
    if (!rec || rec.leaving) return;
    if (rec.timer != null) {
      clearTimeout(rec.timer);
      rec.timer = null;
    }
    rec.leaving = true;
    rec.el.setAttribute('data-state', 'leaving');
    const onEnd = (e: Event) => {
      if (e.target === rec.el) teardown(rec);
    };
    rec.onEnd = onEnd;
    rec.el.addEventListener('transitionend', onEnd);
    rec.exitTimer = setTimeout(() => teardown(rec), exitTimeout(rec.el));
  }

  function dismissAll(): void {
    for (const id of [...records.keys()]) dismiss(id);
  }

  function show(options: ToastOptions): string {
    const id = `toast-${++seq}`;
    const host = ensureContainer();
    if (!host) return id;

    const {
      message,
      variant: rawVariant = 'info',
      action,
      dismissible = true,
    } = options;
    const hasAction = action != null;

    // WCAG 2.2.1 (Timing Adjustable). A toast carrying an action (Undo/Retry)
    // must not time out on its own: the region sits at the end of <body>, so a
    // keyboard or screen-reader user needs many Tab presses — or F6 — to reach
    // it, and pause-on-hover/focus only helps once they have arrived. Of
    // 2.2.1's exceptions the only one a toast can satisfy without extra UI is
    // "Turn off" (no time limit); the "Extend" path requires warning the user
    // and offering an extension, which a toast has no affordance for, so a
    // longer floor would not conform either. The trigger is "the caller omitted
    // `duration`", not "duration is falsy" — an explicit value always wins,
    // including an explicit 5000, an explicit 0, and an invalid negative (which
    // keeps its existing invalid → default fallback rather than becoming sticky).
    const rawDuration =
      options.duration ?? (hasAction ? STICKY_DURATION : DEFAULT_DURATION);

    const variant = resolveTone<ToastVariant>(rawVariant, {
      valid: TOAST_VARIANTS,
      component: '[Toast]',
      noun: 'variant',
    });
    // A negative duration is invalid (it must not silently become sticky) — only
    // an explicit 0 is the sticky sentinel. Invalid → default.
    const validDuration = Number.isFinite(rawDuration) && rawDuration >= 0;
    const duration = validDuration ? rawDuration : DEFAULT_DURATION;

    if (import.meta.env?.DEV) {
      if (!message?.trim()) {
        console.warn('[Toast] `message` is required for an accessible toast.');
      }
      // Invalid variants are reported by resolveTone().
      if (!validDuration) {
        console.warn(
          `[Toast] Invalid duration: "${rawDuration}". Expected a non-negative finite number (0 = sticky). Falling back to ${DEFAULT_DURATION}.`
        );
      }
    }

    const assertive = ASSERTIVE[variant];
    const roleAttr = assertive ? 'alert' : 'status';
    const liveAttr = assertive ? 'assertive' : 'polite';
    const actionLabel = action?.label ?? '';
    const onAction = () => {
      try {
        action?.onClick();
      } finally {
        dismiss(id);
      }
    };
    const onClose = () => dismiss(id);
    // Bound through the template's scope (like `actionLabel`), never spliced
    // into the template source: attribute values here are JS expressions the
    // compiler evaluates, so concatenating a caller message into one would let
    // a quote in that message break out of the string literal.
    //
    // Two toasts can legitimately carry the SAME message ("Upload failed"
    // twice), which would put two identically-named buttons on screen — exactly
    // the ambiguity this label exists to remove. Collisions are resolved with a
    // trailing ordinal against the labels currently in use. Only LIVE records
    // are consulted, so a dismissed toast never holds "(2)" hostage, and
    // existing toasts keep the name they were announced with — renaming a
    // button under a screen-reader user mid-read would be worse than the clash.
    const baseLabel = closeButtonLabel(message);
    const taken = new Set([...records.values()].map(r => r.closeLabel));
    let closeLabel = baseLabel;
    for (let n = 2; taken.has(closeLabel); n++) {
      closeLabel = `${baseLabel} (${n})`;
    }

    // Declared for the template below; <Icon>'s teardown rides on tpl.destroy().
    const toneIcon = TONE_ICON[variant];

    const rootRef = refSignal<HTMLElement>();
    const bodyRef = refSignal<HTMLDivElement>();

    // The live region is scoped to the MESSAGE (.ui-toast-body), not the toast
    // root: per the ARIA Alert pattern an alert/status region should hold only
    // the message, never interactive controls. Keeping role/aria-live off the
    // root means the action/close buttons (siblings below) are NOT swept into
    // the announcement (role=status/alert imply aria-atomic, which would
    // otherwise read the button chrome aloud). The body is rendered empty and
    // populated after mount (see below) so the insertion is announced.
    const tpl = html`
      <div
        class="ui-toast"
        [id]="id"
        [data-variant]="variant"
        [data-state]="'visible'"
        @ref="rootRef"
      >
        <span class="ui-toast-icon" aria-hidden="true">
          <Icon name="toneIcon" size="'sm'" decorative="true" />
        </span>
        <div class="ui-toast-content">
          <div
            class="ui-toast-body"
            [role]="roleAttr"
            [aria-live]="liveAttr"
            aria-atomic="true"
            @ref="bodyRef"
          ></div>
          <Button
            class="ui-toast-action"
            @if="hasAction"
            variant="'ghost'"
            size="'sm'"
            onClick="onAction"
            text="actionLabel"
          />
        </div>
        <IconButton
          class="ui-toast-close"
          @if="dismissible"
          icon="'close'"
          ariaLabel="closeLabel"
          size="'sm'"
          onClick="onClose"
        />
      </div>
    `;

    const el = rootRef();
    const bodyEl = bodyRef();
    // Defensive: if the refs never resolved, tear the template down so its
    // reactive bindings don't leak (F2), then bail.
    if (!el || !bodyEl) {
      tpl.destroy();
      return id;
    }
    const cleanups: Array<() => void> = [() => tpl.destroy()];

    host.appendChild(tpl.el);

    // A11y (#1): the live region (.ui-toast-body) is now in the DOM but EMPTY.
    // Populate it on the next task so a screen reader observes a live-region
    // MUTATION and announces it — a region attached with its content already
    // inside is frequently not announced (worst for role=status/polite). A
    // visually-hidden severity prefix speaks the tone, since the icon is
    // decorative.
    const announce = setTimeout(() => {
      // Skip if the toast was dismissed before this task ran — a leaving toast
      // is still connected during its exit animation, so populating it here
      // would announce a message that's already disappearing.
      const current = records.get(id);
      if (!bodyEl.isConnected || !current || current.leaving) return;
      const prefix = document.createElement('span');
      prefix.className = 'u-sr-only';
      prefix.textContent = `${TOAST_LABEL[variant]}: `;
      const text = Text({ size: 'sm', text: message });
      cleanups.push(text.destroy);
      bodyEl.append(prefix, text.el);
      if (text.el instanceof HTMLElement) {
        current.text = text.el;
        visibility?.observe(text.el);
      } else {
        current.visible = true;
        scheduleTimer(current);
      }
      syncScrollable();
      revealNewest();
    }, 0);
    cleanups.push(() => clearTimeout(announce));

    const rec: ToastRecord = {
      id,
      el,
      closeLabel,
      duration,
      remaining: duration,
      startTs: Date.now(),
      timer: null,
      exitTimer: null,
      leaving: false,
      visible: visibility === null,
      text: null,
      onEnd: null,
      cleanups,
    };
    records.set(id, rec);
    resizing?.observe(el);
    syncScrollable();
    scheduleTimer(rec);
    // First live toast → the shared F6 listener goes on.
    syncF6Registration();
    return id;
  }

  const sugar =
    (variant: ToastVariant) =>
    (message: string, opts?: ToastSugarOptions): string =>
      show({ ...opts, message, variant });

  function destroy(): void {
    releaseContainer();
    // teardown() already syncs per record; this also covers destroy() on an
    // empty toaster, so no F6 listener can survive a destroyed toaster.
    syncF6Registration();
  }

  return {
    show,
    success: sugar('success'),
    error: sugar('danger'),
    warning: sugar('warning'),
    info: sugar('info'),
    dismiss,
    dismissAll,
    destroy,
  };
}

/**
 * Shared toaster singleton. Import and call directly for app-wide
 * notifications: `toast.success('Saved')`. Tests should prefer
 * {@link createToaster} to avoid shared global state.
 */
/** @codexApi {"parent":"pithy.ui-kit.toast","name":"toast","stability":"stable","signature":"Toaster"} */
export const toast: Toaster = createToaster();

/**
 * Declarative bridge to the imperative API — shows a toast via the shared
 * {@link toast} singleton on construction and dismisses it on `destroy`.
 * It returns the standard `{ el, destroy }` component handle (with an empty
 * fragment, since the toast portals to the shared region). Most call sites
 * should use the imperative `toast.*` methods directly.
 *
 * @param options - Same shape as {@link ToastOptions}.
 * @returns `{ el, destroy }` — an empty fragment and a dismiss callback.
 */
/** @codexApi {"parent":"pithy.ui-kit.toast","name":"Toast","stability":"stable","signature":"(options: ToastOptions) => { el: DocumentFragment; destroy: () => void }"} */
export function Toast(options: ToastOptions): {
  el: DocumentFragment;
  destroy: () => void;
} {
  const el =
    typeof document !== 'undefined'
      ? document.createDocumentFragment()
      : ({} as DocumentFragment);
  const id = toast.show(options);
  return {
    el,
    destroy: () => toast.dismiss(id),
  };
}
