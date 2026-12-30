/** @codex
{
  "id": "pithy.ui-kit.command-palette",
  "title": "<CommandPalette> Navigation Organism",
  "category": "feature",
  "risk": "medium"
}
*/

import { effect } from '@pithyjs/signals';
import { isSafeHref } from '@pithyjs/shared';

import { Modal } from '../feedback/Modal';
import { SearchInput } from '../../atoms/forms/search-input/SearchInput';
import { resolveIconSvg } from '../../atoms/content/icon/resolveIconSvg';
import { nextUid } from '../../shared/common';
import { readReactive, type Reactive } from '../../shared/clickable';

/** Default accessible name for the dialog. */
const DEFAULT_LABEL = 'Command palette';

/** Default text shown (and announced) when the query matches nothing. */
const DEFAULT_EMPTY_MESSAGE = 'No results found';

/** Default cap on rendered options — a palette is a shortlist, not a browser. */
const DEFAULT_MAX_RESULTS = 50;

/** Default hotkey letter, combined with the platform modifier. */
const DEFAULT_HOTKEY = 'k';

/**
 * Accessible name for the search field.
 *
 * Deliberately NOT `label`. `label` names the dialog; reusing it here (and on
 * the listbox) makes a screen reader announce "Command palette" three times
 * before the reader reaches the first command. Three nested regions need three
 * distinct, task-shaped names.
 */
const SEARCH_FIELD_LABEL = 'Search commands';

/** Accessible name for the results listbox — see {@link SEARCH_FIELD_LABEL}. */
const RESULTS_LABEL = 'Results';

/* ------------------------------------------------------------------ */
/*  Local keyboard helpers                                             */
/* ------------------------------------------------------------------ */

/**
 * True when the event carries the "command" modifier.
 *
 * Both Meta and Control count, deliberately: UI Kit ships to browsers on every
 * platform and cannot sniff the host reliably (`navigator.platform` is
 * deprecated and `userAgentData` is not universal). Accepting both means ⌘K on
 * a Mac and Ctrl+K on Windows/Linux each work, and neither is a false negative.
 */
function hasMod(e: KeyboardEvent): boolean {
  return e.metaKey || e.ctrlKey;
}

/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */

/** @codexApi {"parent":"pithy.ui-kit.command-palette","name":"CommandPaletteItem","stability":"experimental","signature":"interface CommandPaletteItem"} */
export interface CommandPaletteItem {
  /**
   * Stable identity for this command, surfaced on the rendered option as
   * `data-command-id`. It is a handle for tests and analytics that survives
   * filtering and reordering; it is deliberately NOT the option's `id`
   * attribute, because `aria-activedescendant` needs document-unique ids and a
   * caller-supplied string cannot guarantee that.
   */
  id: string;
  /** Primary text. Matched by the default filter. */
  label: string;
  /** Secondary line under the label. Matched by the default filter. */
  description?: string;
  /** Heading this item sits under. Items are grouped in list order. */
  group?: string;
  /** Built-in or sprite icon name, rendered ahead of the label. */
  icon?: string;
  /** Destination — followed only when the item carries no handler. */
  href?: string;
  /** Extra match terms that never appear on screen. Matched by the default filter. */
  keywords?: string[];
  /** Render the option but refuse activation, and skip it while roving. */
  disabled?: boolean;
  /**
   * Runs first when the item is chosen. Supplying it suppresses `href`
   * navigation — an item that does something is not also a link.
   */
  onSelect?: () => void;
}

