/** @codex { "id": "pithy.ui-kit.select-dropdown", "title": "Select Dropdown State", "category": "feature" } */

/**
 * Dropdown state management for <Select> — open/close, option rendering,
 * active-descendant tracking, and scroll-into-view.
 *
 * @internal — not part of public API. Exports are consumed only by Select.ts.
 */

import type { SelectOption } from '../../../shared/select';
import { CHECK_ICON } from '../../../shared/icons';

// -- Types -------------------------------------------------------------------

export interface DropdownState {
  isOpen: boolean;
  activeIndex: number;
  searchQuery: string;
  filteredOptions: SelectOption[];
  /** Close-animation fallback timer — cleared on destroy to prevent stale callbacks */
  closeFallbackTimer?: ReturnType<typeof setTimeout>;
}

export interface DropdownElements {
  wrapper: HTMLElement;
  trigger: HTMLElement;
  dropdown: HTMLElement;
  listbox: HTMLUListElement;
  emptyEl: HTMLLIElement;
  searchInput?: HTMLInputElement;
  chevronEl: HTMLSpanElement;
  clearBtnEl?: HTMLButtonElement;
  liveRegion?: HTMLElement;
}

export interface DropdownCallbacks {
  readOptions: () => SelectOption[];
  readValue: () => string | undefined;
  readDisabled: () => boolean | undefined;
  readReadonly: () => boolean | undefined;
  readLoading: () => boolean | undefined;
  selectId: string;
  onChange?: (value: string, option: SelectOption | undefined) => void;
}

// -- Option rendering --------------------------------------------------------

export function renderOptions(
  state: DropdownState,
  els: DropdownElements,
  cbs: DropdownCallbacks
): void {
  // Clear existing option elements (keep emptyEl)
  const optionEls = els.listbox.querySelectorAll("[role='option']");
  optionEls.forEach(el => el.remove());

  const options = cbs.readOptions();
  state.filteredOptions = getFilteredOptions(
    options,
    state.searchQuery,
    !!els.searchInput
  );
  const currentVal = cbs.readValue();

  els.emptyEl.hidden = state.filteredOptions.length > 0;

  state.filteredOptions.forEach((opt, i) => {
    const li = document.createElement('li');
    li.id = optionIdFor(cbs.selectId, i);
    li.setAttribute('role', 'option');
    li.classList.add('ui-select-option');

    if (opt.disabled) {
      li.setAttribute('aria-disabled', 'true');
      li.classList.add('ui-select-option-disabled');
    }

    const isSelected = opt.value === currentVal;
    li.setAttribute('aria-selected', String(isSelected));
    if (isSelected) li.classList.add('ui-select-option-selected');
    if (i === state.activeIndex) li.classList.add('ui-select-option-active');

    // Option label — highlight matched substring when searching
    const labelSpan = document.createElement('span');
    labelSpan.classList.add('ui-select-option-label');

    if (state.searchQuery && els.searchInput) {
      highlightMatch(labelSpan, opt.label, state.searchQuery);
    } else {
      labelSpan.textContent = opt.label;
    }
    li.appendChild(labelSpan);

    // Selected check
    if (isSelected) {
      const checkSpan = document.createElement('span');
      checkSpan.classList.add('ui-select-option-check');
      checkSpan.innerHTML = CHECK_ICON;
      li.appendChild(checkSpan);
    }

    // Insert before emptyEl
    els.listbox.insertBefore(li, els.emptyEl);
  });

  updateActiveDescendant(state, els, cbs.selectId);

  // Announce filtered count to screen readers
  if (els.liveRegion && els.searchInput) {
    const total = options.length;
    const count = state.filteredOptions.length;
    els.liveRegion.textContent =
      count === 0
        ? 'No results'
        : count === total
          ? `${count} options`
          : `${count} of ${total} options`;
  }
}

// -- Value selection ---------------------------------------------------------

export function selectValue(
  val: string,
  opt: SelectOption | undefined,
  els: DropdownElements,
  cbs: DropdownCallbacks
): void {
  cbs.onChange?.(val, opt);
}

// -- Open / close ------------------------------------------------------------

