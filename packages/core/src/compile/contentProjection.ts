/** @codex
{
  "id": "pithy.feature.content-projection",
  "title": "Content Projection System",
  "category": "feature"
}
*/

import {
  PithyNode,
  duplicateSlotMessage,
  sharedSlotMessage,
  sharedSlots,
  undeclaredSlotMessage,
} from '@pithyjs/compiler';
import { pithyTreeToDom } from './pithyTreeToDom';
import { bindStructuralDirectives } from './compileTemplate';
import { isDeferSlot, nodeExpando } from './nodeExpando';
import {
  bindErrorBoundary,
  insertBesideHidden,
  withSlotBoundary,
  isHiddenByBoundary,
} from './binds/bindErrorBoundary';
import { pithyGlobals } from '../types/globals';
import { trimBlankEdges } from './trimBlankEdges';
import { withinRender } from './ssrCrashes';

/**
 * SlotMap contains renderer functions for each slot name.
 * Each entry is a factory that returns a DocumentFragment of the slot's content.
 */
export type SlotMap = Map<
  string,
  (disposers?: (() => void)[], anchor?: Node) => DocumentFragment
>;

/**
 * SlotDef describes a slot anchor and its fallback content
 */
export type FallbackFactory = () => HTMLElement | DocumentFragment | undefined;

export interface SlotDef {
  name: string;
  anchor: Comment;
  fallbackFactory?: FallbackFactory;
}

interface ProjectionExpando {
  __slotName?: string;
  __fallbackFactory?: FallbackFactory;
  __projectionProcessed?: boolean;
  __projectedContent?: boolean;
}

function expando(node: Node): ProjectionExpando {
  return node as Node & ProjectionExpando;
}

const outerSlotMaps = new WeakMap<SlotMap, SlotMap>();
const slotMapTags = new WeakMap<SlotMap, string>();
const slotMapOwners = new WeakMap<SlotMap, object>();
let warnedDuplicates = new WeakMap<object, Set<string>>();

/** Records the component tag `slotMap` fills, and the component, for DEV warnings. */
/** @codexApi {"parent":"pithy.feature.content-projection","name":"nameSlotMap","stability":"internal","signature":"(slotMap: SlotMap, tag: string, owner?: object) => void"} */
export function nameSlotMap(
  slotMap: SlotMap,
  tag: string,
  owner?: object
): void {
  slotMapTags.set(slotMap, tag);
  if (owner) slotMapOwners.set(slotMap, owner);
}

/**
 * DEV: warns once per component and slot name that a later `<slot>` gets no
 * content. Without a known component, once per `instance` (one render).
 */
/** @codexApi {"parent":"pithy.feature.content-projection","name":"warnDuplicateSlot","stability":"internal","signature":"(slotMap: SlotMap | undefined, name: string, instance: object) => void"} */
export function warnDuplicateSlot(
  slotMap: SlotMap | undefined,
  name: string,
  instance: object
): void {
  const key = (slotMap && slotMapOwners.get(slotMap)) ?? instance;
  let names = warnedDuplicates.get(key);
  if (!names) warnedDuplicates.set(key, (names = new Set()));
  if (names.has(name)) return;
  names.add(name);
  const tag = (slotMap && slotMapTags.get(slotMap)) ?? 'component';
  console.warn(`[PithyJS] ${duplicateSlotMessage(tag, name)}`);
}

/** Test hook: lets each test see its first duplicate-slot warning. */
/** @codexApi {"parent":"pithy.feature.content-projection","name":"resetDuplicateSlotWarnings","stability":"internal","signature":"() => void"} */
export function resetDuplicateSlotWarnings(): void {
  warnedDuplicates = new WeakMap();
}

const declaredSlots = new WeakMap<SlotMap, Set<string>>();
const seenSlotMaps = new WeakSet<SlotMap>();
const unknownSlotMaps = new WeakSet<SlotMap>();
let warnedUndeclared = new WeakMap<object, Set<string>>();

/**
 * DEV: records `names` as slots the component that `slotMap` fills renders,
 * and that its template or children were looked at, which is what lets
 * `warnUndeclaredSlots` check the rest.
 */
