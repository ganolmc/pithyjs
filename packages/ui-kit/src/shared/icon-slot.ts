/** @codex
{
  "id": "pithy.ui-kit.icon-slot",
  "title": "Section Row Icon Slot",
  "category": "runtime"
}
*/

import { Icon } from '../atoms/content/icon/Icon';
import type { IconSizeLevel } from '@pithyjs/design-system/iconography';

/** @codexApi {"parent":"pithy.ui-kit.icon-slot","name":"IconSlot","stability":"stable","signature":"interface IconSlot"} */
export interface IconSlot {
  /** Mount, swap, or remove the decorative icon for `name`; no-op when unchanged. */
  set: (name: string | undefined) => void;
  destroy: () => void;
}

/**
 * A single decorative icon position inside an imperatively-built row.
 * Shared by section renderRows so add/swap/remove lives in one place.
 * `before` is read on each mount so it tracks the row's current first child.
 */
/** @codexApi {"parent":"pithy.ui-kit.icon-slot","name":"createIconSlot","stability":"stable","signature":"(parent: HTMLElement, size: IconSizeLevel, before: () => Node | null) => IconSlot"} */
export function createIconSlot(
  parent: HTMLElement,
  size: IconSizeLevel,
  before: () => Node | null
): IconSlot {
  let comp:
    | { el: HTMLElement | DocumentFragment; destroy: () => void }
    | undefined;
  let current: string | undefined;
  return {
    set(name) {
      if (name === current) return;
      current = name;
      if (comp) {
        comp.destroy();
        (comp.el as HTMLElement).remove();
        comp = undefined;
      }
      if (name) {
        comp = Icon({ name, decorative: true, size });
        parent.insertBefore(comp.el, before());
      }
    },
    destroy() {
      comp?.destroy();
    },
  };
}
