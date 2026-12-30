/** @codex
{
  "id": "pithy.ui-kit.modal",
  "title": "<Modal> Dialog Component",
  "category": "feature",
  "risk": "high"
}
*/

import { renderChildren, FocusTrap } from '@pithyjs/core';
import { createRoot, effect } from '@pithyjs/signals';
import { readReactive, type Reactive } from '../../shared/clickable';

/** @codexApi {"parent":"pithy.ui-kit.modal","name":"ModalProps","stability":"stable","signature":"interface ModalProps"} */
export interface ModalProps {
  open: Reactive<boolean>;
  onClose: () => void;
  /** Dialog semantics. `alertdialog` is required for destructive confirms (SRs announce it immediately); ARIA defines only these two dialog roles. */
  role?: 'dialog' | 'alertdialog';
  /** Accessible name. Used as `aria-label` unless `titleId` is provided. Required. */
  title: string;
  /** Id of a visible title inside the content — wired as `aria-labelledby`. */
  titleId?: string;
  /** Sets `id` on the dialog element — enables `aria-controls` on the trigger. */
  dialogId?: string;
  /** Pick the element that receives initial focus. Defaults to the first focusable. */
  initialFocus?: (dialogEl: HTMLElement) => HTMLElement | null;
  closeOnBackdrop?: boolean;
  closeOnEscape?: boolean;
  backdropClass?: string;
  /** `center` (default) floats the dialog; `end` docks it to the inline-end edge as a full-height drawer. */
  placement?: 'center' | 'end';
  /**
   * Content factory, re-invoked on every open so the dialog reflects fresh
   * state. When omitted, the template slot (`renderChildren`) is used once.
   */
  content?: () => { el: Node; destroy: () => void };
}

/** Open dialogs, the top one last. Only that one answers Escape. */
const openTraps: FocusTrap[] = [];

