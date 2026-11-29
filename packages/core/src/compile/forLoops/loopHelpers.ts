/** @codex
{
  "id": "pithy.directive.loop-helpers",
  "title": "Loop Utility Functions", 
  "category": "directive"
}
*/

/**
 * General utility functions for loop operations
 */

/** @codexApi {"parent":"pithy.directive.loop-helpers","name":"safeInsertBefore","stability":"stable","signature":"(parent: Node, newNode: Node, referenceNode: Node | null) => void"} */
/**
 * Safely inserts a node before a reference node, with fallback to appendChild
 */
export function safeInsertBefore(
  parent: Node,
  newNode: Node,
  referenceNode: Node | null
): void {
  if (referenceNode && referenceNode.parentNode === parent) {
    parent.insertBefore(newNode, referenceNode);
  } else {
    console.warn(
      '[safeInsertBefore] WARNING: referenceNode is NOT in parent; appending at end'
    );
    parent.appendChild(newNode);
  }
}

/** @codexApi {"parent":"pithy.directive.loop-helpers","name":"markElementsAsLoopGenerated","stability":"stable","signature":"(fragment: DocumentFragment, node: { nodeId?: string }) => void"} */
/**
 * Marks all elements in a fragment as loop-generated for safe cleanup
 * Optimized to use targeted selectors when possible
 */
export function markElementsAsLoopGenerated(
  fragment: DocumentFragment,
  node: { nodeId?: string }
): void {
  // Optimize: Use more targeted selector if nodeId has hierarchical format
  const selector =
    node.nodeId && node.nodeId.includes('-')
      ? `[data-pid^="${node.nodeId}-"], [data-pid="${node.nodeId}"]`
      : '*';

  fragment.querySelectorAll(selector).forEach(el => {
    el.setAttribute('data-loop-generated', 'true');
  });

  // Also mark any remaining elements that don't have data-pid
  if (selector !== '*') {
    fragment.querySelectorAll('*:not([data-pid])').forEach(el => {
      el.setAttribute('data-loop-generated', 'true');
    });
  }
}

/** @codexApi {"parent":"pithy.directive.loop-helpers","name":"createItemRange","stability":"stable","signature":"(key: string) => { start: Comment; end: Comment }"} */
export function createItemRange(key: string) {
  const start = document.createComment(`#for:item:start key="${key}"`);
  const end = document.createComment(`#for:item:end key="${key}"`);
  return { start, end };
}

/** @codexApi {"parent":"pithy.directive.loop-helpers","name":"wrapInRange","stability":"stable","signature":"(start: Comment, content: DocumentFragment | HTMLElement, end: Comment) => DocumentFragment"} */
export function wrapInRange(
  start: Comment,
  content: DocumentFragment | HTMLElement,
  end: Comment
): DocumentFragment {
  const group = document.createDocumentFragment();
  group.appendChild(start);
  group.appendChild(content); // appends all children if it's a fragment
  group.appendChild(end);
  return group;
}

/** @codexApi {"parent":"pithy.directive.loop-helpers","name":"detachRange","stability":"stable","signature":"(start: Comment, end: Comment) => void"} */
export function detachRange(start: Comment, end: Comment) {
  let n: ChildNode | null = start.nextSibling;
  while (n && n !== end) {
    const toRemove = n;
    n = n.nextSibling;
    toRemove.parentNode?.removeChild(toRemove);
  }
  start.parentNode?.removeChild(start);
  end.parentNode?.removeChild(end);
}

/**
 * Compiles a loop's `track` expression into a key function. Inside it the loop
 * variable is the RAW item, not the accessor the loop body reads. Without an
 * expression, items are keyed by index.
 */
export function compileTrackBy(
  trackExpr: string | undefined,
  itemVar: string,
  indexVar: string | undefined,
  ctx: Record<string, unknown>
): (item: unknown, idx: number) => string {
  if (!trackExpr) return (_item, idx) => String(idx);
  // Internal param names (__it/__idx) avoid a TDZ clash with the loop's own names.
  // eslint-disable-next-line no-new-func -- trackBy key compilation is a core framework feature
  const fn = new Function(
    'ctx',
    '__it',
    '__idx',
    `with (ctx) {
      const ${itemVar} = __it;
      ${indexVar ? `const ${indexVar} = __idx;` : ''}
      return (${trackExpr});
    }`
  ) as (ctx: Record<string, unknown>, item: unknown, idx: number) => unknown;
  return (item, idx) => String(fn(ctx, item, idx));
}
