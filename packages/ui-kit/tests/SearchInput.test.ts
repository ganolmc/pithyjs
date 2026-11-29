import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { signal } from '@pithyjs/signals';
import {
  SearchInput,
  type SearchInputProps,
  type SearchInputHandle,
} from '../src/atoms/forms/search-input/SearchInput';

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

let handles: SearchInputHandle[] = [];

function render(props: SearchInputProps = {}) {
  const handle = SearchInput(props);
  handles.push(handle);
  const container = document.createElement('div');
  container.appendChild(handle.el);
  document.body.appendChild(container);
  return { ...handle, container };
}

function getField(container: HTMLElement): HTMLInputElement {
  const el = container.querySelector('input.ui-input-field');
  if (!el) throw new Error('SearchInput did not render an <input>');
  return el as HTMLInputElement;
}

/** Type into the field the way a browser does: set value, dispatch `input`. */
function type(field: HTMLInputElement, value: string): void {
  field.value = value;
  field.dispatchEvent(
    new InputEvent('input', { bubbles: true, inputType: 'insertText' })
  );
}

function press(
  el: HTMLElement,
  key: string,
  init: KeyboardEventInit = {}
): KeyboardEvent {
  const e = new KeyboardEvent('keydown', {
    key,
    bubbles: true,
    cancelable: true,
    ...init,
  });
  el.dispatchEvent(e);
  return e;
}

beforeEach(() => {
  document.body.innerHTML = '';
  handles = [];
});

afterEach(() => {
  handles.forEach(h => h.destroy());
  handles = [];
  document.body.innerHTML = '';
  vi.useRealTimers();
});

/* ------------------------------------------------------------------ */
/*  Structure                                                          */
/* ------------------------------------------------------------------ */

describe('<SearchInput> structure', () => {
  // @codex:example pithy.ui-kit.search-input
  it('renders a form landmark with role="search" by default', () => {
    const { container } = render();
    const form = container.querySelector('form.ui-search-input');
    expect(form).not.toBeNull();
    expect(form!.getAttribute('role')).toBe('search');
  });

  it('renders without a landmark when landmark is false', () => {
    const { container } = render({ landmark: false });
    expect(container.querySelector('form')).toBeNull();
    const root = container.querySelector('.ui-search-input');
    expect(root).not.toBeNull();
    expect(root!.tagName).toBe('DIV');
    expect(root!.getAttribute('role')).toBeNull();
  });

  it('composes the <Input> atom rather than a bare <input>', () => {
    const { container } = render();
    expect(container.querySelector('.ui-input')).not.toBeNull();
    expect(getField(container).classList.contains('ui-input-field')).toBe(true);
  });

  it('uses type="search"', () => {
    const { container } = render();
    expect(getField(container).getAttribute('type')).toBe('search');
  });

  it('renders a leading magnifier icon in the Input prefix slot', () => {
    const { container } = render();
    const prefix = container.querySelector('.ui-input-prefix');
    expect(prefix).not.toBeNull();
    expect(prefix!.querySelector('svg')).not.toBeNull();
  });

  it('defaults the placeholder to "Search"', () => {
    const { container } = render();
    expect(getField(container).getAttribute('placeholder')).toBe('Search');
  });

  it('honours a custom placeholder', () => {
    const { container } = render({ placeholder: 'Search the docs' });
    expect(getField(container).getAttribute('placeholder')).toBe(
      'Search the docs'
    );
  });

  it('applies name and id when provided', () => {
    const { container } = render({ id: 'site-search', name: 'q' });
    const field = getField(container);
    expect(field.id).toBe('site-search');
    expect(field.getAttribute('name')).toBe('q');
  });

  it('appends the class prop to the root', () => {
    const { container } = render({ class: 'my-search' });
    const root = container.querySelector('.ui-search-input')!;
    expect(root.classList.contains('my-search')).toBe(true);
  });

  it('passes size through to the Input wrapper', () => {
    const { container } = render({ size: 'lg' });
    expect(
      container.querySelector('.ui-input')!.getAttribute('data-size')
    ).toBe('lg');
  });
});

/* ------------------------------------------------------------------ */
/*  Labelling                                                          */
/* ------------------------------------------------------------------ */

