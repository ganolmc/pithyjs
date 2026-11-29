/** @codex
{
  "id": "pithy.ui-kit.search-input",
  "title": "<SearchInput> Form Atom",
  "category": "feature",
  "risk": "medium"
}
*/

import { Input } from '../input/Input';
import { nextUid } from '../../../shared/common';
import { debounce, type Debounced } from '../../../shared/debounce';
import {
  bindReactive,
  readReactive,
  type Reactive,
} from '../../../shared/clickable';
import { resolveIconSvg } from '../../content/icon/resolveIconSvg';
import type { ControlSize } from '@pithyjs/design-system';

/** Default accessible name / visible label. */
const DEFAULT_LABEL = 'Search';

/** Default placeholder. */
const DEFAULT_PLACEHOLDER = 'Search';

/** Default idle window before `onSearch` fires, in milliseconds. */
const DEFAULT_DEBOUNCE_MS = 200;

/**
 * Accessible names of the `role="search"` landmarks currently mounted, with a
 * live count each.
 *
 * Two landmarks of the same role must not share a name — a screen reader's
 * landmark list then offers several identical "Search" entries and becomes
 * useless (axe calls this `landmark-unique`). No single component instance can
 * see the violation, and unit a11y tests mount one at a time, so it is checked
 * here across instances.
 *
 * DEV-only bookkeeping. Module-level state is safe under SSR only because the
 * counter is never read during render — a DEV warning is its sole consumer, so
 * a missed or spurious warning on the server is harmless.
 */
const mountedLandmarkNames = new Map<string, number>();

/** @codexApi {"parent":"pithy.ui-kit.search-input","name":"SearchInputProps","stability":"experimental","signature":"interface SearchInputProps"} */
export interface SearchInputProps {
  /** Field value — static string or accessor for a controlled field. */
  value?: Reactive<string>;
  /** Placeholder text (default: `"Search"`). */
  placeholder?: Reactive<string>;
  /**
   * Accessible name (default: `"Search"`). Rendered as a visible `<label>`
   * when `showLabel` is true, and always mirrored onto the field's
   * `aria-label` so the control is named either way.
   */
  label?: string;
  /** Render `label` as a visible `<label>` above the field (default: false). */
  showLabel?: boolean;
  /** Control size — passed straight through to `<Input>` (default: `"md"`). */
  size?: ControlSize;
  /** Disabled state — static boolean or accessor. */
  disabled?: Reactive<boolean>;
  /** Loading state — shows the Input spinner and sets `aria-busy`. */
  loading?: Reactive<boolean>;
  /**
   * Idle window in milliseconds before `onSearch` fires (default: 200).
   * `0` fires it synchronously on every keystroke.
   */
  debounce?: number;
  /**
   * Debounced query callback — the one to hand an actual search backend.
   * Fires `debounce` ms after the last change, with the newest query.
   */
  onSearch?: (query: string) => void;
  /** Immediate query callback — fires on every keystroke, undebounced. */
  onInput?: (query: string) => void;
  /**
   * Fires on Enter or on a form submit. The pending debounced `onSearch` is
   * flushed first, so a consumer never sees `onSubmit` for a query its
   * `onSearch` has not been told about.
   */
  onSubmit?: (query: string) => void;
  /**
   * Fires when the query is *deliberately* emptied — the clear button,
   * Escape, or the `clear()` handle method. Deleting the last character by
   * hand does NOT fire it; that is an ordinary edit, reported through
   * `onInput`/`onSearch` like any other.
   *
   * Escape only reaches the field when nothing upstream claimed it first —
   * see the `landmark` note about `<Modal>`.
   */
  onClear?: () => void;
  /**
   * Keyboard shortcut to advertise, e.g. `"⌘K"`. Rendered as a `<kbd>` chip
   * in the Input's suffix slot and hidden from assistive tech — it is a hint
   * for sighted users, not part of the control's accessible name.
   */
  shortcutHint?: string;
  /**
   * Wrap the field in a `<form role="search">` landmark (default: true).
   * Set false inside a dialog (a command palette, say), where a search
   * landmark nested in a modal is wrong.
   *
   * Give each mounted landmark a distinct `label`: several `role="search"`
   * landmarks sharing one name make a screen reader's landmark list useless
   * (axe: `landmark-unique`). DEV warns when it spots duplicates.
   *
   * Escape-to-clear is conditional on the field being non-empty, so an empty
   * field lets Escape through to an enclosing dialog. That only helps a dialog
   * listening in the BUBBLE phase — `<Modal>` listens on `window` in CAPTURE
   * with `stopImmediatePropagation()`, so inside `<CommandPalette>` the first
   * Escape always closes the dialog and never merely clears the query.
   */
  landmark?: boolean;
  /** Explicit id for the `<input>` — otherwise generated. */
  id?: string;
  /** `name` attribute, for a real GET form. */
  name?: string;
  /** Focus the field once mounted (default: false). */
  autoFocus?: boolean;
  /** Extra class names appended after `ui-search-input`. */
  class?: string;
}

