/** @codex
{
  "id": "pithy.ui-kit.table-of-contents",
  "title": "<TableOfContents> Docs Component",
  "category": "feature",
  "risk": "medium"
}
*/

import { CONTAINER_BREAKPOINTS } from '@pithyjs/design-system';

import { HEADER_OFFSET_PROPERTY } from '../../shared/headerOffset';
import {
  clampHeadingLevel,
  slugifyHeadingText,
  uniqueHeadingId,
} from '../../shared/section';

/**
 * How the heading container is located.
 *
 * - `string` — a CSS selector, resolved once at construction against `document`.
 * - `HTMLElement` — the element itself, for callers that already hold it (the
 *   `el` a `<Prose>` handle returned, for instance).
 * - `() => HTMLElement | null` — a getter, for callers whose container is built
 *   after the ToC (a router outlet, a lazily-mounted article).
 */
/** @codexApi {"parent":"pithy.ui-kit.table-of-contents","name":"TableOfContentsContainer","stability":"experimental","signature":"type TableOfContentsContainer = string | HTMLElement | (() => HTMLElement | null)"} */
export type TableOfContentsContainer =
  | string
  | HTMLElement
  | (() => HTMLElement | null);

/**
 * Default container selector.
 *
 * `.u-prose` is the design-system utility `<Prose>` applies to its root, so a
 * bare `<TableOfContents />` next to a `<Prose>` document works with no props.
 */
/** @codexApi {"parent":"pithy.ui-kit.table-of-contents","name":"DEFAULT_TOC_CONTAINER","stability":"experimental","signature":"'.u-prose'"} */
export const DEFAULT_TOC_CONTAINER = '.u-prose';

/** Default accessible name for the `<nav>` landmark. */
/** @codexApi {"parent":"pithy.ui-kit.table-of-contents","name":"DEFAULT_TOC_LABEL","stability":"experimental","signature":"'On this page'"} */
export const DEFAULT_TOC_LABEL = 'On this page';

/**
 * Viewport width at or above which the sticky rail is shown and the disclosure
 * is forced open.
 *
 * Read from the design system's `lg` breakpoint (64rem / 1024px), which lands
 * within a rounding error of the 997px Docusaurus uses for the same switch.
 *
 * SINGLE SOURCE OF TRUTH: this and the `@media` query in
 * `table-of-contents.scss` both derive from `design-system/layout/tokens.json`
 * — here through the generated `CONTAINER_BREAKPOINTS`, there through the
 * generated `$container-breakpoints` map. Neither side hard-codes `64rem`, so
 * the two cannot drift.
 *
 * A media query rather than the `@container` query used elsewhere in the kit,
 * for two reasons. It is a viewport-class decision — "is there room beside the
 * article for a persistent rail" — not a question about the component's own box,
 * whose width is set by whatever column the caller gives it. And a container query silently never
 * matches when no ancestor declares `container-type`, so a ToC dropped into a
 * plain layout would pick a mode by accident; the media query is correct with no
 * cooperation from the caller.
 *
 *
 * Module-local by design: nothing outside this file consumes it, and exporting
 * a constant no caller imports is dead public surface.
 */
const TOC_DISCLOSURE_BREAKPOINT = CONTAINER_BREAKPOINTS.lg;

/** @codexApi {"parent":"pithy.ui-kit.table-of-contents","name":"TableOfContentsProps","stability":"experimental","signature":"interface TableOfContentsProps"} */
export interface TableOfContentsProps {
  /**
   * Where the headings live. Defaults to `'.u-prose'` — the `<Prose>` article.
   * See {@link TableOfContentsContainer} for the accepted shapes.
   */
  container?: TableOfContentsContainer;
  /** Shallowest heading level to list, 1-6. Default `2` (h1 is the page title). */
  minLevel?: number;
  /** Deepest heading level to list, 1-6. Default `3`. */
  maxLevel?: number;
  /**
   * Accessible name for the `<nav>` landmark. Default `"On this page"`.
   *
   * A page may hold several `<nav>` elements (site header, docs sidebar, this);
   * the name is what lets a screen-reader user tell them apart, so it is always
   * set rather than being optional.
   */
  label?: string;
  /**
   * Animate the jump to a heading when a link is clicked. Default `true`.
   *
   * Always overridden by `prefers-reduced-motion: reduce`, which forces an
   * instant jump regardless of this value.
   */
  smoothScroll?: boolean;
  /** Extra class names appended after `ui-toc`. */
  class?: string;
  /** `id` for the `<nav>` (useful as a skip-link target). */
  id?: string;
}