describe('<SearchInput> labelling', () => {
  it('labels the field with aria-label by default', () => {
    const { container } = render();
    expect(getField(container).getAttribute('aria-label')).toBe('Search');
    expect(container.querySelector('label')).toBeNull();
  });

  it('uses a custom label as the aria-label', () => {
    const { container } = render({ label: 'Search products' });
    expect(getField(container).getAttribute('aria-label')).toBe(
      'Search products'
    );
  });

  it('renders a visible <label> bound to the field when showLabel is true', () => {
    const { container } = render({ showLabel: true, label: 'Find a page' });
    const label = container.querySelector('label.ui-search-input-label');
    expect(label).not.toBeNull();
    expect(label!.textContent).toBe('Find a page');
    expect(label!.getAttribute('for')).toBe(getField(container).id);
  });
});

/* ------------------------------------------------------------------ */
/*  Landmark uniqueness                                                */
/* ------------------------------------------------------------------ */

describe('<SearchInput> landmark uniqueness', () => {
  // Two landmarks of the same role must not share an accessible name (axe:
  // landmark-unique). No single instance can see the collision and the axe
  // suite mounts one at a time, so the check is a cross-instance DEV warning.
  it('warns when a second landmark reuses an accessible name', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      render({ label: 'Search' });
      expect(warn).not.toHaveBeenCalled();

      render({ label: 'Search' });
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls[0][0]).toContain('landmark-unique');
    } finally {
      warn.mockRestore();
    }
  });

  it('stays quiet when each landmark has a distinct name', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      render({ label: 'Search the docs' });
      render({ label: 'Search the API' });
      expect(warn).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });

  it('does not count fields that opted out of the landmark', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      render({ label: 'Search', landmark: false });
      render({ label: 'Search', landmark: false });
      render({ label: 'Search' });
      expect(warn).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });

  it('releases the name on destroy, so a remount does not warn', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const first = SearchInput({ label: 'Search' });
      first.destroy();
      render({ label: 'Search' });
      expect(warn).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });
});

/* ------------------------------------------------------------------ */
/*  Shortcut hint                                                      */
/* ------------------------------------------------------------------ */

describe('<SearchInput> shortcut hint', () => {
  it('renders shortcutHint as a <kbd> inside the Input suffix', () => {
    const { container } = render({ shortcutHint: '⌘K' });
    const kbd = container.querySelector('.ui-input-suffix kbd');
    expect(kbd).not.toBeNull();
    expect(kbd!.textContent).toBe('⌘K');
  });

  it('hides the hint from assistive tech', () => {
    // Asserted on the <kbd> this component owns, not on <Input>'s internal
    // suffix wrapper: the hint is decorative (the accessible name already
    // carries the field's purpose), and marking our own node keeps the
    // assertion off another component's private class names.
    const { container } = render({ shortcutHint: '⌘K' });
    const kbd = container.querySelector('.ui-search-input-kbd')!;
    expect(kbd.getAttribute('aria-hidden')).toBe('true');
  });

  it('renders no hint when shortcutHint is omitted', () => {
    const { container } = render();
    expect(container.querySelector('.ui-search-input-kbd')).toBeNull();
  });
});

/* ------------------------------------------------------------------ */
/*  Input + search callbacks                                           */
/* ------------------------------------------------------------------ */

