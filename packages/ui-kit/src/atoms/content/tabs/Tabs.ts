/** @codex
{
  "id": "pithy.ui-kit.tabs",
  "title": "<Tabs> Component",
  "category": "feature"
}
*/

import { signal, effect } from '@pithyjs/signals';
import { createRovingTabindex, type RovingTabindex } from '@pithyjs/core';
import { Text } from '../text/Text';
import { Icon } from '../icon/Icon';
import { getFirstFocusable } from '../../../shared/focusable';

/**
 * Content rendered inside a tab panel. Strings are inserted as text (never
 * HTML — avoids injection and stray `{{ }}` interpolation); a `Node` is
 * appended as-is; a `{ el, destroy }` pair mounts a ui-kit component and its
 * cleanup is tracked.
 *
 * Each item must own a **distinct** `Node`/component — a DOM node has one
 * parent, so sharing one across two panels moves it into the last.
 */
export type TabContent =
  | string
  | Node
  | { el: HTMLElement | DocumentFragment; destroy?: () => void };

/** @codexApi {"parent":"pithy.ui-kit.tabs","name":"TabItem","stability":"experimental","signature":"interface TabItem"} */
export interface TabItem {
  /**
   * Stable identifier — the selected value and the key passed to `onChange`.
   * Not used for DOM/ARIA ids (those are index-based), so it may contain any
   * characters.
   */
  id: string;
  /** Tab button label. */
  label: string;
  /** Panel content for this tab. */
  content: TabContent;
  /** Optional leading icon name (resolved via the built-in icon fallback). */
  icon?: string;
  /** Disable this tab — skipped by keyboard nav and not selectable. */
  disabled?: boolean;
}

/** @codexApi {"parent":"pithy.ui-kit.tabs","name":"TabsProps","stability":"experimental","signature":"interface TabsProps"} */
export interface TabsProps {
  /** Tabs to render, in order. */
  items: TabItem[];
  /** Id of the initially-selected tab (default: first enabled tab). */
  defaultTab?: string;
  /** Layout axis (default: `"horizontal"`). */
  orientation?: 'horizontal' | 'vertical';
  /**
   * Stretch tabs to fill the tablist width in equal shares (horizontal only).
   * Default `false`.
   */
  fitted?: boolean;
  /**
   * When the selected tab follows keyboard focus. `"automatic"` (default)
   * selects on arrow-key focus; `"manual"` moves focus only and selects on
   * Enter/Space — preferred when switching tabs is expensive.
   */
  activation?: 'automatic' | 'manual';
  /** Accessible name for the tablist. */
  ariaLabel?: string;
  /** Fired when the active tab changes (not on the initial render). */
  onChange?: (id: string, index: number) => void;
}

/** Per-page counter for collision-free, SSR-deterministic ARIA ids. */
let tabsIdCounter = 0;

/**
 * Reset the tabs id counter. Call between SSR requests for deterministic ids.
 */
/** @codexApi {"parent":"pithy.ui-kit.tabs","name":"resetTabsIdCounter","stability":"experimental","signature":"() => void"} */
export function resetTabsIdCounter(): void {
  tabsIdCounter = 0;
}

function mountContent(
  content: TabContent,
  into: HTMLElement,
  disposers: Array<() => void>
): void {
  if (typeof content === 'string') {
    into.textContent = content;
  } else if (content instanceof Node) {
    into.appendChild(content);
  } else if (content && typeof content === 'object' && 'el' in content) {
    into.appendChild(content.el);
    if (typeof content.destroy === 'function') disposers.push(content.destroy);
  }
}