/** @codexApi {"parent":"pithy.ui-kit.search-input","name":"SearchInputHandle","stability":"experimental","signature":"interface SearchInputHandle"} */
export interface SearchInputHandle {
  /** The root element — a `<form role=\"search\">`, or a `<div>` when `landmark` is false. */
  el: HTMLElement;
  /** Tear down listeners, cancel the pending debounced search, destroy the Input. */
  destroy: () => void;
  /** Move focus into the field. */
  focus: () => void;
  /** Empty the field, notifying `onInput`/`onSearch`/`onClear`. No-op when already empty. */
  clear: () => void;
  /** The current query. */
  query: () => string;
}

/**
 * Search field atom — a magnifier, a clear button, an optional shortcut chip,
 * and a debounced query callback.
 *
 * Composes the `<Input>` atom rather than a bare `<input>`: the sizing,
 * focus ring, prefix/suffix grouping, clear button and loading spinner all
 * come from there, so a search field is visually identical to every other
 * control on the page.
 *
 * This is UI only. It owns no results, no index and no fetching — hand
 * `onSearch` to whatever backend you have.
 *
 * @param props - Search field configuration.
 * @returns `{ el, destroy, focus, clear, query }`.
 *
 * @example
 * ```ts
 * const search = SearchInput({
 *   placeholder: 'Search the docs',
 *   shortcutHint: '⌘K',
 *   onSearch: q => runQuery(q),
 *   onClear: () => showEverything(),
 * });
 * document.body.appendChild(search.el);
 * ```
 *
 * @example Inside a dialog — drop the landmark
 * ```ts
 * SearchInput({ landmark: false, autoFocus: true, onInput: setQuery });
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.search-input","name":"SearchInput","stability":"experimental","signature":"(props?: SearchInputProps) => SearchInputHandle"} */
// Props are destructured in the SIGNATURE, not in the body. The template
// binder derives a component's expected prop names by matching the first
// `({ … }` in its source (bindComponentsTags.ts), so a body-level destructure
// leaves it to match some later object literal — here, the `Input({ … })` call
// — and every real prop then reads as "unexpected" in the DEV warning.
export function SearchInput({
  value,
  placeholder = DEFAULT_PLACEHOLDER,
  label = DEFAULT_LABEL,
  showLabel = false,
  size = 'md',
  disabled = false,
  loading = false,
  debounce: waitMs = DEFAULT_DEBOUNCE_MS,
  onSearch,
  onInput,
  onSubmit,
  onClear,
  shortcutHint,
  landmark = true,
  id: externalId,
  name,
  autoFocus = false,
  class: className,
}: SearchInputProps = {}): SearchInputHandle {
  const accessibleName = label.trim() || DEFAULT_LABEL;
  const inputId = externalId ?? nextUid('ui-search-input');

  // -- Root ------------------------------------------------------------------

  const root = document.createElement(landmark ? 'form' : 'div');
  root.classList.add('ui-search-input');
  if (className) root.classList.add(...className.split(/\s+/).filter(Boolean));
  if (landmark) {
    // Explicit role: <form> is only a search landmark once it is named, and
    // role="search" is what names the *kind* of landmark for a landmark list.
    root.setAttribute('role', 'search');
    (root as HTMLFormElement).setAttribute('aria-label', accessibleName);

    if (import.meta.env?.DEV) {
      const n = (mountedLandmarkNames.get(accessibleName) ?? 0) + 1;
      mountedLandmarkNames.set(accessibleName, n);
      if (n > 1) {
        console.warn(
          `[<SearchInput>] ${n} search landmarks named "${accessibleName}" are mounted at once. ` +
            `Two landmarks of the same role must not share a name — a screen reader's landmark ` +
            `list becomes a row of identical entries (axe: landmark-unique). Give each one a ` +
            `distinct "label", or pass landmark={false} on all but the canonical one.`
        );
      }
    }
  }

  // -- Visible label (optional) ----------------------------------------------

  if (showLabel) {
    const labelEl = document.createElement('label');
    labelEl.className = 'ui-search-input-label';
    labelEl.setAttribute('for', inputId);
    labelEl.textContent = accessibleName;
    root.appendChild(labelEl);
  }

  // -- Field -----------------------------------------------------------------

  const input = Input({
    // `<Input>`'s `type` enum lists only the types it styles and validates;
    // "search" is set on the element below instead of widening that public
    // enum (and the studio's Type dropdown) for one component's benefit.
    type: 'text',
    id: inputId,
    name,
    value,
    // A reactive placeholder is NOT read here. Invoking the accessor during
    // construction is a signal read outside a reactive context, which trips the
    // DEV warning and registers no dependency anyway. bindReactive() below owns
    // it, and its effect runs eagerly, so the field still has the right
    // placeholder before paint.
    placeholder: typeof placeholder === 'function' ? undefined : placeholder,
    label: accessibleName,
    size,
    disabled,
    loading,
    clearable: true,
    onClear: () => {
      clearRequested = true;
    },
    autocomplete: 'off',
    prefix: () => {
      const span = document.createElement('span');
      span.className = 'ui-search-input-icon';
      const icon = resolveIconSvg('search');
      if (icon) span.appendChild(icon.svg);
      return { el: span, destroy: () => span.replaceChildren() };
    },
    suffix: shortcutHint
      ? () => {
          const kbd = document.createElement('kbd');
          kbd.className = 'ui-search-input-kbd';
          kbd.textContent = shortcutHint;
          // Hidden from assistive tech on the element WE own. The shortcut is
          // decorative — the accessible name already carries the field's
          // purpose — and marking our own node avoids reaching into <Input>'s
          // internal wrapper to do it.
          kbd.setAttribute('aria-hidden', 'true');
          return { el: kbd, destroy: () => {} };
        }
      : undefined,
    onInput: v => handleInput(v),
  });

  root.appendChild(input.el);

  // Selected by TAG, not by <Input>'s internal `.ui-input-field` class: this
  // root contains exactly one <input>, and class names are that component's
  // private business — a rename there should not silently break this one.
  const field = root.querySelector('input') as HTMLInputElement;
  // type="search" earns the field the right virtual keyboard (an enter key
  // labelled "search") and the correct role in the a11y tree. WebKit's own
  // cancel button that comes with it is suppressed in search-input.scss —
  // <Input> already renders a real, keyboard-reachable clear button.
  field.type = 'search';

  // <Input> takes a static placeholder, so keep an accessor one in sync here.
  const disposePlaceholder = bindReactive(
    typeof placeholder === 'function',
    () => {
      field.placeholder = readReactive(placeholder);
    }
  );

  // -- Query plumbing --------------------------------------------------------

  const debouncedSearch: Debounced<(q: string) => void> = debounce(
    (q: string) => onSearch?.(q),
    waitMs
  );

  /**
   * Set by <Input>'s `onClear` (which fires before it dispatches the synthetic
   * `input` event) and by Escape / `clear()`. Consumed by the next `input`
   * event, which is how an intentional clear is told apart from backspacing the
   * last character.
   *
   * Previously this was inferred by catching capture-phase clicks on
   * <Input>'s private `.ui-input-clear` class. That broke silently if the class
   * were renamed: the flag would simply never be set and `onClear` would stop
   * firing, indistinguishable at runtime from an ordinary edit.
   */
  let clearRequested = false;

  function handleInput(v: string): void {
    onInput?.(v);
    const wasClear = clearRequested;
    clearRequested = false;

    if (wasClear && v === '') {
      // A deliberate clear must fire ONE callback, not two. Letting the
      // debounce run as well means a consumer wiring onClear=resetToInitial()
      // and onSearch=fetch() sees the view reset, then re-queried for '' a beat
      // later — the field looks cleared while the results say "no matches".
      //
      // Only when the caller supplies onClear, though: with no onClear handler
      // the clear is just another edit, and swallowing it would leave an
      // onSearch-only consumer never told the query emptied.
      if (onClear) {
        debouncedSearch.cancel();
        onClear();
        return;
      }
    }

    debouncedSearch(v);
  }

  function emptyField(): void {
    if (field.value === '') return;
    clearRequested = true;
    field.value = '';
    field.dispatchEvent(
      new InputEvent('input', { bubbles: true, inputType: 'deleteContent' })
    );
  }

  function submit(): void {
    debouncedSearch.flush();
    onSubmit?.(field.value);
  }

  // -- Keyboard --------------------------------------------------------------

  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.key === 'Enter') {
      // Always preventDefault: the implicit form submission would reload the
      // page, and callers that want navigation do it from onSubmit.
      e.preventDefault();
      submit();
      return;
    }
    if (e.key === 'Escape' && field.value !== '') {
      // Only swallow Escape when it actually did something. On an empty field
      // it must keep travelling so an enclosing dialog can close.
      e.preventDefault();
      e.stopPropagation();
      emptyField();
    }
  };
  field.addEventListener('keydown', onKeyDown);

  const onFormSubmit = (e: Event): void => {
    e.preventDefault();
    submit();
  };
  if (landmark) root.addEventListener('submit', onFormSubmit);

  // -- Autofocus -------------------------------------------------------------

  let destroyed = false;
  if (autoFocus) {
    queueMicrotask(() => {
      if (!destroyed) field.focus();
    });
  }

  // -- Handle ----------------------------------------------------------------

  return {
    el: root,
    focus: () => field.focus(),
    clear: () => emptyField(),
    query: () => field.value,
    destroy: () => {
      if (destroyed) return;
      destroyed = true;
      debouncedSearch.cancel();
      if (landmark && import.meta.env?.DEV) {
        const n = (mountedLandmarkNames.get(accessibleName) ?? 1) - 1;
        if (n > 0) mountedLandmarkNames.set(accessibleName, n);
        else mountedLandmarkNames.delete(accessibleName);
      }
      disposePlaceholder();
      field.removeEventListener('keydown', onKeyDown);
      if (landmark) root.removeEventListener('submit', onFormSubmit);
      input.destroy();
      root.replaceChildren();
    },
  };
}