/** @codexApi {"parent":"pithy.ui-kit.modal","name":"Modal","stability":"stable","signature":"(props: ModalProps) => { el: HTMLElement; destroy: () => void }"} */
export function Modal(props: ModalProps): {
  el: HTMLElement;
  destroy: () => void;
} {
  const {
    open,
    onClose,
    role = 'dialog',
    title,
    titleId,
    dialogId,
    initialFocus,
    closeOnBackdrop = true,
    closeOnEscape = true,
    backdropClass,
    placement = 'center',
    content,
  } = props;

  const name = title?.trim() ?? '';
  if (import.meta.env?.DEV && !name && !titleId) {
    console.warn('[<Modal>] `title` is required for an accessible name.');
  }

  const backdrop = document.createElement('div');
  backdrop.className = 'ui-modal-backdrop';
  if (backdropClass) backdrop.classList.add(backdropClass);
  if (placement === 'end') backdrop.dataset.placement = 'end';
  backdrop.hidden = true;

  const dialog = document.createElement('div');
  dialog.className = 'ui-modal';
  dialog.setAttribute('role', role);
  dialog.setAttribute('aria-modal', 'true');
  if (titleId) dialog.setAttribute('aria-labelledby', titleId);
  else if (name) dialog.setAttribute('aria-label', name);
  if (dialogId) dialog.id = dialogId;
  backdrop.appendChild(dialog);

  const staticContent = content ? null : renderChildren();
  if (staticContent) dialog.appendChild(staticContent.el);

  let activeContent: { el: Node; destroy: () => void } | null = null;
  let disposeContentSetup: (() => void) | null = null;
  let trap: FocusTrap | null = null;
  let onKey: ((e: KeyboardEvent) => void) | null = null;
  let onBackdrop: ((e: PointerEvent) => void) | null = null;
  let mounted = false;
  let exiting = 0;

  const mount = () => {
    // Reopened mid-exit: drop the leaving copy before building a fresh one.
    if (backdrop.isConnected) finishExit();
    try {
      installMount();
    } catch (err) {
      unmount();
      throw err;
    }
  };

  const installMount = () => {
    if (content) {
      activeContent = createRoot(disposeRoot => {
        disposeContentSetup = disposeRoot;
        return content();
      });
      dialog.appendChild(activeContent.el);
    }

    onBackdrop = (e: PointerEvent) => {
      if (closeOnBackdrop && e.target === backdrop) onClose?.();
    };
    backdrop.addEventListener('pointerdown', onBackdrop);

    // Listen on window in capture with stopImmediatePropagation so the modal
    // wins Escape over other document-capture handlers (e.g. the Doctor
    // panel) — stopPropagation alone wouldn't stop same-target listeners.
    onKey = (e: KeyboardEvent) => {
      if (openTraps.at(-1) !== trap) return;
      // An open popup inside the dialog (a Select's listbox) closes first,
      // as does one opened by the pointer while focus sits elsewhere.
      const from = e.target instanceof Element ? e.target : null;
      if (
        from?.closest(
          '[aria-haspopup][aria-expanded="true"], [data-in-modal]'
        ) ||
        dialog.querySelector('[data-in-modal]')
      )
        return;
      if (closeOnEscape && e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        onClose?.();
      }
    };
    window.addEventListener('keydown', onKey, true);

    backdrop.hidden = false;
    document.body.appendChild(backdrop);

    trap = new FocusTrap(dialog, {
      initialFocus: initialFocus?.(dialog) ?? undefined,
      escapeDeactivates: false,
      clickOutsideDeactivates: false,
    });
    trap.activate();
    openTraps.push(trap);
    mounted = true;
  };

  // Keys, the backdrop and the content (inert) stop at once, and focus goes
  // back now, so a dialog opened in its place keeps it. The scroll lock holds
  // until the exit ends: releasing it early brings the scrollbar back and
  // shifts a docked drawer mid-animation.
  const unmount = (animate = false) => {
    const wasMounted = mounted;
    if (onKey) {
      window.removeEventListener('keydown', onKey, true);
      onKey = null;
    }
    if (onBackdrop) {
      backdrop.removeEventListener('pointerdown', onBackdrop);
      onBackdrop = null;
    }
    const at = trap ? openTraps.indexOf(trap) : -1;
    if (at >= 0) {
      const above = openTraps[at + 1];
      openTraps.splice(at, 1);
      if (above) trap?.deactivate({ holdScrollLock: true, passFocusTo: above });
    }
    mounted = false;
    const token = ++exiting;
    if (animate && wasMounted) {
      trap?.deactivate({ holdScrollLock: true });
      backdrop.dataset.state = 'closing';
      backdrop.setAttribute('inert', '');
      // Only the two exit animations: content may hold an endless spinner.
      const running = [backdrop, dialog].flatMap(
        el => el.getAnimations?.() ?? []
      );
      if (running.length > 0) {
        void Promise.all(running.map(a => a.finished))
          .catch(() => {})
          .then(() => {
            if (token === exiting) finishExit();
          });
        return;
      }
    }
    finishExit();
  };

  const finishExit = () => {
    exiting++;
    trap?.deactivate();
    trap?.releaseScrollLock();
    trap = null;
    delete backdrop.dataset.state;
    backdrop.removeAttribute('inert');
    backdrop.hidden = true;
    backdrop.remove();
    const closing = activeContent;
    const disposeSetup = disposeContentSetup;
    activeContent = null;
    disposeContentSetup = null;
    try {
      if (closing) {
        try {
          closing.destroy();
        } finally {
          dialog.replaceChildren();
        }
      }
    } finally {
      disposeSetup?.();
    }
  };

  let disposed = false;

  // Defer mount/unmount to a microtask so the content factory's signal reads
  // (e.g. the publish gate) run outside this effect's tracking scope —
  // otherwise the effect would subscribe to them and re-run on unrelated
  // edits. Only open() is tracked here.
  const disposeEffect = effect(() => {
    const isOpen = readReactive(open);
    queueMicrotask(() => {
      if (disposed) return;
      if (isOpen && !mounted) mount();
      else if (!isOpen && mounted) unmount(true);
    });
  });

  return {
    el: backdrop,
    destroy: () => {
      disposed = true;
      disposeEffect();
      unmount();
      staticContent?.destroy();
    },
  };
}
