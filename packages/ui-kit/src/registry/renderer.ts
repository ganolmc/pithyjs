/** @codex { "id": "pithy.ui-kit.registry-renderer", "title": "Block-Graph Page Renderer", "category": "feature" } */

/**
 * Site-builder page renderer.
 *
 * Consumes a block-graph PageDef (the canonical JSON schema the site builder
 * produces) and renders it into a DOM container by walking the graph,
 * resolving each block from the component registry, and recursively
 * rendering children into the parent component's `[data-slot]` element.
 *
 * The JSON schema IS the contract — every consumer must produce the same
 * structure so the renderer can assemble pages deterministically.
 */

import { orderSlotNames } from '@pithyjs/shared';
import { createRoot } from '@pithyjs/signals';
import {
  getComponent,
  type ComponentFactory,
  type ComponentHandle,
  type ComponentMeta,
} from './index';

// ---------------------------------------------------------------------------
// Schema types — the site builder's canonical page format
// ---------------------------------------------------------------------------

/** @codexApi {"parent":"pithy.ui-kit.registry-renderer","name":"BlockDef","stability":"experimental","signature":"interface BlockDef"} */
export interface BlockDef {
  /** PIDL component id (e.g. "ui.hero-section") */
  type: string;
  /** Props passed to the component factory */
  props: Record<string, unknown>;
  /**
   * Named slots — each entry's value is an ordered list of child block IDs
   * projected into the component's `[data-slot="<name>"]` element.
   * Slot keys are iterated in canonical order: `'default'` first, then
   * remaining keys alphabetically.
   */
  slots?: Record<string, string[]>;
  /** Text content for leaf components (e.g. button label) */
  text?: string;
}

interface PageEntry {
  /** Unique page identifier */
  id: string;
  /** Page title */
  title: string;
  /** Ordered top-level block IDs that compose this page */
  blocks: string[];
}

/** @codexApi {"parent":"pithy.ui-kit.registry-renderer","name":"PageDef","stability":"experimental","signature":"interface PageDef"} */
export interface PageDef {
  /** Schema version identifier */
  schema: string;
  /** Human-readable page title */
  title?: string;
  /** Human-readable description */
  description?: string;
  /** Flat map of block ID → block definition */
  blocks: Record<string, BlockDef>;
  /** Page definitions referencing block IDs */
  pages: PageEntry[];
}

// ---------------------------------------------------------------------------
// Renderer
// ---------------------------------------------------------------------------

/**
 * Reports a block that produced no element, named. `onStatus` cannot serve this
 * purpose: it is a progress channel, several of its messages carry no block id,
 * and a caller reading its last note learns nothing about a child that failed
 * under a parent that rendered.
 */
/** @codexApi {"parent":"pithy.ui-kit.registry-renderer","name":"OnRenderFailure","stability":"experimental","signature":"type OnRenderFailure = (failure: { blockId: string; message: string }) => void"} */
export type OnRenderFailure = (failure: {
  blockId: string;
  message: string;
}) => void;

/** @codexApi {"parent":"pithy.ui-kit.registry-renderer","name":"ResolveProps","stability":"experimental","signature":"type ResolveProps = (blockId: string, props: Record<string, unknown>, meta: ComponentMeta) => Record<string, unknown>"} */
export type ResolveProps = (
  blockId: string,
  props: Record<string, unknown>,
  meta: ComponentMeta
) => Record<string, unknown>;

/**
 * Recursively render a single block and its children.
 *
 * Each slot's children are projected into the matching
 * `[data-slot="<name>"]` element. Slot iteration order is `'default'`
 * first, then remaining slot names alphabetically. The default slot
 * falls back to bare `[data-slot]` or the component root (DEV warning)
 * when no `[data-slot="default"]` exists; named slots that miss their
 * target are dropped with a DEV warning instead of silently falling back.
 *
 * @returns The rendered element, or null if the block could not be rendered.
 */