/** @codexApi {"parent":"pithy.feature.content-projection","name":"declareSlotNames","stability":"internal","signature":"(slotMap: SlotMap | undefined, names: Iterable<string>) => void"} */
export function declareSlotNames(
  slotMap: SlotMap | undefined,
  names: Iterable<string>
): void {
  if (!slotMap) return;
  let declared = declaredSlots.get(slotMap);
  if (!declared) declaredSlots.set(slotMap, (declared = new Set()));
  for (const name of names) declared.add(name);
  seenSlotMaps.add(slotMap);
}

/**
 * DEV: a template rendered for `slotMap` without its `<slot>` list, as an
 * older plugin's build or a precompiled library does. `warnUndeclaredSlots`
 * then stays silent for the map, whatever else declared names for it.
 */
/** @codexApi {"parent":"pithy.feature.content-projection","name":"markSlotsUnknown","stability":"internal","signature":"(slotMap: SlotMap | undefined) => void"} */
export function markSlotsUnknown(slotMap: SlotMap | undefined): void {
  if (slotMap) unknownSlotMaps.add(slotMap);
}

/**
 * Declares slot names a component reads from its children by hand, such as
 * `slot="fallback"`, so DEV does not report content addressed to them as
 * having nowhere to go, and marks its children as read, so DEV reports the
 * rest. With no names, it only marks them read. Call it during render, before
 * `captureChildren()`, which clears the context it reads. A no-op outside DEV
 * or a render.
 *
 * @param names - The `slot="…"` values the component handles itself
 */
/** @codexApi {"parent":"pithy.feature.content-projection","name":"declareSlots","stability":"experimental","signature":"(...names: string[]) => void"} */
export function declareSlots(...names: string[]): void {
  if (import.meta.env?.DEV)
    declareSlotNames(pithyGlobals().__pithyComponentContext?.__slotMap, names);
}

/**
 * DEV: warns once per component and slot name for content in `slotMap`
 * addressed to a named slot its component never declared. Silent for a
 * component whose template and children were never looked at, or whose
 * template rendered without its `<slot>` list.
 */
/** @codexApi {"parent":"pithy.feature.content-projection","name":"warnUndeclaredSlots","stability":"internal","signature":"(slotMap: SlotMap) => void"} */
export function warnUndeclaredSlots(slotMap: SlotMap): void {
  if (!seenSlotMaps.has(slotMap) || unknownSlotMaps.has(slotMap)) return;
  const declared = declaredSlots.get(slotMap);
  const tag = slotMapTags.get(slotMap) ?? 'component';
  const key = slotMapOwners.get(slotMap) ?? slotMap;
  let warned = warnedUndeclared.get(key);
  if (!warned) warnedUndeclared.set(key, (warned = new Set()));
  for (const name of slotMap.keys()) {
    if (name === '' || declared?.has(name) || warned.has(name)) continue;
    warned.add(name);
    console.warn(`[PithyJS] ${undeclaredSlotMessage(tag, name)}`);
  }
}

/** Test hook: lets each test see its first undeclared-slot warning. */
/** @codexApi {"parent":"pithy.feature.content-projection","name":"resetUndeclaredSlotWarnings","stability":"internal","signature":"() => void"} */
export function resetUndeclaredSlotWarnings(): void {
  warnedUndeclared = new WeakMap();
}

/** @codexApi {"parent":"pithy.feature.content-projection","name":"slotMapOf","stability":"internal","signature":"(ctx: Record<string, unknown>) => SlotMap | undefined"} */
export function slotMapOf(ctx: Record<string, unknown>): SlotMap | undefined {
  return ('__slotMap' in ctx ? ctx.__slotMap : undefined) as
    | SlotMap
    | undefined;
}

/**
 * The slot map of the template the children behind `slotMap` were written in:
 * what a `<slot>` among those children receives.
 */
/** @codexApi {"parent":"pithy.feature.content-projection","name":"outerSlotMap","stability":"internal","signature":"(slotMap: SlotMap | undefined) => SlotMap | undefined"} */
export function outerSlotMap(
  slotMap: SlotMap | undefined
): SlotMap | undefined {
  return slotMap && outerSlotMaps.get(slotMap);
}

