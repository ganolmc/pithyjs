import type { PithyNode } from '@pithyjs/compiler';
import { createRoot } from '@pithyjs/signals';
import { bindConditionals } from './binds/bindConditionals';
import { withBranchBoundary } from './binds/bindErrorBoundary';
import { withinRender } from './ssrCrashes';
import { flashUpdate } from './binds/bindTextInterpolations';
import { bindSwitchBlock, bindSwitchCases } from './bindSwitchCases';
import { bindTemplateDirectives } from './compileTemplate';
import { bindForLoops } from './forLoops/bindForLoops';
import { orderByDocument } from './disposeOrder';
import { pithyTreeToDom } from './pithyTreeToDom';
import { isSSRMode } from './ssrMode';

export interface Branch {
  nodes: Node[];
  disposers: (() => void)[];
}

/**
 * Builds the DOM for one `@if` or `@case` branch from its AST, binds it, and
 * inserts it after `anchor`.
 */
export function renderBranch(
  ast: PithyNode,
  ctx: Record<string, unknown>,
  anchor: Node
): Branch {
  return withinRender(() => buildBranch(ast, ctx, anchor));
}

function buildBranch(
  ast: PithyNode,
  ctx: Record<string, unknown>,
  anchor: Node
): Branch {
  const branch: Branch = { nodes: [], disposers: [] };
  const rebuilt = pithyTreeToDom([ast], ctx).firstChild as Element | null;
  if (!rebuilt || !anchor.parentNode) return branch;

  // A component tag is replaced by what it renders while binding, so the
  // fragment, not `rebuilt`, holds the nodes to insert and later remove.
  const fragment = document.createDocumentFragment();
  fragment.appendChild(rebuilt);
  const children = ast.isComponent ? [] : ast.children || [];
  const { disposers } = branch;

  createRoot(disposeRoot =>
    withBranchBoundary(anchor, () => {
      disposers.push(disposeRoot);
      const processed = new Set<string>();
      if (ast.directives?.switch !== undefined) {
        bindSwitchBlock(ast, rebuilt, ctx, processed, disposers);
      } else {
        bindSwitchCases(children, rebuilt, ctx, processed, disposers);
      }
      bindConditionals(children, rebuilt, ctx, processed, disposers);
      bindForLoops(children, rebuilt, ctx, disposers, processed);
      bindTemplateDirectives(fragment, ctx, disposers);
      orderByDocument(disposers);
    })
  );

  branch.nodes = Array.from(fragment.childNodes);
  anchor.parentNode.insertBefore(fragment, anchor.nextSibling);

  if (!isSSRMode()) {
    queueMicrotask(() => {
      for (const node of branch.nodes) {
        if (node.nodeType === Node.ELEMENT_NODE) flashUpdate(node as Element);
      }
    });
  }
  return branch;
}

/** Disposes a branch's effects, last registered first, then removes its nodes. */
export function clearBranch(branch: Branch): void {
  for (let i = branch.disposers.length - 1; i >= 0; i--) {
    try {
      branch.disposers[i]();
    } catch {
      /* ignore */
    }
  }
  branch.disposers = [];
  for (const node of branch.nodes) {
    node.parentNode?.removeChild(node);
  }
  branch.nodes = [];
}