/** @codexApi {"parent":"pithy.ui-kit.registry-renderer","name":"renderBlock","stability":"experimental","signature":"(blockId: string, pageDef: PageDef, destroyers: Array<() => void>, onStatus?: (msg: string) => void, resolveProps?: ResolveProps, onFailure?: OnRenderFailure) => Promise<HTMLElement | DocumentFragment | null>","description":"Recursively render a single block and project slot children into matching [data-slot=name] elements ('default' first, then alphabetical); named-slot misses drop content with a DEV warning. resolveProps optionally transforms each block's props before the factory call (editor reactive binding). onFailure names every block in the subtree that produced no element, including children whose parent rendered without them."} */
export async function renderBlock(
  blockId: string,
  pageDef: PageDef,
  destroyers: Array<() => void>,
  onStatus?: (msg: string) => void,
  resolveProps?: ResolveProps,
  onFailure?: OnRenderFailure
): Promise<HTMLElement | DocumentFragment | null> {
  return renderBlockInternal(
    blockId,
    pageDef,
    destroyers,
    onStatus,
    new Set<string>(),
    resolveProps,
    onFailure
  );
}

async function renderBlockInternal(
  blockId: string,
  pageDef: PageDef,
  destroyers: Array<() => void>,
  onStatus: ((msg: string) => void) | undefined,
  visiting: Set<string>,
  resolveProps: ResolveProps | undefined,
  onFailure: OnRenderFailure | undefined
): Promise<HTMLElement | DocumentFragment | null> {
  // Every path that resolves null goes through this, so a caller is told which
  // block vanished rather than having to infer it from the last status note.
  const refuse = (message: string): null => {
    onStatus?.(message);
    onFailure?.({ blockId, message });
    return null;
  };
  if (visiting.has(blockId)) {
    return refuse(
      `Circular reference detected: block "${blockId}" is already being rendered`
    );
  }
  visiting.add(blockId);
  const block = pageDef.blocks[blockId];
  if (!block) {
    return refuse(`Block "${blockId}" not found in page definition`);
  }

  const meta = getComponent(block.type);
  if (!meta) {
    return refuse(`Component "${block.type}" not in registry`);
  }

  onStatus?.(`Loading "${meta.name}"...`);

  let mod: Record<string, unknown>;
  try {
    mod = await meta.load();
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (import.meta.env?.DEV) {
      console.warn(
        `[ui-kit/renderer] Component "${meta.id}" for block "${blockId}" failed to load:`,
        err
      );
    }
    return refuse(
      `Component "${meta.id}" for block "${blockId}" failed to load: ${message}`
    );
  }

  const factory = mod[meta.name];
  if (!factory) {
    return refuse(`Component "${meta.name}" export not found`);
  }

  if (typeof factory !== 'function') {
    if (import.meta.env?.DEV) {
      console.warn(
        `[ui-kit/renderer] Component "${meta.id}" export "${meta.name}" is not a component factory. Expected function, got "${typeof factory}".`
      );
    }
    return refuse(
      `Component "${meta.id}" export "${meta.name}" is not a component factory (expected function, got ${typeof factory})`
    );
  }

  // Separate `class` from props — it's not a component prop, it's a
  // template-level attribute the compiler normally handles.
  const { class: extraClass, ...componentProps } = block.props;

  // DEV: warn about prop keys not declared in the PIDL spec
  if (import.meta.env?.DEV) {
    const pidlPropNames = new Set(meta.pidl.props.map(p => p.name));
    for (const key of Object.keys(componentProps)) {
      if (!pidlPropNames.has(key)) {
        console.warn(
          `[ui-kit/renderer] Block "${blockId}" passes unknown prop "${key}" to "${meta.id}". Check PIDL spec for valid props.`
        );
      }
    }
  }

  let finalProps = componentProps;
  if (resolveProps) {
    try {
      finalProps = resolveProps(blockId, componentProps, meta);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (import.meta.env?.DEV) {
        console.warn(
          `[ui-kit/renderer] resolveProps for block "${blockId}" (${meta.id}) threw:`,
          err
        );
      }
      return refuse(
        `resolveProps for block "${blockId}" (${meta.id}) threw: ${message}`
      );
    }
  }

  const slots = block.slots;
  const hasSlots = !!slots && Object.keys(slots).length > 0;

  const childDestroyers: Array<() => void> = [];
  const slotEls = new Map<string, Node[]>();
  let injection: DocumentFragment | undefined;
  if (hasSlots) {
    for (const slotName of orderSlotNames(Object.keys(slots))) {
      const childIds = slots[slotName];
      if (!childIds || childIds.length === 0) continue;
      const rendered = await Promise.all(
        childIds.map(id => {
          const perChild: Array<() => void> = [];
          return renderBlockInternal(
            id,
            pageDef,
            perChild,
            onStatus,
            new Set(visiting),
            resolveProps,
            onFailure
          ).then(childEl => ({ childEl, perChild }));
        })
      );
      const els: Node[] = [];
      for (const { childEl, perChild } of rendered) {
        for (const dispose of perChild) childDestroyers.push(dispose);
        if (!childEl) continue;
        if (childEl instanceof DocumentFragment) {
          els.push(...Array.from(childEl.childNodes));
        } else {
          els.push(childEl);
        }
      }
      if (els.length > 0) {
        const slotMedia = meta.pidl.slots.find(s => s.name === slotName)?.media;
        if (slotMedia) {
          for (const el of els) {
            if (el instanceof HTMLElement)
              el.setAttribute('data-media-fit', slotMedia);
          }
        }
        slotEls.set(slotName, els);
      }
    }
    if (slotEls.size > 0) {
      injection = document.createDocumentFragment();
      for (const [slotName, els] of slotEls) {
        for (const el of els) {
          if (slotName === 'default') {
            injection.appendChild(el);
          } else {
            const tpl = document.createElement('template');
            tpl.setAttribute('data-slot', slotName);
            tpl.content.appendChild(el);
            injection.appendChild(tpl);
          }
        }
      }
    }
  }

  let handle: ComponentHandle;
  let disposeSetup: (() => void) | undefined;
  const globalScope = globalThis as {
    __pithyRenderingComponent?: boolean;
    __pithyProjectedChildren?: DocumentFragment;
  };
  const wasRendering = globalScope.__pithyRenderingComponent;
  const prevInjection = globalScope.__pithyProjectedChildren;
  globalScope.__pithyRenderingComponent = true;
  globalScope.__pithyProjectedChildren = injection;
  let injectionConsumed = false;
  try {
    handle = createRoot(disposeRoot => {
      disposeSetup = disposeRoot;
      return (factory as ComponentFactory)(finalProps);
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (import.meta.env?.DEV) {
      console.warn(
        `[ui-kit/renderer] Component "${meta.id}" for block "${blockId}" threw during render:`,
        err
      );
    }
    for (const dispose of childDestroyers) dispose();
    return refuse(
      `Component "${meta.id}" for block "${blockId}" threw during render: ${message}`
    );
  } finally {
    globalScope.__pithyRenderingComponent = wasRendering;
    injectionConsumed =
      injection != null && globalScope.__pithyProjectedChildren !== injection;
    globalScope.__pithyProjectedChildren = prevInjection;
  }
  const componentDestroy = handle.destroy;
  destroyers.push(
    disposeSetup
      ? () => {
          try {
            componentDestroy();
          } finally {
            disposeSetup?.();
          }
        }
      : componentDestroy
  );

  // Apply extra CSS classes (same as template `class="..."` attribute)
  if (
    extraClass &&
    typeof extraClass === 'string' &&
    handle.el instanceof HTMLElement
  ) {
    for (const cls of extraClass.split(/\s+/)) {
      if (cls) handle.el.classList.add(cls);
    }
  }

  // Text content projection — only for leaf blocks (no slots).
  if (block.text != null && !hasSlots && handle.el instanceof HTMLElement) {
    handle.el.appendChild(document.createTextNode(block.text));
  }

  if (injection && !injectionConsumed) {
    const root = handle.el instanceof HTMLElement ? handle.el : null;
    if (!root) {
      // The parent rendered, so `refuse` is wrong here — but its children are
      // dropped, which is the same thing from the canvas's point of view and
      // has to be named for each of them.
      const message = `Component "${meta.name}" is a DocumentFragment and cannot host children`;
      onStatus?.(message);
      for (const childIds of Object.values(slots ?? {})) {
        for (const childId of childIds)
          onFailure?.({ blockId: childId, message });
      }
      for (const dispose of childDestroyers) dispose();
      return handle.el;
    }
    projectRenderedSlots(root, slotEls, meta.id);
  }

  for (const dispose of childDestroyers) destroyers.push(dispose);
  return handle.el;
}

/**
 * Fallback projection for static-anchor components that don't consume the
 * construction-time injection: append each slot's pre-rendered children into
 * its `[data-slot="<name>"]` element. `slotEls` is already in canonical order.
 *
 * Slot target resolution per slot:
 *   - `'default'` slot: `[data-slot="default"]` first, then bare `[data-slot]`
 *     (attribute present with no value or empty string), then component root
 *     with a DEV warning.
 *   - Named slot `'foo'`: `[data-slot="foo"]` (root first, then descendants).
 *     If absent, emit a DEV warning and skip projection — content vanishes
 *     loudly rather than silently leaking into the default slot.
 */
function projectRenderedSlots(
  root: HTMLElement,
  slotEls: Map<string, Node[]>,
  componentId: string
): void {
  for (const [slotName, els] of slotEls) {
    const target = resolveSlotTarget(root, slotName, componentId);
    if (!target) continue;
    for (const el of els) target.appendChild(el);
  }
}

/**
 * Resolve the DOM element for a slot, or `null` if the slot has no target
 * and content should be dropped (named-slot miss). The default slot has a
 * root-fallback path; named slots do not.
 */
function resolveSlotTarget(
  root: HTMLElement,
  slotName: string,
  componentId: string
): HTMLElement | null {
  if (slotName === 'default') {
    // 1. [data-slot="default"]
    const namedDefault = root.matches('[data-slot="default"]')
      ? root
      : root.querySelector('[data-slot="default"]');
    if (namedDefault instanceof HTMLElement) {
      return namedDefault;
    }

    // 2. Bare [data-slot] (attribute with no value or value === "")
    // Note: `root.matches('[data-slot=""]')` does NOT match `<div data-slot>`
    // — we need to inspect the attribute value explicitly.
    if (
      root.hasAttribute('data-slot') &&
      root.getAttribute('data-slot') === ''
    ) {
      return root;
    }
    const bareDescendants = root.querySelectorAll('[data-slot]');
    for (const el of Array.from(bareDescendants)) {
      if (el instanceof HTMLElement && el.getAttribute('data-slot') === '') {
        return el;
      }
    }

    // 3. Component root fallback.
    if (import.meta.env?.DEV) {
      console.warn(
        `[ui-kit/renderer] "${componentId}" has no [data-slot="default"] — projecting into component root.`
      );
    }
    return root;
  }

  // Named slot: root first, then descendants. No fallback.
  const escaped = CSS.escape(slotName);
  const selector = `[data-slot="${escaped}"]`;
  const named = root.matches(selector) ? root : root.querySelector(selector);
  if (named instanceof HTMLElement) {
    return named;
  }

  if (import.meta.env?.DEV) {
    console.warn(
      `[ui-kit/renderer] "${componentId}" has no [data-slot="${slotName}"] — slot content not projected.`
    );
  }
  return null;
}

/**
 * Render a full page from a PageDef.
 *
 * Renders all root blocks in parallel, then appends them to the
 * container in the page's declared block order. `resolveProps` is applied
 * to every block, as in {@link renderBlock}.
 *
 * @returns Array of destroy functions for all rendered components
 *   (parents before children). Callers should invoke in reverse order
 *   for child-first teardown.
 */
/** @codexApi {"parent":"pithy.ui-kit.registry-renderer","name":"renderPage","stability":"experimental","signature":"(pageDef: PageDef, pageId: string, container: HTMLElement, onStatus?: (msg: string) => void, resolveProps?: ResolveProps) => Promise<Array<() => void>>"} */
export async function renderPage(
  pageDef: PageDef,
  pageId: string,
  container: HTMLElement,
  onStatus?: (msg: string) => void,
  resolveProps?: ResolveProps
): Promise<Array<() => void>> {
  const page = pageDef.pages.find(p => p.id === pageId);
  if (!page) {
    onStatus?.(`Page "${pageId}" not found`);
    return [];
  }

  // Each root block gets its own destroyers array so parallel rendering
  // doesn't interleave destroy functions from different subtrees.
  // After all blocks resolve, we concatenate in declared block order —
  // this guarantees "parents before children" within each subtree.
  const entries = await Promise.all(
    page.blocks.map(async blockId => {
      const blockDestroyers: Array<() => void> = [];
      const el = await renderBlock(
        blockId,
        pageDef,
        blockDestroyers,
        onStatus,
        resolveProps
      );
      return { blockId, el, blockDestroyers };
    })
  );

  const destroyers: Array<() => void> = [];
  for (const { blockId, el, blockDestroyers } of entries) {
    if (el) {
      container.appendChild(el);
      onStatus?.(`"${blockId}" mounted`);
    }
    destroyers.push(...blockDestroyers);
  }

  return destroyers;
}
