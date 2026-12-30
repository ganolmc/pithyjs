/** @codex
{
  "id": "pithy.ui-kit.error-boundary",
  "title": "<ErrorBoundary> Structural Component",
  "category": "feature"
}
*/

import { signal, type Signal } from '@pithyjs/signals';
import {
  compileNodes,
  readChildPayload,
  registerBoundary,
  type ChildFactory,
} from '@pithyjs/core';
import type { PithyNode } from '@pithyjs/compiler';

const DEFAULT_FALLBACK_TEXT = 'Something went wrong.';

/** @codexApi {"parent":"pithy.ui-kit.error-boundary","name":"ErrorBoundaryProps","stability":"stable","signature":"interface ErrorBoundaryProps"} */
export interface ErrorBoundaryProps {
  /** Called when an error is caught */
  onError?: (error: Error) => void;
}

/** @codexApi {"parent":"pithy.ui-kit.error-boundary","name":"ErrorBoundary","stability":"stable","signature":"(props: ErrorBoundaryProps) => { el: DocumentFragment; destroy: () => void }"} */
export function ErrorBoundary({ onError }: ErrorBoundaryProps = {}): {
  el: DocumentFragment;
  destroy: () => void;
} {
  // 1. Read children from component context
  const {
    context: componentCtx,
    factory: childFactory,
    astNodes: childAstNodes,
    projected,
    slot,
    outer,
  } = readChildPayload();

  if (!childFactory && !childAstNodes && (projected || slot)) {
    throw new Error(
      '[<ErrorBoundary>] Children arrived as projected content, which is bound before the boundary exists. Pass `componentScopes` from @pithyjs/ui-kit/compiler to htmlTransformPlugin().'
    );
  }

  if (import.meta.env?.DEV && !childFactory && !childAstNodes) {
    console.warn(
      '[<ErrorBoundary>] No child AST nodes found. Ensure <ErrorBoundary> has children in the template.'
    );
  }

  // 2. Create error signal
  const errorSignal: Signal<Error | null> = signal<Error | null>(null);

  // 3. Build parent context (strip all internal __ properties)
  const parentCtx: Record<string, unknown> = componentCtx
    ? Object.fromEntries(
        Object.entries(componentCtx).filter(
          ([k]) => !k.startsWith('__') || k === '__pithyRowLocals'
        )
      )
    : {};
  if (outer) parentCtx.__slotMap = outer;

  // 4. Build boundary context with error signal injected
  // The babel plugin's componentScopes declares `error` as an injected variable
  // for ErrorBoundary, so it won't clash with parent scope identifiers.
  const boundaryCtx: Record<string, unknown> = {
    ...parentCtx,
    __errorSignal: errorSignal,
    error: errorSignal,
  };

  // 5. Compile with full pipeline (structural + non-structural directives)
  const { el, destroy: destroyCompiled } = childFactory
    ? mountFromFactory(childFactory, boundaryCtx)
    : compileNodes(boundaryAst(childAstNodes ?? []), boundaryCtx);

  // 6. Set up onError callback via subscribe() (not effect())
  // subscribe() avoids tracking signal reads inside the callback,
  // which could cause infinite loops if the callback updates other signals.
  const localDisposers: (() => void)[] = [];
  if (onError) {
    const unsubscribe = errorSignal.subscribe(err => {
      if (err !== null) {
        onError(err);
      }
    });
    localDisposers.push(unsubscribe);
  }

  // 7. Return
  return {
    el,
    destroy: () => {
      for (const d of localDisposers) d();
      destroyCompiled();
    },
  };
}

function mountFromFactory(
  childFactory: ChildFactory,
  boundaryCtx: Record<string, unknown>
): { el: DocumentFragment; destroy: () => void } {
  const disposers: (() => void)[] = [];

  const wrap = (nodes: DocumentFragment): DocumentFragment => {
    const root = document.createElement('div');
    root.setAttribute('data-error', '__errorSignal');
    const fallback = document.createElement('div');
    fallback.setAttribute('data-fallback', '');

    for (const node of Array.from(nodes.childNodes)) {
      const slot =
        node instanceof Element
          ? node.getAttribute('slot')
          : (node as Node & { __pithyAnchorSlot?: string }).__pithyAnchorSlot;
      if (slot === 'fallback') {
        if (node instanceof Element) node.removeAttribute('slot');
        fallback.appendChild(node);
      } else {
        root.appendChild(node);
      }
    }
    if (!fallback.hasChildNodes()) {
      fallback.textContent = DEFAULT_FALLBACK_TEXT;
    }
    root.appendChild(fallback);
    registerBoundary(root, boundaryCtx, disposers);

    nodes.appendChild(root);
    return nodes;
  };

  const release = () => {
    for (const dispose of disposers) dispose();
  };
  try {
    const built = childFactory(boundaryCtx, wrap);
    return {
      el: built.el,
      destroy: () => {
        built.destroy();
        release();
      },
    };
  } catch (err) {
    release();
    throw err;
  }
}

function boundaryAst(childAstNodes: PithyNode[]): PithyNode[] {
  const defaultNodes: PithyNode[] = [];
  const fallbackNodes: PithyNode[] = [];

  for (const node of childAstNodes) {
    if (
      node.directives?.slot === 'fallback' ||
      node.attrs?.slot === 'fallback'
    ) {
      // Strip slot attribute — these nodes are now direct children of the
      // fallback container, not slot projections.
      const cleaned: PithyNode = { ...node };
      if (cleaned.attrs?.slot) {
        cleaned.attrs = { ...cleaned.attrs };
        delete cleaned.attrs.slot;
      }
      if (cleaned.directives?.slot) {
        cleaned.directives = { ...cleaned.directives };
        delete cleaned.directives.slot;
      }
      fallbackNodes.push(cleaned);
    } else {
      defaultNodes.push(node);
    }
  }

  // By passing the entire tree to compileNodes in one shot, we guarantee that:
  //  - The error boundary is registered (bindErrorBoundary step) BEFORE
  //    child components are instantiated (bindComponentTags step)
  //  - Structural directives (@if, @switch, @for) inside children work correctly
  const uid = Math.random().toString(36).slice(2, 8);
  return [
    {
      type: 'element',
      tagName: 'div',
      nodeId: `__eb-root-${uid}`,
      directives: {
        error: '__errorSignal', // → data-error attr (pithyTreeToDom.ts:163)
      },
      children: [
        ...defaultNodes,
        {
          type: 'element',
          tagName: 'div',
          nodeId: `__eb-fallback-${uid}`,
          directives: {
            fallback: true, // → data-fallback attr (pithyTreeToDom.ts:168)
          },
          children:
            fallbackNodes.length > 0
              ? fallbackNodes
              : [
                  {
                    type: 'text',
                    textContent: DEFAULT_FALLBACK_TEXT,
                    nodeId: `__eb-text-${uid}`,
                  },
                ],
        },
      ],
    },
  ];
}
