/** @codex
{
  "id": "pithy.ui-kit.action-tile",
  "title": "<ActionTile> Content Component",
  "category": "feature",
  "risk": "medium"
}
*/

import { renderChildren } from '@pithyjs/core';
import {
  bindReactive,
  guardClick,
  hasReactive,
  readReactive,
  type Reactive,
} from '../../../shared/clickable';

/** @codexApi {"parent":"pithy.ui-kit.action-tile","name":"ActionTileProps","stability":"stable","signature":"interface ActionTileProps"} */
export interface ActionTileProps {
  title: string;
  description?: string;
  /** Sets `aria-busy`, shows the media spinner, and blocks clicks. */
  loading?: Reactive<boolean>;
  disabled?: Reactive<boolean>;
  /** Guarded against `disabled` and `loading`. */
  onClick?: (e: MouseEvent) => void;
  /** Defaults to the title + description text. */
  ariaLabel?: string;
}

/** @codexApi {"parent":"pithy.ui-kit.action-tile","name":"ActionTile","stability":"stable","signature":"(props: ActionTileProps) => { el: HTMLButtonElement; destroy: () => void }"} */
export function ActionTile(props: ActionTileProps): {
  el: HTMLButtonElement;
  destroy: () => void;
} {
  const {
    title: rawTitle,
    description: rawDescription,
    loading = false,
    disabled = false,
    onClick,
    ariaLabel: rawAriaLabel,
  } = props;

  const title = rawTitle?.trim() ?? '';
  const description = rawDescription?.trim() ?? '';
  const ariaLabel =
    rawAriaLabel?.trim() ||
    [title, description].filter(Boolean).join('. ') ||
    undefined;

  if (import.meta.env?.DEV && !title) {
    console.warn(
      '[<ActionTile>] `title` is required and must be a non-empty string.'
    );
  }

  const disposers: Array<() => void> = [];

  const button = document.createElement('button');
  button.type = 'button';
  button.classList.add('ui-action-tile');
  if (ariaLabel) button.setAttribute('aria-label', ariaLabel);

  const { el: childFragment, destroy: destroyChildren } = renderChildren();
  disposers.push(destroyChildren);

  const hasContent = Array.from(childFragment.childNodes).some(
    n =>
      n.nodeType === Node.ELEMENT_NODE ||
      (n.nodeType === Node.TEXT_NODE && n.textContent?.trim() !== '')
  );
  if (hasContent) {
    const media = document.createElement('span');
    media.classList.add('ui-action-tile-media');
    media.setAttribute('aria-hidden', 'true');
    media.appendChild(childFragment);
    button.appendChild(media);
  }

  const body = document.createElement('span');
  body.classList.add('ui-action-tile-body');

  const titleEl = document.createElement('span');
  titleEl.classList.add('ui-action-tile-title');
  titleEl.textContent = title;
  body.appendChild(titleEl);

  if (description) {
    const descEl = document.createElement('span');
    descEl.classList.add('ui-action-tile-desc');
    descEl.textContent = description;
    body.appendChild(descEl);
  }
  button.appendChild(body);

  const readLoading = () => readReactive(loading);
  const readDisabled = () => readReactive(disabled);
  const isBlocked = () => readLoading() || readDisabled();

  disposers.push(
    bindReactive(hasReactive(loading, disabled), () => {
      const isLoading = readLoading();
      const isDisabled = readDisabled();

      if (isLoading) {
        button.dataset.loading = 'true';
        button.setAttribute('aria-busy', 'true');
      } else {
        delete button.dataset.loading;
        button.removeAttribute('aria-busy');
      }

      if (isDisabled) {
        button.dataset.disabled = 'true';
        button.setAttribute('aria-disabled', 'true');
      } else {
        delete button.dataset.disabled;
        button.removeAttribute('aria-disabled');
      }
    })
  );

  if (onClick) {
    const handler = guardClick(onClick, isBlocked);
    button.addEventListener('click', handler);
    disposers.push(() => button.removeEventListener('click', handler));
  }

  return {
    el: button,
    destroy: () => {
      for (const dispose of disposers) {
        try {
          dispose();
        } catch (err) {
          if (import.meta.env?.DEV) {
            console.error('[<ActionTile>] disposer threw:', err);
          }
        }
      }
      disposers.length = 0;
      button.replaceChildren();
    },
  };
}
