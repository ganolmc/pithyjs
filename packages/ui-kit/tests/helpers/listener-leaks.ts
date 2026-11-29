/**
 * A listener-leak detector for component `destroy()` tests.
 *
 * The component contract says `destroy()` removes every listener it added.
 * Asserting that by naming the listeners only proves the ones you remembered
 * to name; a listener added by a later change is exactly the one nobody writes
 * a test for. So this patches `EventTarget.prototype` for the duration of a
 * mount/destroy cycle and books every `addEventListener` against its matching
 * `removeEventListener`, whatever the target and whatever the type.
 *
 * A component that adds no listeners at all passes trivially today and starts
 * being covered the moment one is added.
 *
 * ## Self-removing registrations are not leaks
 *
 * Two idiomatic forms never call `removeEventListener` and are still correct:
 * `{ once: true }`, which the browser unregisters after it fires, and
 * `{ signal }`, which an `AbortController` unregisters on abort. Booking
 * removal solely through `removeEventListener` reported both as leaks with
 * nothing leaked — and a false red on a hygiene assertion does not get
 * investigated, it gets deleted. Neither is booked here.
 *
 * `{ once: true }` is dropped at ADD time rather than when it fires, because a
 * listener that is still armed at teardown is not a leak either: it is one
 * invocation the browser will run at most once and then forget.
 *
 * @example
 * ```ts
 * const leaks = await trackListenerLeaks(() => {
 *   const { el, destroy } = Donut({ ... });
 *   document.body.appendChild(el);
 *   destroy();
 * });
 * expect(leaks).toEqual([]);
 * ```
 */

interface ListenerRecord {
  target: EventTarget;
  type: string;
  listener: EventListenerOrEventListenerObject | null;
  capture: boolean;
  /** The `signal` it was registered with, if any. Aborted ⇒ already removed. */
  signal?: AbortSignal;
}

/** A listener that was added during the tracked window and never removed. */
export interface ListenerLeak {
  /** Event type, e.g. `"animationend"`. */
  type: string;
  /** Tag name (or constructor name) of the element it was attached to. */
  target: string;
  /** Whether it was registered in the capture phase. */
  capture: boolean;
}

/** Whether the browser will unregister this listener without being asked. */
function isSelfRemoving(
  options: boolean | AddEventListenerOptions | undefined
): boolean {
  return typeof options === 'object' && options?.once === true;
}

/** The `AbortSignal` the listener was registered with, if any. */
function signalOf(
  options: boolean | AddEventListenerOptions | undefined
): AbortSignal | undefined {
  return typeof options === 'object' ? options?.signal : undefined;
}

function normalizeCapture(
  options: boolean | AddEventListenerOptions | EventListenerOptions | undefined
): boolean {
  if (typeof options === 'boolean') return options;
  return options?.capture === true;
}

function describeTarget(target: EventTarget): string {
  if (typeof Element !== 'undefined' && target instanceof Element) {
    return target.tagName.toLowerCase();
  }
  if (target === globalThis) return 'globalThis';
  return target?.constructor?.name ?? 'EventTarget';
}

/**
 * Run `body` with `addEventListener`/`removeEventListener` instrumented and
 * report every listener that outlived it.
 *
 * The prototype patch is always undone, including when `body` throws.
 *
 * @param body - Mount the component, then destroy it, inside this callback.
 * @returns One entry per listener added but not removed. Empty is a pass.
 */
export async function trackListenerLeaks(
  body: () => void | Promise<void>
): Promise<ListenerLeak[]> {
  const proto = EventTarget.prototype;
  const originalAdd = proto.addEventListener;
  const originalRemove = proto.removeEventListener;
  const open: ListenerRecord[] = [];

  const indexOfRecord = (
    target: EventTarget,
    type: string,
    listener: EventListenerOrEventListenerObject | null,
    capture: boolean
  ): number =>
    open.findIndex(
      r =>
        r.target === target &&
        r.type === type &&
        r.listener === listener &&
        r.capture === capture
    );

  proto.addEventListener = function patchedAdd(
    this: EventTarget,
    type: string,
    listener: EventListenerOrEventListenerObject | null,
    options?: boolean | AddEventListenerOptions
  ): void {
    const capture = normalizeCapture(options);
    if (
      !isSelfRemoving(options) &&
      indexOfRecord(this, type, listener, capture) === -1
    ) {
      open.push({
        target: this,
        type,
        listener,
        capture,
        signal: signalOf(options),
      });
    }
    originalAdd.call(this, type, listener, options);
  };

  proto.removeEventListener = function patchedRemove(
    this: EventTarget,
    type: string,
    listener: EventListenerOrEventListenerObject | null,
    options?: boolean | EventListenerOptions
  ): void {
    const at = indexOfRecord(this, type, listener, normalizeCapture(options));
    if (at !== -1) open.splice(at, 1);
    originalRemove.call(this, type, listener, options);
  };

  try {
    await body();
  } finally {
    proto.addEventListener = originalAdd;
    proto.removeEventListener = originalRemove;
  }

  return (
    open
      // Checked at the END, not at add time: the point of an AbortController is
      // that `destroy()` aborts it, and that abort is the removal.
      .filter(r => r.signal?.aborted !== true)
      .map(r => ({
        type: r.type,
        target: describeTarget(r.target),
        capture: r.capture,
      }))
  );
}
