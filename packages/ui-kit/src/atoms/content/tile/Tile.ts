/** @codex
{
  "id": "pithy.ui-kit.tile",
  "title": "<Tile> Content Component",
  "category": "feature",
  "risk": "medium"
}
*/

import { captureChildren } from '@pithyjs/core';
import {
  bindReactive,
  guardClick,
  hasReactive,
  readReactive,
  type Reactive,
} from '../../../shared/clickable';

// -- Props --------------------------------------------------------------------

/** @codexApi {"parent":"pithy.ui-kit.tile","name":"TileProps","stability":"stable","signature":"interface TileProps"} */
export interface TileProps {
  /** Visible label rendered below the media slot. Required. */
  label: string;
  /**
   * Selected state. Adds `aria-pressed` + primary-tinted chrome.
   * Static boolean or `() => boolean` accessor.
   */
  selected?: Reactive<boolean>;
  /**
   * Disabled state. Sets `disabled` and the design-system disabled appearance.
   * Static boolean or `() => boolean` accessor.
   */
  disabled?: Reactive<boolean>;
  /** Click handler. Guarded against `disabled`. */
  onClick?: (e: MouseEvent) => void;
  /** Accessible label override — defaults to `label`. */
  ariaLabel?: string;

  // -- HTML element passthroughs ---------------------------------------------
  /** Marks the root button as a drag source via the native `draggable` attribute. */
  draggable?: boolean;
  /**
   * Map of `data-*` attributes to set on the root button. Keys use camelCase
   * (the `dataset` convention) and emit kebab-case attrs:
   * `{ componentId: "card" }` → `data-component-id="card"`.
   */
  data?: Record<string, string>;
  /** Native `dragstart` listener — forwarded as-is. */
  onDragStart?: (e: DragEvent) => void;
  /** Native `dragend` listener — forwarded as-is. */
  onDragEnd?: (e: DragEvent) => void;
  /** Native `animationend` listener — useful for one-shot CSS flash effects. */
  onAnimationEnd?: (e: AnimationEvent) => void;
  /**
   * Callback invoked once with the rendered label `<span>`. Use it to wire
   * effects against the label DOM (search-match highlighting, animated counts)
   * without querying Tile internals.
   */
  labelRef?: (el: HTMLSpanElement) => void;
  /**
   * Callback invoked with the rendered media `<span>`, the sibling of
   * `labelRef`. Use it when the media varies per instance — a `[prop]` on a
   * projected component tag sets an attribute on the rendered root instead of
   * the prop (BUG-085), so the glyph has to be mounted here.
   *
   * Supplying it also creates the media span when the tile has no children,
   * so a caller mounting its own media passes none — `Icon` calls
   * `renderChildren()` and children win over `name`, so a glyph left in the
   * slot is adopted rather than replaced.
   */
  mediaRef?: (el: HTMLSpanElement) => void;
}

/**
 * Compact clickable tile with an icon/glyph slot above a visible label.
 * Used for launchers, recents rails, template pickers — any small surface
 * that reads as "pick this".
 *
 * @example
 * ```html
 * <Tile label="'Card'" selected="isSelected" @click="handleSelect">
 *   <Icon name="'card'" decorative="true" size="'sm'" />
 * </Tile>
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.tile","name":"Tile","stability":"stable","signature":"(props: TileProps) => { el: HTMLButtonElement; destroy: () => void }"} */
export function Tile(props: TileProps): {
  el: HTMLButtonElement;
  destroy: () => void;
} {
  const {
    label: rawLabel,
    selected,
    disabled = false,
    onClick,
    ariaLabel: rawAriaLabel,
    draggable = false,
    data,
    onDragStart,
    onDragEnd,
    onAnimationEnd,
    labelRef,
    mediaRef,
  } = props;
  const isToggle = selected !== undefined;

  const label = rawLabel?.trim() ?? '';
  const ariaLabel = rawAriaLabel?.trim() || label || undefined;

  if (import.meta.env?.DEV && !label) {
    console.warn(
      '[<Tile>] `label` is required and must be a non-empty string.'
    );
  }

  const disposers: Array<() => void> = [];

  const button = document.createElement('button');
  button.type = 'button';
  button.classList.add('ui-tile');
  if (ariaLabel) button.setAttribute('aria-label', ariaLabel);
  if (draggable) button.setAttribute('draggable', 'true');
  if (data) {
    const RESERVED = ['selected', 'disabled'];
    for (const [key, value] of Object.entries(data)) {
      if (RESERVED.includes(key)) {
        if (import.meta.env?.DEV) {
          console.warn(
            `[<Tile>] data key "${key}" is reserved — use the \`${key}\` prop instead.`
          );
        }
        continue;
      }
      button.dataset[key] = value;
    }
  }

  // -- Media slot ------------------------------------------------------------
  // `captureChildren`, not `renderChildren`: it clears the component context,
  // so a component the caller creates inside `mediaRef` does not re-read
  // Tile's own projected children. Card, Callout and Prose do the same.
  const { el: childFragment, destroy: destroyChildren } = captureChildren();
  disposers.push(destroyChildren);

  const hasContent = Array.from(childFragment.childNodes).some(
    n =>
      n.nodeType === Node.ELEMENT_NODE ||
      (n.nodeType === Node.TEXT_NODE && n.textContent?.trim() !== '')
  );
  if (hasContent || mediaRef) {
    const media = document.createElement('span');
    media.classList.add('ui-tile-media');
    media.setAttribute('aria-hidden', 'true');
    media.appendChild(childFragment);
    button.appendChild(media);
    mediaRef?.(media);
  }

  // -- Label -----------------------------------------------------------------
  const labelEl = document.createElement('span');
  labelEl.classList.add('ui-tile-label');
  labelEl.textContent = label;
  button.appendChild(labelEl);
  labelRef?.(labelEl);

  // -- Reactive state --------------------------------------------------------
  const readSelected = () =>
    isToggle && selected !== undefined ? readReactive(selected) : false;
  const readDisabled = () => readReactive(disabled);

  disposers.push(
    bindReactive(hasReactive(selected, disabled), () => {
      const isDisabled = readDisabled();

      if (isToggle) {
        const isSelected = readSelected();
        if (isSelected) {
          button.dataset.selected = 'true';
          button.setAttribute('aria-pressed', 'true');
        } else {
          delete button.dataset.selected;
          button.setAttribute('aria-pressed', 'false');
        }
      }

      button.disabled = isDisabled;
      if (isDisabled) {
        button.dataset.disabled = 'true';
      } else {
        delete button.dataset.disabled;
      }
    })
  );

  // -- Listeners -------------------------------------------------------------
  const addListener = <K extends keyof HTMLElementEventMap>(
    type: K,
    handler: (e: HTMLElementEventMap[K]) => void
  ) => {
    button.addEventListener(type, handler as EventListener);
    disposers.push(() =>
      button.removeEventListener(type, handler as EventListener)
    );
  };

  if (onClick) addListener('click', guardClick(onClick, readDisabled));
  if (onDragStart) addListener('dragstart', onDragStart);
  if (onDragEnd) addListener('dragend', onDragEnd);
  if (onAnimationEnd) addListener('animationend', onAnimationEnd);

  return {
    el: button,
    destroy: () => {
      for (const dispose of disposers) {
        try {
          dispose();
        } catch (err) {
          if (import.meta.env?.DEV) {
            console.error('[<Tile>] disposer threw:', err);
          }
        }
      }
      disposers.length = 0;
      button.replaceChildren();
    },
  };
}
