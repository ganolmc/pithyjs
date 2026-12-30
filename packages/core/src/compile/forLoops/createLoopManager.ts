/** @codex
{
  "id": "pithy.directive.loop-manager",
  "title": "Advanced Loop Manager",
  "category": "directive"
}
*/

/**
 * createLoopManager.ts
 *
 * A keyed, range-based list renderer optimized for deep nesting and high churn.
 *
 * Highlights:
 * - Uses [start..end] comment markers to represent each item range (stable DOM, easy move/remove).
 * - Minimal-move reordering using LIS (Longest Increasing Subsequence).
 * - Rebuild fast-path for heavy churn (bulk fragment insert for big updates).
 * - Caches nested loop nodes and tags their hosts to skip parent text-binding passes.
 * - Precise (configurable) visual flashing policy for inserts/moves/updates.
 * - Dev-time duplicate key detection.
 */

import type { PithyNode } from '@pithyjs/compiler';
import type { ChildFactory } from '../../runtime/bindings/types';
import { batch, createRoot, untrack } from '@pithyjs/signals';
import { pithyTreeToDom } from '../pithyTreeToDom';
import { bindForLoops } from './bindForLoops';
import { flashUpdate } from '../binds/bindTextInterpolations';
import { bindTemplateDirectives } from '..';
import { bindConditionals } from '../binds/bindConditionals';
import { bindSwitchCases } from '../bindSwitchCases';
import {
  LoopSignals,
  createLoopSignals,
  updateLoopSignals,
  createLoopContext,
} from './loopSignals';
import {
  safeInsertBefore,
  markElementsAsLoopGenerated,
  createItemRange,
  wrapInRange,
  detachRange,
} from './loopHelpers';
import { findAllNestedLoopNodes } from './loopTraversal';
import { nodeExpando } from '../nodeExpando';
import { orderByDocument } from '../disposeOrder';
import { withBranchBoundary } from '../binds/bindErrorBoundary';
import { duplicateKeyMessage } from '../evalDiagnostics';
import { withinRender } from '../ssrCrashes';

// ── Module-scope helpers (hoisted to avoid re-allocation per update() call) ──

type FlashUpdatePolicy = 'none' | 'identity' | 'shallow-nested-ignored';

/** First real element between [start..end] to use as a flash target. */
function firstElInRange(start: Comment, end: Comment): Element | null {
  let n: ChildNode | null = start.nextSibling;
  while (n && n !== end) {
    if (n.nodeType === Node.ELEMENT_NODE) return n as Element;
    n = n.nextSibling;
  }
  return null;
}

/** Extract inclusive [start..end] into a fragment (moving the range intact). */
function collectRange(start: Comment, end: Comment): DocumentFragment {
  const frag = document.createDocumentFragment();
  let n: ChildNode | null = start;
  while (n) {
    const next: ChildNode | null = n.nextSibling;
    frag.appendChild(n);
    if (n === end) break;
    n = next;
  }
  return frag;
}

/** Compare only shallow, non-object fields to decide if update flash is meaningful. */
function shallowChangedIgnoringObjects(a: unknown, b: unknown): boolean {
  if (a === b) return false;
  if (typeof a !== 'object' || a == null || typeof b !== 'object' || b == null)
    return true;

  const ar = a as Record<string, unknown>;
  const br = b as Record<string, unknown>;
  const keys = new Set([...Object.keys(ar), ...Object.keys(br)]);
  for (const k of keys) {
    const va = ar[k];
    const vb = br[k];
    const objA = va && typeof va === 'object';
    const objB = vb && typeof vb === 'object';
    if (objA || objB) continue; // ignore nested objects/arrays (child loops will flash)
    if (va !== vb) return true;
  }
  return false;
}

function shouldFlashUpdate(
  policy: FlashUpdatePolicy,
  prevItem: unknown,
  nextItem: unknown
): boolean {
  switch (policy) {
    case 'none':
      return false;
    case 'identity':
      return prevItem !== nextItem;
    case 'shallow-nested-ignored':
      return shallowChangedIgnoringObjects(prevItem, nextItem);
  }
}

