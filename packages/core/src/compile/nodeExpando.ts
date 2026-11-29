import type { PithyNode } from '@pithyjs/compiler';

export interface StyleOwners {
  strings: string[];
  props: Map<string, [value: string, priority: string]>;
}

export interface NodeExpando {
  __pithyCtx?: Record<string, unknown>;
  __pithyNode?: PithyNode;
  __nodeId?: string;
  __slotName?: string;
  __fallbackFactory?: () => DocumentFragment;
  __nested?: boolean;
  __pithySkipText?: boolean;
  __pithyComponentDom?: boolean;
  /** A build's component placeholder: renders it through the AOT binder. */
  /** Renders a build's placeholder; returns the nodes that replaced it. */
  __pithyAotMount?: (disposers: (() => void)[]) => Node[];
  __styleProps?: string[];
  __styleOwners?: StyleOwners;
  __selectValue?: { text: string; picks: Set<string> | null };
  __classToggles?: string[];
  __forwardedDirectives?: Map<string, string>;
  /** A component root's forwarded bindings evaluate in the tag's template. */
  __pithyForwardCtx?: Record<string, unknown>;
  /** The attributes the tag that set `__pithyForwardCtx` forwarded. */
  __pithyForwardAttrs?: Set<string>;
  /** Identifies that forwarding, so two tags in one scope stay two bindings. */
  __pithyForwardId?: number;
  /** A build's root fragment: its template's `<slot>` names, in DEV. */
  __pithySlots?: string[];
  /** A build's template-component child fragment, in DEV: not a root without a slot list. */
  __pithyChildFactory?: boolean;
  /** The boundary element a slot rendered this node for, wherever a portal moves it. */
  __pithySlotOwner?: Element;
  __pithySlotInFallback?: boolean;
}

let nextForwardId = 0;

/** Records that `ctx`'s tag forwarded `names` onto `root`. */
export function markForwardTarget(
  root: Element,
  ctx: Record<string, unknown>,
  names: Set<string>
): void {
  const x = nodeExpando(root);
  x.__pithyForwardCtx = ctx;
  x.__pithyForwardAttrs = names;
  x.__pithyForwardId = ++nextForwardId;
}

/** Keys a forwarded event by the forwarding that put it on `el`. */
export function forwardEventKey(el: Element, key: string): string {
  return `${nodeExpando(el).__pithyForwardId}|${key}`;
}

export function nodeExpando<T extends Node>(node: T): T & NodeExpando {
  return node as T & NodeExpando;
}
