/** @codex
{
  "id": "pithy.runtime.dispose-order",
  "title": "Teardown Order",
  "category": "runtime"
}
*/

const anchors = new WeakMap<() => void, Node>();

/**
 * Marks `dispose` as tearing down what renders at `node`: a component's first
 * node, or a control-flow block's anchor. `orderByDocument` sorts by it.
 */
/** @codexApi {"parent":"pithy.runtime.dispose-order","name":"anchorDisposer","stability":"internal","signature":"<T extends () => void>(dispose: T, node: Node | null | undefined) => T"} */
export function anchorDisposer<T extends () => void>(
  dispose: T,
  node: Node | null | undefined
): T {
  if (node) anchors.set(dispose, node);
  return dispose;
}

/**
 * Puts the anchored entries of `disposers` in document order, each in a slot
 * an anchored entry held, so running the list backwards destroys later
 * siblings first and children before parents. The binding passes register
 * components and control flow separately, so registration order is not
 * document order. Unanchored entries keep their place.
 */
/** @codexApi {"parent":"pithy.runtime.dispose-order","name":"orderByDocument","stability":"internal","signature":"(disposers: (() => void)[]) => void"} */
export function orderByDocument(disposers: (() => void)[]): void {
  const slots: number[] = [];
  const entries: { dispose: () => void; at: Node }[] = [];
  disposers.forEach((dispose, i) => {
    const at = anchors.get(dispose);
    if (!at) return;
    slots.push(i);
    entries.push({ dispose, at });
  });
  if (slots.length < 2) return;
  entries.sort((a, b) => {
    if (a.at === b.at) return 0;
    return a.at.compareDocumentPosition(b.at) & Node.DOCUMENT_POSITION_FOLLOWING
      ? -1
      : 1;
  });
  slots.forEach((slot, k) => (disposers[slot] = entries[k].dispose));
}

/**
 * A control-flow block's teardown as one anchored entry: stops its watcher,
 * then clears its content, so a write during the clear cannot re-enter it.
 */
/** @codexApi {"parent":"pithy.runtime.dispose-order","name":"blockDisposer","stability":"internal","signature":"(stop: () => void, clear: () => void, node: Node | null | undefined) => () => void"} */
export function blockDisposer(
  stop: () => void,
  clear: () => void,
  node: Node | null | undefined
): () => void {
  return anchorDisposer(() => {
    try {
      stop();
    } finally {
      clear();
    }
  }, node);
}

/**
 * A rendered component's teardown as one anchored entry: its `destroy()`,
 * then its setup root, which must not move apart when the list is sorted.
 */
/** @codexApi {"parent":"pithy.runtime.dispose-order","name":"componentDisposer","stability":"internal","signature":"(destroy: unknown, disposeSetup: (() => void) | undefined, node: Node | null | undefined) => (() => void) | undefined"} */
export function componentDisposer(
  destroy: unknown,
  disposeSetup: (() => void) | undefined,
  node: Node | null | undefined
): (() => void) | undefined {
  const own = typeof destroy === 'function' ? (destroy as () => void) : null;
  if (!own && !disposeSetup) return undefined;
  return anchorDisposer(() => {
    try {
      own?.();
    } finally {
      disposeSetup?.();
    }
  }, node);
}