describe('<SearchInput> callbacks', () => {
  it('fires onInput immediately on every keystroke', () => {
    const onInput = vi.fn();
    const { container } = render({ onInput });
    const field = getField(container);

    type(field, 'p');
    type(field, 'pi');
    type(field, 'pit');

    expect(onInput).toHaveBeenCalledTimes(3);
    expect(onInput).toHaveBeenNthCalledWith(3, 'pit');
  });

  it('debounces onSearch, coalescing a burst into one call', () => {
    vi.useFakeTimers();
    const onSearch = vi.fn();
    const { container } = render({ onSearch, debounce: 200 });
    const field = getField(container);

    type(field, 'p');
    type(field, 'pi');
    type(field, 'pit');
    expect(onSearch).not.toHaveBeenCalled();

    vi.advanceTimersByTime(200);
    expect(onSearch).toHaveBeenCalledTimes(1);
    expect(onSearch).toHaveBeenCalledWith('pit');
  });

  it('fires onSearch synchronously when debounce is 0', () => {
    const onSearch = vi.fn();
    const { container } = render({ onSearch, debounce: 0 });

    type(getField(container), 'now');
    expect(onSearch).toHaveBeenCalledTimes(1);
    expect(onSearch).toHaveBeenCalledWith('now');
  });

  it('uses a 200ms debounce by default', () => {
    vi.useFakeTimers();
    const onSearch = vi.fn();
    const { container } = render({ onSearch });

    type(getField(container), 'x');
    vi.advanceTimersByTime(199);
    expect(onSearch).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onSearch).toHaveBeenCalledTimes(1);
  });

  it('fires onSubmit on Enter and prevents the default submission', () => {
    const onSubmit = vi.fn();
    const { container } = render({ onSubmit });
    const field = getField(container);

    type(field, 'query');
    const e = press(field, 'Enter');

    expect(onSubmit).toHaveBeenCalledWith('query');
    expect(e.defaultPrevented).toBe(true);
  });

  it('fires onSubmit on a form submit event and prevents the default', () => {
    const onSubmit = vi.fn();
    const { container } = render({ onSubmit });
    type(getField(container), 'query');

    const form = container.querySelector('form')!;
    const e = new Event('submit', { bubbles: true, cancelable: true });
    form.dispatchEvent(e);

    expect(onSubmit).toHaveBeenCalledWith('query');
    expect(e.defaultPrevented).toBe(true);
  });

  it('flushes a pending debounced search before onSubmit', () => {
    vi.useFakeTimers();
    const calls: string[] = [];
    const { container } = render({
      onSearch: q => calls.push(`search:${q}`),
      onSubmit: q => calls.push(`submit:${q}`),
      debounce: 500,
    });
    const field = getField(container);

    type(field, 'q');
    press(field, 'Enter');

    expect(calls).toEqual(['search:q', 'submit:q']);
    vi.advanceTimersByTime(1000);
    expect(calls).toEqual(['search:q', 'submit:q']);
  });
});

/* ------------------------------------------------------------------ */
/*  Clearing                                                           */
/* ------------------------------------------------------------------ */

describe('<SearchInput> clearing', () => {
  it('renders the Input clear button', () => {
    const { container } = render();
    expect(container.querySelector('.ui-input-clear')).not.toBeNull();
  });

  it('clears the field and fires onClear when the clear button is clicked', () => {
    const onClear = vi.fn();
    const onInput = vi.fn();
    const { container } = render({ onClear, onInput });
    const field = getField(container);

    type(field, 'hello');
    onInput.mockClear();

    (container.querySelector('.ui-input-clear') as HTMLElement).click();

    expect(field.value).toBe('');
    expect(onClear).toHaveBeenCalledTimes(1);
    expect(onInput).toHaveBeenCalledWith('');
  });

  it('does not fire onClear when the user merely deletes the last character', () => {
    const onClear = vi.fn();
    const { container } = render({ onClear });
    const field = getField(container);

    type(field, 'a');
    type(field, '');

    expect(onClear).not.toHaveBeenCalled();
  });

  it('clears the field on Escape when it holds a query', () => {
    const onClear = vi.fn();
    const { container } = render({ onClear });
    const field = getField(container);

    type(field, 'hello');
    const e = press(field, 'Escape');

    expect(field.value).toBe('');
    expect(onClear).toHaveBeenCalledTimes(1);
    expect(e.defaultPrevented).toBe(true);
  });

  it('stops Escape propagating only when it actually cleared', () => {
    const outer = vi.fn();
    document.body.addEventListener('keydown', outer);
    try {
      const { container } = render();
      const field = getField(container);

      type(field, 'hello');
      press(field, 'Escape');
      expect(outer).not.toHaveBeenCalled();

      // Second Escape — field is already empty, so the event must reach
      // an enclosing dialog.
      press(field, 'Escape');
      expect(outer).toHaveBeenCalledTimes(1);
    } finally {
      document.body.removeEventListener('keydown', outer);
    }
  });

  it('does not preventDefault on Escape when the field is empty', () => {
    const { container } = render();
    const e = press(getField(container), 'Escape');
    expect(e.defaultPrevented).toBe(false);
  });

  it('clear() empties the field, fires onClear and notifies onInput', () => {
    const onClear = vi.fn();
    const onInput = vi.fn();
    const { container, clear, query } = render({ onClear, onInput });
    const field = getField(container);

    type(field, 'hello');
    onInput.mockClear();
    clear();

    expect(field.value).toBe('');
    expect(query()).toBe('');
    expect(onClear).toHaveBeenCalledTimes(1);
    expect(onInput).toHaveBeenCalledWith('');
  });

  it('clear() is a no-op on an already-empty field', () => {
    const onClear = vi.fn();
    const { clear } = render({ onClear });
    clear();
    expect(onClear).not.toHaveBeenCalled();
  });
});

