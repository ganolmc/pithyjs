/** @codex
{
  "id": "pithy.ui-kit.segmented",
  "title": "Segmented Keyboard Helpers",
  "category": "types"
}
*/

/**
 * Shared keyboard plumbing for single-select segmented controls
 * (SegmentedControl, IconGroup). Implements WAI-ARIA radiogroup
 * navigation: focus moves activate, arrow keys wrap, Home/End jump.
 */

/** @codexApi {"parent":"pithy.ui-kit.segmented","name":"bindSegmentedKeyboard","stability":"stable","signature":"(buttons: HTMLButtonElement[], onActivate: (index: number) => void) => () => void"} */
export function bindSegmentedKeyboard(
  buttons: HTMLButtonElement[],
  onActivate: (index: number) => void
): () => void {
  const handlers: Array<(e: KeyboardEvent) => void> = [];

  buttons.forEach((btn, i) => {
    const handler = (e: KeyboardEvent) => {
      let next: number | undefined;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        next = (i - 1 + buttons.length) % buttons.length;
      } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
        next = (i + 1) % buttons.length;
      } else if (e.key === 'Home') {
        next = 0;
      } else if (e.key === 'End') {
        next = buttons.length - 1;
      }
      if (next != null) {
        e.preventDefault();
        onActivate(next);
        buttons[next].focus();
      }
    };
    btn.addEventListener('keydown', handler);
    handlers.push(handler);
  });

  return () => {
    buttons.forEach((btn, i) => {
      btn.removeEventListener('keydown', handlers[i]);
    });
  };
}

/** @codexApi {"parent":"pithy.ui-kit.segmented","name":"applyRovingTabindex","stability":"stable","signature":"(buttons: HTMLButtonElement[], activeIndex: number) => void"} */
export function applyRovingTabindex(
  buttons: HTMLButtonElement[],
  activeIndex: number
): void {
  const safeIndex =
    activeIndex >= 0 && activeIndex < buttons.length ? activeIndex : 0;
  buttons.forEach((btn, i) => {
    btn.tabIndex = i === safeIndex ? 0 : -1;
  });
}