/** Clone a cached template fragment and restore JS metadata properties via parallel walk. */
function cloneFragmentWithContext(
  template: DocumentFragment,
  ctx: Record<string, unknown>
): DocumentFragment {
  const clone = template.cloneNode(true) as DocumentFragment;
  restoreNodeMetadata(template, clone, ctx);
  return clone;
}

/**
 * Walk source and target trees in parallel, copying metadata from source to target.
 * `__pithyCtx` is set to the new `ctx` (not copied from source).
 */
function restoreNodeMetadata(
  source: Node,
  target: Node,
  ctx: Record<string, unknown>
): void {
  const src = nodeExpando(source);
  const tgt = nodeExpando(target);

  if (src.__pithyCtx !== undefined) tgt.__pithyCtx = ctx;
  if (src.__pithyNode !== undefined) tgt.__pithyNode = src.__pithyNode;
  if (src.__nodeId !== undefined) tgt.__nodeId = src.__nodeId;
  if (src.__slotName !== undefined) tgt.__slotName = src.__slotName;

  // Slot fallback factory captures context — recreate with new ctx
  const srcNode = src.__pithyNode;
  if (
    src.__fallbackFactory !== undefined &&
    srcNode?.fallbackChildren?.length
  ) {
    tgt.__fallbackFactory = () =>
      pithyTreeToDom(srcNode.fallbackChildren!, ctx);
  }

  // Walk children in parallel (cloneNode preserves child count/order)
  const srcChildren = source.childNodes;
  const tgtChildren = target.childNodes;
  for (let i = 0; i < srcChildren.length; i++) {
    restoreNodeMetadata(srcChildren[i], tgtChildren[i], ctx);
  }
  if (isTemplate(source) && isTemplate(target))
    restoreNodeMetadata(source.content, target.content, ctx);
}

function isTemplate(node: Node): node is HTMLTemplateElement {
  return (node as Element).localName === 'template' && 'content' in node;
}

// ── Interfaces ──

export type { ChildFactory };

export interface LoopItem {
  key: string;
  fragment: DocumentFragment | Element; // contains [start, ...content..., end]
  signals: LoopSignals;
  start: Comment;
  end: Comment;
  node?: PithyNode; // original AST node (for caching, diagnostics); absent in templateNodes path
  destroy: () => void;
}

export interface LoopManagerOptions<T> {
  anchor: Comment; // DOM anchor comment for the whole loop block
  trackByFn: (item: T, index: number) => string; // stable key selector
  parentCtx: Record<string, unknown>; // parent template context
  itemVar: string; // loop item var name (e.g., "item")
  indexVar?: string; // loop index var name (e.g., "i")
  countVar?: string; // count signal alias (default: "count")
  firstVar?: string; // first signal alias (default: "first")
  lastVar?: string; // last signal alias (default: "last")
  evenVar?: string; // even signal alias (default: "even")
  oddVar?: string; // odd signal alias (default: "odd")
  templateNodes?: PithyNode[]; // pre-parsed AST children for component-driven loops (e.g. <For>)
  itemFactory?: ChildFactory;
  /** The loop's tag (the `@for` element, or `For`), for diagnostics. */
  tag?: string;
}

export interface LoopManager<T = unknown> {
  update: (collection: T[], node?: PithyNode) => void;
  destroyAll: () => void;
}

