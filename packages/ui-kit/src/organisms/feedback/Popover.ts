/** @codex
{
  "id": "pithy.ui-kit.popover",
  "title": "<Popover> Anchored Overlay Component",
  "category": "feature",
  "risk": "high"
}
*/

import { createRoot, effect } from '@pithyjs/signals';
import { FocusTrap } from '@pithyjs/core';
import { readReactive, type Reactive } from '../../shared/clickable';

const VIEWPORT_GUTTER = 8;

/** @codexApi {"parent":"pithy.ui-kit.popover","name":"PopoverProps","stability":"stable","signature":"interface PopoverProps"} */
export interface PopoverProps {
  open: Reactive<boolean>;
  anchorRef: () => HTMLElement | null | undefined;
  onClose: () => void;
  content: () => { el: HTMLElement; destroy: () => void };
  align?: 'right' | 'center' | 'start';
  gap?: number;
  menuId?: string;
  zIndex?: string;
  backdropClass?: string;
  initialFocus?: (menuEl: HTMLElement) => HTMLElement | null;
}

/** @codexApi {"parent":"pithy.ui-kit.popover","name":"Popover","stability":"stable","signature":"(props: PopoverProps) => { destroy: () => void }"} */
export function Popover(props: PopoverProps): {
  destroy: () => void;
} {
  const {
    open,
    anchorRef,
    onClose,
    content,
    align = 'right',
    gap = 8,
    menuId,
    zIndex = 'var(--z-popover)',
    backdropClass,
    initialFocus,
  } = props;

  const backdrop = document.createElement('div');
  backdrop.className = 'ui-popover-backdrop';
  backdrop.style.zIndex = zIndex;
  backdrop.setAttribute('aria-hidden', 'true');
  if (backdropClass) backdrop.classList.add(backdropClass);
  backdrop.hidden = true;

  let activeContent: { el: HTMLElement; destroy: () => void } | null = null;
  let disposeContentSetup: (() => void) | null = null;
  let activeAnchor: HTMLElement | null = null;
  let trap: FocusTrap | null = null;
  let cachedMenuWidth = 0;
  let onKey: ((e: KeyboardEvent) => void) | null = null;
  let onBackdrop: ((e: PointerEvent) => void) | null = null;
  let mounted = false;

  const measureMenu = () => {
    if (mounted && activeContent)
      cachedMenuWidth = activeContent.el.offsetWidth;
  };

  const position = () => {
    if (!mounted || !activeContent || !activeAnchor) return;
    const menuEl = activeContent.el;
    const rect = activeAnchor.getBoundingClientRect();
    menuEl.style.top = `${rect.bottom + gap}px`;
    if (align === 'center' || align === 'start') {
      const desiredLeft =
        align === 'center'
          ? rect.left + rect.width / 2 - cachedMenuWidth / 2
          : rect.left;
      const maxLeft = window.innerWidth - cachedMenuWidth - VIEWPORT_GUTTER;
      const left = Math.max(VIEWPORT_GUTTER, Math.min(maxLeft, desiredLeft));
      menuEl.style.left = `${left}px`;
      menuEl.style.right = 'auto';
    } else {
      const maxRight = window.innerWidth - cachedMenuWidth - VIEWPORT_GUTTER;
      const right = Math.max(
        VIEWPORT_GUTTER,
        Math.min(maxRight, window.innerWidth - rect.right)
      );
      menuEl.style.right = `${right}px`;
      menuEl.style.left = 'auto';
    }
  };

  const onResize = () => {
    measureMenu();
    position();
  };

  const mount = (anchor: HTMLElement) => {
    try {
      installMount(anchor);
    } catch (err) {
      unmount();
      throw err;
    }
  };

  const installMount = (anchor: HTMLElement) => {
    onBackdrop = () => onClose();
    backdrop.addEventListener('pointerdown', onBackdrop);

    onKey = (e: KeyboardEvent) => {
      // An open chart readout inside closes first, as in Modal.
      if (activeContent?.el.querySelector('[data-in-modal]')) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);

    activeContent = createRoot(disposeRoot => {
      disposeContentSetup = disposeRoot;
      return content();
    });
    const menuEl = activeContent.el;
    menuEl.classList.add('ui-popover');
    menuEl.style.position = 'fixed';
    menuEl.style.zIndex = zIndex;
    if (menuId) menuEl.id = menuId;

    backdrop.hidden = false;
    document.body.appendChild(backdrop);
    document.body.appendChild(menuEl);

    activeAnchor = anchor;
    mounted = true;
    measureMenu();
    position();

    window.addEventListener('scroll', position, true);
    window.addEventListener('resize', onResize);

    trap = new FocusTrap(menuEl, {
      initialFocus: initialFocus?.(menuEl) ?? undefined,
      escapeDeactivates: false,
      clickOutsideDeactivates: false,
      preventScroll: false,
    });
    trap.activate();
  };

  const unmount = () => {
    window.removeEventListener('scroll', position, true);
    window.removeEventListener('resize', onResize);
    if (onKey) {
      window.removeEventListener('keydown', onKey, true);
      onKey = null;
    }
    if (onBackdrop) {
      backdrop.removeEventListener('pointerdown', onBackdrop);
      onBackdrop = null;
    }
    trap?.deactivate();
    trap = null;
    backdrop.hidden = true;
    backdrop.remove();
    const closing = activeContent;
    const disposeSetup = disposeContentSetup;
    activeContent = null;
    disposeContentSetup = null;
    activeAnchor = null;
    mounted = false;
    try {
      if (closing) {
        try {
          closing.destroy();
        } finally {
          closing.el.remove();
        }
      }
    } finally {
      disposeSetup?.();
    }
  };

  let disposed = false;

  const disposeEffect = effect(() => {
    const isOpen = readReactive(open);
    const anchor = anchorRef();
    queueMicrotask(() => {
      if (disposed) return;
      if (isOpen && anchor && !mounted) mount(anchor);
      else if (isOpen && !anchor && !mounted) onClose();
      else if (isOpen && !anchor && mounted) {
        unmount();
        onClose();
      } else if (isOpen && anchor && mounted && anchor !== activeAnchor) {
        activeAnchor = anchor;
        measureMenu();
        position();
      } else if (!isOpen && mounted) unmount();
    });
  });

  return {
    destroy: () => {
      disposed = true;
      disposeEffect();
      if (mounted) unmount();
    },
  };
}
