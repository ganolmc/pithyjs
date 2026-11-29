/** @codex
{
  "id": "pithy.directive.loop-traversal",
  "title": "Loop Node Traversal", 
  "category": "directive"
}
*/

import type { PithyNode } from '@pithyjs/compiler';

/**
 * Node traversal utilities for loop operations
 */

/** @codexApi {"parent":"pithy.directive.loop-traversal","name":"findAllNestedLoopNodes","stability":"stable","signature":"(node: PithyNode) => PithyNode[]"} */
/**
 * Recursively finds all nested loop nodes within a given node
 * Used to process nested loops before binding to preserve data-pid references
 */
export function findAllNestedLoopNodes(node: PithyNode): PithyNode[] {
  const loopNodes: PithyNode[] = [];

  function traverse(currentNode: PithyNode) {
    // If this node has a @for directive, it's a loop node
    if (currentNode.directives?.for) {
      loopNodes.push(currentNode);
    }

    // Recursively traverse children
    if (currentNode.children && !currentNode.isComponent) {
      for (const child of currentNode.children) {
        traverse(child);
      }
    }
  }

  // Start traversal from the node's children (not the node itself, as it's already being processed)
  if (node.children && !node.isComponent) {
    for (const child of node.children) {
      traverse(child);
    }
  }

  return loopNodes;
}