/** Records `ctx`'s slot map as what a `<slot>` among `slotMap`'s children receives. */
/** @codexApi {"parent":"pithy.feature.content-projection","name":"linkOuterSlotMap","stability":"internal","signature":"(slotMap: SlotMap, ctx: Record<string, unknown>) => void"} */
export function linkOuterSlotMap(
  slotMap: SlotMap,
  ctx: Record<string, unknown>
): void {
  const outer = slotMapOf(ctx);
  if (outer) outerSlotMaps.set(slotMap, outer);
}

/** @codexApi {"parent":"pithy.feature.content-projection","name":"collectSlotMap","stability":"stable","signature":"(children: PithyNode[], parentContext: Record<string, any>, host?: Element, owner?: object) => SlotMap"} */
export function collectSlotMap(
  children: PithyNode[],
  parentContext: Record<string, unknown>,
  host?: Element,
  owner?: object
): SlotMap {
  const slotMap: SlotMap = new Map();
  const slotGroups = new Map<string, PithyNode[]>();
  linkOuterSlotMap(slotMap, parentContext);
  const outer = slotMapOf(parentContext);

  // Group children by slot attribute
  for (const child of children) {
    const slotName = child.directives?.slot || ''; // default slot if no slot attribute

    if (!slotGroups.has(slotName)) {
      slotGroups.set(slotName, []);
    }
    slotGroups.get(slotName)!.push(child);
  }
  const defaultSlot = slotGroups.get('');
  if (defaultSlot) {
    const content = trimBlankEdges(defaultSlot, node =>
      node.type === 'text' ? (node.textContent ?? '') : null
    );
    if (content.length) slotGroups.set('', content);
    else slotGroups.delete('');
  }

  if (import.meta.env?.DEV) {
    const tag =
      (host && nodeExpando(host).__pithyNode?.originalTagName) ??
      host?.localName ??
      'component';
    nameSlotMap(slotMap, tag, owner);
    for (const name of sharedSlots(children))
      console.warn(`[PithyJS] ${sharedSlotMessage(tag, name)}`);
  }

  // Create renderer functions for each slot group.
  // NOTE: We intentionally do NOT cache or clone DocumentFragments here.
  // Using fragment caching + cloneNode(true) would strip custom JS properties
  // like __pithyCtx that binders rely on to resolve projected content
  // expressions (including interpolation, [class], and [attr] bindings)
  // against the *parent* component's context.
  //
  // This behavior is relied upon by regression tests that exercise projected
  // nodes containing such bindings; changing this to reuse or clone
  // fragments will cause those tests to fail and break content projection.
  // pithyTreeToDom is cheap (just creates DOM nodes), so recreating is fine.

  for (const [slotName, nodes] of slotGroups) {
    // Capture nodes and context in closure for stable reference
    const capturedNodes = nodes;
    const capturedContext = parentContext;

    const render = (
      disposers: (() => void)[] = [],
      at?: Node
    ): DocumentFragment => {
      if (import.meta.env?.DEV && pithyGlobals().PITHY_DEBUG_PROJECTION) {
        console.log(
          `[PithyJS:Projection] Rendering slot "${slotName}" with ${capturedNodes.length} nodes`
        );
      }

      const fragment = pithyTreeToDom(capturedNodes, capturedContext);
      // As the AOT renderer does: a branch in the content then finds a boundary
      // the receiver wraps its `<slot>` in.
      withSlotBoundary(at, host, () =>
        withinRender(() => {
          bindStructuralDirectives(
            capturedNodes,
            fragment,
            capturedContext,
            disposers
          );
          bindErrorBoundary(fragment, capturedContext, disposers);
          return fragment;
        })
      );
      // A `<slot>` passed through: the receiving component has already looked for its slots.
      const passed = extractSlotDefs(fragment);
      if (passed.length) mountProjection(passed, outer ?? new Map(), disposers);
      nodeExpando(fragment).__pithyCtx = capturedContext;
      return fragment;
    };

    slotMap.set(slotName, render);
  }

  if (import.meta.env?.DEV && pithyGlobals().PITHY_DEBUG_PROJECTION) {
    console.log(
      `[PithyJS:Projection] Collected SlotMap with slots:`,
      Array.from(slotMap.keys())
    );
  }
  return slotMap;
}

