import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { signal } from '@pithyjs/signals';
import { Select, type SelectProps } from '../src/atoms/forms/select/Select';
import { resetSelectIdCounter, type SelectOption } from '../src/shared/select';

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

const TEST_OPTIONS: SelectOption[] = [
  { value: 'a', label: 'Alpha' },
  { value: 'b', label: 'Beta' },
  { value: 'c', label: 'Charlie' },
];

const OPTIONS_WITH_DISABLED: SelectOption[] = [
  { value: 'a', label: 'Alpha' },
  { value: 'b', label: 'Beta', disabled: true },
  { value: 'c', label: 'Charlie' },
];

const activeInstances: Array<{ destroy: () => void }> = [];

function renderSelect(
  props: Partial<SelectProps> & {
    label: string;
    options: SelectOption[] | (() => SelectOption[]);
  }
) {
  const result = Select(props as SelectProps);
  const container = document.createElement('div');
  container.appendChild(result.el);
  document.body.appendChild(container);
  activeInstances.push(result);
  return { ...result, container };
}

function getWrapper(container: HTMLElement): HTMLDivElement {
  const el = container.querySelector('.ui-select');
  if (!el) throw new Error('Select did not render a .ui-select wrapper');
  return el as HTMLDivElement;
}

function getTrigger(container: HTMLElement): HTMLDivElement {
  const el = container.querySelector('.ui-select-trigger');
  if (!el) throw new Error('Select did not render a trigger');
  return el as HTMLDivElement;
}

function getValueDisplay(container: HTMLElement): HTMLSpanElement {
  return container.querySelector('.ui-select-value') as HTMLSpanElement;
}

// Dropdown is portaled to <body>, so resolve it via the trigger's aria-controls
// (listbox id) → closest dropdown. Keeps helpers correct when multiple Selects
// are rendered in one test.
function getListbox(container: HTMLElement): HTMLUListElement {
  const listboxId = getTrigger(container).getAttribute('aria-controls');
  const listbox = listboxId ? document.getElementById(listboxId) : null;
  if (!listbox) throw new Error('Select listbox not found');
  return listbox as HTMLUListElement;
}

function getDropdown(container: HTMLElement): HTMLElement {
  const dropdown = getListbox(container).closest('.ui-select-dropdown');
  if (!dropdown) throw new Error('Select dropdown not found');
  return dropdown as HTMLElement;
}

function getOptions(container: HTMLElement): NodeListOf<HTMLLIElement> {
  return getDropdown(container).querySelectorAll("[role='option']");
}

function clickTrigger(container: HTMLElement) {
  getTrigger(container).click();
}

function pressKey(target: HTMLElement, key: string) {
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
}

/* ------------------------------------------------------------------ */
/*  Tests                                                              */
/* ------------------------------------------------------------------ */

