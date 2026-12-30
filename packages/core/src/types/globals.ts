import type { SlotMap } from '../compile/contentProjection';
import type { PithyNode } from '@pithyjs/compiler';
import type { ChildFactory } from '../runtime/bindings/types';

export interface PithyComponentContext extends Record<string, unknown> {
  __parentComponentContext?: PithyComponentContext;
  __slotMap?: SlotMap;
  __childAstNodes?: PithyNode[];
  __childFactory?: ChildFactory;
  /** The component placeholder this context renders, while it is in the tree. */
  __slotHost?: Element;
}

export interface PithyGlobals {
  /**
   * SSR component-crash registry. Lives on `globalThis` rather than in a module
   * so that an app and `@pithyjs/ssr` resolving two physical copies of
   * `@pithyjs/core` still share one — see `compile/ssrCrashes.ts`.
   */
  __pithySSRCrashes?: Map<Element, unknown>;
  /** Crashes attributed to a boundary, resolved when the render ends; shared like the registry. */
  __pithyAttributedCrashes?: unknown[];
  /** Repeat failures settled when the outermost render ends, by whether their boundary hides them. */
  __pithyCoveredCrashes?: unknown[];
  /** The last `data-defer-id` given out, by either binder; a server render starts at 0. */
  __pithyDeferIds?: number;
  /** Active error boundaries of every copy of core. */
  __pithyBoundaries?: unknown[];
  /** Elements that crashed inside a component that failed itself, by its tag. */
  __pithyAbandonedCrashes?: WeakMap<Element, Element>;
  __pithyRenderDepth?: number;
  __pithyRenderId?: number;
  __pithyCrashedElements?: WeakSet<Element>;
  __pithyBranchFailures?: WeakSet<Element>;
  __pithyBranchAccepted?: WeakSet<Element>;
  __pithyOpenBranches?: number;
  __pithyBoundaryContext?: Element | null;
  __pithyBoundaryContextInFallback?: boolean;
  PITHY_DEBUG_PROJECTION?: boolean;
  __PITHY_SSR__?: boolean;
  __getComponentContext?: () => Record<string, unknown> | undefined;
  __pithyComponentContext?: PithyComponentContext;
  __pithyProjectedChildren?: DocumentFragment;
  __pithyRenderingComponent?: boolean;
  __pithyGetDestroyCallbacks?: () => (() => void)[] | undefined;
  __pithySetDestroyCallbacks?: (cbs: (() => void)[]) => void;
}

export function pithyGlobals(): typeof globalThis & PithyGlobals {
  return globalThis as typeof globalThis & PithyGlobals;
}