/** @codexApi {"parent":"pithy.feature.content-projection","name":"extractSlotDefs","stability":"stable","signature":"(fragment: DocumentFragment) => SlotDef[]"} */
export function extractSlotDefs(fragment: DocumentFragment): SlotDef[] {
  const slotDefs: SlotDef[] = [];
  const walker = document.createTreeWalker(fragment, NodeFilter.SHOW_COMMENT, {
    acceptNode: node => {
      const comment = node as Comment;
      return comment.textContent?.startsWith('slot:')
        ? NodeFilter.FILTER_ACCEPT
        : NodeFilter.FILTER_REJECT;
    },
  });

  let node: Comment | null;
  while ((node = walker.nextNode() as Comment | null)) {
    // Inside a component tag, the slot is that component's content to place.
    if (inComponentTag(node)) continue;
    const slotName = expando(node).__slotName || '';
    const fallbackFactory = expando(node).__fallbackFactory;

    slotDefs.push({
      name: slotName,
      anchor: node,
      fallbackFactory,
    });
  }

  if (import.meta.env?.DEV && pithyGlobals().PITHY_DEBUG_PROJECTION) {
    console.log(
      `[PithyJS:Projection] Extracted ${slotDefs.length} slot definitions`
    );
  }
  return slotDefs;
}

/** Whether `node` is inside content a `<slot>` projected. */
/** @codexApi {"parent":"pithy.feature.content-projection","name":"inProjectedContent","stability":"internal","signature":"(node: Node) => boolean"} */
export function inProjectedContent(node: Node): boolean {
  for (let n: Node | null = node; n; n = n.parentNode)
    if (expando(n).__projectedContent) return true;
  return false;
}

function inComponentTag(node: Node): boolean {
  for (let el = node.parentElement; el; el = el.parentElement)
    if (nodeExpando(el).__pithyNode?.isComponent) return true;
  return false;
}

/** @codexApi {"parent":"pithy.feature.content-projection","name":"mountProjection","stability":"stable","signature":"(slotDefs: SlotDef[], slotMap: SlotMap, disposers: (() => void)[]) => void"} */
export function mountProjection(
  slotDefs: SlotDef[],
  slotMap: SlotMap,
  disposers: (() => void)[]
): void {
  // A slot's content is rendered and then inserted: one render transaction.
  withinRender(() => mountSlots(slotDefs, slotMap, disposers));
}