export function openDropdown(
  state: DropdownState,
  els: DropdownElements,
  cbs: DropdownCallbacks
): void {
  if (cbs.readDisabled() || cbs.readReadonly() || cbs.readLoading()) return;
  if (state.isOpen) return;

  // Clear any in-progress close animation and its fallback timer
  els.dropdown.classList.remove('ui-select-dropdown-closing');
  if (state.closeFallbackTimer != null) {
    clearTimeout(state.closeFallbackTimer);
    state.closeFallbackTimer = undefined;
  }

  state.isOpen = true;
  // Portal to <body> so position:fixed escapes containing-block traps (transform/scale ancestors).
  if (els.dropdown.parentElement !== document.body) {
    document.body.appendChild(els.dropdown);
  }
  els.dropdown.toggleAttribute(
    'data-in-modal',
    !!els.wrapper.closest('.ui-modal-backdrop')
  );
  els.dropdown.hidden = false;
  els.trigger.setAttribute('aria-expanded', 'true');
  els.wrapper.setAttribute('data-open', '');

  // Reset search
  if (els.searchInput) {
    els.searchInput.value = '';
    state.searchQuery = '';
  }

  // Set active index to selected option
  const currentVal = cbs.readValue();
  const opts = getFilteredOptions(cbs.readOptions(), '', !!els.searchInput);
  state.activeIndex = currentVal
    ? opts.findIndex(o => o.value === currentVal)
    : -1;

  // Render options BEFORE measuring — dropdown needs content for correct height
  renderOptions(state, els, cbs);

  positionDropdown(els);

  // Focus search input when searchable
  if (els.searchInput) {
    els.searchInput.focus();
  }

  scrollActiveIntoView(state, els, cbs.selectId);
}

// jsdom returns "ltr" from getComputedStyle regardless of inheritance.
function resolveDirection(el: HTMLElement): 'ltr' | 'rtl' {
  let cur: HTMLElement | null = el;
  while (cur) {
    const dir = cur.getAttribute?.('dir');
    if (dir === 'rtl' || dir === 'ltr') return dir;
    cur = cur.parentElement;
  }
  return getComputedStyle(el).direction === 'rtl' ? 'rtl' : 'ltr';
}

export function positionDropdown(els: DropdownElements): void {
  const triggerRect = els.trigger.getBoundingClientRect();
  const viewportWidth = document.documentElement.clientWidth;
  const viewportHeight = document.documentElement.clientHeight;
  const dropdownHeight = els.dropdown.offsetHeight || 240;
  const spaceBelow = viewportHeight - triggerRect.bottom;
  const placeTop = spaceBelow < dropdownHeight && triggerRect.top > spaceBelow;
  const isRtl = resolveDirection(els.trigger) === 'rtl';
  const inlineStart = isRtl
    ? viewportWidth - triggerRect.right
    : triggerRect.left;
  els.dropdown.dir = isRtl ? 'rtl' : 'ltr';

  const s = els.dropdown.style;
  s.setProperty('--_select-trigger-inline-start', `${inlineStart}px`);
  s.setProperty('--_select-trigger-inline-size', `${triggerRect.width}px`);
  s.setProperty('--_select-trigger-bottom', `${triggerRect.bottom}px`);
  s.setProperty(
    '--_select-trigger-from-bottom',
    `${viewportHeight - triggerRect.top}px`
  );
  if (placeTop) els.dropdown.setAttribute('data-placement', 'top');
  else els.dropdown.removeAttribute('data-placement');
}

export function closeDropdown(
  state: DropdownState,
  els: DropdownElements
): void {
  if (!state.isOpen) return;

  state.isOpen = false;
  els.trigger.setAttribute('aria-expanded', 'false');
  els.wrapper.removeAttribute('data-open');
  state.activeIndex = -1;
  els.trigger.removeAttribute('aria-activedescendant');
  state.searchQuery = '';

  if (els.searchInput) {
    els.searchInput.value = '';
    els.searchInput.removeAttribute('aria-activedescendant');
  }

  // If focus is inside the dropdown, move it back to the trigger before
  // hiding — prevents focus from dropping to <body>. Skip the search input:
  // its Tab handler moves focus itself, after the close.
  const activeElement = document.activeElement;
  if (
    activeElement &&
    els.dropdown.contains(activeElement) &&
    activeElement !== els.searchInput
  ) {
    els.trigger.focus();
  }

  // Animated close — add closing class, wait for animation, then hide.
  // Falls back to instant hide when motion is reduced, no CSS loaded (JSDOM), etc.
  //
  // The closing CSS uses a *distinct* keyframe name (_select-exit-down / _select-exit-up)
  // instead of reversing the entrance animation. This is critical because browsers
  // won't replay an animation with the same `animation-name` even when direction or
  // fill-mode changes. Using a unique name guarantees the exit animation always fires.
  const dropdown = els.dropdown;
  const prefersReduced =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (prefersReduced) {
    dropdown.hidden = true;
    return;
  }

  dropdown.classList.add('ui-select-dropdown-closing');

  // Check if the closing animation actually resolved (CSS must be loaded)
  const style = getComputedStyle(dropdown);
  const hasAnimation = style.animationName && style.animationName !== 'none';

  if (!hasAnimation) {
    dropdown.classList.remove('ui-select-dropdown-closing');
    dropdown.hidden = true;
    return;
  }

  const onEnd = () => {
    // Guard against rapid reopen — if dropdown was reopened, skip hiding
    if (state.isOpen) return;
    dropdown.classList.remove('ui-select-dropdown-closing');
    dropdown.hidden = true;
    dropdown.removeEventListener('animationend', onEnd);
  };
  dropdown.addEventListener('animationend', onEnd, { once: true });

  // Safety fallback — if animationend never fires (e.g. display:none race,
  // tab hidden). Stored on state so destroy() can clear it.
  state.closeFallbackTimer = setTimeout(() => {
    state.closeFallbackTimer = undefined;
    if (state.isOpen) return;
    if (dropdown.classList.contains('ui-select-dropdown-closing')) {
      onEnd();
    }
  }, 300);
}

