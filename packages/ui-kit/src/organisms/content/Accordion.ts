/** @codex
{
  "id": "pithy.ui-kit.accordion",
  "title": "<Accordion> Organism",
  "category": "feature"
}
*/

import { captureChildren } from '@pithyjs/core';
import { captureSlot } from '../../shared/slots';
import { validateEnum } from '../../shared/section';
import {
  bindReactive,
  readReactive,
  type Reactive,
  type ReactiveText,
} from '../../shared/clickable';
import { reconcileList } from '../../shared/reconcile-list';

// -- Types --------------------------------------------------------------------

/** @codexApi {"parent":"pithy.ui-kit.accordion","name":"AccordionItem","stability":"stable","signature":"interface AccordionItem"} */
export interface AccordionItem {
  /** Trigger label rendered inside the native `<summary>`. String or reactive accessor. */
  title: ReactiveText;
  /** Panel body revealed when the item is open. String or reactive accessor. */
  content: ReactiveText;
  /** Force this item open on first render (overrides `defaultOpen` for its index). */
  open?: boolean;
}

/** @codexApi {"parent":"pithy.ui-kit.accordion","name":"AccordionMode","stability":"stable","signature":"type AccordionMode = 'single' | 'multi'"} */
export type AccordionMode = 'single' | 'multi';

const ACCORDION_MODES: readonly AccordionMode[] = ['single', 'multi'];

/** @codexApi {"parent":"pithy.ui-kit.accordion","name":"AccordionProps","stability":"stable","signature":"interface AccordionProps"} */
export interface AccordionProps {
  /** Disclosure items. Static array or `() => AccordionItem[]` accessor (editor live-binding). */
  items?: Reactive<AccordionItem[]>;
  /**
   * `'multi'` (default) — every item opens independently (pure native
   * `<details>` behavior, zero JS required). `'single'` — opening one item
   * closes its siblings via a progressive-enhancement `toggle` listener; with
   * JS disabled it still degrades to independent multi-open.
   */
  mode?: AccordionMode;
  /**
   * Which item index(es) start open. Accepts a single index or an array of
   * indices. In `'single'` mode more than one index is clamped to the first so
   * the initial state matches the single-open invariant. Applied at build time
   * by setting the `open` attribute on the matching `<details>`.
   */
  defaultOpen?: number | number[];
  /** Anchor id on the `.ui-accordion` root. */
  id?: string;
}

// -- Helpers ------------------------------------------------------------------

function normalizeDefaultOpen(
  defaultOpen: number | number[] | undefined
): Set<number> {
  const set = new Set<number>();
  if (defaultOpen == null) return set;
  const arr = Array.isArray(defaultOpen) ? defaultOpen : [defaultOpen];
  for (const n of arr) {
    if (Number.isInteger(n) && n >= 0) set.add(n);
  }
  return set;
}

/** Bind a reactive-or-static text value onto an element; returns a disposer. */
function bindReactiveText(el: HTMLElement, value: ReactiveText): () => void {
  return bindReactive(typeof value === 'function', () => {
    el.textContent = (typeof value === 'function' ? value() : value) ?? '';
  });
}

// Single-open only governs the accordion's OWN top-level items: the `<details>`
// rows in the items host and directly-projected `<details>` in the slot. The
// scoped combinator deliberately excludes any `<details>` nested inside a panel
// (or projected content), so a disclosure inside an answer is never force-closed
// when a top-level item opens.
const TOP_LEVEL_DETAILS_SELECTOR =
  ':scope > .ui-accordion-items > details, :scope > [data-slot] > details';

/**
 * Progressive enhancement for single-open mode: when a top-level `<details>`
 * opens, close every other open top-level `<details>` in the accordion. `toggle`
 * events do not bubble, so the listener is attached per element. Closing a
 * sibling re-fires its `toggle`, but the `!details.open` guard makes those events
 * no-ops (no loop).
 */
function wireSingleOpen(
  details: HTMLDetailsElement,
  root: HTMLElement
): () => void {
  const handler = () => {
    if (!details.open) return;
    const all = root.querySelectorAll<HTMLDetailsElement>(
      TOP_LEVEL_DETAILS_SELECTOR
    );
    all.forEach(other => {
      if (other !== details && other.open) other.open = false;
    });
  };
  details.addEventListener('toggle', handler);
  return () => details.removeEventListener('toggle', handler);
}

// -- Component ----------------------------------------------------------------