/**
 * Accessible tabbed interface implementing the WAI-ARIA tablist pattern.
 *
 * - `role="tablist"` of `role="tab"` buttons, each `aria-controls` its
 *   `role="tabpanel"`; the panel `aria-labelledby` its tab.
 * - Roving tabindex + arrow-key navigation (Home/End, wrap) via
 *   `createRovingTabindex`, honouring `orientation` and `activation`.
 * - Panels mount eagerly and toggle `hidden`, so panel state survives tab
 *   switches. A panel is made focusable (`tabindex="0"`) only when it has no
 *   focusable descendant — otherwise it would be a redundant tab stop before
 *   its own control (APG).
 * - Disabled tabs are skipped by keyboard nav and cannot be selected.
 * - `destroy()` tears down the roving manager, all effects, listeners, and any
 *   `{ el, destroy }` content mounted into panels.
 *
 * @example
 * ```ts
 * const { el, destroy } = Tabs({
 *   ariaLabel: 'Account settings',
 *   items: [
 *     { id: 'profile', label: 'Profile', content: 'Profile settings…' },
 *     { id: 'billing', label: 'Billing', content: CodeBlock({ code }) },
 *   ],
 * });
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.tabs","name":"Tabs","stability":"experimental","signature":"(props: TabsProps) => { el: HTMLElement; destroy: () => void }"} */
export function Tabs({
  items: itemsInput,
  defaultTab,
  orientation = 'horizontal',
  fitted = false,
  activation = 'automatic',
  ariaLabel,
  onChange,
}: TabsProps): { el: HTMLElement; destroy: () => void } {
  const disposers: Array<() => void> = [];
  const uid = `ui-tabs-${(tabsIdCounter += 1)}`;

  // Deduplicate by id (keep first). Selection and panel visibility are keyed by
  // id, so a duplicate would overwrite the earlier panel in the lookup and
  // leave it permanently visible with both tabs selected. Dropping later
  // duplicates (rather than warn-only) keeps production robust.
  const items: TabItem[] = [];
  const seenIds = new Set<string>();
  for (const item of itemsInput) {
    if (seenIds.has(item.id)) {
      if (import.meta.env?.DEV) {
        console.warn(
          `[<Tabs>] duplicate tab id "${item.id}" dropped — ids must be unique.`
        );
      }
      continue;
    }
    seenIds.add(item.id);
    items.push(item);
  }

  // DOM ids are index-based, never derived from item.id: an item.id may hold
  // characters invalid in an id or in a space-separated IDREF list (and would
  // silently break the tab↔panel association or a querySelector on it).
  const tabDomId = (i: number) => `${uid}-tab-${i}`;
  const panelDomId = (i: number) => `${uid}-panel-${i}`;

  if (import.meta.env?.DEV) {
    if (items.length > 0 && !items.some(item => !item.disabled)) {
      console.warn(
        '[<Tabs>] every tab is disabled — nothing is selectable and the ' +
          'tablist has no keyboard entry point.'
      );
    }
    if (fitted && orientation === 'vertical') {
      console.warn(
        "[<Tabs>] `fitted` has no effect with orientation='vertical' — it is " +
          'a horizontal-only option and is ignored here.'
      );
    }
    if (!ariaLabel) {
      console.warn(
        '[<Tabs>] no ariaLabel — the tablist has no accessible name. Pass an ' +
          'ariaLabel so assistive tech can announce and distinguish it.'
      );
    }
  }

  const firstEnabled = items.find(item => !item.disabled);
  const isSelectable = (id: string) =>
    items.some(item => item.id === id && !item.disabled);
  const initial =
    defaultTab && isSelectable(defaultTab)
      ? defaultTab
      : (firstEnabled?.id ?? '');

  const selected = signal(initial);

  const el = document.createElement('div');
  el.classList.add('ui-tabs');
  el.setAttribute('data-orientation', orientation);
  // `fitted` only makes sense horizontally.
  if (fitted && orientation !== 'vertical')
    el.setAttribute('data-fitted', 'true');

  // ── Tablist ──
  const list = document.createElement('div');
  list.classList.add('ui-tabs-list');
  list.setAttribute('role', 'tablist');
  list.setAttribute(
    'aria-orientation',
    orientation === 'vertical' ? 'vertical' : 'horizontal'
  );
  if (ariaLabel) list.setAttribute('aria-label', ariaLabel);
  el.appendChild(list);

  // Single gliding accent indicator, positioned by JS against the active tab.
  const indicator = document.createElement('span');
  indicator.className = 'ui-tabs-indicator';
  indicator.setAttribute('aria-hidden', 'true');
  list.appendChild(indicator);

  // ── Panels container ──
  const panelsWrap = document.createElement('div');
  panelsWrap.classList.add('ui-tabs-panels');
  el.appendChild(panelsWrap);

  const tabButtons: HTMLButtonElement[] = [];
  const enabledTabButtons: HTMLButtonElement[] = [];
  const panelById = new Map<string, HTMLElement>();

  items.forEach((item, index) => {
    // Tab button
    const tab = document.createElement('button');
    tab.type = 'button';
    tab.classList.add('ui-tabs-tab');
    tab.id = tabDomId(index);
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-controls', panelDomId(index));
    tab.dataset.tabId = item.id;

    if (item.icon) {
      const icon = Icon({
        name: item.icon,
        size: 'sm',
        decorative: true,
      });
      disposers.push(icon.destroy);
      tab.appendChild(icon.el);
    }

    const label = Text({
      text: item.label,
      size: 'sm',
      as: 'span',
      class: 'ui-tabs-tab-label',
    });
    disposers.push(label.destroy);
    tab.appendChild(label.el);

    if (item.disabled) {
      tab.setAttribute('aria-disabled', 'true');
      tab.setAttribute('tabindex', '-1');
      // `aria-disabled` (used instead of the `disabled` attribute so the tab
      // stays perceivable) does not block pointer-focus, and `tabindex=-1` only
      // removes it from the Tab sequence. Without this, tapping/clicking a
      // disabled tab would focus it — but it carries no arrow-key listeners, so
      // keyboard nav would be stuck there. Preventing the pointer default stops
      // the focus across mouse, touch, and pen (mousedown kept as a fallback
      // for engines that don't route focus through Pointer Events).
      const preventFocus = (e: Event) => e.preventDefault();
      tab.addEventListener('pointerdown', preventFocus);
      tab.addEventListener('mousedown', preventFocus);
      disposers.push(() => {
        tab.removeEventListener('pointerdown', preventFocus);
        tab.removeEventListener('mousedown', preventFocus);
      });
    } else {
      enabledTabButtons.push(tab);
      const onClick = () => selectTab(item.id);
      tab.addEventListener('click', onClick);
      disposers.push(() => tab.removeEventListener('click', onClick));
    }

    tabButtons.push(tab);
    list.appendChild(tab);

    // Panel
    const panel = document.createElement('div');
    panel.classList.add('ui-tabs-panel');
    panel.id = panelDomId(index);
    panel.setAttribute('role', 'tabpanel');
    panel.setAttribute('aria-labelledby', tabDomId(index));
    mountContent(item.content, panel, disposers);
    updatePanelFocusable(panel);
    panelById.set(item.id, panel);
    panelsWrap.appendChild(panel);
  });

  // A tabpanel joins the tab sequence (tabindex=0) only when it has no focusable
  // child — otherwise it is a redundant extra tab stop before the real control
  // (APG). Re-evaluated when a panel is shown so content whose focusable mounts
  // asynchronously (e.g. a Lazy panel) doesn't leave a stale tabindex. Uses the
  // shared focusable selector for consistency across ui-kit.
  function updatePanelFocusable(panel: HTMLElement): void {
    if (getFirstFocusable(panel)) panel.removeAttribute('tabindex');
    else panel.setAttribute('tabindex', '0');
  }

  function selectTab(id: string): void {
    if (!isSelectable(id) || selected() === id) return;
    selected.set(id);
    const index = items.findIndex(item => item.id === id);
    onChange?.(id, index);
  }

  // Move the accent indicator to the active tab. Measured via offsets, so it
  // needs layout — it no-ops (hidden) while detached and is re-run by the
  // ResizeObserver once the tablist has a box.
  let indicatorAnimatable = false;
  function positionIndicator(): void {
    const active = tabButtons.find(t => t.dataset.tabId === selected());
    if (!active || active.offsetParent === null) {
      indicator.style.opacity = '0';
      return;
    }
    indicator.style.opacity = '1';
    if (orientation === 'vertical') {
      // Block axis doesn't flip under RTL, so offsetTop maps straight through.
      indicator.style.blockSize = `${active.offsetHeight}px`;
      indicator.style.transform = `translateY(${active.offsetTop}px)`;
    } else {
      // The indicator is anchored logically (inset-inline-start: 0) but moved
      // with a physical translateX, so the offset must be flipped under RTL to
      // keep the two coordinate systems in agreement.
      indicator.style.inlineSize = `${active.offsetWidth}px`;
      const rtl = getComputedStyle(list).direction === 'rtl';
      const x = rtl
        ? active.offsetLeft - list.clientWidth + active.offsetWidth
        : active.offsetLeft;
      indicator.style.transform = `translateX(${x}px)`;
    }
    // Enable the glide only after the first static placement.
    if (!indicatorAnimatable) {
      indicatorAnimatable = true;
      requestAnimationFrame(() => indicator.classList.add('is-animated'));
    }
  }

  // Reflect selection into ARIA state + panel visibility, then reposition.
  const stopSelectionEffect = effect(() => {
    const active = selected();
    for (const tab of tabButtons) {
      const isActive = tab.dataset.tabId === active;
      tab.setAttribute('aria-selected', isActive ? 'true' : 'false');
    }
    for (const [id, panel] of panelById) {
      if (id === active) {
        panel.removeAttribute('hidden');
        // Re-check now the panel is visible — catches focusables that mounted
        // after the initial synchronous check.
        updatePanelFocusable(panel);
      } else {
        panel.setAttribute('hidden', '');
      }
    }
    positionIndicator();
  });
  disposers.push(stopSelectionEffect);

  // Reposition on layout changes (first paint after mount, viewport/font
  // resize, tab reflow). The tablist resizing covers all of these.
  // A panel's focusable can arrive AFTER mount and without the panel ever being
  // re-shown — a syntax highlighter swapping in its own `<pre tabindex="0">` is
  // the case that exposed this. The show-time re-evaluation above never fires
  // for the panel that is selected first, so it keeps the `tabindex="0"` it was
  // given while empty and the region ends up with two tab stops.
  if (typeof MutationObserver !== 'undefined') {
    const mo = new MutationObserver(records => {
      const touched = new Set<HTMLElement>();
      for (const record of records) {
        // SKIP OUR OWN WRITES. `updatePanelFocusable` sets `tabindex` on the
        // panel, which this observer also watches — without this the callback
        // re-triggers itself and the microtask queue never drains.
        if (
          record.type === 'attributes' &&
          record.attributeName === 'tabindex' &&
          record.target instanceof HTMLElement &&
          record.target.getAttribute('role') === 'tabpanel'
        ) {
          continue;
        }
        const target =
          record.target instanceof HTMLElement
            ? record.target.closest<HTMLElement>('[role="tabpanel"]')
            : null;
        if (target) touched.add(target);
      }
      for (const panel of touched) updatePanelFocusable(panel);
    });
    mo.observe(panelsWrap, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['tabindex', 'disabled', 'hidden'],
    });
    disposers.push(() => mo.disconnect());
  }

  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(() => positionIndicator());
    ro.observe(list);
    disposers.push(() => ro.disconnect());
  }

  // Keyboard model — arrows/Home/End over the *enabled* tabs only.
  let roving: RovingTabindex | null = null;
  if (enabledTabButtons.length > 0) {
    const selectFromItem = (item: HTMLElement) => {
      const id = (item as HTMLButtonElement).dataset.tabId;
      if (id) selectTab(id);
    };
    roving = createRovingTabindex(enabledTabButtons, {
      orientation: orientation === 'vertical' ? 'vertical' : 'horizontal',
      wrap: true,
      useHomeEnd: true,
      // Selection is wired to exactly one callback per mode, never both — with
      // activateOnFocus:true the roving fires *both* onChange and onActivate on
      // focus, so wiring both would select twice.
      // - Automatic: onChange fires synchronously on the arrow keypress (via
      //   setCurrentIndex), so selection does not depend on a focus event
      //   landing. onActivate is left unused (the focused tab is already
      //   selected, so Enter/Space has nothing to do).
      // - Manual: focus moves without selecting (onChange unused); Enter/Space
      //   selects via onActivate.
      activateOnFocus: activation === 'automatic',
      onChange: activation === 'automatic' ? selectFromItem : undefined,
      onActivate: activation === 'manual' ? selectFromItem : undefined,
    });
    disposers.push(() => roving?.destroy());

    // Roving seeds tabindex on the first item; move the 0 to the selected tab
    // so Tab lands on it. currentIndex self-corrects on first focus.
    for (const tab of enabledTabButtons) {
      tab.setAttribute(
        'tabindex',
        tab.dataset.tabId === selected() ? '0' : '-1'
      );
    }
  }

  return {
    el,
    destroy: () => {
      // Drain every disposer even if one throws — a throwing panel-content
      // destroy must not strand the roving listeners or the selection effect.
      for (const dispose of disposers) {
        try {
          dispose();
        } catch (err) {
          if (import.meta.env?.DEV) {
            console.error('[<Tabs>] a disposer threw during destroy()', err);
          }
        }
      }
      // Clear so a second destroy() is a no-op — disposers (incl. child-panel
      // destroyers) must not run twice.
      disposers.length = 0;
      el.replaceChildren();
    },
  };
}