/* ------------------------------------------------------------------ */
/*  Imperative handle                                                  */
/* ------------------------------------------------------------------ */

describe('<SearchInput> handle', () => {
  it('query() reflects the current field value', () => {
    const { container, query } = render();
    expect(query()).toBe('');
    type(getField(container), 'abc');
    expect(query()).toBe('abc');
  });

  it('focus() moves focus into the field', () => {
    const { container, focus } = render();
    focus();
    expect(document.activeElement).toBe(getField(container));
  });

  it('autoFocus focuses the field after mount', async () => {
    const { container } = render({ autoFocus: true });
    await Promise.resolve();
    expect(document.activeElement).toBe(getField(container));
  });
});

/* ------------------------------------------------------------------ */
/*  Reactive props                                                     */
/* ------------------------------------------------------------------ */

describe('<SearchInput> reactive props', () => {
  it('passes a reactive value through to the field', () => {
    const value = signal('initial');
    const { container } = render({ value: () => value() });
    expect(getField(container).value).toBe('initial');
    value.set('updated');
    expect(getField(container).value).toBe('updated');
  });

  it('passes disabled through to the Input', () => {
    const disabled = signal(false);
    const { container } = render({ disabled: () => disabled() });
    const field = getField(container);
    expect(field.disabled).toBe(false);
    disabled.set(true);
    expect(field.disabled).toBe(true);
  });

  it('passes loading through to the Input', () => {
    const loading = signal(false);
    const { container } = render({ loading: () => loading() });
    const wrapper = container.querySelector('.ui-input')!;
    expect(wrapper.classList.contains('ui-input-loading')).toBe(false);
    loading.set(true);
    expect(wrapper.classList.contains('ui-input-loading')).toBe(true);
  });

  it('accepts a static disabled boolean', () => {
    const { container } = render({ disabled: true });
    expect(getField(container).disabled).toBe(true);
  });

  it('accepts a static placeholder value', () => {
    const { container } = render({ placeholder: 'Type to filter' });
    expect(getField(container).getAttribute('placeholder')).toBe(
      'Type to filter'
    );
  });

  it('updates the placeholder when a reactive accessor changes', () => {
    // The previous version of this test was named "reactive" but passed a
    // plain string, so it asserted nothing about the behaviour the prop
    // actually promises: updating AFTER construction, without a rebuild.
    const placeholder = signal('Search docs');
    const { container } = render({ placeholder });
    const field = getField(container);
    expect(field.getAttribute('placeholder')).toBe('Search docs');

    placeholder.set('Search components');
    expect(field.getAttribute('placeholder')).toBe('Search components');
  });

  it('reads a reactive placeholder only from inside its effect', () => {
    // The DEV "read outside of a reactive context" warning cannot be observed
    // from here — signal.ts suppresses it under `import.meta.env.TEST` — so a
    // console spy would be a test that can never fail. The observable fact is
    // the CALL COUNT: construction must not invoke the accessor itself, so the
    // only synchronous read is the one bindReactive() makes inside its effect.
    const placeholder = vi.fn(() => 'Search docs');
    const { container } = render({ placeholder });

    expect(getField(container).getAttribute('placeholder')).toBe('Search docs');
    expect(placeholder).toHaveBeenCalledTimes(1);
  });

  it('stays quiet when each landmark has a distinct name', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      render({ label: 'Search the docs' });
      render({ label: 'Search the API' });
      expect(warn).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });

  it('does not count fields that opted out of the landmark', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      render({ label: 'Search', landmark: false });
      render({ label: 'Search', landmark: false });
      render({ label: 'Search' });
      expect(warn).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });

  it('releases the name on destroy, so a remount does not warn', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const first = SearchInput({ label: 'Search' });
      first.destroy();
      render({ label: 'Search' });
      expect(warn).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });
});

/* ------------------------------------------------------------------ */
/*  Shortcut hint                                                      */
/* ------------------------------------------------------------------ */

