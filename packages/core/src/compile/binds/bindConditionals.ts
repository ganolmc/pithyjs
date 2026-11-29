/** @codex
{
  "id": "pithy.directive.if",
  "title": "@if conditional directive",
  "category": "directive"
}
*/

import { collectIfChain, type PithyNode } from '@pithyjs/compiler';
import { handleConditionalChain } from '../handleConditionalChain';
import { findAllNestedLoopNodes } from '../forLoops/loopTraversal';

const warnedOrphans = new WeakSet<PithyNode>();

/**
 * Processes conditional directives (@if, @else-if, @else) in the template.
 * Identifies conditional chains and delegates their handling to handleConditionalChain.
 */
/** @codexApi {"parent":"pithy.directive.if","name":"bindConditionals","stability":"stable","signature":"(nodes: PithyNode[], rootEl: Element | DocumentFragment, ctx: Record<string, unknown>, processedNodeIds?: Set<string>, disposers?: (() => void)[]) => Set<string>"} */
export function bindConditionals(
  nodes: PithyNode[],
  rootEl: Element | DocumentFragment,
  ctx: Record<string, unknown>,
  processedNodeIds: Set<string> = new Set(), // Track already processed nodes
  disposers: (() => void)[] = [] // Collect disposers for cleanup
): Set<string> {
  // Performance optimization: Create a Map of all elements by data-pid
  // This makes element lookups O(1) instead of O(n) with querySelector
  const elMap = new Map<string, Element>();
  if (rootEl instanceof Element || rootEl instanceof DocumentFragment) {
    const elements = rootEl.querySelectorAll('[data-pid]');
    elements.forEach(el => {
      const pid = el.getAttribute('data-pid');
      if (pid) {
        elMap.set(pid, el as Element);
      }
    });
  }

  // Identify all conditional chains using shared utility from @pithyjs/compiler
  const chains: { chain: PithyNode[]; startIndex: number }[] = [];
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    if (node.type === 'element' && node.directives?.if !== undefined) {
      const chain = collectIfChain(nodes, i);
      chains.push({ chain, startIndex: i });
      i += chain.length - 1; // Skip consumed siblings
    } else if (
      node.type === 'element' &&
      (node.directives?.elseIf !== undefined ||
        node.directives?.else !== undefined) &&
      node.nodeId &&
      !processedNodeIds.has(node.nodeId)
    ) {
      processedNodeIds.add(node.nodeId);
      elMap.get(node.nodeId)?.remove();
      if (import.meta.env?.DEV && !warnedOrphans.has(node)) {
        warnedOrphans.add(node);
        console.warn(
          `[bindConditionals] ${node.directives.elseIf !== undefined ? '@else-if' : '@else'} has no @if directly before it; <${node.originalTagName ?? node.tagName}> is dropped, as in a build`
        );
      }
    }
  }

  // Process each chain and track processed nodes
  chains.forEach(({ chain }) => {
    chain.forEach(node => {
      // Mark this node as processed
      if (node.nodeId) {
        processedNodeIds.add(node.nodeId);
      }

      // Also mark all loops inside this conditional as processed
      // They will be bound by handleConditionalChain when the condition is true
      const nestedLoops = findAllNestedLoopNodes(node);
      for (const loopNode of nestedLoops) {
        if (loopNode.nodeId) {
          processedNodeIds.add(loopNode.nodeId);
        }
      }
    });

    // Find the DOM elements for this chain using our optimized Map
    const domElements = chain
      .map(node => {
        if (!node.nodeId) {
          return null;
        }

        // Use the Map for O(1) lookup instead of querySelector
        const element = elMap.get(node.nodeId);

        if (!element) {
          return null;
        }
        return element;
      })
      .filter((el): el is Element => el !== null);

    // Verify we found all DOM elements
    if (domElements.length !== chain.length) {
      return;
    }

    // Handle the chain and collect all processed node IDs
    // Pass disposers array so effects can be properly cleaned up
    handleConditionalChain(
      domElements,
      chain,
      ctx,
      processedNodeIds,
      disposers
    );
  });

  // Recursively process children of all nodes, skipping those already processed in chains
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];

    // Skip nodes that were already processed as part of a conditional chain
    if (node.nodeId && processedNodeIds.has(node.nodeId)) {
      continue;
    }

    // Skip @for nodes - their children (including conditionals) will be processed
    // by the loop manager's createLoopItem with the proper loop context (item, index, etc.)
    if (node.directives?.for !== undefined) {
      continue;
    }

    // A component's children are bound where the component renders them
    // (slot projection, renderChildren); the tag's own DOM is discarded.
    if (node.isComponent) continue;

    if (node.type === 'element' && node.children?.length) {
      // Use the Map for O(1) lookup
      const element = node.nodeId ? elMap.get(node.nodeId) : null;

      if (element instanceof Element) {
        // Pass the processedNodeIds Set and disposers to avoid duplicate processing
        bindConditionals(
          node.children,
          element,
          ctx,
          processedNodeIds,
          disposers
        );
      }
    }
  }

  return processedNodeIds;
}
