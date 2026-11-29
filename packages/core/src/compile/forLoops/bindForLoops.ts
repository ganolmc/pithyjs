/** @codex
{
  "id": "pithy.directive.for",
  "title": "For Loop Directive",
  "category": "directive"
}
*/

import { loopConflictMessage, type PithyNode } from '@pithyjs/compiler';
import { compileExpression } from '../compileExpression';
import { createLoopManager } from './createLoopManager';
import { effect } from '@pithyjs/signals';
import { findAllNestedLoopNodes } from './loopTraversal';
import { isSSRMode } from '../ssrMode';
import { nodeExpando } from '../nodeExpando';
import { compileTrackBy } from './loopHelpers';
import { anchorDisposer, blockDisposer } from '../disposeOrder';

const warnedConflicts = new WeakSet<PithyNode>();

/**
 * Bind all @for loops found under `rootEl` using the parsed AST nodes.
 *
 * Key points:
 * - We build a nodeId -> DOM "anchor" map for both element placeholders ([data-pid]) and
 *   comment anchors (set by the compiler/runtime) so we can locate the correct insertion point.
 * - We cache nested loop nodes on the AST node (`__nested`) to avoid repeated deep traversals.
 * - trackBy is compiled once per loop node and re-used.
 * - Each loop gets its own LoopManager which does minimal DOM moves and cleanup on dispose.
 */
/** @codexApi {"parent":"pithy.directive.for","name":"bindForLoops","stability":"stable","signature":"(nodes: PithyNode[], rootEl: Element | DocumentFragment, ctx: Record<string, unknown>, disposers?: (() => void)[], processedNodeIds?: Set<string>) => void"} */
export function bindForLoops(
  nodes: PithyNode[],
  rootEl: Element | DocumentFragment,
  ctx: Record<string, unknown>,
  disposers: (() => void)[] = [],
  processedNodeIds: Set<string> = new Set()
): void {
  // ---------------------------------------------------------------------------
  // Build a map of nodeId -> DOM anchor (either an element with data-pid or a comment node)
  // ---------------------------------------------------------------------------
  const nodeMap = new Map<string, Element | Comment>();

  // Elements: [data-pid="..."]
  rootEl.querySelectorAll?.('[data-pid]').forEach(el => {
    const pid = el.getAttribute('data-pid');
    if (pid) nodeMap.set(pid, el);
  });

  // Comment anchors: walk all comment nodes and read the private __nodeId we attach during compile
  const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_COMMENT);
  let comment: Comment | null;
  while ((comment = walker.nextNode() as Comment | null)) {
    const nodeId = nodeExpando(comment).__nodeId;
    if (nodeId) nodeMap.set(nodeId, comment);
  }

  // ---------------------------------------------------------------------------
  // Collect all loop nodes (top-level + nested) with caching per AST node
  // ---------------------------------------------------------------------------
  const allLoopNodes: PithyNode[] = [];

  // top-level loops - also check processedNodeIds to skip loops already handled by conditionals
  for (const node of nodes) {
    if (node.type === 'element' && node.directives?.for) {
      // Skip if this loop was already processed (e.g., by handleConditionalChain)
      if (node.nodeId && processedNodeIds.has(node.nodeId)) {
        continue;
      }
      allLoopNodes.push(node);
    }
  }

  // nested loops inside each node (cache once per AST node)
  // IMPORTANT: Only process nested loops for non-loop nodes (like conditionals).
  // Loops inside other loops will be handled by the parent loop's createLoopItem.
  for (const node of nodes) {
    // Skip finding nested loops if this node itself is a loop
    // (nested loops inside a loop will be handled by createLoopItem)
    if (node.type === 'element' && node.directives?.for) {
      continue;
    }

    const cacheNode = node as PithyNode & { __nested?: PithyNode[] };
    const nested: PithyNode[] =
      cacheNode.__nested ?? (cacheNode.__nested = findAllNestedLoopNodes(node));

    if (nested && nested.length) {
      // Filter out any nested loops that were already processed by conditionals
      const unprocessedNested = nested.filter(
        n => !n.nodeId || !processedNodeIds.has(n.nodeId)
      );

      allLoopNodes.push(...unprocessedNested);
    }
  }

  // ---------------------------------------------------------------------------
  // Bind each loop node found
  // ---------------------------------------------------------------------------
  for (const node of allLoopNodes) {
    const anchor = node.nodeId ? nodeMap.get(node.nodeId) : null;

    if (!(anchor instanceof Comment)) {
      continue; // loop anchor must be a comment
    }

    if (!node.directives?.for) continue; // safety

    if (import.meta.env?.DEV && !warnedConflicts.has(node)) {
      warnedConflicts.add(node);
      for (const name of node.loopConflicts ?? [])
        console.warn(
          `[pithy] ${loopConflictMessage(node.originalTagName ?? node.tagName ?? '', name)}`
        );
    }

    const { itemVar, indexVar, collectionExpr } = node.directives.for;
    const trackExpr = node.directives.for.trackBy || node.attrs?.track;

    // Compile collection getter once (closes over ctx)
    const getCollection = compileExpression(collectionExpr, ctx);

    const getTrackBy = compileTrackBy(trackExpr, itemVar, indexVar, ctx);

    // Create a loop manager for this loop anchor
    const loopManager = createLoopManager({
      anchor,
      trackByFn: getTrackBy,
      parentCtx: ctx,
      itemVar,
      indexVar,
    });

    // Shared logic for evaluating and updating the loop
    function evaluateAndUpdate() {
      try {
        const coll = getCollection();
        if (Array.isArray(coll)) {
          loopManager.update(coll, node);
        } else {
          if (import.meta.env?.DEV) {
            console.warn('[bindForLoops] collection is not an array:', coll, {
              node,
            });
          }
          loopManager.update([], node);
        }
      } catch (err: unknown) {
        // Suppress TDZ/ReferenceErrors for nested loops (they'll be bound when child ctx is ready)
        if (
          !(err instanceof ReferenceError && /is not defined/.test(err.message))
        ) {
          console.error('[bindForLoops] error evaluating collection', err);
        }
        loopManager.update([], node);
      }
    }

    if (isSSRMode()) {
      // SSR mode: evaluate once synchronously, no reactive effects
      evaluateAndUpdate();
      disposers.push(anchorDisposer(() => loopManager.destroyAll(), anchor));
    } else {
      // Client mode: reactive subscription for dynamic updates
      const stop = effect(() => {
        evaluateAndUpdate();
      });
      disposers.push(
        blockDisposer(stop, () => loopManager.destroyAll(), anchor)
      );
    }
  }
}
