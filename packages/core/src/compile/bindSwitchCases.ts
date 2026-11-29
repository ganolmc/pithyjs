/** @codex
{
  "id": "pithy.directive.switch",
  "title": "@switch directive",
  "category": "directive"
}
*/

import {
  isDefaultCase,
  loopConflictMessage,
  type PithyNode,
} from '@pithyjs/compiler';
import { effect } from '@pithyjs/signals';
import { compileExpression } from './compileExpression';
import { switchEvalMessage } from './evalDiagnostics';
import { findAllNestedLoopNodes } from './forLoops/loopTraversal';
import { blockDisposer } from './disposeOrder';
import { nodeExpando } from './nodeExpando';
import { clearBranch, renderBranch, type Branch } from './renderBranch';
import { isSSRMode } from './ssrMode';

/**
 * Processes switch case directives (@switch, @case, @default) in the template.
 * Identifies switch blocks and delegates their handling to handleSwitchBlock.
 */
/** @codexApi {"parent":"pithy.directive.switch","name":"bindSwitchCases","stability":"stable","signature":"(nodes: PithyNode[], rootEl: Element | DocumentFragment, ctx: Record<string, unknown>, processedNodeIds?: Set<string>, disposers?: (() => void)[]) => Set<string>"} */
export function bindSwitchCases(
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

  const switchIds = new Set<string>();

  for (const node of nodes) {
    if (node.type !== 'element') continue;
    if (
      (node.directives?.case !== undefined || isDefaultCase(node)) &&
      node.nodeId &&
      !processedNodeIds.has(node.nodeId) &&
      !isConditionalBranch(node)
    ) {
      processedNodeIds.add(node.nodeId);
      elMap.get(node.nodeId)?.remove();
      if (import.meta.env?.DEV && !warnedOrphans.has(node)) {
        warnedOrphans.add(node);
        console.warn(
          `[bindSwitchCases] ${node.directives?.case !== undefined ? '@case' : '@default'} has no @switch parent, or its @switch is on a @for element, which ignores it; <${node.originalTagName ?? node.tagName}> is dropped, as in a build`
        );
      }
      continue;
    }
    if (node.directives?.switch === undefined) continue;
    if (isConditionalBranch(node)) continue;

    const parentElement = node.nodeId ? elMap.get(node.nodeId) : null;
    if (!parentElement) {
      console.error(
        '[bindSwitchCases] Could not find parent element for switch block'
      );
      continue;
    }
    if (
      bindSwitchBlock(node, parentElement, ctx, processedNodeIds, disposers) &&
      node.nodeId
    )
      switchIds.add(node.nodeId);
  }

  for (const node of nodes) {
    if (node.nodeId && switchIds.has(node.nodeId)) continue;
    if (node.nodeId && processedNodeIds.has(node.nodeId)) continue;
    if (isConditionalBranch(node)) continue;
    if (node.isComponent) continue;

    if (node.type === 'element' && node.children?.length) {
      const element = node.nodeId ? elMap.get(node.nodeId) : null;

      if (element instanceof Element) {
        bindSwitchCases(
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

function isConditionalBranch(node: PithyNode): boolean {
  return (
    node.directives?.if !== undefined ||
    node.directives?.elseIf !== undefined ||
    node.directives?.else !== undefined
  );
}

/**
 * Binds one @switch element whose DOM is already built.
 */
/** @codexApi {"parent":"pithy.directive.switch","name":"bindSwitchBlock","stability":"experimental","signature":"(switchNode: PithyNode, parentElement: Element, ctx: Record<string, unknown>, processedNodeIds: Set<string>, disposers: (() => void)[]) => boolean"} */
export function bindSwitchBlock(
  switchNode: PithyNode,
  parentElement: Element,
  ctx: Record<string, unknown>,
  processedNodeIds: Set<string>,
  disposers: (() => void)[]
): boolean {
  const caseNodes = (switchNode.children || []).filter(
    child =>
      child.type === 'element' &&
      (child.directives?.case !== undefined || isDefaultCase(child))
  );
  if (caseNodes.length === 0) {
    removeNonCaseChildren(parentElement, [], switchNode);
    return true;
  }

  for (const node of caseNodes) {
    if (node.nodeId) processedNodeIds.add(node.nodeId);
    for (const loopNode of findAllNestedLoopNodes(node)) {
      if (loopNode.nodeId) processedNodeIds.add(loopNode.nodeId);
    }
  }

  const childByPid = new Map<string, Element>();
  for (const child of Array.from(parentElement.children)) {
    const pid = child.getAttribute('data-pid');
    if (pid) childByPid.set(pid, child as Element);
  }
  const caseElements = caseNodes
    .map(node => (node.nodeId ? childByPid.get(node.nodeId) : undefined))
    .filter((el): el is Element => el !== undefined);

  if (caseElements.length !== caseNodes.length) {
    console.error('[bindSwitchCases] Could not find all case elements');
    return true;
  }

  removeNonCaseChildren(parentElement, caseElements, switchNode);

  handleSwitchBlock(
    parentElement,
    caseElements,
    switchNode,
    caseNodes,
    ctx,
    disposers
  );
  return true;
}

const warnedSwitches = new WeakSet<PithyNode>();
const warnedConflicts = new WeakSet<PithyNode>();
const warnedOrphans = new WeakSet<PithyNode>();

function removeNonCaseChildren(
  parentElement: Element,
  caseElements: Element[],
  switchNode: PithyNode
): void {
  const cases = new Set<Node>(caseElements);
  let dropped: string | undefined;
  for (const child of Array.from(parentElement.childNodes)) {
    if (cases.has(child)) continue;
    if (child.nodeType === Node.TEXT_NODE && !child.textContent?.trim()) {
      child.remove();
      continue;
    }
    const node = nodeExpando(child).__pithyNode;
    if (import.meta.env?.DEV && node && !warnedConflicts.has(node)) {
      warnedConflicts.add(node);
      for (const name of node.loopConflicts ?? [])
        console.warn(
          `[pithy] ${loopConflictMessage(node.originalTagName ?? node.tagName ?? '', name)}`
        );
    }
    if (child.nodeType === Node.TEXT_NODE)
      dropped ??= JSON.stringify(child.textContent?.trim());
    else if (node?.type === 'slot') dropped ??= '<slot>';
    else if (node) dropped ??= `<${node.originalTagName ?? node.tagName}>`;
    else if (child.nodeType === Node.ELEMENT_NODE)
      dropped ??= `<${(child as Element).localName}>`;
    child.remove();
  }
  if (dropped && import.meta.env?.DEV && !warnedSwitches.has(switchNode)) {
    warnedSwitches.add(switchNode);
    console.warn(
      `[bindSwitchCases] @switch renders only its @case/@default children; ${dropped} is dropped, as in a build`
    );
  }
}

/**
 * Handles rendering and reactivity for an @switch/@case/@default block.
 */
function handleSwitchBlock(
  parentElement: Element,
  caseElements: Element[],
  switchNode: PithyNode,
  caseNodes: PithyNode[],
  ctx: Record<string, unknown>,
  disposers: (() => void)[]
) {
  // Generate a unique ID for this switch block for debugging
  const switchId = Math.random().toString(36).substring(2, 8);

  // Create a placeholder comment to mark where our switch content should go
  const placeholder = document.createComment(`switch-block-${switchId}`);

  // Insert the placeholder at the beginning of the parent element
  parentElement.insertBefore(placeholder, parentElement.firstChild);

  // Remove all case elements from the DOM immediately
  for (const el of caseElements) {
    el.remove();
  }

  let current: Branch | null = null;

  // Cache for compiled expressions to avoid recompiling on each change
  const compiledExpressions = new Map<string, () => unknown>();

  // Helper function to compile and cache expressions
  function getCompiledExpression(expr: string, kind: string): () => unknown {
    if (!expr || expr.trim() === '') {
      return () => undefined;
    }

    // Check if we already compiled this expression
    const cacheKey = `${kind}:${expr}`;
    if (compiledExpressions.has(cacheKey)) {
      return compiledExpressions.get(cacheKey)!;
    }

    try {
      const fn = compileExpression(expr, ctx, undefined);
      compiledExpressions.set(cacheKey, fn);
      return fn;
    } catch (err) {
      console.error(`[Switch-${switchId}] Error compiling ${kind}:`, err);
      const fallbackFn = () => undefined;
      compiledExpressions.set(cacheKey, fallbackFn);
      return fallbackFn;
    }
  }

  // Helper function to safely evaluate expressions
  function safeEvaluate(expr: string, kind: '@switch' | '@case'): unknown {
    const fn = getCompiledExpression(expr, kind);
    try {
      return fn();
    } catch (err) {
      console.error(switchEvalMessage(kind, expr), err);
      return undefined;
    }
  }

  function cleanupCurrentBranch() {
    if (current) clearBranch(current);
    current = null;
  }

  // Shared logic for finding the matching case
  function findMatchingCase(): number {
    // Evaluate the switch expression
    const switchValue = safeEvaluate(switchNode.directives!.switch!, '@switch');

    // Find the matching case
    let matchIndex = -1;
    let defaultIndex = -1;

    for (let i = 0; i < caseNodes.length; i++) {
      const node = caseNodes[i];

      if (node.directives?.case !== undefined) {
        // This is a @case node
        const caseValue = safeEvaluate(node.directives.case, '@case');

        // Check if the case value matches the switch value
        if (caseValue === switchValue) {
          matchIndex = i;
          break;
        }
      } else if (isDefaultCase(node)) {
        // This is a @default node, remember its index but continue checking other cases
        if (defaultIndex === -1) defaultIndex = i;
      }
    }

    // If no case matched but we have a default, use that
    if (matchIndex === -1 && defaultIndex !== -1) {
      matchIndex = defaultIndex;
    }

    return matchIndex;
  }

  function renderMatchedCase(matchIndex: number): Branch | null {
    if (matchIndex < 0 || !placeholder.parentNode) return null;
    return renderBranch(caseNodes[matchIndex], ctx, placeholder);
  }

  if (isSSRMode()) {
    // SSR mode: evaluate once synchronously, no reactive effects
    const matchIndex = findMatchingCase();
    const branch = renderMatchedCase(matchIndex);
    // Ensure nested directive disposers created during SSR are added
    // to the parent disposers array for proper cleanup on destroy()
    if (branch) disposers.push(...branch.disposers);
  } else {
    // Client mode: reactive effect for dynamic updates
    // Track the previous match index to avoid unnecessary DOM operations
    let previousMatchIndex = -1;

    // Set up the reactive effect and capture the stop function
    const stopEffect = effect(() => {
      const matchIndex = findMatchingCase();

      // Skip re-insertion if match hasn't changed
      if (matchIndex === previousMatchIndex) {
        return;
      }

      // Clean up the current branch before showing a new one
      cleanupCurrentBranch();
      // Update the previous match index
      previousMatchIndex = matchIndex;
      current = renderMatchedCase(matchIndex);

      // Don't return cleanup here - we handle cleanup explicitly:
      // 1. When match changes: cleanupCurrentBranch() is called above
      // 2. When effect stops: cleanupCurrentBranch is in disposers array
    });

    disposers.push(
      blockDisposer(stopEffect, cleanupCurrentBranch, placeholder)
    );
  }
}