describe('<SearchInput> shortcut hint', () => {
  it('renders shortcutHint as a <kbd> inside the Input suffix', () => {
    const { container } = render({ shortcutHint: '⌘K' });
    const kbd = container.querySelector('.ui-input-suffix kbd');
    expect(kbd).not.toBeNull();
    expect(kbd!.textContent).toBe('⌘K');
  });

  it('hides the hint from assistive tech', () => {
    // Asserted on the <kbd> this component owns, not on <Input>'s internal
    // suffix wrapper: the hint is decorative (the accessible name already
    // carries the field's purpose), and marking our own node keeps the
    // assertion off another component's private class names.
    const { container } = render({ shortcutHint: '⌘K' });
    const kbd = container.querySelector('.ui-search-input-kbd')!;
    expect(kbd.getAttribute('aria-hidden')).toBe('true');
  });

  it('renders no hint when shortcutHint is omitted', () => {
    const { container } = render();
    expect(container.querySelector('.ui-search-input-kbd')).toBeNull();
  });
});

/* ------------------------------------------------------------------ */
/*  Input + search callbacks                                           */
/* ------------------------------------------------------------------ */

describe('<SearchInput> callbacks', () => {
  it('fires onInput immediately on every keystroke', () => {
    const onInput = vi.fn();
    const { container } = render({ onInput });
    const field = getField(container);

    type(field, 'p');
    type(field, 'pi');
    type(field, 'pit');

    expect(onInput).toHaveBeenCalledTimes(3);
    expect(onInput).toHaveBeenNthCalledWith(3, 'pit');
  });

  it('debounces onSearch, coalescing a burst into one call', () => {
    vi.useFakeTimers();
    const onSearch = vi.fn();
    const { container } = render({ onSearch, debounce: 200 });
    const field = getField(container);

    type(field, 'p');
    type(field, 'pi');
    type(field, 'pit');
    expect(onSearch).not.toHaveBeenCalled();

    vi.advanceTimersByTime(200);
    expect(onSearch).toHaveBeenCalledTimes(1);
    expect(onSearch).toHaveBeenCalledWith('pit');
  });

  it('fires onSearch synchronously when debounce is 0', () => {
    const onSearch = vi.fn();
    const { container } = render({ onSearch, debounce: 0 });

    type(getField(container), 'now');
    expect(onSearch).toHaveBeenCalledTimes(1);
    expect(onSearch).toHaveBeenCalledWith('now');
  });

  it('uses a 200ms debounce by default', () => {
    vi.useFakeTimers();
    const onSearch = vi.fn();
    const { container } = render({ onSearch });

    type(getField(container), 'x');
    vi.advanceTimersByTime(199);
    expect(onSearch).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onSearch).toHaveBeenCalledTimes(1);
  });

  it('fires onSubmit on Enter and prevents the default submission', () => {
    const onSubmit = vi.fn();
    const { container } = render({ onSubmit });
    const field = getField(container);

    type(field, 'query');
    const e = press(field, 'Enter');

    expect(onSubmit).toHaveBeenCalledWith('query');
    expect(e.defaultPrevented).toBe(true);
  });

  it('fires onSubmit on a form submit event and prevents the default', () => {
    const onSubmit = vi.fn();
    const { container } = render({ onSubmit });
    type(getField(container), 'query');

    const form = container.querySelector('form')!;
    const e = new Event('submit', { bubbles: true, cancelable: true });
    form.dispatchEvent(e);

    expect(onSubmit).toHaveBeenCalledWith('query');
    expect(e.defaultPrevented).toBe(true);
  });

  it('flushes a pending debounced search before onSubmit', () => {
    vi.useFakeTimers();
    const calls: string[] = [];
    const { container } = render({
      onSearch: q => calls.push(`search:${q}`),
      onSubmit: q => calls.push(`submit:${q}`),
      debounce: 500,
    });
    const field = getField(container);

    type(field, 'q');
    press(field, 'Enter');

    expect(calls).toEqual(['search:q', 'submit:q']);
    vi.advanceTimersByTime(1000);
    expect(calls).toEqual(['search:q', 'submit:q']);
  });
});

/* ------------------------------------------------------------------ */
/*  Clearing                                                           */
/* ------------------------------------------------------------------ */