/** @codexApi {"parent":"pithy.ui-kit.command-palette","name":"CommandPaletteProps","stability":"experimental","signature":"interface CommandPaletteProps"} */
export interface CommandPaletteProps {
  /** Whether the palette is showing. */
  open: Reactive<boolean>;
  /** Called when the palette should close — Escape, backdrop, or a selection. */
  onClose: () => void;
  /** The full command list. Filtered down by the query. */
  items: Reactive<CommandPaletteItem[]>;
  /**
   * Called for EVERY activation, after the item's own `onSelect` and before
   * `onClose`. A pure observer: unlike an item's own handler it does not
   * suppress `href` navigation, so adding analytics here cannot silently turn
   * every link in the list into a no-op.
   */
  onSelect?: (item: CommandPaletteItem) => void;
  /**
   * Replace the matcher. Default is a case-insensitive substring test over
   * `label`, `description` and `keywords`; an empty query returns everything.
   */
  filter?: (items: CommandPaletteItem[], query: string) => CommandPaletteItem[];
  /** Placeholder for the search field (default: `"Type a command or search…"`). */
  placeholder?: string;
  /** Accessible name for the dialog (default: `"Command palette"`). */
  label?: string;
  /** Text shown and announced when nothing matches (default: `"No results found"`). */
  emptyMessage?: string;
  /**
   * State of the index, such as "Loading…" or a failed load. Shown under the
   * results and announced after their count once the reader has typed; it
   * replaces `emptyMessage`, because more results may still come.
   */
  statusMessage?: Reactive<string | undefined>;
  /**
   * Letter to bind alongside the platform modifier (default: `"k"`), or
   * `false` to bind nothing. Only ever bound when `onRequestOpen` is given —
   * a component with no way to open the palette has no business owning a
   * document-level shortcut.
   */
  hotkey?: string | false;
  /** Called when the hotkey fires. Supplying it is what enables the binding. */
  onRequestOpen?: () => void;
  /** Cap on rendered options (default: 50). */
  maxResults?: number;
  /**
   * How an `href`-only item is followed. Defaults to a full page navigation;
   * pass the router's `navigate` to keep it client-side.
   */
  navigate?: (href: string) => void;
}

/** @codexApi {"parent":"pithy.ui-kit.command-palette","name":"CommandPaletteHandle","stability":"experimental","signature":"interface CommandPaletteHandle"} */
export interface CommandPaletteHandle {
  /** The Modal backdrop element. Mount it anywhere; the dialog portals to `<body>`. */
  el: HTMLElement;
  /** Unbind the hotkey, close the dialog and release every listener. */
  destroy: () => void;
}

/* ------------------------------------------------------------------ */
/*  Default filter                                                     */
/* ------------------------------------------------------------------ */

/**
 * Case-insensitive substring match over `label`, `description` and `keywords`.
 *
 * Deliberately not fuzzy. A real ranking engine (Pagefind / Fuse over the
 * codex index) is a separate concern, and this component takes `filter` so it
 * can be swapped in without touching the shell.
 */
/** @codexApi {"parent":"pithy.ui-kit.command-palette","name":"defaultCommandFilter","stability":"experimental","signature":"(items: CommandPaletteItem[], query: string) => CommandPaletteItem[]"} */
export function defaultCommandFilter(
  items: CommandPaletteItem[],
  query: string
): CommandPaletteItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return items;
  return items.filter(item => {
    if (item.label.toLowerCase().includes(q)) return true;
    if (item.description?.toLowerCase().includes(q)) return true;
    return (item.keywords ?? []).some(k => k.toLowerCase().includes(q));
  });
}

/* ------------------------------------------------------------------ */
/*  Component                                                          */
/* ------------------------------------------------------------------ */

