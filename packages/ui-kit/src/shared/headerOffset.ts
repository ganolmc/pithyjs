/** @codex { "id": "pithy.ui-kit.shared-header-offset", "title": "Sticky Header Offset", "category": "runtime", "risk": "medium" } */

/**
 * Sticky-header offset publishing.
 *
 * A sticky header covers the top of the viewport, so anything that scrolls an
 * element to the top — an in-page anchor, `scrollIntoView()`, a table of
 * contents, browser find-on-page restoration — lands *underneath* it unless the
 * scroll is inset by the header's height.
 *
 * The header cannot be measured in CSS: its height varies with density, an
 * announcement bar, and link wrapping at narrow widths. So a sticky header
 * measures itself and publishes the result on the document element as
 * `--app-header-offset`, which anything needing to clear it can read. The `0px`
 * fallback means a layout with no sticky header needs no special casing.
 *
 * ## What this deliberately does NOT do
 *
 * It does not overwrite a `scroll-padding-block-start` the app already set.
 * Writing one inline beats the app's own stylesheet at every specificity, for
 * the header's whole lifetime — so an app that sets a larger value on purpose
 * (a fixed toolbar or announcement strip that is not inside the `nav`) would
 * silently start landing its anchors under that extra chrome. Scroll padding is
 * therefore managed only when the document has none of its own; an app with its
 * own value keeps it, and can opt into header-awareness by writing
 * `calc(var(--app-header-offset, 0px) + …)` itself.
 *
 * ## Multiple publishers
 *
 * Ownership is shared, not per-caller: publishers are refcounted and the tallest
 * wins. Restoring each caller's individually captured value on teardown is wrong
 * whenever two exist at once — an announcement banner alongside a navbar, or an
 * HMR swap where the outgoing header is destroyed *after* the incoming one has
 * published — because the departing publisher would restore the empty value it
 * captured and blank what the live one just set. The document baseline is
 * captured once, on the first publish, and restored once, when the last
 * publisher goes away.
 *
 * @group shared
 */

/** Custom property carrying the measured height of the sticky app header. */
/** @codexApi {"parent":"pithy.ui-kit.shared-header-offset","name":"HEADER_OFFSET_PROPERTY","stability":"internal","signature":"'--app-header-offset'"} */
export const HEADER_OFFSET_PROPERTY = '--app-header-offset';

/** Live publishers and their last measured heights. */
const publishers = new Map<HTMLElement, number>();

/** Document state as it was before the first publisher touched it. */
let baseline: { offset: string; scrollPadding: string } | null = null;

/**
 * True when this module — rather than the app's own CSS — is responsible for
 * `scroll-padding-block-start`. Decided once, at first publish.
 */
let ownsScrollPadding = false;

/** Values a UA reports for "the author set no scroll padding". */
const UNSET_SCROLL_PADDING = new Set(['', 'auto', '0px', '0']);

function applyToDocument(): void {
  const root = document.documentElement;

  if (publishers.size === 0) {
    if (baseline) {
      if (baseline.offset) {
        root.style.setProperty(HEADER_OFFSET_PROPERTY, baseline.offset);
      } else {
        root.style.removeProperty(HEADER_OFFSET_PROPERTY);
      }
      if (ownsScrollPadding) {
        root.style.scrollPaddingBlockStart = baseline.scrollPadding;
      }
    }
    baseline = null;
    ownsScrollPadding = false;
    return;
  }

  // The tallest publisher is the one actually covering the viewport top.
  let tallest = 0;
  for (const height of publishers.values()) {
    if (height > tallest) tallest = height;
  }

  root.style.setProperty(HEADER_OFFSET_PROPERTY, `${Math.round(tallest)}px`);
  if (ownsScrollPadding) {
    // The extra gap keeps the target off the header's edge; --space-md is the
    // "Friends" step, the same rhythm used between form fields.
    root.style.scrollPaddingBlockStart = `calc(var(${HEADER_OFFSET_PROPERTY}, 0px) + var(--space-md))`;
  }
}

/**
 * Publish `element`'s height as {@link HEADER_OFFSET_PROPERTY} on the document
 * element, keep it current as the header resizes, and manage the document's
 * scroll padding when the app has not set its own.
 *
 * The first measurement waits until `element` is actually in the document.
 * Callers construct their header before mounting it, and a detached element
 * measures 0 — publishing that would announce "there is no header", which is
 * worse than publishing nothing: the `0px` fallback already covers the
 * no-header case, whereas a real `0px` value overrides whatever else is there.
 *
 * @returns a cleanup function removing this publisher.
 */
/** @codexApi {"parent":"pithy.ui-kit.shared-header-offset","name":"publishHeaderOffset","stability":"internal","signature":"(element: HTMLElement) => () => void"} */
export function publishHeaderOffset(element: HTMLElement): () => void {
  let released = false;
  let pending = 0;

  /**
   * At most ONE deferred re-measure is ever scheduled.
   *
   * The flag is set BEFORE calling `requestAnimationFrame`, and never cleared.
   * A test double (or a synchronous-rAF environment) invokes the callback
   * inline, so a guard based on the returned handle — assigned only after rAF
   * returns — is still unset while the callback runs: a detached element then
   * re-schedules from inside its own callback and blows the stack. Bounding it
   * to a single attempt makes that structurally impossible.
   *
   * Nothing is lost by not retrying further: the ResizeObserver below fires as
   * soon as the element is laid out, which is the general mounting path.
   */
  let retryScheduled = false;

  function schedulePostMount(): void {
    if (released || retryScheduled) return;
    if (typeof requestAnimationFrame !== 'function') return;
    retryScheduled = true;
    pending = requestAnimationFrame(() => {
      pending = 0;
      measureAndApply();
    });
  }

  function measureAndApply(): void {
    if (released) return;

    // Not mounted yet: a detached box is 0x0 and would publish a lie. Retry on
    // the next frame rather than guessing a height.
    if (!element.isConnected) {
      schedulePostMount();
      return;
    }

    const height = element.getBoundingClientRect().height;

    if (baseline === null) {
      const root = document.documentElement;
      baseline = {
        offset: root.style.getPropertyValue(HEADER_OFFSET_PROPERTY),
        scrollPadding: root.style.scrollPaddingBlockStart,
      };
      // Only take over scroll padding when the document has none of its own.
      ownsScrollPadding = UNSET_SCROLL_PADDING.has(
        getComputedStyle(root).scrollPaddingBlockStart.trim()
      );
    }

    publishers.set(element, height);
    applyToDocument();
  }

  measureAndApply();

  // Height changes with density, an announcement bar and link wrapping, so a
  // one-shot measurement goes stale on the first resize. This also covers the
  // detached case: the observer fires once the element is laid out.
  let observer: ResizeObserver | undefined;
  if (typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(measureAndApply);
    observer.observe(element);
  }

  return () => {
    released = true;
    if (pending && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(pending);
      pending = 0;
    }
    observer?.disconnect();
    publishers.delete(element);
    applyToDocument();
  };
}
