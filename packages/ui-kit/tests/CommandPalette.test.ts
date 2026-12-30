import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { signal } from '@pithyjs/signals';
import {
  CommandPalette,
  type CommandPaletteItem,
  type CommandPaletteProps,
} from '../src/organisms/navigation/CommandPalette';

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

let handles: Array<{ destroy: () => void }> = [];

/** Modal mounts/unmounts inside a microtask — let it settle. */
async function settle(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

const ITEMS: CommandPaletteItem[] = [
  { id: 'home', label: 'Go home', group: 'Navigate', href: '/' },
  { id: 'docs', label: 'Open docs', group: 'Navigate', keywords: ['guide'] },
  {
    id: 'theme',
    label: 'Toggle theme',
    group: 'Actions',
    description: 'Switch between light and dark',
  },
  { id: 'reset', label: 'Reset settings', group: 'Actions', disabled: true },
];

function mount(props: Partial<CommandPaletteProps> = {}) {
  const open = signal(props.open === undefined ? true : false);
  const onClose = vi.fn(() => open.set(false));
  const handle = CommandPalette({
    open: props.open !== undefined ? props.open : () => open(),
    onClose: props.onClose ?? onClose,
    items: props.items ?? ITEMS,
    ...props,
  } as CommandPaletteProps);
  handles.push(handle);
  document.body.appendChild(handle.el);
  return { ...handle, open, onClose };
}

/**
 * The showing dialog, or null.
 *
 * Scoped to a backdrop that is not `hidden`: the handle's root element is the
 * backdrop itself, so it stays in the document (hidden, holding an inert
 * dialog) whenever the palette is closed. `[role="dialog"]` alone would match
 * that closed shell.
 */
function openDialog(): HTMLElement | null {
  return document.querySelector(
    '.ui-modal-backdrop:not([hidden]) [role="dialog"]'
  );
}

function dialog(): HTMLElement {
  const el = openDialog();
  if (!el) throw new Error('CommandPalette did not render an open dialog');
  return el;
}

function field(): HTMLInputElement {
  const el = dialog().querySelector('input.ui-input-field');
  if (!el) throw new Error('CommandPalette did not render a search field');
  return el as HTMLInputElement;
}

function listbox(): HTMLElement {
  const el = dialog().querySelector('[role="listbox"]');
  if (!el) throw new Error('CommandPalette did not render a listbox');
  return el as HTMLElement;
}

function options(): HTMLElement[] {
  return Array.from(dialog().querySelectorAll('[role="option"]'));
}

function labels(): string[] {
  return options().map(o =>
    (
      o.querySelector('.ui-command-palette-option-label')?.textContent ?? ''
    ).trim()
  );
}

function activeOption(): HTMLElement | null {
  const id = field().getAttribute('aria-activedescendant');
  if (!id) return null;
  return dialog().querySelector(`[id="${id}"]`);
}

function type(value: string): void {
  const f = field();
  f.value = value;
  f.dispatchEvent(
    new InputEvent('input', { bubbles: true, inputType: 'insertText' })
  );
}

function press(key: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const e = new KeyboardEvent('keydown', {
    key,
    bubbles: true,
    cancelable: true,
    ...init,
  });
  field().dispatchEvent(e);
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
/*  Dialog shell                                                       */
/* ------------------------------------------------------------------ */

describe('<CommandPalette> dialog shell', () => {
  // @codex:example pithy.ui-kit.command-palette
  it('renders a labelled modal dialog when open', async () => {
    mount();
    await settle();
    const d = dialog();
    expect(d.getAttribute('role')).toBe('dialog');
    expect(d.getAttribute('aria-modal')).toBe('true');
    expect(d.getAttribute('aria-label')).toBe('Command palette');
  });

  it('accepts a custom accessible name', async () => {
    mount({ label: 'Quick actions' });
    await settle();
    expect(dialog().getAttribute('aria-label')).toBe('Quick actions');
  });

  it('renders nothing while closed', async () => {
    const closed = signal(false);
    mount({ open: () => closed(), onClose: () => {} });
    await settle();
    expect(openDialog()).toBeNull();
  });

  it('mounts when open flips true', async () => {
    const open = signal(false);
    mount({ open: () => open(), onClose: () => {} });
    await settle();
    expect(openDialog()).toBeNull();

    open.set(true);
    await settle();
    expect(openDialog()).not.toBeNull();
  });

  it('gives initial focus to the search field', async () => {
    mount();
    await settle();
    expect(document.activeElement).toBe(field());
  });

  it('renders the search field without a nested form landmark', async () => {
    mount();
    await settle();
    expect(dialog().querySelector('form')).toBeNull();
  });
});

/* ------------------------------------------------------------------ */
/*  Combobox wiring                                                    */
/* ------------------------------------------------------------------ */

describe('<CommandPalette> combobox semantics', () => {
  it('marks the field as a combobox controlling the listbox', async () => {
    mount();
    await settle();
    const f = field();
    expect(f.getAttribute('role')).toBe('combobox');
    expect(f.getAttribute('aria-autocomplete')).toBe('list');
    expect(f.getAttribute('aria-controls')).toBe(listbox().id);
    expect(listbox().id).not.toBe('');
  });

  it('gives the dialog, the field and the listbox three distinct names', async () => {
    mount({ label: 'Quick actions' });
    await settle();
    const names = [
      dialog().getAttribute('aria-label'),
      field().getAttribute('aria-label'),
      listbox().getAttribute('aria-label'),
    ];
    expect(names).toEqual(['Quick actions', 'Search commands', 'Results']);
    expect(new Set(names).size).toBe(3);
  });

  it('sets aria-expanded true while results are showing', async () => {
    mount();
    await settle();
    expect(field().getAttribute('aria-expanded')).toBe('true');
  });

  it('sets aria-expanded false when nothing matches', async () => {
    mount();
    await settle();
    type('zzzzz');
    expect(field().getAttribute('aria-expanded')).toBe('false');
  });

  it('points aria-activedescendant at the active option', async () => {
    mount();
    await settle();
    const active = activeOption();
    expect(active).not.toBeNull();
    expect(active!.getAttribute('aria-selected')).toBe('true');
  });

  it('marks exactly one option aria-selected="true"', async () => {
    mount();
    await settle();
    const selected = options().filter(
      o => o.getAttribute('aria-selected') === 'true'
    );
    expect(selected).toHaveLength(1);
  });

  it('clears aria-activedescendant when there are no results', async () => {
    mount();
    await settle();
    type('zzzzz');
    // Removed, not emptied: '' is not a valid IDREF.
    expect(field().hasAttribute('aria-activedescendant')).toBe(false);
  });

  it('marks disabled items aria-disabled', async () => {
    mount();
    await settle();
    const reset = options().find(o => o.textContent?.includes('Reset'));
    expect(reset!.getAttribute('aria-disabled')).toBe('true');
  });
});

/* ------------------------------------------------------------------ */
/*  Filtering                                                          */
/* ------------------------------------------------------------------ */

describe('<CommandPalette> filtering', () => {
  it('lists every item when the query is empty', async () => {
    mount();
    await settle();
    expect(options()).toHaveLength(ITEMS.length);
  });

  it('filters on label, case-insensitively', async () => {
    mount();
    await settle();
    type('THEME');
    expect(labels()).toEqual(['Toggle theme']);
  });

  it('filters on description', async () => {
    mount();
    await settle();
    type('light and dark');
    expect(labels()).toEqual(['Toggle theme']);
  });

  it('filters on keywords', async () => {
    mount();
    await settle();
    type('guide');
    expect(labels()).toEqual(['Open docs']);
  });

  it('renders the empty state when nothing matches', async () => {
    mount();
    await settle();
    type('zzzzz');
    expect(options()).toHaveLength(0);
    const empty = dialog().querySelector('.ui-command-palette-empty');
    expect(empty).not.toBeNull();
    expect(empty!.textContent).toContain('No results found');
  });

  it('honours a custom emptyMessage', async () => {
    mount({ emptyMessage: 'Nothing here' });
    await settle();
    type('zzzzz');
    expect(
      dialog().querySelector('.ui-command-palette-empty')!.textContent
    ).toContain('Nothing here');
  });

  it('uses a custom filter when supplied', async () => {
    const filter = vi.fn((items: CommandPaletteItem[], q: string) =>
      q ? items.filter(i => i.id === 'reset') : items
    );
    mount({ filter });
    await settle();
    type('anything');
    expect(filter).toHaveBeenCalled();
    expect(labels()).toEqual(['Reset settings']);
  });

  it('caps the rendered list at maxResults', async () => {
    const many: CommandPaletteItem[] = Array.from({ length: 80 }, (_, i) => ({
      id: `i${i}`,
      label: `Item ${i}`,
    }));
    mount({ items: many, maxResults: 5 });
    await settle();
    expect(options()).toHaveLength(5);
  });

  it('defaults maxResults to 50', async () => {
    const many: CommandPaletteItem[] = Array.from({ length: 80 }, (_, i) => ({
      id: `i${i}`,
      label: `Item ${i}`,
    }));
    mount({ items: many });
    await settle();
    expect(options()).toHaveLength(50);
  });

  it('re-renders when a reactive items list changes', async () => {
    const items = signal<CommandPaletteItem[]>([{ id: 'a', label: 'Alpha' }]);
    mount({ items: () => items() });
    await settle();
    expect(labels()).toEqual(['Alpha']);

    items.set([
      { id: 'a', label: 'Alpha' },
      { id: 'b', label: 'Beta' },
    ]);
    expect(labels()).toEqual(['Alpha', 'Beta']);
  });
});

/* ------------------------------------------------------------------ */
/*  Group headings                                                     */
/* ------------------------------------------------------------------ */

describe('<CommandPalette> groups', () => {
  function groupLists(): HTMLElement[] {
    return Array.from(listbox().querySelectorAll('[role="group"]'));
  }

  it('renders each group as a real role="group" with an accessible name', async () => {
    mount();
    await settle();
    const groups = groupLists();
    expect(groups.map(g => g.getAttribute('aria-label'))).toEqual([
      'Navigate',
      'Actions',
    ]);
    expect(groups.map(g => g.tagName)).toEqual(['UL', 'UL']);
  });

  it('wraps each group in a presentational <li>, because <ul> may not hold a bare <ul>', async () => {
    mount();
    await settle();
    for (const g of groupLists()) {
      const wrapper = g.parentElement!;
      expect(wrapper.tagName).toBe('LI');
      expect(wrapper.getAttribute('role')).toBe('presentation');
      expect(wrapper.parentElement).toBe(listbox());
    }
  });

  it('hides the visible heading from AT — the group aria-label already carries it', async () => {
    mount();
    await settle();
    const headings = Array.from(
      listbox().querySelectorAll('.ui-command-palette-group')
    );
    expect(headings.map(h => h.textContent)).toEqual(['Navigate', 'Actions']);
    for (const h of headings) {
      expect(h.getAttribute('aria-hidden')).toBe('true');
      // A span, not an <li>: a role="presentation" <li> heading is dropped
      // from the a11y tree entirely, which is the bug this shape replaces.
      expect(h.tagName).toBe('SPAN');
    }
  });

  it('puts every option inside its group, and none directly in the listbox', async () => {
    mount();
    await settle();
    for (const o of options()) {
      expect(o.parentElement!.getAttribute('role')).toBe('group');
    }
    expect(
      Array.from(listbox().children).every(
        c => c.getAttribute('role') === 'presentation'
      )
    ).toBe(true);
  });

  it('keeps option indices contiguous across group boundaries', async () => {
    mount();
    await settle();
    expect(options().map(o => o.dataset.index)).toEqual(['0', '1', '2', '3']);
    expect(options().map(o => o.dataset.commandId)).toEqual([
      'home',
      'docs',
      'theme',
      'reset',
    ]);
  });

  it('does not count groups as options', async () => {
    mount();
    await settle();
    expect(options()).toHaveLength(4);
  });

  it('renders ungrouped items straight into the listbox with no group', async () => {
    mount({ items: [{ id: 'a', label: 'Alpha' }] });
    await settle();
    expect(listbox().querySelector('[role="group"]')).toBeNull();
    expect(options()[0].parentElement).toBe(listbox());
  });

  it('drops a group whose whole set of items is filtered away', async () => {
    mount();
    await settle();
    type('theme');
    expect(groupLists().map(g => g.getAttribute('aria-label'))).toEqual([
      'Actions',
    ]);
  });

  it('exposes each item id as data-command-id', async () => {
    mount({ items: [{ id: 'my-command', label: 'Alpha' }] });
    await settle();
    expect(options()[0].dataset.commandId).toBe('my-command');
    // …and it is NOT the DOM id, which must be document-unique.
    expect(options()[0].id).not.toBe('my-command');
  });
});

/* ------------------------------------------------------------------ */
/*  Keyboard roving                                                    */
/* ------------------------------------------------------------------ */

describe('<CommandPalette> keyboard navigation', () => {
  it('starts with the first option active', async () => {
    mount();
    await settle();
    expect(activeOption()!.textContent).toContain('Go home');
  });

  it('ArrowDown moves to the next option and prevents default', async () => {
    mount();
    await settle();
    const e = press('ArrowDown');
    expect(e.defaultPrevented).toBe(true);
    expect(activeOption()!.textContent).toContain('Open docs');
  });

  it('ArrowUp moves to the previous option', async () => {
    mount();
    await settle();
    press('ArrowDown');
    press('ArrowUp');
    expect(activeOption()!.textContent).toContain('Go home');
  });

  it('ArrowDown wraps from the last enabled option to the first', async () => {
    mount();
    await settle();
    press('ArrowDown'); // Open docs
    press('ArrowDown'); // Toggle theme (Reset is disabled)
    press('ArrowDown'); // wraps
    expect(activeOption()!.textContent).toContain('Go home');
  });

  it('ArrowUp wraps from the first option to the last enabled one', async () => {
    mount();
    await settle();
    press('ArrowUp');
    expect(activeOption()!.textContent).toContain('Toggle theme');
  });

  it('skips disabled options', async () => {
    mount();
    await settle();
    press('ArrowDown');
    press('ArrowDown');
    expect(activeOption()!.textContent).toContain('Toggle theme');
    press('ArrowDown');
    expect(activeOption()!.textContent).not.toContain('Reset settings');
  });

  it('Home jumps to the first option', async () => {
    mount();
    await settle();
    press('ArrowDown');
    press('ArrowDown');
    const e = press('Home');
    expect(e.defaultPrevented).toBe(true);
    expect(activeOption()!.textContent).toContain('Go home');
  });

  it('End jumps to the last enabled option', async () => {
    mount();
    await settle();
    const e = press('End');
    expect(e.defaultPrevented).toBe(true);
    expect(activeOption()!.textContent).toContain('Toggle theme');
  });

  it('resets the active option to the first match on every query change', async () => {
    mount();
    await settle();
    press('ArrowDown');
    press('ArrowDown');
    type('o');
    expect(activeOption()!.textContent).toContain('Go home');
  });

  it('ignores arrow keys when there are no results', async () => {
    mount();
    await settle();
    type('zzzzz');
    expect(() => press('ArrowDown')).not.toThrow();
    expect(field().hasAttribute('aria-activedescendant')).toBe(false);
  });

  // REGRESSION: activeIndex is -1 after a render that found no selectable
  // option. -1 is not "before the list" to the wrapping step function — its
  // modulo maps -1 to the LAST index — so a reactive `items` update arriving
  // while a no-match query is showing used to highlight the bottom row, and
  // Enter fired the wrong command. Only the `items` effect can reach
  // renderList() with -1; onInput/onClear reset to 0 first.
  it('lands on the FIRST option when a reactive items update rescues a no-match query', async () => {
    const items = signal<CommandPaletteItem[]>([{ id: 'a', label: 'Alpha' }]);
    mount({ items: () => items() });
    await settle();

    type('beta');
    expect(options()).toHaveLength(0);
    expect(field().hasAttribute('aria-activedescendant')).toBe(false);

    items.set([
      { id: 'b1', label: 'Beta one' },
      { id: 'b2', label: 'Beta two' },
      { id: 'b3', label: 'Beta three' },
    ]);

    expect(options()).toHaveLength(3);
    expect(activeOption()).toBe(options()[0]);
    expect(activeOption()!.textContent).toContain('Beta one');
  });

  it('Enter fires the FIRST command after a reactive rescue, not the last', async () => {
    const items = signal<CommandPaletteItem[]>([{ id: 'a', label: 'Alpha' }]);
    const chosen: string[] = [];
    mount({ items: () => items(), onSelect: i => chosen.push(i.id) });
    await settle();

    type('beta');
    items.set([
      { id: 'b1', label: 'Beta one' },
      { id: 'b2', label: 'Beta two' },
    ]);
    press('Enter');

    expect(chosen).toEqual(['b1']);
  });

  describe('when more results arrive for the same query', () => {
    const LATE = { id: 'late', label: 'Go late' };
    const FOUND = [
      { id: 'a', label: 'Go a' },
      { id: 'b', label: 'Go b' },
      { id: 'c', label: 'Go c' },
    ];
    const start = async () => {
      const items = signal<CommandPaletteItem[]>(FOUND);
      const chosen: string[] = [];
      mount({ items: () => items(), onSelect: i => chosen.push(i.id) });
      await settle();
      type('go');
      return { items, chosen };
    };

    it('Enter still fires the command the reader moved to', async () => {
      const { items, chosen } = await start();
      press('ArrowDown');
      press('ArrowDown');
      items.set([LATE, ...FOUND]);
      press('Enter');
      expect(chosen).toEqual(['c']);
    });

    it('Enter still fires the command the pointer is on', async () => {
      const { items, chosen } = await start();
      options()[1].dispatchEvent(
        new MouseEvent('pointermove', { bubbles: true })
      );
      items.set([LATE, ...FOUND]);
      press('Enter');
      expect(chosen).toEqual(['b']);
    });

    it('falls back to the first command when that one is gone or disabled', async () => {
      const { items, chosen } = await start();
      press('End');
      items.set([LATE, FOUND[0], { ...FOUND[2], disabled: true }]);
      press('Enter');
      press('End');
      items.set([LATE, FOUND[1]]);
      press('Enter');
      expect(chosen).toEqual(['late', 'late']);
    });

    it('follows the best match while the reader has not chosen', async () => {
      const { items, chosen } = await start();
      items.set([LATE, ...FOUND]);
      press('Enter');
      expect(chosen).toEqual(['late']);
    });

    it('forgets the choice when the query changes', async () => {
      const { items, chosen } = await start();
      press('End');
      type('go ');
      items.set([LATE, ...FOUND]);
      press('Enter');
      expect(chosen).toEqual(['late']);
    });
  });

  it('scrolls the active option into view when supported', async () => {
    mount();
    await settle();
    const spy = vi.fn();
    for (const o of options()) {
      (o as HTMLElement & { scrollIntoView: unknown }).scrollIntoView = spy;
    }
    press('ArrowDown');
    expect(spy).toHaveBeenCalledWith({ block: 'nearest' });
  });
});

/* ------------------------------------------------------------------ */
/*  Selection                                                          */
/* ------------------------------------------------------------------ */

describe('<CommandPalette> selection', () => {
  it('Enter activates the active option in order: item.onSelect → onSelect → onClose', async () => {
    const calls: string[] = [];
    const items: CommandPaletteItem[] = [
      { id: 'a', label: 'Alpha', onSelect: () => calls.push('item') },
    ];
    mount({
      items,
      onSelect: () => calls.push('palette'),
      onClose: () => calls.push('close'),
    });
    await settle();

    const e = press('Enter');
    expect(e.defaultPrevented).toBe(true);
    expect(calls).toEqual(['item', 'palette', 'close']);
  });

  it('clicking an option selects it', async () => {
    const onSelect = vi.fn();
    mount({ onSelect });
    await settle();
    (options()[1] as HTMLElement).click();
    expect(onSelect).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'docs' })
    );
  });

  it('clicking a disabled option does nothing', async () => {
    const onSelect = vi.fn();
    const onClose = vi.fn();
    mount({ onSelect, onClose });
    await settle();
    const reset = options().find(o => o.textContent?.includes('Reset'))!;
    reset.click();
    expect(onSelect).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('Enter does nothing when there are no results', async () => {
    const onSelect = vi.fn();
    const onClose = vi.fn();
    mount({ onSelect, onClose });
    await settle();
    type('zzzzz');
    press('Enter');
    expect(onSelect).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('pointer hover moves the active option', async () => {
    mount();
    await settle();
    options()[2].dispatchEvent(
      new MouseEvent('pointermove', { bubbles: true })
    );
    expect(activeOption()!.textContent).toContain('Toggle theme');
  });

  it('navigates to a safe href when the item has no handlers', async () => {
    const assign = vi.fn();
    const handle = CommandPalette({
      open: true,
      onClose: () => {},
      items: [{ id: 'go', label: 'Go', href: '/somewhere' }],
      navigate: assign,
    });
    handles.push(handle);
    document.body.appendChild(handle.el);
    await settle();
    press('Enter');
    expect(assign).toHaveBeenCalledWith('/somewhere');
  });

  it('refuses an unsafe href', async () => {
    const assign = vi.fn();
    const handle = CommandPalette({
      open: true,
      onClose: () => {},
      items: [{ id: 'bad', label: 'Bad', href: 'javascript:alert(1)' }],
      navigate: assign,
    });
    handles.push(handle);
    document.body.appendChild(handle.el);
    await settle();
    press('Enter');
    expect(assign).not.toHaveBeenCalled();
  });

  // REGRESSION: `hasHandler` used to include the palette-level onSelect, so
  // adding analytics silently turned every href in the list into a no-op.
  it('still navigates when only a palette-level onSelect is present', async () => {
    const assign = vi.fn();
    const onSelect = vi.fn();
    const handle = CommandPalette({
      open: true,
      onClose: () => {},
      items: [{ id: 'go', label: 'Go', href: '/somewhere' }],
      onSelect,
      navigate: assign,
    });
    handles.push(handle);
    document.body.appendChild(handle.el);
    await settle();
    press('Enter');

    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(assign).toHaveBeenCalledWith('/somewhere');
  });

  it("does not navigate when the ITEM's own onSelect is present", async () => {
    const assign = vi.fn();
    const itemHandler = vi.fn();
    const handle = CommandPalette({
      open: true,
      onClose: () => {},
      items: [
        { id: 'go', label: 'Go', href: '/somewhere', onSelect: itemHandler },
      ],
      navigate: assign,
    });
    handles.push(handle);
    document.body.appendChild(handle.el);
    await settle();
    press('Enter');
    expect(itemHandler).toHaveBeenCalledTimes(1);
    expect(assign).not.toHaveBeenCalled();
  });
});

/* ------------------------------------------------------------------ */
/*  Live region                                                        */
/* ------------------------------------------------------------------ */

describe('<CommandPalette> live region', () => {
  it('renders a polite status region', async () => {
    mount();
    await settle();
    const status = dialog().querySelector('.ui-command-palette-status')!;
    expect(status.getAttribute('aria-live')).toBe('polite');
  });

  it('stays silent until the reader types', async () => {
    mount();
    await settle();
    expect(
      dialog().querySelector('.ui-command-palette-status')!.textContent
    ).toBe('');
  });

  it('announces the result count on query change', async () => {
    mount();
    await settle();
    type('o');
    const status = dialog().querySelector('.ui-command-palette-status')!;
    expect(status.textContent).toMatch(/\d+ results?/);
  });

  it('announces the singular form for one result', async () => {
    mount();
    await settle();
    type('theme');
    expect(
      dialog().querySelector('.ui-command-palette-status')!.textContent
    ).toBe('1 result');
  });

  it('announces the empty message when nothing matches', async () => {
    mount();
    await settle();
    type('zzzzz');
    expect(
      dialog().querySelector('.ui-command-palette-status')!.textContent
    ).toBe('No results found');
  });
});

/* ------------------------------------------------------------------ */
/*  Hotkey                                                             */
/* ------------------------------------------------------------------ */

describe('<CommandPalette> hotkey', () => {
  function docKey(key: string, init: KeyboardEventInit = {}): KeyboardEvent {
    const e = new KeyboardEvent('keydown', {
      key,
      bubbles: true,
      cancelable: true,
      ...init,
    });
    document.body.dispatchEvent(e);
    return e;
  }

  it('binds mod+k when onRequestOpen is supplied', async () => {
    const closed = signal(false);
    const onRequestOpen = vi.fn();
    mount({ open: () => closed(), onClose: () => {}, onRequestOpen });
    await settle();

    const e = docKey('k', { metaKey: true });
    expect(onRequestOpen).toHaveBeenCalledTimes(1);
    expect(e.defaultPrevented).toBe(true);
  });

  it('accepts ctrl as the modifier too', async () => {
    const closed = signal(false);
    const onRequestOpen = vi.fn();
    mount({ open: () => closed(), onClose: () => {}, onRequestOpen });
    await settle();

    docKey('k', { ctrlKey: true });
    expect(onRequestOpen).toHaveBeenCalledTimes(1);
  });

  it('does not bind anything without onRequestOpen', async () => {
    const closed = signal(false);
    mount({ open: () => closed(), onClose: () => {} });
    await settle();
    const e = docKey('k', { metaKey: true });
    expect(e.defaultPrevented).toBe(false);
  });

  // REGRESSION: the guard excluded Alt but not Shift, so Cmd/Ctrl+Shift+K
  // opened the palette and hijacked the browser console shortcut.
  it('ignores mod+Shift+k', async () => {
    const closed = signal(false);
    const onRequestOpen = vi.fn();
    mount({ open: () => closed(), onClose: () => {}, onRequestOpen });
    await settle();

    const e = docKey('k', { metaKey: true, shiftKey: true });
    expect(onRequestOpen).not.toHaveBeenCalled();
    expect(e.defaultPrevented).toBe(false);
  });

  it('ignores mod+Alt+k', async () => {
    const closed = signal(false);
    const onRequestOpen = vi.fn();
    mount({ open: () => closed(), onClose: () => {}, onRequestOpen });
    await settle();

    docKey('k', { metaKey: true, altKey: true });
    expect(onRequestOpen).not.toHaveBeenCalled();
  });

  it('ignores the bare key without a modifier', async () => {
    const closed = signal(false);
    const onRequestOpen = vi.fn();
    mount({ open: () => closed(), onClose: () => {}, onRequestOpen });
    await settle();
    docKey('k');
    expect(onRequestOpen).not.toHaveBeenCalled();
  });

  it('honours a custom hotkey', async () => {
    const closed = signal(false);
    const onRequestOpen = vi.fn();
    mount({
      open: () => closed(),
      onClose: () => {},
      onRequestOpen,
      hotkey: 'j',
    });
    await settle();
    docKey('k', { metaKey: true });
    expect(onRequestOpen).not.toHaveBeenCalled();
    docKey('j', { metaKey: true });
    expect(onRequestOpen).toHaveBeenCalledTimes(1);
  });

  it('binds nothing when hotkey is false', async () => {
    const closed = signal(false);
    const onRequestOpen = vi.fn();
    mount({
      open: () => closed(),
      onClose: () => {},
      onRequestOpen,
      hotkey: false,
    });
    await settle();
    docKey('k', { metaKey: true });
    expect(onRequestOpen).not.toHaveBeenCalled();
  });

  it('still opens while the reader is typing in another input', async () => {
    const closed = signal(false);
    const onRequestOpen = vi.fn();
    mount({ open: () => closed(), onClose: () => {}, onRequestOpen });
    await settle();

    const other = document.createElement('input');
    document.body.appendChild(other);
    other.focus();

    // Cmd/Ctrl is already required, and a modified chord cannot be text entry.
    // Suppressing it here made the advertised shortcut dead exactly where
    // readers reach for it most — from inside the page's own search box.
    docKey('k', { metaKey: true });
    expect(onRequestOpen).toHaveBeenCalledTimes(1);
  });

  it('does not open on a bare keypress in a field', async () => {
    // The guard that matters is the MODIFIER, not the focus target: plain "k"
    // typed into an input must remain text entry.
    const closed = signal(false);
    const onRequestOpen = vi.fn();
    mount({ open: () => closed(), onClose: () => {}, onRequestOpen });
    await settle();

    const other = document.createElement('input');
    document.body.appendChild(other);
    other.focus();

    docKey('k', {});
    expect(onRequestOpen).not.toHaveBeenCalled();
  });

  it('still opens inside a contenteditable region', async () => {
    const closed = signal(false);
    const onRequestOpen = vi.fn();
    mount({ open: () => closed(), onClose: () => {}, onRequestOpen });
    await settle();

    const editor = document.createElement('div');
    editor.setAttribute('contenteditable', 'true');
    editor.tabIndex = 0;
    document.body.appendChild(editor);
    editor.focus();

    docKey('k', { metaKey: true });
    expect(onRequestOpen).toHaveBeenCalledTimes(1);
  });

  it('still fires while the palette itself is open', async () => {
    const onRequestOpen = vi.fn();
    mount({ onRequestOpen });
    await settle();
    // Focus is inside the palette's own search field.
    docKey('k', { metaKey: true });
    expect(onRequestOpen).toHaveBeenCalledTimes(1);
  });

  it('removes the document listener on destroy', async () => {
    const closed = signal(false);
    const onRequestOpen = vi.fn();
    const handle = CommandPalette({
      open: () => closed(),
      onClose: () => {},
      items: ITEMS,
      onRequestOpen,
    });
    document.body.appendChild(handle.el);
    await settle();
    handle.destroy();

    docKey('k', { metaKey: true });
    expect(onRequestOpen).not.toHaveBeenCalled();
  });
});

/* ------------------------------------------------------------------ */
/*  Reopen + teardown                                                  */
/* ------------------------------------------------------------------ */

describe('<CommandPalette> lifecycle', () => {
  it('resets the query when reopened', async () => {
    const open = signal(true);
    mount({ open: () => open(), onClose: () => open.set(false) });
    await settle();
    type('theme');
    expect(labels()).toEqual(['Toggle theme']);

    open.set(false);
    await settle();
    open.set(true);
    await settle();

    expect(field().value).toBe('');
    expect(options()).toHaveLength(ITEMS.length);
  });

  it('resets the active option when reopened', async () => {
    const open = signal(true);
    mount({ open: () => open(), onClose: () => open.set(false) });
    await settle();
    press('ArrowDown');
    press('ArrowDown');

    open.set(false);
    await settle();
    open.set(true);
    await settle();

    expect(activeOption()!.textContent).toContain('Go home');
  });

  it('removes the dialog from the document on destroy', async () => {
    const handle = CommandPalette({
      open: true,
      onClose: () => {},
      items: ITEMS,
    });
    document.body.appendChild(handle.el);
    await settle();
    expect(openDialog()).not.toBeNull();

    handle.destroy();
    expect(openDialog()).toBeNull();
  });

  it('is safe to destroy twice', async () => {
    const handle = CommandPalette({
      open: true,
      onClose: () => {},
      items: ITEMS,
    });
    document.body.appendChild(handle.el);
    await settle();
    expect(() => {
      handle.destroy();
      handle.destroy();
    }).not.toThrow();
  });

  it('renders item icons when provided', async () => {
    mount({ items: [{ id: 'a', label: 'Alpha', icon: 'search' }] });
    await settle();
    expect(
      options()[0].querySelector('.ui-command-palette-option-icon svg')
    ).not.toBeNull();
  });

  it('renders item descriptions', async () => {
    mount();
    await settle();
    const theme = options().find(o => o.textContent?.includes('Toggle theme'))!;
    expect(
      theme.querySelector('.ui-command-palette-option-description')!.textContent
    ).toBe('Switch between light and dark');
  });
});

describe('CommandPalette — statusMessage', () => {
  const live = () => dialog().querySelector('[role="status"]')?.textContent;
  const note = () =>
    dialog().querySelector<HTMLElement>('.ui-command-palette-note');
  const type = (text: string) => {
    field().value = text;
    field().dispatchEvent(new Event('input', { bubbles: true }));
  };

  it('is shown and announced beside the count, and is not an option', async () => {
    const message = signal<string | undefined>('Loading more…');
    mount({ statusMessage: () => message() });
    await settle();
    // Quiet until the reader types, as the count is.
    expect(note()?.hidden).toBe(true);
    expect(live()).toBe('');

    type('docs');
    expect(options()).toHaveLength(1);
    expect(note()?.textContent).toBe('Loading more…');
    expect(note()?.hidden).toBe(false);
    expect(live()).toBe('1 result. Loading more…');

    message.set(undefined);
    expect(note()?.hidden).toBe(true);
    expect(live()).toBe('1 result');
  });

  it('stands in for the empty message, which could still turn out wrong', async () => {
    const message = signal<string | undefined>('Loading…');
    mount({ statusMessage: () => message() });
    await settle();
    type('zzz');
    const empty = dialog().querySelector<HTMLElement>(
      '.ui-command-palette-empty'
    );
    expect(empty?.hidden).toBe(true);
    expect(live()).toBe('Loading…');

    message.set(undefined);
    expect(empty?.hidden).toBe(false);
    expect(live()).toBe('No results found');
  });
});
