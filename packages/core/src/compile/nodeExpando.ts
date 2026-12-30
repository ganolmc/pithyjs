import type { PithyNode } from '@pithyjs/compiler';

export interface StyleOwners {
  strings: string[];
  props: Map<string, [value: string, priority: string]>;
  /** Set while `setHidden` hides the element: the inline `display` it covers. */
  hidden?: readonly [value: string, priority: string];
  /** What hides it: each releases only its own. */
  hiders?: Set<'boundary' | 'defer'>;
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
  /** On what a component rendered: its tag's `slot`, or `''`. */
  __pithyTagSlot?: string;
  /** The slot last given to this node, by its component's tag or a `@defer` slot projection. */
  __pithySlotRole?: string;
  /** The element of an AOT `@defer`. */
  __pithyDeferHost?: boolean;
  /** On a `@fallback` that is a `@defer` too: the hidden element that holds its content. */
  __pithyDeferInner?: Element;
  /** An element beside the `@defer` host it belongs to: a slot takes both. */
  __pithyDeferOf?: Element;
  /** On a `@fallback` a `@defer` placeholder took the place of: all its roots. */
  __pithyFallbackRoots?: Element[];
  /** On an anchor or `@switch`: the `slot` of what it renders, by branch when they differ. */
  __pithyAnchorSlot?: string | (string | null)[];
  /** Where each branch renders instead: beside a comment, or inside an element. */
  __pithyBranchTargets?: (Node | undefined)[];
  /** An element a `@defer` slot's branch or loop renders into. */
  __pithyLiveSlot?: boolean;
}

export const isDeferSlot = (slot: string | null | undefined): boolean =>
  slot === 'placeholder' || slot === 'error';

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