/**
 * ⌘K command palette — a modal search field over a filtered command list.
 *
 * **Shell only.** It owns the dialog, the combobox semantics, the roving
 * highlight and the keyboard model; it owns no index. Point `items` at
 * whatever you have and swap `filter` when a real search engine arrives.
 *
 * Implements the WAI-ARIA combobox-with-listbox-popup pattern in full:
 * `role="combobox"` on the field with `aria-expanded` / `aria-controls` /
 * `aria-activedescendant`, a `role="listbox"` of `role="option"` items, real
 * `role="group"` sections for grouped commands (APG shape — a
 * `role="presentation"` `<li>` wrapping a heading and a `<ul role="group">`),
 * and a polite live region announcing the result count. Arrow keys rove
 * (wrapping, skipping disabled), Home/End jump, Enter activates, Escape closes.
 *
 * The dialog, the field and the listbox each carry a DISTINCT accessible name
 * ("Command palette" / "Search commands" / "Results"), so a screen reader does
 * not announce the same string three times on the way to the first command.
 *
 * @param props - Palette configuration.
 * @returns `{ el, destroy }` — mount `el` once, anywhere.
 *
 * @example
 * ```ts
 * const open = signal(false);
 * const palette = CommandPalette({
 *   open: () => open(),
 *   onClose: () => open.set(false),
 *   onRequestOpen: () => open.set(true),   // enables ⌘K
 *   // A palette-level onSelect observes every activation without disabling
 *   // the href on 'home' — only an item's OWN onSelect does that.
 *   onSelect: item => track('command', item.id),
 *   items: [
 *     { id: 'home', label: 'Go home', group: 'Navigate', href: '/' },
 *     { id: 'theme', label: 'Toggle theme', group: 'Actions', onSelect: toggleMode },
 *   ],
 * });
 * document.body.appendChild(palette.el);
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.command-palette","name":"CommandPalette","stability":"experimental","signature":"(props: CommandPaletteProps) => CommandPaletteHandle"} */
// Destructured in the SIGNATURE — see the note on <SearchInput>: the template
// binder reads expected prop names off the first `({ … }` in the source.
export function CommandPalette({
  open,
  onClose,
  items,
  onSelect,
  filter = defaultCommandFilter,
  placeholder = 'Type a command or search…',
  label = DEFAULT_LABEL,
  emptyMessage = DEFAULT_EMPTY_MESSAGE,
  statusMessage,
  hotkey = DEFAULT_HOTKEY,
  onRequestOpen,
  maxResults = DEFAULT_MAX_RESULTS,
  navigate = (href: string) => {
    window.location.href = href;
  },
}: CommandPaletteProps): CommandPaletteHandle {
  const uid = nextUid('ui-command-palette');
  const listboxId = `${uid}-listbox`;
  const optionId = (index: number): string => `${uid}-option-${index}`;

  /** Live panel state. Rebuilt from scratch on every open. */
  interface Panel {
    field: HTMLInputElement;
    list: HTMLUListElement;
    /**
     * The option elements in `visible` order, captured as renderList() builds
     * them. Avoids re-querying the whole listbox on every arrow key and pointer
     * move — and, with `lastActive` below, avoids clearing aria-selected on
     * every row to set it on one.
     */
    options: HTMLElement[];
    empty: HTMLElement;
    note: HTMLElement;
    status: HTMLElement;
    search: ReturnType<typeof SearchInput>;
    dispose: () => void;
  }

  let panel: Panel | null = null;
  let query = '';
  let activeIndex = 0;
  /** Id of the command the reader moved to, until the query changes. */
  let chosenId: string | null = null;
  /**
   * The unfiltered command list, refreshed by the effect in `buildPanel()`.
   *
   * Held in a local rather than re-read on demand: `renderList()` runs from the
   * field's `onInput` callback, which is NOT a reactive context, so calling
   * `readReactive(items)` there would be an untracked signal read (signals.ts
   * warns on those) on every keystroke.
   */
  let source: CommandPaletteItem[] = [];
  /** Rendered (filtered + capped) options, in listbox order. */
  let visible: CommandPaletteItem[] = [];
  /** Suppresses the live region until the reader has actually typed. */
  let announce = false;
  /** Current `statusMessage`, refreshed by an effect in `buildPanel()`. */
  let message = '';

  /* ---------------------------------------------------------------- */
  /*  Rendering                                                        */
  /* ---------------------------------------------------------------- */

  function renderOption(
    item: CommandPaletteItem,
    index: number
  ): HTMLLIElement {
    const li = document.createElement('li');
    li.className = 'ui-command-palette-option';
    li.id = optionId(index);
    li.setAttribute('role', 'option');
    li.setAttribute('aria-selected', 'false');
    li.dataset.index = String(index);
    // `id` is the caller's stable identity for the command; `li.id` is a
    // generated positional id, because uniqueness within the document is what
    // aria-activedescendant needs and a caller-supplied id cannot guarantee it.
    // Exposing the caller's id here gives tests and analytics a handle that
    // survives filtering and reordering.
    li.dataset.commandId = item.id;
    if (item.disabled) li.setAttribute('aria-disabled', 'true');

    if (item.icon) {
      const iconEl = document.createElement('span');
      iconEl.className = 'ui-command-palette-option-icon';
      const resolved = resolveIconSvg(item.icon);
      if (resolved) iconEl.appendChild(resolved.svg);
      li.appendChild(iconEl);
    }

    const body = document.createElement('span');
    body.className = 'ui-command-palette-option-body';

    const labelEl = document.createElement('span');
    labelEl.className = 'ui-command-palette-option-label';
    labelEl.textContent = item.label;
    body.appendChild(labelEl);

    if (item.description) {
      const desc = document.createElement('span');
      desc.className = 'ui-command-palette-option-description';
      desc.textContent = item.description;
      body.appendChild(desc);
    }

    li.appendChild(body);
    return li;
  }

  /**
   * Append a WAI-ARIA group to the listbox and return the `<ul>` its options
   * belong in.
   *
   * The shape is the APG grouped-listbox one: a `role="presentation"` `<li>`
   * (present only because `<ul>` may not hold a bare `<ul>`) wrapping a visible
   * heading plus a real `<ul role="group">`. A `role="presentation"` heading
   * `<li>` on its own — the obvious shortcut — is dropped from the
   * accessibility tree entirely: it labels nothing, and `listbox` owns only
   * `option` and `group` children. Grouping would be sighted-only.
   *
   * The visible heading is `aria-hidden` because the group's `aria-label`
   * already carries the same string; leaving both exposed announces it twice.
   */
  function openGroup(list: HTMLUListElement, group: string): HTMLUListElement {
    const wrapper = document.createElement('li');
    wrapper.setAttribute('role', 'presentation');

    const heading = document.createElement('span');
    heading.className = 'ui-command-palette-group';
    heading.setAttribute('aria-hidden', 'true');
    heading.textContent = group;
    wrapper.appendChild(heading);

    const groupList = document.createElement('ul');
    groupList.className = 'ui-command-palette-group-list';
    groupList.setAttribute('role', 'group');
    groupList.setAttribute('aria-label', group);
    wrapper.appendChild(groupList);

    list.appendChild(wrapper);
    return groupList;
  }

  /** First index at or after `from` that is selectable, or -1. */
  function nextEnabled(from: number, step: number): number {
    const n = visible.length;
    if (n === 0) return -1;
    for (let i = 0; i < n; i++) {
      const idx = (((from + i * step) % n) + n) % n;
      if (!visible[idx].disabled) return idx;
    }
    return -1;
  }

  /** Index whose `aria-selected` is currently true, or -1. */
  let lastActive = -1;

  function applyActive(scroll: boolean): void {
    if (!panel) return;
    const opts = panel.options;

    // Clear only the row that was actually set, rather than sweeping the list.
    if (lastActive >= 0 && lastActive !== activeIndex) {
      opts[lastActive]?.setAttribute('aria-selected', 'false');
    }

    const active = activeIndex >= 0 ? opts[activeIndex] : undefined;
    lastActive = active ? activeIndex : -1;
    if (!active) {
      // The empty string is not a valid IDREF. The conformant way to say
      // "nothing is active" is to omit the attribute entirely.
      panel.field.removeAttribute('aria-activedescendant');
      return;
    }
    active.setAttribute('aria-selected', 'true');
    panel.field.setAttribute('aria-activedescendant', active.id);
    // happy-dom has no layout, so scrollIntoView may simply not exist.
    if (scroll && typeof active.scrollIntoView === 'function') {
      active.scrollIntoView({ block: 'nearest' });
    }
  }

  function renderList(): void {
    // Bound to a local so the nested callbacks below keep the narrowing —
    // `panel` is a captured `let`, which TypeScript re-widens inside closures.
    const p = panel;
    if (!p) return;

    visible = filter(source, query).slice(0, Math.max(0, maxResults));

    p.list.replaceChildren();
    // The cached nodes are about to be detached; rebuild the cache alongside
    // the DOM, and forget which row was highlighted since it no longer exists.
    p.options.length = 0;
    lastActive = -1;
    let lastGroup: string | undefined;
    // The <ul role="group"> the current run of options is being appended to,
    // or the listbox itself for ungrouped items.
    let bucket: HTMLUListElement = p.list;

    visible.forEach((item, index) => {
      if (item.group !== lastGroup) {
        bucket = item.group ? openGroup(p.list, item.group) : p.list;
        lastGroup = item.group;
      }
      const optionEl = renderOption(item, index);
      p.options.push(optionEl);
      bucket.appendChild(optionEl);
    });

    const hasResults = visible.length > 0;
    p.field.setAttribute('aria-expanded', String(hasResults));
    p.list.hidden = !hasResults;

    // Results may arrive above the chosen command while the query stands.
    const kept =
      chosenId === null
        ? -1
        : visible.findIndex(item => item.id === chosenId && !item.disabled);
    if (kept < 0) {
      chosenId = null;
      p.list.scrollTop = 0;
    }
    activeIndex = kept < 0 ? nextEnabled(0, 1) : kept;
    applyActive(true);

    renderStatus();
  }

  function renderStatus(): void {
    if (!panel) return;
    const n = visible.length;
    const shown = announce ? message : '';
    panel.empty.hidden = n > 0 || shown !== '';
    panel.note.textContent = shown;
    panel.note.hidden = shown === '';
    if (!announce) return;
    const count = n > 0 ? `${n} result${n === 1 ? '' : 's'}` : '';
    panel.status.textContent =
      [count, shown].filter(Boolean).join('. ') || emptyMessage;
  }

  /* ---------------------------------------------------------------- */
  /*  Interaction                                                      */
  /* ---------------------------------------------------------------- */

  function choose(index: number, scroll: boolean): void {
    activeIndex = index;
    chosenId = visible[index].id;
    applyActive(scroll);
  }

  function move(step: number): void {
    if (visible.length === 0) return;
    const from = activeIndex < 0 ? 0 : activeIndex + step;
    const next = nextEnabled(from, step > 0 ? 1 : -1);
    if (next < 0) return;
    choose(next, true);
  }

  function jump(to: 'first' | 'last'): void {
    if (visible.length === 0) return;
    const next =
      to === 'first' ? nextEnabled(0, 1) : nextEnabled(visible.length - 1, -1);
    if (next < 0) return;
    choose(next, true);
  }

  function activate(index: number): void {
    const item = visible[index];
    if (!item || item.disabled) return;

    // Only the ITEM's own handler suppresses navigation. A palette-level
    // onSelect is a cross-cutting observer (analytics, telemetry, a recents
    // list) — letting it disable every href in the list would be a silent,
    // action-at-a-distance failure, and its own contract says it always runs.
    item.onSelect?.();
    onSelect?.(item);
    if (!item.onSelect && item.href && isSafeHref(item.href)) {
      navigate(item.href);
    }
    onClose();
  }

  const onFieldKeyDown = (e: KeyboardEvent): void => {
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        move(1);
        break;
      case 'ArrowUp':
        e.preventDefault();
        move(-1);
        break;
      case 'Home':
        e.preventDefault();
        jump('first');
        break;
      case 'End':
        e.preventDefault();
        jump('last');
        break;
      case 'Enter':
        e.preventDefault();
        if (activeIndex >= 0) activate(activeIndex);
        break;
      default:
        break;
    }
  };

  const onListClick = (e: Event): void => {
    const el = (e.target as HTMLElement | null)?.closest<HTMLElement>(
      '[role="option"]'
    );
    if (!el?.dataset.index) return;
    activate(Number(el.dataset.index));
  };

  // Not `pointerover`: a redraw fires that under a mouse at rest.
  const onListPointerMove = (e: Event): void => {
    const el = (e.target as HTMLElement | null)?.closest<HTMLElement>(
      '[role="option"]'
    );
    if (!el?.dataset.index) return;
    const index = Number(el.dataset.index);
    if (visible[index]?.disabled) return;
    choose(index, false);
  };

  /* ---------------------------------------------------------------- */
  /*  Panel construction (re-run on every open)                        */
  /* ---------------------------------------------------------------- */

  function buildPanel(): { el: Node; destroy: () => void } {
    // Reopening is a fresh start — a stale query and a stale highlight are
    // the two things that make a palette feel broken.
    query = '';
    activeIndex = 0;
    chosenId = null;
    announce = false;
    visible = [];
    source = [];

    const root = document.createElement('div');
    root.className = 'ui-command-palette';

    const search = SearchInput({
      landmark: false,
      label: SEARCH_FIELD_LABEL,
      placeholder,
      debounce: 0,
      class: 'ui-command-palette-search',
      // No onClear handler: <SearchInput> fires onInput('') for the clear
      // button and for Escape as well, so wiring both would rebuild the whole
      // list twice per clear.
      onInput: q => {
        query = q;
        announce = true;
        chosenId = null;
        renderList();
      },
    });
    root.appendChild(search.el);

    // Selected by TAG: this SearchInput subtree holds exactly one <input>, and
    // <Input>'s class names are its own business. The previous
    // `input.ui-input-field` selector meant a rename there would return null,
    // the `as` cast would hide it, and the next setAttribute would throw —
    // breaking every palette open.
    const field = search.el.querySelector('input');
    if (!field) {
      throw new Error(
        '[<CommandPalette>] no <input> in the search field — <SearchInput> did not render one.'
      );
    }
    field.setAttribute('role', 'combobox');
    field.setAttribute('aria-autocomplete', 'list');
    field.setAttribute('aria-controls', listboxId);
    field.setAttribute('aria-expanded', 'false');
    field.addEventListener('keydown', onFieldKeyDown);

    const list = document.createElement('ul');
    list.className = 'ui-command-palette-list';
    list.id = listboxId;
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-label', RESULTS_LABEL);
    list.addEventListener('click', onListClick);
    list.addEventListener('pointermove', onListPointerMove);
    root.appendChild(list);

    const empty = document.createElement('p');
    empty.className = 'ui-command-palette-empty';
    empty.textContent = emptyMessage;
    empty.hidden = true;
    root.appendChild(empty);

    const note = document.createElement('p');
    note.className = 'ui-command-palette-note';
    note.hidden = true;
    root.appendChild(note);

    const status = document.createElement('div');
    status.className = 'ui-command-palette-status';
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    root.appendChild(status);

    const live: Panel = {
      field,
      list,
      options: [],
      empty,
      note,
      status,
      search,
      dispose: () => {},
    };
    panel = live;

    // `items` may be a signal — keep the list live while the palette is open.
    // This is the ONLY place it is read, so the read always happens inside a
    // reactive context; every other consumer works off `source`.
    const disposeItems = effect(() => {
      source = readReactive(items) ?? [];
      renderList();
    });

    const disposeMessage = effect(() => {
      message = readReactive(statusMessage) ?? '';
      renderStatus();
    });

    live.dispose = () => {
      disposeItems();
      disposeMessage();
      field.removeEventListener('keydown', onFieldKeyDown);
      list.removeEventListener('click', onListClick);
      list.removeEventListener('pointermove', onListPointerMove);
      search.destroy();
    };

    return {
      el: root,
      destroy: () => {
        live.dispose();
        panel = null;
        visible = [];
        source = [];
      },
    };
  }

  /* ---------------------------------------------------------------- */
  /*  Dialog                                                           */
  /* ---------------------------------------------------------------- */

  const modal = Modal({
    open,
    onClose,
    title: label,
    backdropClass: 'ui-command-palette-backdrop',
    initialFocus: dialogEl => dialogEl.querySelector<HTMLElement>('input'),
    content: buildPanel,
  });

  /* ---------------------------------------------------------------- */
  /*  Hotkey                                                           */
  /* ---------------------------------------------------------------- */

  let onDocumentKeyDown: ((e: KeyboardEvent) => void) | null = null;

  if (hotkey !== false && onRequestOpen) {
    const key = hotkey.toLowerCase();
    onDocumentKeyDown = (e: KeyboardEvent) => {
      // Exact modifier match. Without the Shift exclusion, Cmd/Ctrl+Shift+K
      // would open the palette too, hijacking the browser's console shortcut.
      if (!hasMod(e) || e.altKey || e.shiftKey) return;
      if (e.key.toLowerCase() !== key) return;
      // NO editable-element guard here, deliberately. The check above already
      // requires Cmd/Ctrl, and a modified chord cannot be text entry — so
      // bailing out when focus sits in a field made the advertised shortcut do
      // nothing precisely where readers reach for it most: from inside the
      // page's own search box.
      e.preventDefault();
      onRequestOpen();
    };
    document.addEventListener('keydown', onDocumentKeyDown);
  }

  /* ---------------------------------------------------------------- */
  /*  Handle                                                           */
  /* ---------------------------------------------------------------- */

  let destroyed = false;

  return {
    el: modal.el,
    destroy: () => {
      if (destroyed) return;
      destroyed = true;
      if (onDocumentKeyDown) {
        document.removeEventListener('keydown', onDocumentKeyDown);
        onDocumentKeyDown = null;
      }
      modal.destroy();
      panel = null;
    },
  };
}