describe('<Select> Form Atom', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    resetSelectIdCounter();
    (globalThis as any).__pithyComponentContext = undefined;
    (globalThis as any).__getComponentContext = undefined;
  });

  afterEach(() => {
    activeInstances.forEach(inst => inst.destroy());
    activeInstances.length = 0;
    document.body.innerHTML = '';
    (globalThis as any).__pithyComponentContext = undefined;
    (globalThis as any).__getComponentContext = undefined;
  });

  // ================================================================
  // Basic rendering
  // ================================================================
  describe('Basic rendering', () => {
    // @codex:example pithy.ui-kit.select
    it('renders a wrapper div with a trigger button', () => {
      const { container } = renderSelect({
        label: 'Country',
        options: TEST_OPTIONS,
      });
      const wrapper = getWrapper(container);
      const trigger = getTrigger(container);

      expect(wrapper.tagName).toBe('DIV');
      expect(trigger.tagName).toBe('DIV');
      expect(trigger.getAttribute('role')).toBe('combobox');
      expect(trigger.tabIndex).toBe(0);
    });

    it('applies default classes: ui-select, u-radius-md', () => {
      const { container } = renderSelect({
        label: 'Country',
        options: TEST_OPTIONS,
      });
      const wrapper = getWrapper(container);

      expect(wrapper.classList.contains('ui-select')).toBe(true);
      expect(wrapper.classList.contains('u-radius-md')).toBe(true);
    });

    it('returns { el, destroy }', () => {
      const result = Select({ label: 'Country', options: TEST_OPTIONS });
      expect(result.el).toBeDefined();
      expect(typeof result.destroy).toBe('function');
      result.destroy();
    });

    it('generates a unique id on the trigger', () => {
      const { container: c1 } = renderSelect({
        label: 'First',
        options: TEST_OPTIONS,
      });
      const { container: c2 } = renderSelect({
        label: 'Second',
        options: TEST_OPTIONS,
      });
      const id1 = getTrigger(c1).id;
      const id2 = getTrigger(c2).id;

      expect(id1).toMatch(/^ui-select-\d+$/);
      expect(id2).toMatch(/^ui-select-\d+$/);
      expect(id1).not.toBe(id2);
    });

    it('uses external id when provided', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        id: 'my-select',
      });
      expect(getTrigger(container).id).toBe('my-select');
    });

    it('renders hidden native select for form submission', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        name: 'country',
      });
      const hidden = container.querySelector(
        "select[aria-hidden='true']"
      ) as HTMLSelectElement;
      expect(hidden).toBeTruthy();
      expect(hidden.name).toBe('country');
      expect(hidden.hidden).toBe(true);
    });
  });

  // ================================================================
  // Size prop
  // ================================================================
  describe('Size prop', () => {
    it("defaults to data-size='md'", () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
      });
      expect(getWrapper(container).getAttribute('data-size')).toBe('md');
    });

    it.each(['sm', 'md', 'lg'] as const)("applies size='%s'", size => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        size,
      });
      const wrapper = getWrapper(container);
      expect(wrapper.getAttribute('data-size')).toBe(size);
    });

    it('warns and falls back for invalid size', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        size: 'xl' as any,
      });
      expect(getWrapper(container).getAttribute('data-size')).toBe('md');
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('[<Select>] Invalid size: "xl"')
      );
      warnSpy.mockRestore();
    });
  });

  // ================================================================
  // Label / a11y
  // ================================================================
  describe('Label and accessibility', () => {
    it('sets aria-label from label prop', () => {
      const { container } = renderSelect({
        label: 'Country',
        options: TEST_OPTIONS,
      });
      expect(getTrigger(container).getAttribute('aria-label')).toBe('Country');
    });

    it("sets role='combobox' on trigger", () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
      });
      expect(getTrigger(container).getAttribute('role')).toBe('combobox');
    });

    it("sets aria-haspopup='listbox'", () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
      });
      expect(getTrigger(container).getAttribute('aria-haspopup')).toBe(
        'listbox'
      );
    });

    it("sets aria-expanded='false' initially", () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
      });
      expect(getTrigger(container).getAttribute('aria-expanded')).toBe('false');
    });

    it('sets aria-controls linking to listbox', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
      });
      const trigger = getTrigger(container);
      const listbox = getListbox(container);
      expect(trigger.getAttribute('aria-controls')).toBe(listbox.id);
    });

    it('sets aria-required when required', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        required: true,
      });
      expect(getTrigger(container).getAttribute('aria-required')).toBe('true');
    });

    it("listbox has role='listbox'", () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
      });
      expect(getListbox(container).getAttribute('role')).toBe('listbox');
    });
  });

  // ================================================================
  // Placeholder + value display
  // ================================================================
  describe('Placeholder and value', () => {
    it('shows placeholder when no value is selected', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        placeholder: 'Choose...',
      });
      const display = getValueDisplay(container);
      expect(display.textContent).toBe('Choose...');
      expect(display.classList.contains('ui-select-placeholder')).toBe(true);
    });

    it('shows selected option label when value is provided', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        value: 'b',
      });
      const display = getValueDisplay(container);
      expect(display.textContent).toBe('Beta');
      expect(display.classList.contains('ui-select-placeholder')).toBe(false);
    });

    it('sets data-filled when value is present', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        value: 'a',
      });
      expect(getWrapper(container).hasAttribute('data-filled')).toBe(true);
    });

    it('does not set data-filled when no value', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
      });
      expect(getWrapper(container).hasAttribute('data-filled')).toBe(false);
    });
  });

  // ================================================================
  // Dropdown open/close
  // ================================================================
  describe('Dropdown open/close', () => {
    it('opens dropdown on trigger click', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
      });
      clickTrigger(container);

      expect(getDropdown(container).hidden).toBe(false);
      expect(getTrigger(container).getAttribute('aria-expanded')).toBe('true');
      expect(getWrapper(container).hasAttribute('data-open')).toBe(true);
    });

    it('closes dropdown on second trigger click', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
      });
      clickTrigger(container);
      clickTrigger(container);

      expect(getDropdown(container).hidden).toBe(true);
      expect(getTrigger(container).getAttribute('aria-expanded')).toBe('false');
    });

    it('renders options when opened', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
      });
      clickTrigger(container);

      const options = getOptions(container);
      expect(options.length).toBe(3);
      expect(options[0].textContent).toContain('Alpha');
      expect(options[1].textContent).toContain('Beta');
      expect(options[2].textContent).toContain('Charlie');
    });

    it("marks selected option with aria-selected='true'", () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        value: 'b',
      });
      clickTrigger(container);

      const options = getOptions(container);
      expect(options[0].getAttribute('aria-selected')).toBe('false');
      expect(options[1].getAttribute('aria-selected')).toBe('true');
      expect(options[2].getAttribute('aria-selected')).toBe('false');
    });

    it('closes on Escape key', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
      });
      clickTrigger(container);
      pressKey(getTrigger(container), 'Escape');

      expect(getDropdown(container).hidden).toBe(true);
    });

    it('does not open when disabled', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        disabled: true,
      });
      clickTrigger(container);
      expect(getDropdown(container).hidden).toBe(true);
    });

    it('does not open when readonly', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        readonly: true,
      });
      clickTrigger(container);
      expect(getDropdown(container).hidden).toBe(true);
    });

    it('closes on outside click', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
      });
      clickTrigger(container);
      expect(getDropdown(container).hidden).toBe(false);

      // Click outside the select wrapper
      document.body.click();
      expect(getDropdown(container).hidden).toBe(true);
      expect(getTrigger(container).getAttribute('aria-expanded')).toBe('false');
    });

    it('closes on focusout when focus leaves wrapper', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
      });
      clickTrigger(container);
      expect(getDropdown(container).hidden).toBe(false);

      // Simulate focusout with relatedTarget outside wrapper
      const wrapper = getWrapper(container);
      const externalEl = document.createElement('input');
      document.body.appendChild(externalEl);
      wrapper.dispatchEvent(
        new FocusEvent('focusout', { bubbles: true, relatedTarget: externalEl })
      );

      expect(getDropdown(container).hidden).toBe(true);
    });

    it('does NOT close on focusout when focus stays within wrapper', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        searchable: true,
      });
      clickTrigger(container);
      expect(getDropdown(container).hidden).toBe(false);

      const wrapper = getWrapper(container);
      const searchInput = document.body.querySelector(
        '.ui-select-search-input'
      ) as HTMLInputElement;
      // Focus moves to search input inside wrapper — should NOT close
      wrapper.dispatchEvent(
        new FocusEvent('focusout', {
          bubbles: true,
          relatedTarget: searchInput,
        })
      );

      expect(getDropdown(container).hidden).toBe(false);
    });
  });

  // ================================================================
  // Option selection
  // ================================================================
  describe('Option selection', () => {
    it('fires onChange when an option is clicked', () => {
      const onChange = vi.fn();
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        onChange,
      });
      clickTrigger(container);
      getOptions(container)[1].click();

      expect(onChange).toHaveBeenCalledWith('b', TEST_OPTIONS[1]);
    });

    it('closes dropdown after selection', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
      });
      clickTrigger(container);
      getOptions(container)[0].click();

      expect(getDropdown(container).hidden).toBe(true);
    });

    it('does not select disabled options', () => {
      const onChange = vi.fn();
      const { container } = renderSelect({
        label: 'Test',
        options: OPTIONS_WITH_DISABLED,
        onChange,
      });
      clickTrigger(container);
      getOptions(container)[1].click(); // Beta is disabled

      expect(onChange).not.toHaveBeenCalled();
      expect(getDropdown(container).hidden).toBe(false); // stays open
    });

    it('ignores an option click once the dropdown has started closing', () => {
      const onChange = vi.fn();
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        onChange,
      });
      clickTrigger(container);
      const option = getOptions(container)[1];
      // Closed, but (with motion) still visible for the exit animation.
      clickTrigger(container);
      expect(getTrigger(container).getAttribute('aria-expanded')).toBe('false');
      option.click();

      expect(onChange).not.toHaveBeenCalled();
    });

    it('marks disabled options with aria-disabled', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: OPTIONS_WITH_DISABLED,
      });
      clickTrigger(container);

      const opts = getOptions(container);
      expect(opts[1].getAttribute('aria-disabled')).toBe('true');
      expect(opts[1].classList.contains('ui-select-option-disabled')).toBe(
        true
      );
    });
  });

  // ================================================================
  // Keyboard navigation
  // ================================================================
  describe('Keyboard navigation', () => {
    it('opens on Enter key', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
      });
      pressKey(getTrigger(container), 'Enter');

      expect(getDropdown(container).hidden).toBe(false);
    });

    it('opens on Space key', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
      });
      pressKey(getTrigger(container), ' ');

      expect(getDropdown(container).hidden).toBe(false);
    });

    it('opens on ArrowDown key', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
      });
      pressKey(getTrigger(container), 'ArrowDown');

      expect(getDropdown(container).hidden).toBe(false);
    });

    it('navigates with ArrowDown', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
      });
      const trigger = getTrigger(container);
      clickTrigger(container);

      pressKey(trigger, 'ArrowDown');
      let active = document.body.querySelector('.ui-select-option-active');
      expect(active?.textContent).toContain('Alpha');

      pressKey(trigger, 'ArrowDown');
      active = document.body.querySelector('.ui-select-option-active');
      expect(active?.textContent).toContain('Beta');
    });

    it('navigates with ArrowUp', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
      });
      const trigger = getTrigger(container);
      clickTrigger(container);

      // Start from end
      pressKey(trigger, 'ArrowUp');
      const active = document.body.querySelector('.ui-select-option-active');
      expect(active?.textContent).toContain('Charlie');
    });

    it('wraps around at boundaries', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
      });
      const trigger = getTrigger(container);
      clickTrigger(container);

      // Navigate past end
      pressKey(trigger, 'ArrowDown'); // Alpha
      pressKey(trigger, 'ArrowDown'); // Beta
      pressKey(trigger, 'ArrowDown'); // Charlie
      pressKey(trigger, 'ArrowDown'); // wraps to Alpha
      const active = document.body.querySelector('.ui-select-option-active');
      expect(active?.textContent).toContain('Alpha');
    });

    it('selects active option on Enter', () => {
      const onChange = vi.fn();
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        onChange,
      });
      const trigger = getTrigger(container);
      clickTrigger(container);
      pressKey(trigger, 'ArrowDown'); // Alpha
      pressKey(trigger, 'ArrowDown'); // Beta
      pressKey(trigger, 'Enter');

      expect(onChange).toHaveBeenCalledWith('b', TEST_OPTIONS[1]);
      expect(getDropdown(container).hidden).toBe(true);
    });

    it('skips disabled options during navigation', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: OPTIONS_WITH_DISABLED,
      });
      const trigger = getTrigger(container);
      clickTrigger(container);

      pressKey(trigger, 'ArrowDown'); // Alpha
      pressKey(trigger, 'ArrowDown'); // skips Beta (disabled), goes to Charlie
      const active = document.body.querySelector('.ui-select-option-active');
      expect(active?.textContent).toContain('Charlie');
    });

    it('Home key moves to first option', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
      });
      const trigger = getTrigger(container);
      clickTrigger(container);

      pressKey(trigger, 'End'); // go to last
      pressKey(trigger, 'Home'); // go to first
      const active = document.body.querySelector('.ui-select-option-active');
      expect(active?.textContent).toContain('Alpha');
    });

    it('End key moves to last option', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
      });
      const trigger = getTrigger(container);
      clickTrigger(container);

      pressKey(trigger, 'End');
      const active = document.body.querySelector('.ui-select-option-active');
      expect(active?.textContent).toContain('Charlie');
    });

    it('Tab closes dropdown', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
      });
      clickTrigger(container);
      pressKey(getTrigger(container), 'Tab');

      expect(getDropdown(container).hidden).toBe(true);
    });
  });

  // ================================================================
  // Searchable
  // ================================================================
  describe('Searchable', () => {
    it('renders search input when searchable', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        searchable: true,
      });
      clickTrigger(container);

      const searchInput = document.body.querySelector(
        '.ui-select-search-input'
      ) as HTMLInputElement;
      expect(searchInput).toBeTruthy();
      expect(searchInput.getAttribute('role')).toBe('searchbox');
      expect(searchInput.getAttribute('aria-label')).toBe('Search Test');
    });

    it('filters options as user types', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        searchable: true,
      });
      clickTrigger(container);

      const searchInput = document.body.querySelector(
        '.ui-select-search-input'
      ) as HTMLInputElement;
      searchInput.value = 'al';
      searchInput.dispatchEvent(new Event('input', { bubbles: true }));

      const options = getOptions(container);
      expect(options.length).toBe(1);
      expect(options[0].textContent).toContain('Alpha');
    });

    it('shows empty state when no options match', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        searchable: true,
      });
      clickTrigger(container);

      const searchInput = document.body.querySelector(
        '.ui-select-search-input'
      ) as HTMLInputElement;
      searchInput.value = 'xyz';
      searchInput.dispatchEvent(new Event('input', { bubbles: true }));

      const emptyEl = document.body.querySelector(
        '.ui-select-empty'
      ) as HTMLElement;
      expect(emptyEl.hidden).toBe(false);
      expect(emptyEl.textContent).toBe('No options found');
    });

    it('keyboard nav works from search input', () => {
      const onChange = vi.fn();
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        searchable: true,
        onChange,
      });
      clickTrigger(container);

      const searchInput = document.body.querySelector(
        '.ui-select-search-input'
      ) as HTMLInputElement;
      pressKey(searchInput, 'ArrowDown'); // Alpha
      pressKey(searchInput, 'Enter');

      expect(onChange).toHaveBeenCalledWith('a', TEST_OPTIONS[0]);
    });

    it('Escape in search closes dropdown', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        searchable: true,
      });
      clickTrigger(container);

      const searchInput = document.body.querySelector(
        '.ui-select-search-input'
      ) as HTMLInputElement;
      pressKey(searchInput, 'Escape');

      expect(getDropdown(container).hidden).toBe(true);
    });
  });

  // ================================================================
  // Clearable
  // ================================================================
  describe('Clearable', () => {
    it('shows clear button when value is selected', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        clearable: true,
        value: 'a',
      });
      const clearBtn = container.querySelector(
        '.ui-select-clear'
      ) as HTMLButtonElement;
      expect(clearBtn.hasAttribute('data-hidden')).toBe(false);
    });

    it('hides clear button when no value', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        clearable: true,
      });
      const clearBtn = container.querySelector(
        '.ui-select-clear'
      ) as HTMLButtonElement;
      expect(clearBtn.hasAttribute('data-hidden')).toBe(true);
    });

    it('fires onChange with empty value on clear click', () => {
      const onChange = vi.fn();
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        clearable: true,
        value: 'a',
        onChange,
      });
      const clearBtn = container.querySelector(
        '.ui-select-clear'
      ) as HTMLButtonElement;
      clearBtn.click();

      expect(onChange).toHaveBeenCalledWith('', undefined);
    });

    it('clear button has accessible label', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        clearable: true,
        value: 'a',
      });
      const clearBtn = container.querySelector(
        '.ui-select-clear'
      ) as HTMLButtonElement;
      expect(clearBtn.getAttribute('aria-label')).toBe('Clear selection');
    });
  });

  // ================================================================
  // Disabled / Readonly states
  // ================================================================
  describe('Disabled state', () => {
    it('sets data-disabled and disables trigger', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        disabled: true,
      });
      const wrapper = getWrapper(container);
      const trigger = getTrigger(container);

      expect(wrapper.hasAttribute('data-disabled')).toBe(true);
      expect(trigger.getAttribute('aria-disabled')).toBe('true');
      expect(trigger.tabIndex).toBe(-1);
    });

    it('accepts signal for disabled', () => {
      const disabled = signal(false);
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        disabled,
      });
      expect(getWrapper(container).hasAttribute('data-disabled')).toBe(false);

      disabled.set(true);
      expect(getWrapper(container).hasAttribute('data-disabled')).toBe(true);
    });
  });

  describe('Readonly state', () => {
    it('sets data-readonly', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        readonly: true,
      });
      expect(getWrapper(container).hasAttribute('data-readonly')).toBe(true);
    });

    it('accepts signal for readonly', () => {
      const ro = signal(false);
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        readonly: ro,
      });
      expect(getWrapper(container).hasAttribute('data-readonly')).toBe(false);

      ro.set(true);
      expect(getWrapper(container).hasAttribute('data-readonly')).toBe(true);
      // Should not open when readonly
      clickTrigger(container);
      expect(getDropdown(container).hidden).toBe(true);
    });
  });

  // ================================================================
  // Error state
  // ================================================================
  describe('Error state', () => {
    it('sets data-error and aria-invalid on error', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        error: true,
      });
      expect(getWrapper(container).hasAttribute('data-error')).toBe(true);
      expect(getTrigger(container).getAttribute('aria-invalid')).toBe('true');
    });

    it('shows error message when error is true', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        error: true,
        errorMessage: 'Required field',
      });
      const errorEl = container.querySelector(
        '.ui-form-error'
      ) as HTMLSpanElement;
      expect(errorEl.hidden).toBe(false);
      expect(errorEl.textContent).toBe('Required field');
      expect(errorEl.getAttribute('role')).toBe('alert');
    });

    it('hides error message when error is false', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        error: false,
        errorMessage: 'Required field',
      });
      const errorEl = container.querySelector(
        '.ui-form-error'
      ) as HTMLSpanElement;
      expect(errorEl.hidden).toBe(true);
    });

    it('error message hides helper text', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        error: true,
        errorMessage: 'Bad',
        helperText: 'Pick one',
      });
      const helperEl = container.querySelector(
        '.ui-form-helper'
      ) as HTMLSpanElement;
      const errorEl = container.querySelector(
        '.ui-form-error'
      ) as HTMLSpanElement;

      expect(errorEl.hidden).toBe(false);
      expect(helperEl.hidden).toBe(true);
    });

    it('shows alert icon on error', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        error: true,
      });
      const stateIcon = container.querySelector(
        '.ui-select-state-icon'
      ) as HTMLElement;
      expect(stateIcon.hidden).toBe(false);
      expect(stateIcon.classList.contains('ui-select-state-icon-error')).toBe(
        true
      );
    });

    it('accepts signal for error', () => {
      const err = signal(false);
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        error: err,
      });
      expect(getWrapper(container).hasAttribute('data-error')).toBe(false);
      expect(getTrigger(container).getAttribute('aria-invalid')).toBeNull();

      err.set(true);
      expect(getWrapper(container).hasAttribute('data-error')).toBe(true);
      expect(getTrigger(container).getAttribute('aria-invalid')).toBe('true');
    });

    it('accepts signal for errorMessage', () => {
      const msg = signal('Initial error');
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        error: true,
        errorMessage: msg,
      });
      const errorEl = container.querySelector(
        '.ui-form-error'
      ) as HTMLSpanElement;
      expect(errorEl.textContent).toBe('Initial error');

      msg.set('Updated error');
      expect(errorEl.textContent).toBe('Updated error');
    });
  });

  // ================================================================
  // Success state
  // ================================================================
  describe('Success state', () => {
    it('sets data-success', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        success: true,
      });
      expect(getWrapper(container).hasAttribute('data-success')).toBe(true);
    });

    it('shows checkmark icon on success', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        success: true,
      });
      const stateIcon = container.querySelector(
        '.ui-select-state-icon'
      ) as HTMLElement;
      expect(stateIcon.hidden).toBe(false);
      expect(stateIcon.classList.contains('ui-select-state-icon-success')).toBe(
        true
      );
    });

    it('error takes precedence over success', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        error: true,
        success: true,
      });
      const stateIcon = container.querySelector(
        '.ui-select-state-icon'
      ) as HTMLElement;
      expect(stateIcon.classList.contains('ui-select-state-icon-error')).toBe(
        true
      );
      expect(stateIcon.classList.contains('ui-select-state-icon-success')).toBe(
        false
      );
    });

    it('accepts signal for success', () => {
      const ok = signal(false);
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        success: ok,
      });
      expect(getWrapper(container).hasAttribute('data-success')).toBe(false);

      ok.set(true);
      expect(getWrapper(container).hasAttribute('data-success')).toBe(true);
      const stateIcon = container.querySelector(
        '.ui-select-state-icon'
      ) as HTMLElement;
      expect(stateIcon.hidden).toBe(false);
      expect(stateIcon.classList.contains('ui-select-state-icon-success')).toBe(
        true
      );
    });
  });

  // ================================================================
  // Helper text
  // ================================================================
  describe('Helper text', () => {
    it('renders helper text below select', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        helperText: 'Pick your favorite',
      });
      const helper = container.querySelector(
        '.ui-form-helper'
      ) as HTMLSpanElement;
      expect(helper.textContent).toBe('Pick your favorite');
    });

    it('links helper via aria-describedby', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        helperText: 'Pick one',
      });
      const trigger = getTrigger(container);
      const helper = container.querySelector(
        '.ui-form-helper'
      ) as HTMLSpanElement;
      expect(trigger.getAttribute('aria-describedby')).toBe(helper.id);
    });
  });

  // ================================================================
  // Loading state
  // ================================================================
  describe('Loading state', () => {
    it('sets aria-busy and ui-select-loading class', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        loading: true,
      });
      const wrapper = getWrapper(container);
      const trigger = getTrigger(container);

      expect(wrapper.classList.contains('ui-select-loading')).toBe(true);
      expect(trigger.getAttribute('aria-busy')).toBe('true');
    });

    it('hides chevron when loading', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        loading: true,
      });
      const chevron = container.querySelector(
        '.ui-select-chevron'
      ) as HTMLElement;
      expect(chevron.hidden).toBe(true);
    });

    it('does not open when loading', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        loading: true,
      });
      clickTrigger(container);
      expect(getDropdown(container).hidden).toBe(true);
    });

    it('accepts signal for loading', () => {
      const isLoading = signal(false);
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        loading: isLoading,
      });
      expect(
        getWrapper(container).classList.contains('ui-select-loading')
      ).toBe(false);
      expect(getTrigger(container).getAttribute('aria-busy')).toBeNull();

      isLoading.set(true);
      expect(
        getWrapper(container).classList.contains('ui-select-loading')
      ).toBe(true);
      expect(getTrigger(container).getAttribute('aria-busy')).toBe('true');
    });
  });

  // ================================================================
  // Reactive value (signal)
  // ================================================================
  describe('Reactive value', () => {
    it('updates display when signal value changes', () => {
      const val = signal('a');
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        value: val,
      });
      expect(getValueDisplay(container).textContent).toBe('Alpha');

      val.set('c');
      expect(getValueDisplay(container).textContent).toBe('Charlie');
    });

    it('updates data-filled when signal clears', () => {
      const val = signal('a');
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        value: val,
      });
      expect(getWrapper(container).hasAttribute('data-filled')).toBe(true);

      val.set('');
      expect(getWrapper(container).hasAttribute('data-filled')).toBe(false);
    });
  });

  // ================================================================
  // Uncontrolled select (no value prop)
  // ================================================================
  describe('Uncontrolled select', () => {
    it('updates display after selecting an option without value prop', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        placeholder: 'Choose...',
      });
      expect(getValueDisplay(container).textContent).toBe('Choose...');

      clickTrigger(container);
      getOptions(container)[1].click(); // Beta

      expect(getValueDisplay(container).textContent).toBe('Beta');
      expect(getWrapper(container).hasAttribute('data-filled')).toBe(true);
    });

    it('clears display on clear button in uncontrolled mode', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        clearable: true,
        placeholder: 'Choose...',
      });

      // Select an option
      clickTrigger(container);
      getOptions(container)[0].click(); // Alpha
      expect(getValueDisplay(container).textContent).toBe('Alpha');

      // Clear it
      const clearBtn = container.querySelector(
        '.ui-select-clear'
      ) as HTMLButtonElement;
      clearBtn.click();
      expect(getValueDisplay(container).textContent).toBe('Choose...');
      expect(getWrapper(container).hasAttribute('data-filled')).toBe(false);
    });
  });

  // ================================================================
  // Reactive options
  // ================================================================
  describe('Reactive options', () => {
    it('re-renders options when signal changes and dropdown is open', () => {
      const opts = signal<SelectOption[]>([{ value: 'x', label: 'X-Ray' }]);
      const { container } = renderSelect({
        label: 'Test',
        options: opts,
      });
      clickTrigger(container);
      expect(getOptions(container).length).toBe(1);

      opts.set([
        { value: 'x', label: 'X-Ray' },
        { value: 'y', label: 'Yankee' },
      ]);
      // Signal triggers effect → applyState → re-renders options
      expect(getOptions(container).length).toBe(2);
    });
  });

  // ================================================================
  // Destroy
  // ================================================================
  describe('Destroy', () => {
    it('cleans up DOM on destroy', () => {
      const { container, destroy } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
      });
      destroy();

      const wrapper = container.querySelector('.ui-select');
      // wrapper should have no children after replaceChildren()
      expect(wrapper?.children.length ?? 0).toBe(0);
    });

    it('removes document click listener on destroy', () => {
      const { destroy } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
      });
      const spy = vi.spyOn(document, 'removeEventListener');
      destroy();
      expect(spy).toHaveBeenCalledWith('click', expect.any(Function));
      spy.mockRestore();
    });
  });

  // ================================================================
  // Visual polish features
  // ================================================================
  describe('Visual polish', () => {
    // -- aria-hidden on state icon --
    it("state icon has aria-hidden='true'", () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        error: true,
      });
      const icon = container.querySelector(
        '.ui-select-state-icon'
      ) as HTMLElement;
      expect(icon.getAttribute('aria-hidden')).toBe('true');
    });

    // -- Dynamic aria-describedby swaps on error toggle --
    it('aria-describedby swaps from helper to error on error toggle', () => {
      const err = signal(false);
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        error: err,
        errorMessage: 'Bad',
        helperText: 'Help',
      });
      const trigger = getTrigger(container);
      const helperId = container.querySelector('.ui-form-helper')!.id;
      const errorId = container.querySelector('.ui-form-error')!.id;

      expect(trigger.getAttribute('aria-describedby')).toBe(helperId);

      err.set(true);
      expect(trigger.getAttribute('aria-describedby')).toContain(errorId);
    });

    // -- Empty label DEV warning --
    it('warns on empty label in DEV', () => {
      const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      renderSelect({ label: '', options: TEST_OPTIONS });
      expect(spy).toHaveBeenCalledWith(expect.stringContaining('Empty label'));
      spy.mockRestore();
    });

    // -- Search input placeholder --
    it('search input has placeholder text', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        searchable: true,
      });
      clickTrigger(container);
      const search = document.body.querySelector(
        '.ui-select-search-input'
      ) as HTMLInputElement;
      expect(search.placeholder).toBe('Search\u2026');
    });

    // -- Live region announces filtered count --
    it('live region announces filtered count', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        searchable: true,
      });
      clickTrigger(container);

      const liveRegion = container.querySelector(
        "[role='status']"
      ) as HTMLElement;
      expect(liveRegion).toBeTruthy();
      expect(liveRegion.textContent).toBe('3 options');

      const search = document.body.querySelector(
        '.ui-select-search-input'
      ) as HTMLInputElement;
      search.value = 'al';
      search.dispatchEvent(new Event('input', { bubbles: true }));
      expect(liveRegion.textContent).toBe('1 of 3 options');

      search.value = 'zzz';
      search.dispatchEvent(new Event('input', { bubbles: true }));
      expect(liveRegion.textContent).toBe('No results');
    });

    // -- Escape clears search first, then closes --
    it('Escape clears search text first, second Escape closes', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        searchable: true,
      });
      clickTrigger(container);

      const search = document.body.querySelector(
        '.ui-select-search-input'
      ) as HTMLInputElement;
      search.value = 'al';
      search.dispatchEvent(new Event('input', { bubbles: true }));
      expect(getOptions(container).length).toBe(1);

      pressKey(search, 'Escape');
      // First Escape clears search, dropdown stays open
      expect(search.value).toBe('');
      expect(getDropdown(container).hidden).toBe(false);

      pressKey(search, 'Escape');
      // Second Escape closes
      expect(getDropdown(container).hidden).toBe(true);
    });

    // -- Type-ahead on closed trigger --
    it('type-ahead selects matching option when dropdown is closed', () => {
      const onChange = vi.fn();
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        onChange,
      });
      const trigger = getTrigger(container);

      // Type "c" — should match "Charlie"
      trigger.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'c', bubbles: true })
      );
      expect(onChange).toHaveBeenCalledWith('c', TEST_OPTIONS[2]);
      expect(getDropdown(container).hidden).toBe(true); // stays closed
    });

    // -- Reposition (not close) on ancestor scroll --
    it('stays open on document scroll and repositions', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
      });
      clickTrigger(container);
      const dropdown = getDropdown(container);
      expect(dropdown.hidden).toBe(false);

      document.dispatchEvent(new Event('scroll', { bubbles: true }));
      expect(dropdown.hidden).toBe(false);
    });

    it('closes dropdown on pithy:dismiss-popovers event', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
      });
      clickTrigger(container);
      expect(getDropdown(container).hidden).toBe(false);

      document.dispatchEvent(new CustomEvent('pithy:dismiss-popovers'));
      expect(getDropdown(container).hidden).toBe(true);
    });

    // -- Required attribute --
    it('sets data-required on wrapper when required', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        required: true,
      });
      expect(getWrapper(container).hasAttribute('data-required')).toBe(true);
    });

    // -- Page Up / Page Down --
    it('PageDown jumps multiple options', () => {
      const manyOptions: SelectOption[] = Array.from(
        { length: 10 },
        (_, i) => ({
          value: String(i),
          label: `Option ${i}`,
        })
      );
      const { container } = renderSelect({
        label: 'Test',
        options: manyOptions,
      });
      const trigger = getTrigger(container);
      clickTrigger(container);

      pressKey(trigger, 'ArrowDown'); // Option 0
      pressKey(trigger, 'PageDown'); // jumps 5 → Option 5
      const active = document.body.querySelector('.ui-select-option-active');
      expect(active?.textContent).toContain('Option 5');
    });

    it('PageUp jumps multiple options backward', () => {
      const manyOptions: SelectOption[] = Array.from(
        { length: 10 },
        (_, i) => ({
          value: String(i),
          label: `Option ${i}`,
        })
      );
      const { container } = renderSelect({
        label: 'Test',
        options: manyOptions,
      });
      const trigger = getTrigger(container);
      clickTrigger(container);

      pressKey(trigger, 'End'); // Option 9
      pressKey(trigger, 'PageUp'); // jumps 5 → Option 4
      const active = document.body.querySelector('.ui-select-option-active');
      expect(active?.textContent).toContain('Option 4');
    });

    // -- Search highlight matching text --
    it('search highlights matching substring with <mark>', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        searchable: true,
      });
      clickTrigger(container);

      const search = document.body.querySelector(
        '.ui-select-search-input'
      ) as HTMLInputElement;
      search.value = 'lph';
      search.dispatchEvent(new Event('input', { bubbles: true }));

      const label = document.body.querySelector(
        '.ui-select-option-label'
      ) as HTMLElement;
      const mark = label.querySelector('mark');
      expect(mark).toBeTruthy();
      expect(mark!.textContent).toBe('lph');
      expect(label.textContent).toBe('Alpha');
    });

    // -- Clear button keydown does not open dropdown --
    it('Enter on clear button does not open dropdown', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        clearable: true,
        value: 'a',
      });
      const clearBtn = container.querySelector(
        '.ui-select-clear'
      ) as HTMLButtonElement;
      clearBtn.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })
      );

      expect(getDropdown(container).hidden).toBe(true);
    });
  });

  // ================================================================
  // Wrapper structure
  // ================================================================
  describe('Wrapper structure', () => {
    it('wraps in ui-select-wrapper when helperText is provided', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        helperText: 'Help',
      });
      expect(container.querySelector('.ui-select-wrapper')).toBeTruthy();
    });

    it('wraps in ui-select-wrapper when errorMessage is provided', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        errorMessage: 'Error',
      });
      expect(container.querySelector('.ui-select-wrapper')).toBeTruthy();
    });

    it('does not wrap when no sub-text', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
      });
      expect(container.querySelector('.ui-select-wrapper')).toBeFalsy();
    });
  });

  // ================================================================
  // Focus / Blur callbacks
  // ================================================================
  describe('Focus and Blur callbacks', () => {
    it('fires onBlur when focus leaves the wrapper', () => {
      const onBlur = vi.fn();
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        onBlur,
      });
      const wrapper = getWrapper(container);
      const externalEl = document.createElement('input');
      document.body.appendChild(externalEl);
      wrapper.dispatchEvent(
        new FocusEvent('focusout', { bubbles: true, relatedTarget: externalEl })
      );
      expect(onBlur).toHaveBeenCalledTimes(1);
    });

    it('does NOT fire onBlur when focus stays inside wrapper', () => {
      const onBlur = vi.fn();
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        searchable: true,
        onBlur,
      });
      clickTrigger(container);
      const wrapper = getWrapper(container);
      const searchInput = document.body.querySelector(
        '.ui-select-search-input'
      ) as HTMLInputElement;
      wrapper.dispatchEvent(
        new FocusEvent('focusout', {
          bubbles: true,
          relatedTarget: searchInput,
        })
      );
      expect(onBlur).not.toHaveBeenCalled();
    });

    it('fires onFocus when trigger receives focus', () => {
      const onFocus = vi.fn();
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        onFocus,
      });
      const trigger = getTrigger(container);
      trigger.dispatchEvent(new FocusEvent('focus', { bubbles: true }));
      expect(onFocus).toHaveBeenCalledTimes(1);
    });
  });

  // ================================================================
  // aria-activedescendant
  // ================================================================
  describe('aria-activedescendant', () => {
    it('sets aria-activedescendant on trigger during keyboard nav', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
      });
      const trigger = getTrigger(container);
      clickTrigger(container);
      pressKey(trigger, 'ArrowDown');
      expect(trigger.getAttribute('aria-activedescendant')).toMatch(
        /option-0$/
      );
    });

    it('sets aria-activedescendant on search input when searchable', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        searchable: true,
      });
      clickTrigger(container);
      const searchInput = document.body.querySelector(
        '.ui-select-search-input'
      ) as HTMLInputElement;
      pressKey(searchInput, 'ArrowDown');
      expect(searchInput.getAttribute('aria-activedescendant')).toMatch(
        /option-0$/
      );
    });

    it('clears aria-activedescendant on close', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
      });
      const trigger = getTrigger(container);
      clickTrigger(container);
      pressKey(trigger, 'ArrowDown');
      pressKey(trigger, 'Escape');
      expect(trigger.getAttribute('aria-activedescendant')).toBeNull();
    });
  });

  // ================================================================
  // aria-readonly
  // ================================================================
  describe('aria-readonly', () => {
    it('sets aria-readonly on trigger when readonly', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        readonly: true,
      });
      expect(getTrigger(container).getAttribute('aria-readonly')).toBe('true');
    });

    it('removes aria-readonly when not readonly', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        readonly: false,
      });
      expect(getTrigger(container).getAttribute('aria-readonly')).toBeNull();
    });

    it('toggles aria-readonly with signal', () => {
      const ro = signal(false);
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        readonly: ro,
      });
      expect(getTrigger(container).getAttribute('aria-readonly')).toBeNull();
      ro.set(true);
      expect(getTrigger(container).getAttribute('aria-readonly')).toBe('true');
    });
  });

  // ================================================================
  // Hidden <select> form integration
  // ================================================================
  describe('Hidden select form integration', () => {
    it('syncs value to hidden <select>', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        value: 'b',
        name: 'country',
      });
      const hidden = container.querySelector('select') as HTMLSelectElement;
      expect(hidden.value).toBe('b');
    });

    it('does not set required on hidden <select> (uses aria-required on trigger)', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        required: true,
      });
      const hidden = container.querySelector('select') as HTMLSelectElement;
      const trigger = container.querySelector(
        '.ui-select-trigger'
      ) as HTMLElement;
      expect(hidden.required).toBe(false);
      expect(trigger.getAttribute('aria-required')).toBe('true');
    });

    it('sets disabled on hidden <select>', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        disabled: true,
      });
      const hidden = container.querySelector('select') as HTMLSelectElement;
      expect(hidden.disabled).toBe(true);
    });

    it('clears hidden <select> on clear', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        clearable: true,
        value: 'a',
        name: 'country',
      });
      const clearBtn = container.querySelector(
        '.ui-select-clear'
      ) as HTMLButtonElement;
      clearBtn.click();
      const hidden = container.querySelector('select') as HTMLSelectElement;
      expect(hidden.value).toBe('');
    });
  });

  // ================================================================
  // Close dropdown on reactive state change
  // ================================================================
  describe('Close dropdown on reactive state change', () => {
    it('closes when disabled becomes true while open', () => {
      const dis = signal(false);
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        disabled: dis,
      });
      clickTrigger(container);
      expect(getDropdown(container).hidden).toBe(false);
      dis.set(true);
      expect(getDropdown(container).hidden).toBe(true);
    });

    it('closes when readonly becomes true while open', () => {
      const ro = signal(false);
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        readonly: ro,
      });
      clickTrigger(container);
      expect(getDropdown(container).hidden).toBe(false);
      ro.set(true);
      expect(getDropdown(container).hidden).toBe(true);
    });

    it('closes when loading becomes true while open', () => {
      const ld = signal(false);
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        loading: ld,
      });
      clickTrigger(container);
      expect(getDropdown(container).hidden).toBe(false);
      ld.set(true);
      expect(getDropdown(container).hidden).toBe(true);
    });
  });

  // ================================================================
  // Clear button during loading
  // ================================================================
  describe('Clear button during loading', () => {
    it('hides clear button when loading is true', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        clearable: true,
        value: 'a',
        loading: true,
      });
      const clearBtn = container.querySelector(
        '.ui-select-clear'
      ) as HTMLButtonElement;
      expect(clearBtn.hasAttribute('data-hidden')).toBe(true);
      expect(clearBtn.tabIndex).toBe(-1);
    });
  });

  // ================================================================
  // Search input keyboard nav edge cases
  // ================================================================
  describe('Search input keyboard edge cases', () => {
    it('Home key in search moves to first option', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        searchable: true,
      });
      clickTrigger(container);
      const searchInput = document.body.querySelector(
        '.ui-select-search-input'
      ) as HTMLInputElement;
      pressKey(searchInput, 'End');
      pressKey(searchInput, 'Home');
      const active = document.body.querySelector('.ui-select-option-active');
      expect(active?.textContent).toContain('Alpha');
    });

    it('End key in search moves to last option', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        searchable: true,
      });
      clickTrigger(container);
      const searchInput = document.body.querySelector(
        '.ui-select-search-input'
      ) as HTMLInputElement;
      pressKey(searchInput, 'End');
      const active = document.body.querySelector('.ui-select-option-active');
      expect(active?.textContent).toContain('Charlie');
    });

    it('Tab in search closes dropdown', () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        searchable: true,
      });
      clickTrigger(container);
      const searchInput = document.body.querySelector(
        '.ui-select-search-input'
      ) as HTMLInputElement;
      pressKey(searchInput, 'Tab');
      expect(getDropdown(container).hidden).toBe(true);
    });

    it('PageDown in search jumps multiple options', () => {
      const manyOptions: SelectOption[] = Array.from(
        { length: 10 },
        (_, i) => ({
          value: String(i),
          label: `Option ${i}`,
        })
      );
      const { container } = renderSelect({
        label: 'Test',
        options: manyOptions,
        searchable: true,
      });
      clickTrigger(container);
      const searchInput = document.body.querySelector(
        '.ui-select-search-input'
      ) as HTMLInputElement;
      pressKey(searchInput, 'ArrowDown'); // Option 0
      pressKey(searchInput, 'PageDown'); // jumps 5 → Option 5
      const active = document.body.querySelector('.ui-select-option-active');
      expect(active?.textContent).toContain('Option 5');
    });
  });

  // ================================================================
  // Multi-character type-ahead
  // ================================================================
  describe('Multi-character type-ahead', () => {
    it('type-ahead accumulates characters for matching', () => {
      const onChange = vi.fn();
      const options: SelectOption[] = [
        { value: 'ca', label: 'Cat' },
        { value: 'ch', label: 'Charlie' },
        { value: 'do', label: 'Dog' },
      ];
      const { container } = renderSelect({ label: 'Test', options, onChange });
      const trigger = getTrigger(container);
      // Type "ch" quickly — should match "Charlie" not "Cat"
      trigger.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'c', bubbles: true })
      );
      trigger.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'h', bubbles: true })
      );
      expect(onChange).toHaveBeenLastCalledWith('ch', options[1]);
    });
  });

  // ================================================================
  // Clear button aria-hidden toggling
  // ================================================================
  describe('Clear button aria-hidden', () => {
    it("clear button has aria-hidden='true' when hidden", () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        clearable: true,
      });
      const clearBtn = container.querySelector(
        '.ui-select-clear'
      ) as HTMLButtonElement;
      expect(clearBtn.getAttribute('aria-hidden')).toBe('true');
    });

    it("clear button has aria-hidden='false' when visible", () => {
      const { container } = renderSelect({
        label: 'Test',
        options: TEST_OPTIONS,
        clearable: true,
        value: 'a',
      });
      const clearBtn = container.querySelector(
        '.ui-select-clear'
      ) as HTMLButtonElement;
      expect(clearBtn.getAttribute('aria-hidden')).toBe('false');
    });
  });

  // ================================================================
  // Listbox aria-label
  // ================================================================
  describe('Listbox aria-label', () => {
    it('listbox has aria-label matching the select label', () => {
      const { container } = renderSelect({
        label: 'Country',
        options: TEST_OPTIONS,
      });
      const listbox = getListbox(container);
      expect(listbox.getAttribute('aria-label')).toBe('Country');
    });
  });

  // ================================================================
  // DEV warning for empty string value
  // ================================================================
  describe('DEV warnings', () => {
    it('warns when an option has empty string value', () => {
      const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const options: SelectOption[] = [
        { value: '', label: 'None' },
        { value: 'a', label: 'Alpha' },
      ];
      renderSelect({ label: 'Test', options });
      expect(spy).toHaveBeenCalledWith(
        expect.stringContaining('empty string value')
      );
      spy.mockRestore();
    });
  });
});

