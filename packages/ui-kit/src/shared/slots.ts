/** @codex { "id": "pithy.ui-kit.shared-slots", "title": "Named-Slot Utilities", "category": "runtime" } */

/**
 * Extracts nodes flagged with `data-slot="<name>"` out of the projected
 * children fragment, returning them as a single fragment (or null when no
 * matching nodes exist). Matching nodes are moved, not cloned.
 */
/** @codexApi {"parent":"pithy.ui-kit.shared-slots","name":"extractSlot","stability":"internal","signature":"(source: DocumentFragment, name: string) => DocumentFragment | null"} */
export function extractSlot(
  source: DocumentFragment,
  name: string
): DocumentFragment | null {
  const out = document.createDocumentFragment();
  let found = false;
  for (const node of Array.from(source.childNodes)) {
    if (node.nodeType !== Node.ELEMENT_NODE) continue;
    const el = node as HTMLElement;
    if (el.tagName === 'TEMPLATE' && el.dataset.slot === name) {
      out.appendChild((el as HTMLTemplateElement).content);
      el.remove();
      found = true;
      continue;
    }
    if (el.dataset.slot === name) {
      out.appendChild(el);
      found = true;
    }
  }
  return found ? out : null;
}

/**
 * Unwraps the registry's `<template data-slot="<name>">` wrappers in place, so a
 * component that appends its whole projected fragment into one named slot
 * renders those children live instead of as inert template content.
 */
/** @codexApi {"parent":"pithy.ui-kit.shared-slots","name":"unwrapSlot","stability":"internal","signature":"(source: DocumentFragment, name: string) => DocumentFragment"} */
export function unwrapSlot(
  source: DocumentFragment,
  name: string
): DocumentFragment {
  for (const node of Array.from(source.childNodes)) {
    if (node.nodeType !== Node.ELEMENT_NODE) continue;
    const el = node as HTMLElement;
    if (el.tagName === 'TEMPLATE' && el.dataset.slot === name) {
      el.replaceWith((el as HTMLTemplateElement).content);
    }
  }
  return source;
}

/** @codexApi {"parent":"pithy.ui-kit.shared-slots","name":"captureSlot","stability":"internal","signature":"<T extends HTMLElement>(el: T, name: string) => T"} */
export function captureSlot<T extends HTMLElement>(el: T, name: string): T {
  el.setAttribute('data-slot', name);
  return el;
}
