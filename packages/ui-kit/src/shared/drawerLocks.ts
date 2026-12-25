/** @codex { "id": "pithy.ui-kit.shared-drawer-locks", "title": "Drawer Scroll Lock and Inert Background", "category": "runtime", "risk": "medium" } */

/**
 * Page-wide locks a drawer holds while it is open: the body stops scrolling
 * and everything outside the drawer is `inert`.
 *
 * Both are ref-counted, because two drawers can be open or closing at once and
 * neither may undo the other's lock. The scroll lock is core's, which dialogs
 * hold too, so a dialog opened from a drawer can outlive it. An element loses
 * `inert` only when every drawer that asked for it has let go.
 *
 * @group shared
 */

import { lockScroll, unlockScroll } from '@pithyjs/core';

let scrollLockRefs = 0;
const inertRefs = new WeakMap<Element, number>();

/** Stop the page behind a drawer from scrolling. Pair with {@link releaseScrollLock}. */
/** @codexApi {"parent":"pithy.ui-kit.shared-drawer-locks","name":"acquireScrollLock","stability":"internal","signature":"() => void"} */
export function acquireScrollLock(): void {
  lockScroll();
  scrollLockRefs += 1;
}

/** Release one lock taken by {@link acquireScrollLock}. */
/** @codexApi {"parent":"pithy.ui-kit.shared-drawer-locks","name":"releaseScrollLock","stability":"internal","signature":"() => void"} */
export function releaseScrollLock(): void {
  if (scrollLockRefs === 0) return;
  scrollLockRefs -= 1;
  unlockScroll();
}

/** Whether any drawer on the page holds the scroll lock. */
/** @codexApi {"parent":"pithy.ui-kit.shared-drawer-locks","name":"isScrollLocked","stability":"internal","signature":"() => boolean"} */
export function isScrollLocked(): boolean {
  return scrollLockRefs > 0;
}

function acquireInert(el: Element): void {
  const count = inertRefs.get(el) ?? 0;
  if (count === 0) el.setAttribute('inert', '');
  inertRefs.set(el, count + 1);
}

function releaseInert(el: Element): void {
  const count = inertRefs.get(el) ?? 0;
  if (count <= 1) {
    inertRefs.delete(el);
    el.removeAttribute('inert');
  } else {
    inertRefs.set(el, count - 1);
  }
}

/**
 * Make everything outside `el` inert: its siblings, and its ancestors'
 * siblings, up to `<body>`. Walking every level is what reaches a `<main>`
 * inside a wrapper such as `<div id="app">`.
 *
 * Elements that were inert before any drawer touched them are left alone; they
 * belong to someone else (a modal, a permanently disabled panel).
 *
 * @returns A release function. Calling it again does nothing.
 */
/** @codexApi {"parent":"pithy.ui-kit.shared-drawer-locks","name":"inertOutside","stability":"internal","signature":"(el: HTMLElement) => () => void"} */
export function inertOutside(el: HTMLElement): () => void {
  let held: HTMLElement[] = [];
  let cur: HTMLElement | null = el;
  while (cur && cur !== document.body) {
    const parent: HTMLElement | null = cur.parentElement;
    if (!parent) break;
    for (const child of Array.from(parent.children)) {
      if (!(child instanceof HTMLElement) || child === cur) continue;
      if (child.hasAttribute('inert') && !inertRefs.has(child)) continue;
      acquireInert(child);
      held.push(child);
    }
    cur = parent;
  }
  return () => {
    for (const child of held) releaseInert(child);
    held = [];
  };
}

/** Test-only: forget a scroll lock leaked by an earlier test. */
export function __resetDrawerLocksForTest(): void {
  while (scrollLockRefs > 0) releaseScrollLock();
}
