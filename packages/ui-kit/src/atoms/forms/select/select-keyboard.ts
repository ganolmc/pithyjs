/** @codex { "id": "pithy.ui-kit.select-keyboard", "title": "Select Keyboard Handlers", "category": "feature" } */

/**
 * Keyboard event handlers for <Select> — trigger and search input.
 * Implements ARIA combobox keyboard interaction pattern.
 *
 * @internal — not part of public API. Exports are consumed only by Select.ts.
 */

import {
  openDropdown,
  closeDropdown,
  moveActive,
  renderOptions,
  selectValue,
  type DropdownState,
  type DropdownElements,
  type DropdownCallbacks,
} from './select-dropdown';

// -- Type-ahead constants -----------------------------------------------------

const TYPEAHEAD_TIMEOUT = 500;
const PAGE_SIZE = 5;

// -- Trigger keyboard handler ------------------------------------------------

export function createTriggerKeydownHandler(
  state: DropdownState,
  els: DropdownElements,
  cbs: DropdownCallbacks
): { handler: (e: KeyboardEvent) => void; destroy: () => void } {
  let typeaheadBuffer = '';
  let typeaheadTimer: ReturnType<typeof setTimeout> | undefined;

  const handler = (e: KeyboardEvent) => {
    if (cbs.readDisabled() || cbs.readReadonly() || cbs.readLoading()) return;

    // Type-ahead when dropdown is closed — single printable character
    if (
      !state.isOpen &&
      e.key.length === 1 &&
      e.key !== ' ' &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey
    ) {
      e.preventDefault();
      typeaheadBuffer += e.key.toLowerCase();
      clearTimeout(typeaheadTimer);
      typeaheadTimer = setTimeout(() => {
        typeaheadBuffer = '';
      }, TYPEAHEAD_TIMEOUT);

      const options = cbs.readOptions();
      const match = options.find(
        o => !o.disabled && o.label.toLowerCase().startsWith(typeaheadBuffer)
      );
      if (match) {
        selectValue(match.value, match, els, cbs);
      }
      return;
    }

    switch (e.key) {
      case 'Enter':
      case ' ':
        e.preventDefault();
        if (state.isOpen && state.activeIndex >= 0) {
          const opt = state.filteredOptions[state.activeIndex];
          if (opt && !opt.disabled) {
            selectValue(opt.value, opt, els, cbs);
            closeDropdown(state, els);
          }
        } else {
          openDropdown(state, els, cbs);
        }
        break;
      case 'ArrowDown':
        e.preventDefault();
        if (!state.isOpen) {
          openDropdown(state, els, cbs);
        } else {
          moveActive(state, els, cbs, 1);
        }
        break;
      case 'ArrowUp':
        e.preventDefault();
        if (!state.isOpen) {
          openDropdown(state, els, cbs);
        } else {
          moveActive(state, els, cbs, -1);
        }
        break;
      case 'Home':
        if (state.isOpen) {
          e.preventDefault();
          state.activeIndex = -1;
          moveActive(state, els, cbs, 1);
        }
        break;
      case 'End':
        if (state.isOpen) {
          e.preventDefault();
          state.activeIndex = state.filteredOptions.length;
          moveActive(state, els, cbs, -1);
        }
        break;
      case 'PageDown':
        if (state.isOpen) {
          e.preventDefault();
          for (let i = 0; i < PAGE_SIZE; i++) moveActive(state, els, cbs, 1);
        }
        break;
      case 'PageUp':
        if (state.isOpen) {
          e.preventDefault();
          for (let i = 0; i < PAGE_SIZE; i++) moveActive(state, els, cbs, -1);
        }
        break;
      case 'Escape':
        if (state.isOpen) {
          e.preventDefault();
          e.stopPropagation();
          closeDropdown(state, els);
          els.trigger.focus();
        }
        break;
      case 'Tab':
        if (state.isOpen) {
          closeDropdown(state, els);
        }
        break;
    }
  };

  return {
    handler,
    destroy: () => clearTimeout(typeaheadTimer),
  };
}

// -- Search input keyboard handler -------------------------------------------

export function createSearchKeydownHandler(
  state: DropdownState,
  els: DropdownElements,
  cbs: DropdownCallbacks
): (e: KeyboardEvent) => void {
  return (e: KeyboardEvent) => {
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        moveActive(state, els, cbs, 1);
        break;
      case 'ArrowUp':
        e.preventDefault();
        moveActive(state, els, cbs, -1);
        break;
      case 'Enter':
        e.preventDefault();
        if (state.activeIndex >= 0) {
          const opt = state.filteredOptions[state.activeIndex];
          if (opt && !opt.disabled) {
            selectValue(opt.value, opt, els, cbs);
            closeDropdown(state, els);
            els.trigger.focus();
          }
        }
        break;
      case 'Escape':
        e.preventDefault();
        e.stopPropagation();
        if (els.searchInput && els.searchInput.value) {
          els.searchInput.value = '';
          state.searchQuery = '';
          renderOptions(state, els, cbs);
        } else {
          closeDropdown(state, els);
          els.trigger.focus();
        }
        break;
      case 'Home':
        e.preventDefault();
        state.activeIndex = -1;
        moveActive(state, els, cbs, 1);
        break;
      case 'End':
        e.preventDefault();
        state.activeIndex = state.filteredOptions.length;
        moveActive(state, els, cbs, -1);
        break;
      case 'PageDown':
        e.preventDefault();
        for (let i = 0; i < PAGE_SIZE; i++) moveActive(state, els, cbs, 1);
        break;
      case 'PageUp':
        e.preventDefault();
        for (let i = 0; i < PAGE_SIZE; i++) moveActive(state, els, cbs, -1);
        break;
      case 'Tab':
        closeDropdown(state, els);
        // The input lives in the portal at the end of <body>; Tab continues
        // from the trigger, inside any dialog the Select sits in.
        els.trigger.focus();
        break;
    }
  };
}