/** @codexApi {"parent":"pithy.directive.loop-manager","name":"createLoopManager","stability":"stable","signature":"<T>(options: LoopManagerOptions<T>) => LoopManager<T>"} */
export function createLoopManager<T>({
  anchor,
  trackByFn,
  parentCtx,
  itemVar,
  indexVar,
  countVar,
  firstVar,
  lastVar,
  evenVar,
  oddVar,
  templateNodes,
  itemFactory,
  tag,
}: LoopManagerOptions<T>): LoopManager<T> {
  // Map of key -> LoopItem (stable across updates as long as key is stable)
  const items = new Map<string, LoopItem>();
  // Row keys in on-screen order. `items` keeps insertion order, which a
  // reorder leaves behind, and the DOM may be detached by teardown time.
  let order: string[] = [];
  let cachedNestedLoopNodes: PithyNode[] | null = null;
  let cachedTemplateFrag: DocumentFragment | null = null;

  /**
   * Update the loop to reflect the given collection:
   * - Diff keys (remove missing, add new).
   * - If churn is heavy: rebuild in a single batch (fast path).
   * - Else: compute minimal moves (LIS - Longest Increasing Subsequence), update signals, and reorder DOM ranges.
   */
  function update(collection: T[], node?: PithyNode): void {
    withinRender(() =>
      withBranchBoundary(anchor, () => updateNow(collection, node))
    );
  }

  function updateNow(collection: T[], node?: PithyNode): void {
    const liveParent = anchor.parentNode;

    // Flashing Policy
    const FLASH_ON_INSERT = true as const;
    const FLASH_ON_MOVE = false as const; // moves typically aren't "re-renders"
    const FLASH_ON_UPDATE: FlashUpdatePolicy = 'shallow-nested-ignored';

    // NOTE: We intentionally do NOT wrap the entire update() in batch().
    // createLoopItem builds DOM via pithyTreeToDom which creates reactive
    // effects. If those effects are deferred by an outer batch, the flush
    // can re-trigger the parent effect (in For.ts) causing infinite recursion.
    // Per-item batch() around signal updates is safe and sufficient.

    //  Key Diff
    // Copied by index: a hole gets the key `undefined`, so no later step skips
    // it, and an array subclass cannot reorder the keys with its own iterator.
    const mapped = collection.map((it, idx) => trackByFn(it, idx));
    const newKeys = Array.from({ length: mapped.length }, (_, i) => mapped[i]);
    const newKeySet = new Set(newKeys);

    // Dev-time guard for duplicate keys (can corrupt the map & DOM)
    if (import.meta.env?.DEV) {
      const seen = new Set<string>();
      for (const k of newKeys) {
        if (seen.has(k)) {
          console.warn(
            duplicateKeyMessage(
              k,
              node?.originalTagName ?? node?.tagName ?? tag
            ),
            { node, collection }
          );
        }
        seen.add(k);
      }
    }

    if (!liveParent) {
      for (const [key, loopItem] of items) {
        if (!newKeySet.has(key)) {
          loopItem.destroy();
          items.delete(key);
        }
      }
      newKeys.forEach((key, idx) => {
        const existing = items.get(key);
        if (existing)
          syncSignals(existing, collection[idx], idx, collection.length);
      });
      order = order.filter(k => items.has(k));
      return;
    }

    // Remove items that no longer exist
    let removedCount = 0;
    items.forEach((loopItem, key) => {
      if (!newKeySet.has(key)) {
        loopItem.destroy(); // unsubscribes + removes its DOM range
        items.delete(key);
        removedCount++;
      }
    });

    // Count additions
    const addedCount = newKeys.reduce(
      (acc, k) => acc + (items.has(k) ? 0 : 1),
      0
    );

    // Churn heuristic (how much of the list changed)
    const n = newKeys.length;
    const churn = (addedCount + removedCount) / Math.max(1, n);

    // Rebuild Fast-Path
    // For very heavy churn, a single rebuild is often faster than many moves.
    const REBUILD_THRESHOLD = 0.5;
    if (churn > REBUILD_THRESHOLD) {
      const batchFrag = document.createDocumentFragment();

      for (let idx = 0; idx < collection.length; idx++) {
        const key = newKeys[idx];
        const item = collection[idx];
        const existing = items.get(key);

        if (existing) {
          // Update item + positional signals in a single batch to avoid double effect firing
          const prev = syncSignals(existing, item, idx, collection.length);
          if (prev !== item && shouldFlashUpdate(FLASH_ON_UPDATE, prev, item)) {
            const el = firstElInRange(existing.start, existing.end);
            if (el) flashUpdate(el);
          }
          // Move entire range into the batchFrag fragment
          batchFrag.appendChild(collectRange(existing.start, existing.end));
        } else {
          // Create new item
          if (!node && !templateNodes && !itemFactory) continue;
          const created = createLoopItem(
            node,
            item,
            idx,
            collection.length,
            key
          );
          items.set(key, created);
          batchFrag.appendChild(created.fragment);
          if (FLASH_ON_INSERT) {
            const el = firstElInRange(created.start, created.end);
            if (el) flashUpdate(el);
          }
        }
      }

      // Insert everything at once before the anchor
      safeInsertBefore(liveParent, batchFrag, anchor);
      order = newKeys.filter(k => items.has(k));
      return;
    }

    // Minimal-Move Path (LIS)
    // Goal: only move items that are out of order (items in LIS keep their place).

    // Current DOM order of existing items (sort by document position)
    const existingItems = Array.from(items.values());
    existingItems.sort((a, b) => {
      const pos = a.start.compareDocumentPosition(b.start);
      // if a follows b, put b first (i.e., a after b => return 1)
      if (pos & Node.DOCUMENT_POSITION_FOLLOWING) return -1;
      return 1;
    });
    const oldOrder = existingItems.map(i => i.key);

    // Map key -> new position
    const newPos = new Map<string, number>();
    newKeys.forEach((k, i) => newPos.set(k, i));

    // Sequence of positions for old items that still exist
    const seq: number[] = [];
    const seqKeys: string[] = [];
    for (const k of oldOrder) {
      const p = newPos.get(k);
      if (p != null) {
        seq.push(p);
        seqKeys.push(k);
      }
    }

    // Compute LIS over positions and mark keys to keep (no move)
    const lisIdxs = lis(seq); // indices into seq[]
    const keep = new Set(lisIdxs.map(i => seqKeys[i]));

    // Reorder by iterating the new order backwards and inserting before a moving cursor
    let cursor: ChildNode = anchor;

    for (let idx = collection.length - 1; idx >= 0; idx--) {
      const item = collection[idx];
      const key = newKeys[idx];
      // The last item with a key wins, as in a rebuild.
      if (newPos.get(key) !== idx) continue;
      const existing = items.get(key);

      if (existing) {
        // Update item + positional signals in a single batch to avoid double effect firing
        const prev = syncSignals(existing, item, idx, collection.length);
        if (prev !== item && shouldFlashUpdate(FLASH_ON_UPDATE, prev, item)) {
          const el = firstElInRange(existing.start, existing.end);
          if (el) flashUpdate(el);
        }

        if (keep.has(key)) {
          // Already in good relative position, don't move; just advance cursor
          cursor = existing.start;
        } else {
          // Move the entire range right before the cursor
          const rangeFrag = collectRange(existing.start, existing.end);
          safeInsertBefore(liveParent, rangeFrag, cursor);
          if (FLASH_ON_MOVE) {
            const el = firstElInRange(existing.start, existing.end);
            if (el) flashUpdate(el);
          }
          cursor = existing.start;
        }
      } else {
        // New item: create and insert before cursor
        if (!node && !templateNodes && !itemFactory) continue;
        const created = createLoopItem(node, item, idx, collection.length, key);
        items.set(key, created);
        safeInsertBefore(liveParent, created.fragment, cursor);
        if (FLASH_ON_INSERT) {
          const el = firstElInRange(created.start, created.end);
          if (el) flashUpdate(el);
        }
        cursor = created.start;
      }
    }
    order = newKeys.filter(k => items.has(k));
  }

  function syncSignals(
    existing: LoopItem,
    item: T,
    idx: number,
    total: number
  ): T {
    const prev = untrack(existing.signals.itemSig) as T;
    batch(() => {
      if (prev !== item) existing.signals.itemSig.set(() => item); // the item can be a function
      updateLoopSignals(existing.signals, idx, total);
    });
    return prev;
  }

  /**
   * Create a new LoopItem:
   * - Build the item's DOM from the AST node and local ctx.
   * - Tag top-level elements with __pithyCtx (so events resolve nearest context).
   * - Cache & tag nested loop hosts to skip parent text-binding.
   * - Bind template directives first; then bind nested loops inside this item.
   * - Wrap the item range with [start..end] markers (for move/remove).
   */
  function createLoopItem(
    node: PithyNode | undefined,
    item: T,
    idx: number,
    total: number,
    key: string
  ): LoopItem {
    return createRoot(disposeRoot => buildLoopItem(disposeRoot));

    function buildLoopItem(disposeRoot: () => void): LoopItem {
      const signals = createLoopSignals(item, idx, total);
      const ctx = createLoopContext(
        parentCtx,
        signals,
        itemVar,
        indexVar,
        countVar,
        firstVar,
        lastVar,
        evenVar,
        oddVar
      );

      if (itemFactory) {
        const built = itemFactory(ctx);
        for (const n of Array.from(built.el.childNodes)) {
          if (n.nodeType === Node.ELEMENT_NODE) nodeExpando(n).__pithyCtx = ctx;
        }
        const { start, end } = createItemRange(key);
        const destroy = () => {
          built.destroy();
          disposeRoot();
          detachRange(start, end);
        };
        return {
          key,
          fragment: wrapInRange(start, built.el, end),
          signals,
          start,
          end,
          destroy,
        };
      }

      // 1) Build static DOM for this item
      let fragmentFromNode: DocumentFragment;

      if (!cachedTemplateFrag) {
        // First item: build template from AST once and cache it.
        // Use parentCtx so the cached template does not retain per-item signals.
        // restoreNodeMetadata replaces __pithyCtx with the real per-item ctx on each clone.
        if (templateNodes) {
          cachedTemplateFrag = pithyTreeToDom(templateNodes, parentCtx);
        } else {
          const nodeForRender = {
            ...node!,
            directives: { ...node!.directives },
          };
          delete nodeForRender.directives.for;
          // `track` keys the loop; it is not a prop (BUG-110).
          if (
            nodeForRender.isComponent &&
            nodeForRender.attrs?.track !== undefined
          ) {
            const { track: _track, ...attrs } = nodeForRender.attrs;
            nodeForRender.attrs = attrs;
          }
          cachedTemplateFrag = pithyTreeToDom([nodeForRender], parentCtx);
          markElementsAsLoopGenerated(cachedTemplateFrag, node!);
        }
        // Clone for this item (cache stays pristine)
        fragmentFromNode = cloneFragmentWithContext(cachedTemplateFrag, ctx);
      } else {
        // Subsequent items: clone cached DOM + restore metadata
        fragmentFromNode = cloneFragmentWithContext(cachedTemplateFrag, ctx);
      }

      // 2) Tag local context on top-level elements for nearest-ctx event resolution
      for (const n of Array.from(fragmentFromNode.childNodes)) {
        if (n.nodeType === Node.ELEMENT_NODE) nodeExpando(n).__pithyCtx = ctx;
      }

      // 3) Find nested loop nodes ONCE per AST source (cache on the node or in closure)
      const astChildren =
        templateNodes ?? (node?.isComponent ? [] : node!.children || []);
      const allNestedLoopNodes: PithyNode[] = templateNodes
        ? (cachedNestedLoopNodes ??= templateNodes.flatMap(tn => {
            // Include root template nodes that themselves carry @for
            // (findAllNestedLoopNodes skips the root, which is correct for
            // the directive path but misses top-level loops in templateNodes)
            const nested = findAllNestedLoopNodes(tn);
            if (tn.directives?.for) nested.unshift(tn);
            return nested;
          }))
        : ((node as PithyNode & { __nested?: PithyNode[] }).__nested ??=
            findAllNestedLoopNodes(node!));

      // 4) Build a data-pid => element map for this fragment and tag hosts to skip text-binding
      const pidMap = new Map<string, Element>();
      (fragmentFromNode as Element | DocumentFragment)
        .querySelectorAll?.('[data-pid]')
        .forEach(el => pidMap.set(el.getAttribute('data-pid')!, el as Element));

      for (const n of allNestedLoopNodes) {
        if (!n.nodeId) continue;
        const host = pidMap.get(n.nodeId);
        if (host) nodeExpando(host).__pithySkipText = true; // parent text binder must skip this subtree
      }

      // 5) Bind structural directives in the same order as compileTemplate
      const disposers: (() => void)[] = [];

      // 5a) Switch/case, then conditionals outside switch cases
      const structuralProcessedIds = bindSwitchCases(
        astChildren,
        fragmentFromNode,
        ctx,
        new Set<string>(),
        disposers
      );
      bindConditionals(
        astChildren,
        fragmentFromNode,
        ctx,
        structuralProcessedIds,
        disposers
      );

      // 5c) Bind nested loops (pass processedNodeIds to skip loops inside conditionals)
      const nestedLoopDisposers: (() => void)[] = [];
      bindForLoops(
        allNestedLoopNodes,
        fragmentFromNode,
        ctx,
        nestedLoopDisposers,
        structuralProcessedIds
      );
      disposers.push(...nestedLoopDisposers);

      // 5d) Bind template directives (text interpolations, events, etc.)
      bindTemplateDirectives(fragmentFromNode, ctx, disposers);
      orderByDocument(disposers);

      // 5e) Mark top-level elements to prevent parent from re-binding their text content
      for (const n of Array.from(fragmentFromNode.childNodes)) {
        if (n.nodeType === Node.ELEMENT_NODE) {
          nodeExpando(n).__pithySkipText = true;
        }
      }

      // 7) Wrap the whole item in [start..end] comments so we can move/remove it as a unit
      const { start, end } = createItemRange(key);
      const grouped = wrapInRange(start, fragmentFromNode, end);

      // 8) Cleanup function: unsubscribe effects/listeners and detach DOM range
      const destroy = () => {
        for (let i = disposers.length - 1; i >= 0; i--) disposers[i]();
        disposeRoot();
        detachRange(start, end);
      };

      return { key, fragment: grouped, node, signals, start, end, destroy };
    }
  }

  // Last row first.
  function destroyAll(): void {
    for (let i = order.length - 1; i >= 0; i--) {
      const item = items.get(order[i]);
      if (!item) continue;
      items.delete(order[i]);
      item.destroy();
    }
    items.forEach(item => item.destroy());
    items.clear();
    order = [];
  }

  return { update, destroyAll };
}

/**
 * O(n log n) Longest Increasing Subsequence.
 * Given an array of numbers `a`, returns the indices into `a` that form
 * a strictly increasing subsequence with maximal length.
 *
 * We use LIS on the sequence of "new positions" for existing items to minimize DOM moves:
 * - Items in the LIS are already in correct relative order and don't need to move.
 * - Only the remaining items are moved to their new positions.
 */
function lis(a: number[]): number[] {
  const res: number[] = []; // res[k] is the index i of the smallest tail of an increasing subsequence of length k+1
  const m: number[] = []; // m[i] points to predecessor index for i in the LIS

  for (let i = 0; i < a.length; i++) {
    // binary search in res to find the length of the LIS that a[i] can extend
    let lo = 0,
      hi = res.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (a[res[mid]] < a[i]) lo = mid + 1;
      else hi = mid;
    }

    // update res and predecessor
    if (lo === res.length) res.push(i);
    else res[lo] = i;

    m[i] = lo ? res[lo - 1] : -1;
  }

  // reconstruct LIS indices from res/m
  let k = res[res.length - 1];
  const out: number[] = [];
  for (let i = res.length - 1; i >= 0; i--) {
    out[i] = k;
    k = m[k];
  }
  return out;
}
