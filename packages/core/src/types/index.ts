/**
 * What a component returns.
 *
 * `el` is any DOM `Node`, not only an element or fragment. It was declared as
 * `HTMLElement | DocumentFragment` while the runtime happily inserted anything
 * `replaceWith` accepts — a component returning `document.createTextNode('hi')`
 * rendered correctly and always had. Narrowing the runtime to match the old
 * declaration would have silently dropped those subtrees, so the declaration is
 * widened to match the behaviour instead.
 *
 * Anything that is a real node but cannot be inserted at a given position — a
 * `Document`, say — still fails at insertion and is reported, rather than being
 * excluded by type.
 */
export type Component = () => {
  el: Node;
  destroy?: () => void;
};

declare global {
  interface Window {
    __pithyCapture?: Record<string, unknown>;
  }
}

export {};