/** One collected heading and the list link that points at it. */
interface TocEntry {
  heading: HTMLElement;
  link: HTMLAnchorElement;
  level: number;
  /** True when this component added `tabindex="-1"` and must remove it again. */
  addedTabindex: boolean;
}

/** Live observer state for one heading, kept out of the DOM. */
interface SpyState {
  intersecting: boolean;
  /**
   * Last known viewport-relative top. Negative = scrolled past.
   *
   * Starts at `+Infinity`, NOT 0: a heading the observer has not reported on
   * yet is at an unknown position, and 0 would read as "exactly at the viewport
   * top", making every unreported heading look scrolled-past and handing the
   * active state to the last one in the document.
   */
  top: number;
}

/**
 * Resolves the container prop to an element: a getter that returns nothing, a
 * selector that matches nothing and an invalid selector all yield `null`, which
 * the caller renders as the empty state.
 */
function resolveContainer(
  container: TableOfContentsContainer
): HTMLElement | null {
  if (typeof container === 'function') return container() ?? null;
  if (typeof container !== 'string') return container ?? null;
  try {
    return document.querySelector<HTMLElement>(container);
  } catch {
    // An invalid selector is an authoring error, not a crash.
    return null;
  }
}

/** `true` when the user has asked for reduced motion. */
function prefersReducedMotion(): boolean {
  // A capability check, not an SSR check: `matchMedia` is genuinely absent in
  // some embedded/test environments even where a `document` exists.
  if (typeof matchMedia !== 'function') {
    return false;
  }
  try {
    return matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

/**
 * Docs sidebar listing the headings of the current page, highlighting the one
 * the reader is at.
 *
 * Designed to sit beside a `<Prose>` document — `<Prose>` applies `.u-prose`,
 * which is this component's default container, so the pair needs no wiring.
 *
 * **It is an organism, not an atom.** It owns internal state (the active
 * entry), an `IntersectionObserver`, window listeners and composed markup that
 * it derives from the page rather than from props. It lives in the
 * `navigation` domain because it renders a `<nav>` landmark.
 *
 * **It derives its content from the page and takes no children.** There is no
 * slot: the list is a projection of the document, not authored markup.
 *
 * ### Heading ids
 * A heading that already has an `id` keeps it, always — that id may be the
 * target of links elsewhere. Headings without one are given a slug derived from
 * their text (see `slugifyHeadingText`), de-duplicated against both the slugs
 * this pass generated and ids already present in the document.
 *
 * ### Scroll-spy
 * Every listed heading is observed. On each batch the active entry is
 * recomputed from the **full** observer state rather than patched from the
 * delta, so overlapping and rapid-fire batches converge deterministically:
 * 1. If any heading intersects, the **first in document order** wins — with a
 *    tall viewport several headings are on screen and the reader is at the top
 *    one.
 * 2. Otherwise the **last heading scrolled past** the viewport top wins — the
 *    reader is inside that section's body.
 * 3. Otherwise the first heading, for the region above the first heading.
 *
 * An rAF-coalesced `scroll`/`resize` listener adds the bottom-of-page fallback:
 * the final heading can be too close to the document end ever to reach the top
 * of the viewport, so once the page bottoms out the last entry is forced
 * active. That check is gated on the document actually being scrollable, or a
 * page shorter than the viewport would permanently pin the last entry.
 *
 * **The bottom-of-page fallback takes precedence over the intersection pass.**
 * On a page with a tall footer that means the last entry wins as soon as the
 * document bottoms out, even if the reader has scrolled back to section one
 * without leaving the end of the document. That is deliberate: reaching the end
 * of the document is a stronger signal about where the reader is than any
 * heading position, and it is the only way the final entry can ever activate.
 *
 * ### Requirements and degradation
 * A `document` is **required** — the nav element is built eagerly, so there is
 * no DOM-less construction path. Under `@pithyjs/ssr`, which installs the DOM
 * globals, that requirement is already met. What *is* optional is
 * `IntersectionObserver`: without it the list still renders and still
 * navigates, and only the scroll-spy highlight is inert. `matchMedia`,
 * `requestAnimationFrame`, `history.pushState` and `scrollIntoView` are each
 * capability-checked at the point of use.
 *
 * @param props - {@link TableOfContentsProps}
 * @returns The `<nav>` element and its `destroy` teardown.
 *
 * @example Beside a `<Prose>` document — no configuration needed.
 * ```html
 * <TableOfContents />
 * <Prose as="'article'"><h2>Signals</h2><h3>Effects</h3></Prose>
 * ```
 *
 * @example An explicit container and heading range.
 * ```ts
 * const toc = TableOfContents({
 *   container: '#docs-body',
 *   minLevel: 2,
 *   maxLevel: 4,
 *   label: 'Contents',
 * });
 * ```
 *
 * @remarks
 * The document is scanned **once**, at construction. Mount the ToC after the
 * content it describes, and re-create it when the page navigates.
 */
/** @codexApi {"parent":"pithy.ui-kit.table-of-contents","name":"TableOfContents","stability":"experimental","signature":"(props?: TableOfContentsProps) => { el: HTMLElement; destroy: () => void }"} */
export function TableOfContents({
  container = DEFAULT_TOC_CONTAINER,
  minLevel = 2,
  maxLevel = 3,
  label = DEFAULT_TOC_LABEL,
  smoothScroll = true,
  class: className,
  id,
}: TableOfContentsProps = {}): { el: HTMLElement; destroy: () => void } {
  const disposers: Array<() => void> = [];

  const nav = document.createElement('nav');
  nav.classList.add('ui-toc');
  if (className) nav.classList.add(...className.split(/\s+/).filter(Boolean));
  if (id) nav.id = id;

  const trimmedLabel = label.trim() || DEFAULT_TOC_LABEL;
  nav.setAttribute('aria-label', trimmedLabel);

  // Clamp and order the level window so `maxLevel < minLevel` cannot silently
  // collect nothing.
  const lo = clampHeadingLevel(minLevel);
  const hi = clampHeadingLevel(maxLevel);
  const from = Math.min(lo, hi);
  const to = Math.max(lo, hi);

  const root = resolveContainer(container);
  if (!root && import.meta.env?.DEV) {
    console.warn(
      `[<TableOfContents>] No container matched ${
        typeof container === 'string'
          ? `"${container}"`
          : 'the supplied container'
      }. Rendering an empty table of contents.`
    );
  }

  const selector = Array.from(
    { length: to - from + 1 },
    (_, i) => `h${from + i}`
  ).join(',');
  const headings: HTMLElement[] = root
    ? Array.from(root.querySelectorAll<HTMLElement>(selector))
    : [];

  const entries: TocEntry[] = [];

  if (headings.length > 0) {
    const list = document.createElement('ul');
    list.className = 'ui-toc-list';
    // `.ui-toc-list` sets BOTH `list-style: none` and `display: flex`, and each
    // of those independently strips list semantics in Safari/VoiceOver. Without
    // the explicit role the "list, N items" announcement is lost — which is the
    // entire reason this is a list rather than a stack of links. Same fix, and
    // same reason, as Navbar's `ui-navbar-list`. axe does not flag it.
    list.setAttribute('role', 'list');

    const usedIds = new Set<string>();

    // One open `<li>` per level, so an h3 lands inside the h2 that precedes it
    // and an h3 with no preceding h2 stays at the top level.
    const openItemByLevel = new Map<number, HTMLLIElement>();

    for (const heading of headings) {
      const level = Number(heading.tagName.slice(1));

      if (!heading.id) {
        heading.id = uniqueHeadingId(
          slugifyHeadingText(heading.textContent ?? ''),
          usedIds,
          document
        );
      }
      usedIds.add(heading.id);

      const item = document.createElement('li');
      item.className = 'ui-toc-item';

      const link = document.createElement('a');
      link.className = 'ui-toc-link';
      link.setAttribute('href', `#${heading.id}`);
      link.dataset.level = String(level);
      link.textContent = (heading.textContent ?? '').trim();
      item.appendChild(link);

      // Find the nearest shallower open item; if there is none this heading is
      // a root entry (covers an orphan h3 before any h2).
      let parentList = list;
      for (let up = level - 1; up >= from; up -= 1) {
        const parentItem = openItemByLevel.get(up);
        if (parentItem) {
          let sublist = parentItem.querySelector<HTMLUListElement>(
            ':scope > ul.ui-toc-sublist'
          );
          if (!sublist) {
            sublist = document.createElement('ul');
            sublist.className = 'ui-toc-list ui-toc-sublist';
            // Same Safari/VoiceOver semantics loss as the root list — a nested
            // level that silently stops being a list defeats the depth
            // announcement this structure exists to provide.
            sublist.setAttribute('role', 'list');
            parentItem.appendChild(sublist);
          }
          parentList = sublist;
          break;
        }
      }
      parentList.appendChild(item);

      // This item is now the open ancestor for its level; anything deeper that
      // was open belongs to the previous branch.
      openItemByLevel.set(level, item);
      for (const deeper of Array.from(openItemByLevel.keys())) {
        if (deeper > level) openItemByLevel.delete(deeper);
      }

      entries.push({ heading, link, level, addedTabindex: false });
    }

    // NARROW-VIEWPORT DISCLOSURE.
    //
    // A persistent side rail is a desktop affordance. Below the `lg` breakpoint
    // there is no room for one beside the article, and every major docs site
    // reaches the same conclusion — Docusaurus ships separate desktop and mobile
    // components and hides the rail under 997px. Leaving the rail in place at
    // phone widths is what squeezed the article into a single-character column.
    //
    // The narrow presentation is a native <details>, so expand/collapse,
    // `aria-expanded`, keyboard operation and the AT announcement all come from
    // the platform rather than from hand-rolled ARIA. On wide viewports the
    // summary is hidden by CSS and the element is forced open, leaving exactly
    // the sticky rail that was there before.
    const disclosure = document.createElement('details');
    disclosure.classList.add('ui-toc-disclosure');

    const summary = document.createElement('summary');
    summary.classList.add('ui-toc-summary');
    summary.textContent = trimmedLabel;
    disclosure.appendChild(summary);

    disclosure.appendChild(list);
    nav.appendChild(disclosure);

    // `open` is driven from JS rather than CSS because a closed <details> hides
    // its content through UA behaviour that `display` cannot reliably override.
    const wide =
      typeof matchMedia === 'function'
        ? matchMedia(`(min-width: ${TOC_DISCLOSURE_BREAKPOINT})`)
        : undefined;

    const syncDisclosure = (): void => {
      // Open and non-collapsible when the rail is showing; collapsed by default
      // when it is not, so the reader meets the article rather than a wall of
      // links. Without a matchMedia (SSR, older engines) the element stays open,
      // which degrades to a plain visible list rather than to hidden content.
      disclosure.open = wide ? wide.matches : true;
    };
    syncDisclosure();

    if (wide?.addEventListener) {
      wide.addEventListener('change', syncDisclosure);
      disposers.push(() => wide.removeEventListener('change', syncDisclosure));
    }

    // Narrow only: collapse once the reader has chosen a destination, so the
    // article is not left behind an open list they must scroll past. Delegated
    // from the disclosure so it survives any later rebuild of the list.
    //
    // CAPTURE PHASE, and that is load-bearing. Collapsing removes the whole list
    // from the flow ABOVE the article, so doing it after the per-link handler
    // has scrolled pulls the target back up by the list's height and lands it
    // under the sticky header — the exact bug this component sets scroll-padding
    // to avoid. Capturing collapses first, so the scroll is computed against the
    // final layout. Modified clicks open elsewhere and must not collapse.
    const onDisclosureClick = (event: MouseEvent): void => {
      if (wide?.matches) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
        return;
      }
      if (event.button !== 0) return;
      // `closest` lives on Element, not Node. A hit-tested mouse click always
      // targets an Element — measured: clicking directly on a link's label
      // glyphs reports the <a>, never its child text node — but a synthetic
      // `textNode.dispatchEvent(...)` can target a Text node, where `closest`
      // is undefined and calling it would throw. Stepping up to parentElement
      // costs nothing and makes that unreachable.
      const node = event.target as Node | null;
      const target =
        node instanceof Element ? node : (node?.parentElement ?? null);
      if (target?.closest('.ui-toc-link')) disclosure.open = false;
    };
    disclosure.addEventListener('click', onDisclosureClick, true);
    disposers.push(() =>
      disclosure.removeEventListener('click', onDisclosureClick, true)
    );
  } else {
    // An empty table of contents is noise: it names a landmark that leads
    // nowhere and adds a dead focus stop for keyboard users. `hidden` resolves
    // to `display: none`, so the element is removed from layout AND from the
    // accessibility tree — it does NOT hold a space in the caller's layout. The
    // element is still returned so the `{ el, destroy }` handle contract holds
    // and the caller has something to mount unconditionally.
    nav.hidden = true;
    nav.setAttribute('data-empty', 'true');
  }

  /* ---------------------------------------------------------------- */
  /*  Active entry                                                     */
  /* ---------------------------------------------------------------- */

  let activeIndex = -1;

  /**
   * Entry pinned by a click, or `null` when the spy is free to decide.
   *
   * Released on the reader's next scroll INTENT — wheel, touch, or a scrolling
   * key — rather than on a `scroll` event. The smooth jump the click itself
   * triggers emits a stream of scroll events, so unpinning on those would
   * release the pin instantly and restore the bug. Input events are unambiguous:
   * the component never synthesises them.
   */
  let pinnedIndex: number | null = null;

  function setActive(index: number): void {
    if (index === activeIndex) return;
    if (activeIndex >= 0)
      entries[activeIndex]?.link.removeAttribute('aria-current');
    activeIndex = index;
    // `location`, not `page`: every link here points inside the current page.
    if (index >= 0)
      entries[index]?.link.setAttribute('aria-current', 'location');
  }

  /* ---------------------------------------------------------------- */
  /*  Scroll-spy                                                       */
  /* ---------------------------------------------------------------- */

  const spy = new Map<HTMLElement, SpyState>();
  for (const entry of entries) {
    spy.set(entry.heading, {
      intersecting: false,
      top: Number.POSITIVE_INFINITY,
    });
  }

  let disposed = false;

  /** `true` when the reader has hit the bottom of a genuinely scrollable page. */
  function atDocumentEnd(): boolean {
    const scrollHeight = document.documentElement?.scrollHeight ?? 0;
    const viewport = window.innerHeight;
    // A page that does not scroll has no "bottom" to reach; without this guard
    // a short page would pin the last entry forever.
    if (scrollHeight <= viewport + 1) return false;
    return window.scrollY + viewport >= scrollHeight - 1;
  }

  /**
   * Height of any sticky app header, as published by a sticky `<Navbar>`.
   *
   * The scroll-spy's notion of "scrolled past" has to agree with what the
   * reader can actually see. Measuring against the raw viewport top (0) counts
   * a heading as still-current while it sits hidden BEHIND the header, so the
   * marker trails the content by the header's height on every page that has
   * one. Read per call rather than cached: the header grows when an
   * announcement bar appears or its links wrap.
   */
  function headerOffset(): number {
    const root = document.documentElement;
    // Inline first: publishHeaderOffset() writes the property to root's inline
    // style, and reading it back from there is free. getComputedStyle() forces a
    // full style recalc, which resolveActive() would pay on every observer batch
    // and every coalesced scroll frame. The computed read stays as the fallback
    // for a document that defines the token in a stylesheet instead.
    const inline = root.style.getPropertyValue(HEADER_OFFSET_PROPERTY);
    const raw =
      inline || getComputedStyle(root).getPropertyValue(HEADER_OFFSET_PROPERTY);
    const parsed = Number.parseFloat(raw);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  /**
   * Recompute the active entry from the **whole** spy map. Deriving instead of
   * patching is what makes overlapping and rapid batches converge on the same
   * answer regardless of arrival order.
   */
  function resolveActive(): void {
    if (disposed || entries.length === 0) return;

    // A clicked entry outranks everything until the reader scrolls away from it.
    //
    // Without this, clicking any heading inside the final viewport marks a
    // DIFFERENT entry current: the jump lands at maximum scroll, atDocumentEnd()
    // fires, and the last entry takes the marker. Position alone genuinely
    // cannot tell "I clicked Bindings" from "I scrolled to the bottom to read
    // Caveats" — both are the same scroll offset — so the click is information
    // the spy has no other way to obtain.
    if (pinnedIndex !== null) {
      setActive(pinnedIndex);
      return;
    }

    // Checked BEFORE the intersection pass, so reaching the end of the document
    // outranks any heading position — see the precedence note on the component.
    if (atDocumentEnd()) {
      setActive(entries.length - 1);
      return;
    }

    const offset = headerOffset();

    // Re-measure against LIVE geometry before classifying.
    //
    // `state.top` is only written when the observer fires, and the observer
    // fires as a heading crosses y=0 — behind the header. Classifying that
    // stale sample against the fold line therefore always saw ~0 and marked the
    // heading passed the instant it slipped under the header, advancing the
    // highlight a header-height early instead of when the next heading clears.
    //
    // A rootMargin would move the observer's own boundary, but it is fixed at
    // construction while the header height is not, so it would go stale exactly
    // when the header resizes. Reading the rects here is correct at every frame
    // and costs one layout pass over a handful of headings — a pass the scroll
    // handler already triggers via atDocumentEnd().
    for (const entry of entries) {
      const state = spy.get(entry.heading);
      if (!state) continue;
      state.top = entry.heading.getBoundingClientRect().top;
    }

    let firstIntersecting = -1;
    let lastAbove = -1;
    for (let i = 0; i < entries.length; i += 1) {
      const state = spy.get(entries[i].heading);
      if (!state) continue;
      // Tested BEFORE `intersecting` on purpose. A heading tucked under the
      // sticky header still intersects the viewport rectangle, so an
      // intersecting-first test would name it current while the reader cannot
      // see it — leaving the marker a full header-height behind the content.
      // Unreported headings carry +Infinity and so fall through both arms.
      //
      // STRICTLY less-than: a heading resting exactly ON the fold line is flush
      // below the header and fully readable, so it is the current entry, not a
      // passed one. With no header (offset 0) this is exactly the old `top <= 0`
      // behaviour for headings above the fold, while a heading at top 0 stays
      // current rather than being skipped to its successor.
      if (state.top < offset) {
        lastAbove = i;
      } else if (state.intersecting && firstIntersecting === -1) {
        firstIntersecting = i;
      }
    }

    if (firstIntersecting !== -1) setActive(firstIntersecting);
    else if (lastAbove !== -1) setActive(lastAbove);
    else setActive(0);
  }

  if (entries.length > 0 && typeof IntersectionObserver !== 'undefined') {
    const observer = new IntersectionObserver(observed => {
      if (disposed) return;
      for (const record of observed) {
        const state = spy.get(record.target as HTMLElement);
        if (!state) continue;
        state.intersecting = record.isIntersecting;
        state.top = record.boundingClientRect?.top ?? Number.POSITIVE_INFINITY;
      }
      resolveActive();
    });

    // Deferred so the headings are connected when the observer first measures —
    // same reason as observeEntrance().
    queueMicrotask(() => {
      if (disposed) return;
      for (const entry of entries) observer.observe(entry.heading);
    });

    // `atDocumentEnd()` reads `scrollHeight` and `innerHeight`, both of which
    // force a synchronous layout flush. Running that on every raw scroll event
    // is a guaranteed jank source on a long docs page, so the handler is
    // coalesced to at most one measurement per animation frame.
    let scheduled = false;
    let rafId = 0;

    const flush = (): void => {
      scheduled = false;
      resolveActive();
    };

    const onScroll = (): void => {
      if (disposed || scheduled) return;
      // Environments without rAF (older jsdom, some embedders) simply measure
      // synchronously — correctness first, coalescing is the optimisation.
      if (typeof requestAnimationFrame !== 'function') {
        resolveActive();
        return;
      }
      scheduled = true;
      rafId = requestAnimationFrame(flush);
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });

    disposers.push(() => {
      observer.disconnect();
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      // A frame queued but not yet run would otherwise fire after teardown.
      // `resolveActive()` is already inert once `disposed` latches, so this is
      // belt to that braces — but leaving a live rAF holding the closure is a
      // real leak on a page that navigates often.
      if (scheduled && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(rafId);
        scheduled = false;
      }
    });
  }

  /* ---------------------------------------------------------------- */
  /*  Pin release                                                      */
  /* ---------------------------------------------------------------- */

  // Gated on the observer, NOT just on `window`. With no IntersectionObserver
  // the spy never runs and every heading keeps its initial +Infinity, so a
  // release would send resolveActive() down the "nothing intersecting, nothing
  // above" path and setActive(0) — yanking the highlight to the first entry.
  // The documented degraded mode is an INERT highlight, so with no observer
  // there is nothing to release the pin back to.
  if (
    entries.length > 0 &&
    typeof window !== 'undefined' &&
    typeof IntersectionObserver !== 'undefined'
  ) {
    // Keys that scroll. A pin must survive Tab, modifiers and typing in a field
    // elsewhere on the page — only an actual scroll intent releases it.
    const SCROLL_KEYS = new Set([
      'ArrowUp',
      'ArrowDown',
      'PageUp',
      'PageDown',
      'Home',
      'End',
      ' ',
      'Spacebar',
    ]);

    const releasePin = (): void => {
      if (pinnedIndex === null) return;
      pinnedIndex = null;
      resolveActive();
    };

    const onKeyDown = (event: KeyboardEvent): void => {
      if (SCROLL_KEYS.has(event.key)) releasePin();
    };

    // Passive: these only read intent, never cancel the scroll.
    window.addEventListener('wheel', releasePin, { passive: true });
    window.addEventListener('touchmove', releasePin, { passive: true });
    window.addEventListener('keydown', onKeyDown);
    disposers.push(() => {
      window.removeEventListener('wheel', releasePin);
      window.removeEventListener('touchmove', releasePin);
      window.removeEventListener('keydown', onKeyDown);
    });
  }

  /* ---------------------------------------------------------------- */
  /*  Activation                                                       */
  /* ---------------------------------------------------------------- */

  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i];
    const index = i;
    const onClick = (event: MouseEvent): void => {
      // Never intercept a click the user meant for the browser: new tab, new
      // window, download, middle-click. The link is a real <a href="#id">, so
      // doing nothing here is always a correct fallback.
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }
      event.preventDefault();

      // This entry is now the reader's stated position; hold it against the
      // observer until they scroll away themselves.
      pinnedIndex = index;
      setActive(index);

      // Keyboard users must land where sighted users are looking. A heading is
      // not focusable by default, so make it programmatically focusable — and
      // only if the author has not already given it a tabindex of their own.
      if (!entry.heading.hasAttribute('tabindex')) {
        entry.heading.setAttribute('tabindex', '-1');
        entry.addedTabindex = true;
      }
      // preventScroll, because focus() would otherwise jump instantly and
      // defeat the smooth scroll below.
      entry.heading.focus?.({ preventScroll: true });

      const behavior: ScrollBehavior =
        smoothScroll && !prefersReducedMotion() ? 'smooth' : 'auto';
      entry.heading.scrollIntoView?.({ behavior, block: 'start' });

      // Keep the address bar in step so the section is shareable and the back
      // button works, without the instant jump `location.hash =` would cause.
      if (
        typeof history !== 'undefined' &&
        typeof history.pushState === 'function'
      ) {
        try {
          history.pushState(null, '', `#${entry.heading.id}`);
        } catch {
          // Sandboxed/opaque-origin documents forbid pushState; navigation
          // still happened, only the URL is stale.
        }
      }

      setActive(index);
    };
    entry.link.addEventListener('click', onClick);
    disposers.push(() => entry.link.removeEventListener('click', onClick));
  }

  return {
    el: nav,
    // Drain every disposer even if one throws — a throwing listener removal
    // must not strand the observer disconnect. Idempotent: a second call is a
    // no-op (disposers are cleared and `disposed` latches the observer off).
    destroy: (): void => {
      disposed = true;
      for (const dispose of disposers) {
        try {
          dispose();
        } catch (err) {
          if (import.meta.env?.DEV) {
            console.error(
              '[<TableOfContents>] a disposer threw during teardown',
              err
            );
          }
        }
      }
      disposers.length = 0;
      // Only the tabindex WE added — an author's own value is theirs to keep.
      for (const entry of entries) {
        if (entry.addedTabindex) {
          entry.heading.removeAttribute('tabindex');
          entry.addedTabindex = false;
        }
      }
      entries.length = 0;
      spy.clear();
      activeIndex = -1;
      nav.replaceChildren();
    },
  };
}
