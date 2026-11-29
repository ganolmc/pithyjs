/** Shared test helpers for applyBindings test suites. */

export function frag(...children: Node[]): DocumentFragment {
  const f = document.createDocumentFragment();
  for (const child of children) f.appendChild(child);
  return f;
}

export function el(
  tag: string,
  pid?: string,
  attrs?: Record<string, string>
): HTMLElement {
  const e = document.createElement(tag);
  if (pid) e.setAttribute('data-pid', pid);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  }
  return e;
}

export function text(content: string): Text {
  return document.createTextNode(content);
}

export function comment(content: string): Comment {
  return document.createComment(content);
}

/** Helper: wrap anchor in a parent so it has parentNode for structural directives. */
export function wrapInParent(anchor: Node): {
  wrapper: HTMLElement;
  fragment: DocumentFragment;
} {
  const wrapper = document.createElement('div');
  wrapper.appendChild(anchor);
  const fragment = frag(wrapper);
  return { wrapper, fragment };
}

/** Helper: simple sub-factory that creates a span with text. */
export function textFactory(content: string, destroyFn?: () => void) {
  return (_ctx: any) => {
    const f = document.createDocumentFragment();
    const span = document.createElement('span');
    span.textContent = content;
    f.appendChild(span);
    return { el: f, destroy: destroyFn ?? (() => {}) };
  };
}