describe('<SearchInput> clearing', () => {
  it('renders the Input clear button', () => {
    const { container } = render();
    expect(container.querySelector('.ui-input-clear')).not.toBeNull();
  });

  it('clears the field and fires onClear when the clear button is clicked', () => {
    const onClear = vi.fn();
    const onInput = vi.fn();
    const { container } = render({ onClear, onInput });
    const field = getField(container);

    type(field, 'hello');
    onInput.mockClear();

    (container.querySelector('.ui-input-clear') as HTMLElement).click();

    expect(field.value).toBe('');
    expect(onClear).toHaveBeenCalledTimes(1);
    expect(onInput).toHaveBeenCalledWith('');
  });

  it('does not fire onClear when the user merely deletes the last character', () => {
    const onClear = vi.fn();
    const { container } = render({ onClear });
    const field = getField(container);

    type(field, 'a');
    type(field, '');

    expect(onClear).not.toHaveBeenCalled();
  });

  it('clears the field on Escape when it holds a query', () => {
    const onClear = vi.fn();
    const { container } = render({ onClear });
    const field = getField(container);

    type(field, 'hello');
    const e = press(field, 'Escape');

    expect(field.value).toBe('');
    expect(onClear).toHaveBeenCalledTimes(1);
    expect(e.defaultPrevented).toBe(true);
  });

  it('stops Escape propagating only when it actually cleared', () => {
    const outer = vi.fn();
    document.body.addEventListener('keydown', outer);
    try {
      const { container } = render();
      const field = getField(container);

      type(field, 'hello');
      press(field, 'Escape');
      expect(outer).not.toHaveBeenCalled();

      // Second Escape — field is already empty, so the event must reach
      // an enclosing dialog.
      press(field, 'Escape');
      expect(outer).toHaveBeenCalledTimes(1);
    } finally {
      document.body.removeEventListener('keydown', outer);
    }
  });

  it('does not preventDefault on Escape when the field is empty', () => {
    const { container } = render();
    const e = press(getField(container), 'Escape');
    expect(e.defaultPrevented).toBe(false);
  });

  it('clear() empties the field, fires onClear and notifies onInput', () => {
    const onClear = vi.fn();
    const onInput = vi.fn();
    const { container, clear, query } = render({ onClear, onInput });
    const field = getField(container);

    type(field, 'hello');
    onInput.mockClear();
    clear();

    expect(field.value).toBe('');
    expect(query()).toBe('');
    expect(onClear).toHaveBeenCalledTimes(1);
    expect(onInput).toHaveBeenCalledWith('');
  });

  it('clear() is a no-op on an already-empty field', () => {
    const onClear = vi.fn();
    const { clear } = render({ onClear });
    clear();
    expect(onClear).not.toHaveBeenCalled();
  });
});

/* ------------------------------------------------------------------ */
/*  Imperative handle                                                  */
/* ------------------------------------------------------------------ */

describe('<SearchInput> handle', () => {
  it('query() reflects the current field value', () => {
    const { container, query } = render();
    expect(query()).toBe('');
    type(getField(container), 'abc');
    expect(query()).toBe('abc');
  });

  it('focus() moves focus into the field', () => {
    const { container, focus } = render();
    focus();
    expect(document.activeElement).toBe(getField(container));
  });

  it('autoFocus focuses the field after mount', async () => {
    const { container } = render({ autoFocus: true });
    await Promise.resolve();
    expect(document.activeElement).toBe(getField(container));
  });
});

/* ------------------------------------------------------------------ */
/*  Reactive props                                                     */
/* ------------------------------------------------------------------ */

describe('<SearchInput> reactive props', () => {
  it('passes a reactive value through to the field', () => {
    const value = signal('initial');
    const { container } = render({ value: () => value() });
    expect(getField(container).value).toBe('initial');
    value.set('updated');
    expect(getField(container).value).toBe('updated');
  });

  it('passes disabled through to the Input', () => {
    const disabled = signal(false);
    const { container } = render({ disabled: () => disabled() });
    const field = getField(container);
    expect(field.disabled).toBe(false);
    disabled.set(true);
    expect(field.disabled).toBe(true);
  });

  it('passes loading through to the Input', () => {
    const loading = signal(false);
    const { container } = render({ loading: () => loading() });
    const wrapper = container.querySelector('.ui-input')!;
    expect(wrapper.classList.contains('ui-input-loading')).toBe(false);
    loading.set(true);
    expect(wrapper.classList.contains('ui-input-loading')).toBe(true);
  });

  it('accepts a static disabled boolean', () => {
    const { container } = render({ disabled: true });
    expect(getField(container).disabled).toBe(true);
  });

  it('accepts a static placeholder value', () => {
    const { container } = render({ placeholder: 'Type to filter' });
    expect(getField(container).getAttribute('placeholder')).toBe(
      'Type to filter'
    );
  });

  it('updates the placeholder when a reactive accessor changes', () => {
    // The previous version of this test was named "reactive" but passed a
    // plain string, so it asserted nothing about the behaviour the prop
    // actually promises: updating AFTER construction, without a rebuild.
    const placeholder = signal('Search docs');
    const { container } = render({ placeholder });
    const field = getField(container);
    expect(field.getAttribute('placeholder')).toBe('Search docs');

    placeholder.set('Search components');
    expect(field.getAttribute('placeholder')).toBe('Search components');
  });

  it('does not read a reactive placeholder outside a reactive context', () => {
    // Invoking the accessor during construction registers no dependency and
    // trips the DEV "Signal was read outside of a reactive context" warning.
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const placeholder = signal('Search docs');
    render({ placeholder });

    const offending = warn.mock.calls
      .map(args => String(args[0] ?? ''))
      .filter(msg => /outside of a reactive context/i.test(msg));
    expect(offending).toEqual([]);
    warn.mockRestore();
  });
});