function mountSlots(
  slotDefs: SlotDef[],
  slotMap: SlotMap,
  disposers: (() => void)[]
): void {
  // As in the HTML spec, only the first slot of a name receives content.
  const filled = new Set<string>();
  for (const slotDef of slotDefs) {
    const { name, anchor, fallbackFactory } = slotDef;

    // Skip if this slot has already been processed
    if (expando(anchor).__projectionProcessed) {
      continue;
    }

    // Mark this slot as processed to prevent multiple passes
    expando(anchor).__projectionProcessed = true;

    const later = filled.has(name);
    filled.add(name);
    if (later && import.meta.env?.DEV)
      warnDuplicateSlot(slotMap, name, slotMap);
    const renderer = later ? undefined : slotMap.get(name);

    const parent = anchor.parentNode;
    // A crash in an earlier slot can have hidden this anchor behind a fallback.
    if (!parent && !isHiddenByBoundary(anchor)) {
      if (import.meta.env?.DEV) {
        console.warn(
          `[ContentProjection] Slot anchor "${name}" has no parent node - skipping`
        );
      }
      continue;
    }

    // Determine which content to render
    let contentFragment: HTMLElement | DocumentFragment | null = null;
    let isProjectedContent = false;

    if (renderer) {
      // Use projected content
      contentFragment = renderer(disposers, anchor);
      isProjectedContent = true;
      if (import.meta.env?.DEV && pithyGlobals().PITHY_DEBUG_PROJECTION) {
        console.log(
          `[PithyJS:Projection] Mounting projected content for slot "${name}"`
        );
      }
    } else if (fallbackFactory) {
      // Use fallback content
      contentFragment = fallbackFactory() ?? null;
      const slotNode = nodeExpando(anchor).__pithyNode;
      if (
        contentFragment instanceof DocumentFragment &&
        slotNode?.fallbackChildren
      ) {
        const fallbackCtx = nodeExpando(anchor).__pithyCtx ?? {};
        const fallbackFragment = contentFragment;
        const fallbackNodes = slotNode.fallbackChildren;
        withinRender(() => {
          bindStructuralDirectives(
            fallbackNodes,
            fallbackFragment,
            fallbackCtx,
            disposers
          );
          bindErrorBoundary(fallbackFragment, fallbackCtx, disposers);
        });
      }
      if (import.meta.env?.DEV && pithyGlobals().PITHY_DEBUG_PROJECTION) {
        console.log(
          `[PithyJS:Projection] Mounting fallback content for slot "${name}"`
        );
      }
    } else {
      // No content to mount
      if (import.meta.env?.DEV && pithyGlobals().PITHY_DEBUG_PROJECTION) {
        console.log(`[PithyJS:Projection] No content for slot "${name}"`);
      }
      continue;
    }

    // Validate content
    if (!contentFragment || contentFragment.childNodes.length === 0) {
      if (import.meta.env?.DEV && pithyGlobals().PITHY_DEBUG_PROJECTION) {
        console.log(
          `[PithyJS:Projection] Empty content for slot "${name}" - skipping`
        );
      }
      continue;
    }

    // CRITICAL: Collect nodes BEFORE inserting into DOM (for cleanup tracking)
    // Once inserted, the fragment's childNodes will be empty
    const nodesToInsert: Node[] = Array.from(contentFragment.childNodes);

    // Mark nodes for tracking
    for (const node of nodesToInsert) {
      expando(node).__projectedContent = isProjectedContent;
      expando(node).__slotName = name;
      if (isDeferSlot(name)) nodeExpando(node).__pithySlotRole = name;
    }

    // Find and remove any existing content for this slot
    const existingNodes: Node[] = [];
    let current = anchor.nextSibling;

    while (current) {
      // Stop if we hit another slot anchor
      if (
        current.nodeType === Node.COMMENT_NODE &&
        (current as Comment).textContent?.startsWith('slot:')
      ) {
        break;
      }

      // A sibling no projection marked is the component's own markup.
      const meta = expando(current);
      if (meta.__projectedContent === undefined || meta.__slotName !== name) {
        break;
      }
      existingNodes.push(current);

      current = current.nextSibling;
    }

    // Simple diffing: only replace if content appears different
    // Compare node count and types as a basic heuristic
    const shouldReplace =
      existingNodes.length !== nodesToInsert.length ||
      existingNodes.some(
        (node, i) => node.nodeType !== nodesToInsert[i]?.nodeType
      );

    if (!shouldReplace && existingNodes.length > 0) {
      if (import.meta.env?.DEV && pithyGlobals().PITHY_DEBUG_PROJECTION) {
        console.log(
          `[PithyJS:Projection] Content for slot "${name}" unchanged - skipping replacement`
        );
      }
      continue;
    }

    // Remove existing content
    for (const node of existingNodes) {
      if (node.parentNode) {
        node.parentNode.removeChild(node);
      }
    }

    // Insert new content after the anchor comment
    if (!insertBesideHidden(anchor, contentFragment))
      parent?.insertBefore(contentFragment, anchor.nextSibling);

    // Track cleanup - remove projected nodes when component unmounts
    disposers.push(() => {
      for (const node of nodesToInsert) {
        if (node.parentNode) {
          node.parentNode.removeChild(node);
        }
      }
      if (import.meta.env?.DEV && pithyGlobals().PITHY_DEBUG_PROJECTION) {
        console.log(`[PithyJS:Projection] Cleaned up slot "${name}"`);
      }
    });

    if (import.meta.env?.DEV && pithyGlobals().PITHY_DEBUG_PROJECTION) {
      console.log(
        `[PithyJS:Projection] Successfully mounted ${nodesToInsert.length} nodes for slot "${name}"`
      );
    }
  }

  // DEV: Validate slot usage
  // NOTE: We intentionally do NOT warn about unmatched projected slots here.
  // When a component uses @if/@else with different <slot> elements in each
  // branch (e.g., Show has <slot> in @if and <slot name="fallback"> in @else),
  // the currently-rendered branch may not include all slot targets. The
  // projected "fallback" content is legitimate — it will be mounted when
  // the @else branch activates. Warnings here would be false positives
  // and fire repeatedly on every reactive toggle.
  // warnUndeclaredSlots checks against the whole template after the component returns.
}