describe('Select inside a Modal', () => {
  afterEach(() => {
    while (activeInstances.length) activeInstances.pop()!.destroy();
    document.body.innerHTML = '';
  });

  it('marks the portalled dropdown so it rises above the Modal', () => {
    const { container } = renderSelect({ label: 'L', options: TEST_OPTIONS });
    const backdrop = document.createElement('div');
    backdrop.className = 'ui-modal-backdrop';
    backdrop.appendChild(container);
    document.body.appendChild(backdrop);
    clickTrigger(container);
    expect(getDropdown(container).parentElement).toBe(document.body);
    expect(getDropdown(container).hasAttribute('data-in-modal')).toBe(true);
  });

  it('leaves a dropdown outside any Modal at the dropdown layer', () => {
    const { container } = renderSelect({ label: 'L', options: TEST_OPTIONS });
    clickTrigger(container);
    expect(getDropdown(container).hasAttribute('data-in-modal')).toBe(false);
  });
});

describe('Select search input, Tab', () => {
  afterEach(() => {
    while (activeInstances.length) activeInstances.pop()!.destroy();
    document.body.innerHTML = '';
  });

  it('closes and continues from the trigger, not the portal', () => {
    const { container } = renderSelect({
      label: 'L',
      options: TEST_OPTIONS,
      searchable: true,
    });
    clickTrigger(container);
    const input = getDropdown(container).querySelector<HTMLInputElement>(
      '.ui-select-search-input'
    )!;
    input.focus();
    pressKey(input, 'Tab');
    expect(getTrigger(container).getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(getTrigger(container));
  });
});