/* ------------------------------------------------------------------ */
/*  Clear vs debounced search                                          */
/* ------------------------------------------------------------------ */

describe('<SearchInput> clear cancels the pending search', () => {
  it('does not also fire a debounced onSearch when onClear is wired', () => {
    // The double-fire: onClear resets the view, then ~200ms later the trailing
    // debounced onSearch('') re-queries for the empty string and overwrites it,
    // so the field looks cleared while the results say "no matches".
    vi.useFakeTimers();
    const onSearch = vi.fn();
    const onClear = vi.fn();
    const handle = SearchInput({ onSearch, onClear, debounce: 200 });
    document.body.appendChild(handle.el);
    const field = getField(document.body);

    field.value = 'abc';
    field.dispatchEvent(new InputEvent('input', { bubbles: true }));
    // Cleared BEFORE the debounce elapses, so a search really is in flight.
    // Letting the timer run first would leave nothing to cancel and the
    // assertion would hold even with the cancel removed.
    vi.advanceTimersByTime(100);

    handle.clear();
    vi.advanceTimersByTime(1000);

    expect(onClear).toHaveBeenCalledTimes(1);
    expect(onSearch).not.toHaveBeenCalled();
    handle.destroy();
    vi.useRealTimers();
  });

  it('still reports an empty query when no onClear is wired', () => {
    // Without an onClear handler the clear is just another edit — swallowing it
    // would leave an onSearch-only consumer never told the query emptied.
    vi.useFakeTimers();
    const onSearch = vi.fn();
    const handle = SearchInput({ onSearch, debounce: 200 });
    document.body.appendChild(handle.el);
    const field = getField(document.body);

    field.value = 'abc';
    field.dispatchEvent(new InputEvent('input', { bubbles: true }));
    vi.advanceTimersByTime(200);
    onSearch.mockClear();

    handle.clear();
    vi.advanceTimersByTime(1000);

    expect(onSearch).toHaveBeenCalledWith('');
    handle.destroy();
    vi.useRealTimers();
  });
});

/* ------------------------------------------------------------------ */
/*  Teardown                                                           */
/* ------------------------------------------------------------------ */

describe('<SearchInput> destroy()', () => {
  it('cancels a pending debounced onSearch', () => {
    vi.useFakeTimers();
    const onSearch = vi.fn();
    const handle = SearchInput({ onSearch, debounce: 200 });
    document.body.appendChild(handle.el);
    const field = getField(document.body);

    type(field, 'abc');
    handle.destroy();
    vi.advanceTimersByTime(1000);

    expect(onSearch).not.toHaveBeenCalled();
  });

  it('removes the keydown listener so Escape no longer clears', () => {
    const onClear = vi.fn();
    const handle = SearchInput({ onClear });
    document.body.appendChild(handle.el);
    const field = getField(document.body);
    type(field, 'hello');

    handle.destroy();
    field.value = 'hello';
    press(field, 'Escape');

    expect(onClear).not.toHaveBeenCalled();
  });

  it('is safe to call twice', () => {
    const handle = SearchInput({});
    document.body.appendChild(handle.el);
    expect(() => {
      handle.destroy();
      handle.destroy();
    }).not.toThrow();
  });

  it('stops firing onInput after destroy', () => {
    const onInput = vi.fn();
    const handle = SearchInput({ onInput });
    document.body.appendChild(handle.el);
    const field = getField(document.body);

    handle.destroy();
    type(field, 'x');

    expect(onInput).not.toHaveBeenCalled();
  });
});