/**
 * Disclosure list built on native `<details>`/`<summary>` — keyboard and screen
 * reader correct with zero ARIA scaffolding and zero JS required. Items are
 * passed as a typed array and/or projected as children. Set `mode="'single'"`
 * for an accordion where opening one item closes the rest.
 *
 * @example
 * ```html
 * <Accordion mode="'single'" items="faqItems" defaultOpen="0" />
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.accordion","name":"Accordion","stability":"stable","signature":"(props?: AccordionProps) => { el: HTMLElement; destroy: () => void }"} */
export function Accordion(props: AccordionProps = {}): {
  el: HTMLElement;
  destroy: () => void;
} {
  const { items, defaultOpen, id } = props;
  const mode = validateEnum(
    'Accordion',
    'mode',
    props.mode ?? 'multi',
    ACCORDION_MODES,
    'multi'
  );

  const defaultOpenSet = normalizeDefaultOpen(defaultOpen);
  const disposers: Array<() => void> = [];

  // Single-open invariant: at most ONE item may be open on first paint. Collect
  // every requested-open index — from `defaultOpen` AND per-item `open` flags —
  // against the initial list, then let the smallest index win deterministically
  // (reconcileList renders rows back-to-front, so order-independent selection is
  // required). Multi mode honors each request independently.
  const initialItems = readReactive<AccordionItem[]>(items ?? []);
  const requestedOpen = new Set<number>(defaultOpenSet);
  (Array.isArray(initialItems) ? initialItems : []).forEach((it, i) => {
    if (it?.open) requestedOpen.add(i);
  });
  const singleOpenWinner =
    mode === 'single' && requestedOpen.size > 0
      ? Math.min(...requestedOpen)
      : -1;

  // Capture projected children FIRST so any inner components render into this
  // component's context, not a parent's — mirrors Card / section templates.
  const { el: childFragment, destroy: destroyChildren } = captureChildren();
  disposers.push(destroyChildren);

  const root = document.createElement('div');
  root.classList.add('ui-accordion');
  root.dataset.mode = mode;
  if (id) root.id = id;

  // Items host — reconcileList owns its direct children so projected content
  // never interleaves with the data-driven rows.
  const itemsHost = document.createElement('div');
  itemsHost.classList.add('ui-accordion-items');
  root.appendChild(itemsHost);

  disposers.push(
    reconcileList<AccordionItem>({
      parent: itemsHost,
      list: items ?? [],
      renderRow: (item, index) => {
        const details = document.createElement('details');
        details.classList.add('ui-accordion-item');

        const summary = document.createElement('summary');
        summary.classList.add('ui-accordion-trigger');
        const titleEl = document.createElement('span');
        titleEl.classList.add('ui-accordion-title');
        summary.appendChild(titleEl);

        const panel = document.createElement('div');
        panel.classList.add('ui-accordion-panel');

        details.appendChild(summary);
        details.appendChild(panel);

        // Initial open state (build time). Not touched on later updates so
        // user interaction and single-open enforcement stay authoritative. In
        // single mode only the pre-computed winning index opens, guaranteeing
        // at most one open panel on first paint.
        const openInitially =
          mode === 'single'
            ? index === singleOpenWinner
            : (item.open ?? defaultOpenSet.has(index));
        if (openInitially) {
          details.open = true;
        }

        // Reactive title / content: an accessor is bound via effect, a string
        // set once — both via the shared bindReactive helper. Rebound wholesale
        // on update so a replaced item (possibly swapping a static string for an
        // accessor) stays correct.
        let textDisposers: Array<() => void> = [];
        const applyText = (next: AccordionItem): void => {
          for (const dispose of textDisposers) dispose();
          textDisposers = [
            bindReactiveText(titleEl, next.title),
            bindReactiveText(panel, next.content),
          ];
        };
        applyText(item);

        const singleCleanup =
          mode === 'single' ? wireSingleOpen(details, root) : () => {};

        return {
          el: details,
          update: next => applyText(next),
          destroy: () => {
            for (const dispose of textDisposers) dispose();
            textDisposers = [];
            singleCleanup();
          },
        };
      },
    })
  );

  // Projected children (raw content or pre-authored <details>). Always create
  // the slot host so the site builder renderer can project into it.
  const slotArea = document.createElement('div');
  captureSlot(slotArea, 'items');
  if (childFragment.childNodes.length > 0) {
    slotArea.appendChild(childFragment);
  }
  root.appendChild(slotArea);

  // Single-open enforcement extends to projected <details> — but only the
  // DIRECT children of the slot. A `<details>` nested inside a projected panel
  // must NOT be wired: opening such a sub-disclosure would otherwise collapse
  // every top-level accordion item (its `toggle` closes the top-level set).
  if (mode === 'single') {
    slotArea
      .querySelectorAll<HTMLDetailsElement>(':scope > details')
      .forEach(details => disposers.push(wireSingleOpen(details, root)));

    // Build-time single-open invariant across BOTH sources. `singleOpenWinner`
    // only governs the array rows, so a projected `<details open>` could paint
    // open alongside the row winner. Sweep every top-level detail in document
    // order (rows precede the slot) and keep only the first open one, so at most
    // one panel is open on first paint regardless of how the open state arrived.
    let sawOpen = false;
    root
      .querySelectorAll<HTMLDetailsElement>(TOP_LEVEL_DETAILS_SELECTOR)
      .forEach(details => {
        if (!details.open) return;
        if (sawOpen) details.open = false;
        else sawOpen = true;
      });
  }

  return {
    el: root,
    destroy: () => {
      for (const dispose of disposers) {
        try {
          dispose();
        } catch (err) {
          if (import.meta.env?.DEV) {
            console.error('[<Accordion>] disposer threw:', err);
          }
        }
      }
      disposers.length = 0;
      root.replaceChildren();
    },
  };
}
