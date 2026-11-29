/** @codex
{
  "id": "pithy.directive.conditional-chain",
  "title": "Conditional Chain Handler",
  "category": "directive"
}
*/

import { effect } from '@pithyjs/signals';
import { compileExpression } from './compileExpression';
import type { PithyNode } from '@pithyjs/compiler';
import { blockDisposer } from './disposeOrder';
import { clearBranch, renderBranch, type Branch } from './renderBranch';
import { isSSRMode } from './ssrMode';

/**
 * Handles rendering and reactivity for an @if/@else-if/@else chain.
 * Returns a Set of all node IDs that were processed (to avoid double-binding).
 */
/** @codexApi {"parent":"pithy.directive.conditional-chain","name":"handleConditionalChain","stability":"stable","signature":"(domChain: Element[], astChain: PithyNode[], ctx: Record<string, unknown>, processedNodeIds?: Set<string>, disposers?: (() => void)[]) => Set<string>"} */
export function handleConditionalChain(
  domChain: Element[],
  astChain: PithyNode[],
  ctx: Record<string, unknown>,
  processedNodeIds: Set<string> = new Set(),
  disposers: (() => void)[] = []
): Set<string> {
  // Generate a unique ID for this chain for debugging
  const chainId = Math.random().toString(36).substring(2, 8);

  // Create a placeholder comment to mark where our conditional content should go
  const placeholder = document.createComment(`conditional-chain-${chainId}`);

  // Insert the placeholder before the first element in the chain
  const firstElement = domChain[0];
  const parent = firstElement.parentNode;

  if (!parent) {
    console.error(`[Chain-${chainId}] No parent found for first element`);
    return processedNodeIds;
  }

  parent.insertBefore(placeholder, firstElement);

  // Remove all original elements from the DOM immediately
  for (const el of domChain) {
    el.remove();
  }

  // Note: We don't clone the original DOM elements because cloning loses
  // the structural transformations (e.g., @for loops need Comment anchors).
  // Instead, we rebuild from the AST when needed using pithyTreeToDom.

  // Note: We mark nodes as processed AFTER binding each matched branch,
  // not upfront, so that they can be properly bound first.

  let current: Branch | null = null;

  function clearCurrentBranch() {
    if (current) clearBranch(current);
    current = null;
  }

  // Shared logic for evaluating conditions and rendering the matched branch
  function evaluateAndRender() {
    // Find the first matching condition
    let matchIndex = -1;

    for (let i = 0; i < astChain.length; i++) {
      const node = astChain[i];

      if (node.directives?.if !== undefined) {
        // This is an @if node
        const fn = compileExpression(node.directives.if, ctx, false);
        const result = fn();
        if (result) {
          matchIndex = i;
          break;
        }
      } else if (node.directives?.elseIf !== undefined) {
        // This is an @else-if node
        const fn = compileExpression(node.directives.elseIf, ctx, false);
        if (fn()) {
          matchIndex = i;
          break;
        }
      } else if (node.directives?.else !== undefined) {
        // This is an @else node, which always matches if we reach it
        matchIndex = i;
        break;
      }
    }

    return matchIndex;
  }

  function renderMatchedBranch(matchIndex: number): Branch | null {
    if (matchIndex < 0 || !placeholder.parentNode) return null;
    return renderBranch(astChain[matchIndex], ctx, placeholder);
  }

  if (isSSRMode()) {
    // SSR mode: evaluate once synchronously, no reactive effects
    const matchIndex = evaluateAndRender();
    const branch = renderMatchedBranch(matchIndex);
    // Ensure nested directive disposers created during SSR are added
    // to the parent disposers array for proper cleanup on destroy()
    if (branch) disposers.push(...branch.disposers);
  } else {
    // Client mode: reactive effect for dynamic updates
    // Track the previous match index to avoid unnecessary DOM operations
    let previousMatchIndex = -1;

    // Set up the reactive effect and capture the stop function for disposal
    const stopEffect = effect(() => {
      const matchIndex = evaluateAndRender();

      // Skip re-insertion if match hasn't changed
      if (matchIndex === previousMatchIndex) {
        return;
      }

      // Update the previous match index
      previousMatchIndex = matchIndex;

      // Now clear the current branch (only if we're about to rebuild)
      clearCurrentBranch();
      current = renderMatchedBranch(matchIndex);

      // Don't return cleanup here - we handle cleanup explicitly:
      // 1. When match changes: clearCurrentBranch() is called above
      // 2. When effect stops: clearCurrentBranch is in disposers array
      // Returning cleanup would cause it to run on EVERY re-run, even when match is same
    });

    // Note: We add clearCurrentBranch explicitly because the effect may have
    // returned undefined on its last run (when match didn't change)
    disposers.push(blockDisposer(stopEffect, clearCurrentBranch, placeholder));
  }

  return processedNodeIds;
}
