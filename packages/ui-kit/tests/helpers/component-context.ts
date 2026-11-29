import type { PithyNode } from '@pithyjs/compiler';

/**
 * Mount a component with projected children, from a test.
 *
 * Section templates read their projected children off
 * `globalThis.__pithyComponentContext.__childAstNodes` — that is how
 * `captureChildren()` receives them at runtime. A test that wants to give a
 * section real interactive content (so axe has something to inspect beyond an
 * empty wrapper) has to stand that global up itself.
 *
 * ## Why this is a helper and not four lines inlined per test
 *
 * It was inlined, in two files, and both copies did the same two things wrong
 * (Copilot, PR #317):
 *
 * 1. **`as any` at every access**, which switches off exactly the checking that
 *    would catch a typo in the property name — and a typo here does not throw,
 *    it silently projects nothing, which is the failure mode the tests using it
 *    exist to rule out.
 * 2. **It saved and restored `__getComponentContext`** — a global neither copy
 *    ever assigned. Restoring an untouched global is not merely dead code: if
 *    it was absent, writing the saved `undefined` back CREATES the property, so
 *    the "restore" left the environment measurably different from how it found
 *    it.
 *
 * The type below is deliberately narrow. `PithyGlobals` in
 * `@pithyjs/core/src/types/globals.ts` is the real shape, but it is not exported
 * from the package entry, and reaching into another package's internals from a
 * test is a worse coupling than restating the one field this needs.
 */
type ComponentContextGlobal = typeof globalThis & {
  __pithyComponentContext?: { __childAstNodes?: PithyNode[] };
};

const contextGlobal = (): ComponentContextGlobal =>
  globalThis as ComponentContextGlobal;

/**
 * Run `mount` with `nodes` projected as the component's children, then put the
 * global back exactly as it was.
 *
 * @param nodes  AST nodes to project, as `captureChildren()` would receive them.
 * @param mount  Mounts the component under test; its return value is passed through.
 */
export function withProjectedChildren<T>(
  nodes: PithyNode[],
  mount: () => T
): T {
  const scope = contextGlobal();
  const previous = scope.__pithyComponentContext;
  const existed = '__pithyComponentContext' in scope;

  scope.__pithyComponentContext = { __childAstNodes: nodes };
  try {
    return mount();
  } finally {
    // `delete` rather than assigning `undefined` back, when the property was
    // not there to begin with. Assigning would leave an own property holding
    // `undefined`, which reads the same through `?.` but differs to `in` and to
    // anything enumerating the global — a test that leaves the environment
    // subtly changed is how a later test picks up state it never set.
    if (existed) scope.__pithyComponentContext = previous;
    else delete scope.__pithyComponentContext;
  }
}