export function toggleDropdown(
  state: DropdownState,
  els: DropdownElements,
  cbs: DropdownCallbacks
): void {
  if (state.isOpen) {
    closeDropdown(state, els);
  } else {
    openDropdown(state, els, cbs);
  }
}

// -- Active descendant -------------------------------------------------------

function updateActiveDescendant(
  state: DropdownState,
  els: DropdownElements,
  selectId: string
): void {
  const target = els.searchInput ?? els.trigger;
  if (
    state.activeIndex >= 0 &&
    state.activeIndex < state.filteredOptions.length
  ) {
    target.setAttribute(
      'aria-activedescendant',
      optionIdFor(selectId, state.activeIndex)
    );
  } else {
    target.removeAttribute('aria-activedescendant');
  }

  // Update visual active state
  const optionEls = els.listbox.querySelectorAll("[role='option']");
  optionEls.forEach((el, i) => {
    el.classList.toggle('ui-select-option-active', i === state.activeIndex);
  });
}

function scrollActiveIntoView(
  state: DropdownState,
  els: DropdownElements,
  selectId: string
): void {
  if (state.activeIndex < 0) return;
  const activeEl = els.listbox.querySelector(
    `#${optionIdFor(selectId, state.activeIndex)}`
  );
  activeEl?.scrollIntoView({ block: 'nearest' });
}

export function moveActive(
  state: DropdownState,
  els: DropdownElements,
  cbs: DropdownCallbacks,
  delta: number
): void {
  const opts = state.filteredOptions;
  if (opts.length === 0) return;

  let next = state.activeIndex + delta;
  const maxSteps = opts.length;
  let steps = 0;

  while (steps < maxSteps) {
    if (next < 0) next = opts.length - 1;
    if (next >= opts.length) next = 0;
    if (!opts[next].disabled) break;
    next += delta;
    steps++;
  }

  if (steps >= maxSteps) return; // All disabled

  state.activeIndex = next;
  updateActiveDescendant(state, els, cbs.selectId);
  scrollActiveIntoView(state, els, cbs.selectId);
}

// -- Delegated click handler -------------------------------------------------

/**
 * Single delegated click handler for the listbox. Attach once to `els.listbox`
 * instead of per-option listeners — cleaner cleanup and O(1) listener count.
 */
export function createListboxClickHandler(
  state: DropdownState,
  els: DropdownElements,
  cbs: DropdownCallbacks
): (e: MouseEvent) => void {
  return (e: MouseEvent) => {
    // The listbox stays on screen through the exit animation after
    // `closeDropdown` (and after a programmatic close), so a click there
    // must not select: the menu has already been dismissed.
    if (!state.isOpen) return;
    const target = (e.target as HTMLElement).closest(
      "[role='option']"
    ) as HTMLElement | null;
    if (!target) return;

    const index = Array.from(
      els.listbox.querySelectorAll("[role='option']")
    ).indexOf(target);
    if (index < 0) return;

    const opt = state.filteredOptions[index];
    if (!opt || opt.disabled) return;

    selectValue(opt.value, opt, els, cbs);
    closeDropdown(state, els);
    els.trigger.focus();
  };
}

// -- Helpers -----------------------------------------------------------------

function getFilteredOptions(
  options: SelectOption[],
  query: string,
  searchable: boolean
): SelectOption[] {
  if (!searchable || !query) return options;
  const q = query.toLowerCase();
  return options.filter(o => o.label.toLowerCase().includes(q));
}

function optionIdFor(selectId: string, index: number): string {
  return `${selectId}-option-${index}`;
}

function highlightMatch(
  container: HTMLElement,
  label: string,
  query: string
): void {
  const lowerLabel = label.toLowerCase();
  const lowerQuery = query.toLowerCase();
  const start = lowerLabel.indexOf(lowerQuery);

  if (start < 0) {
    container.textContent = label;
    return;
  }

  const end = start + query.length;

  if (start > 0) {
    container.appendChild(document.createTextNode(label.slice(0, start)));
  }

  const mark = document.createElement('mark');
  mark.textContent = label.slice(start, end);
  container.appendChild(mark);

  if (end < label.length) {
    container.appendChild(document.createTextNode(label.slice(end)));
  }
}
