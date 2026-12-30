import { createRoot } from '@pithyjs/signals';
import { compileExpression } from '../../compile/compileExpression';
import { watchSignal } from '../../compile/watchSignal';
import { isSSRMode } from '../../compile/ssrMode';
import { isDeferSlot, nodeExpando } from '../../compile/nodeExpando';
import {
  adoptFallbackRoot,
  boundaryTaking,
  setBoundaryError,
} from '../../compile/binds/bindErrorBoundary';
import {
  DEFAULT_LAZY_TIMEOUT,
  nativeTags,
  type LoadingPriority,
  type DeferTrigger,
} from '@pithyjs/compiler';
import { isLazyHandle, type LazyHandle } from '../lazy';
import {
  observeVisibilityOnce,
  DEFAULT_VISIBILITY_MARGIN,
} from '@pithyjs/shared';
import type { DeferDesc, BindingContext } from './types';
import { nearestCtx } from './helpers';
import { applyComponent } from './applyComponent';
import {
  deferCondition,
  loadWithTimeout,
  nextDeferId,
  scheduleByPriority,
} from '../deferHelpers';
import { setHidden } from '../../compile/binds/bindBoundAttributes';

// ─── Defer directive handler ──────────────────────────────────────────────────

// A fallback's own display belongs to its boundary, so in the browser its
// `@defer` works on an inner element: the pending state stays in the fallback.
function deferHost(element: HTMLElement): HTMLElement {
  if (!element.hasAttribute('data-fallback')) return element;
  const host = document.createElement('div');
  host.append(...Array.from(element.childNodes));
  element.append(host);
  nodeExpando(element).__pithyDeferInner = host;
  return host;
}

/**
 * The roots in `host` written for the slot `name`, not those of a nested
 * `@defer` or component. What a nested `@defer` shows counts as its host.
 */
function slotRoots(host: Node, name: string): Node[] {
  return Array.from(host.childNodes).flatMap(node => {
    const at = nodeExpando(node).__pithyDeferOf ?? node;
    const x = nodeExpando(at);
    const slot = x.__pithySlotRole ?? (at as Element).getAttribute?.('slot');
    if (slot === name) return [node];
    // The other slot's content is its own.
    return isDeferSlot(slot) ||
      x.__pithyTagSlot !== undefined ||
      x.__pithyDeferHost
      ? []
      : slotRoots(node, name);
  });
}

const isBlank = (node: Node): boolean =>
  node.nodeType === Node.COMMENT_NODE ||
  (node.nodeType === Node.TEXT_NODE && !node.textContent?.trim()) ||
  (!!nodeExpando(node).__pithyLiveSlot &&
    Array.from(node.childNodes).every(isBlank));

/** Whether a slot root can show something later: a comment can anchor a branch or loop. */
const isLive = (node: Node): boolean =>
  node.nodeType === Node.COMMENT_NODE ||
  !!nodeExpando(node).__pithyLiveSlot ||
  (node.nodeType === Node.TEXT_NODE &&
    nodeExpando(node).__pithyTagSlot !== undefined);

const CELL = /^t[dh]$/;
const TABLE_PART = /^(?:table|caption|thead|tbody|tfoot|tr|td|th)$/;
/** What the parser moves out of a cell or a caption. */
const NOT_IN_CELL = /^(?:caption|col|colgroup|thead|tbody|tfoot|tr|td|th)$/;

/** Tags whose start ends an open element of the same group when parsed. */
const SIBLINGS = [
  CELL,
  /^t(?:head|body|foot)$/,
  /^d[dt]$/,
  /^h[1-6]$/,
  /^tr$/,
  /^caption$/,
  /^p$/,
  /^li$/,
  /^option$/,
  /^button$/,
  /^a$/,
];

const sameKind = (a: string, b: string): boolean =>
  SIBLINGS.some(tag => tag.test(a) && tag.test(b));

const LIST_ITEM = /^(?:li|d[dt]|option)$/;

/** Whether `node` has, outside a list or table of its own, a tag that ends `host` when parsed. */
function endsHost(host: Element, node: Node): boolean {
  if (node.nodeType !== Node.ELEMENT_NODE) return false;
  const tag = host.localName;
  const own = LIST_ITEM.test(tag) ? 'ul,ol,menu,dl,table' : 'table';
  return [node as Element, ...(node as Element).querySelectorAll('*')].some(
    el => {
      if (
        !sameKind(tag, el.localName) &&
        !(CELL.test(tag) && NOT_IN_CELL.test(el.localName)) &&
        !(tag === 'p' && ENDS_PARAGRAPH.test(el.localName))
      )
        return false;
      const list = el.parentElement?.closest(own);
      return !list || !node.contains(list);
    }
  );
}

/**
 * Makes what a placeholder rendered the `@fallback` in place of its `@defer`
 * host, when the parser would end the host at it and show it outside.
 */
function replaceFallback(host: HTMLElement, nodes: Node[]): Element[] | null {
  const tag = host.localName;
  const roots = nodes.filter(node => !isBlank(node));
  const isPart = TABLE_PART.test(tag);
  const moves = (node: Node) =>
    sameKind(tag, (node as Element).localName ?? '') ||
    // A block in a paragraph only warns.
    (!isPart && tag !== 'p' && endsHost(host, node));
  // Several table parts get a table of their own.
  if ((isPart && roots.length > 1) || !roots.some(moves)) return null;
  const placed: HTMLElement[] = [];
  let group: HTMLElement | null = null;
  for (const node of nodes) {
    if (moves(node)) {
      group = null;
      placed.push(node as HTMLElement);
    } else if (group) group.append(node);
    else if (!isBlank(node)) {
      group = document.createElement(LIST_ITEM.test(tag) ? tag : 'span');
      placed.push(group);
      group.append(node);
    }
  }
  nodeExpando(placed[0]).__pithyFallbackRoots = placed;
  adoptFallbackRoot(host, [placed[0]]);
  host.removeAttribute('data-fallback');
  host.before(...placed);
  belongTo(host, placed);
  return placed;
}

/** `nodes` for a cell or a caption, with table parts put in a table of their own. */
function fitInCell(nodes: Node[]): Node[] {
  const out: Node[] = [];
  const tables: [Element, Node[]][] = [];
  let run: Node[] | null = null;
  for (const node of nodes) {
    const isPart = NOT_IN_CELL.test((node as Element).localName ?? '');
    if (!isPart && !(run && isBlank(node))) {
      run = null;
      out.push(node);
      continue;
    }
    if (!run) {
      const table = document.createElement('table');
      node.parentNode?.insertBefore(table, node);
      out.push(table);
      tables.push([table, (run = [])]);
    }
    run.push(node);
  }
  for (const [table, parts] of tables) table.append(...fitIn('table', parts));
  return out;
}

/** Groups `nodes` in an element to put beside `host`; only a table part may sit beside one. */
function wrapFor(host: Element, nodes: Node[]): HTMLElement {
  const tag = TABLE_PART.test(host.localName) ? host.localName : 'span';
  const wrapper = document.createElement(tag);
  nodes[0]?.parentNode?.insertBefore(wrapper, nodes[0]);
  wrapper.append(...fitIn(tag, nodes));
  return wrapper;
}

/**
 * `nodes`, with those a `parent` tag cannot contain put in the table parts
 * missing between them: parsing the HTML would move them out of the table. The
 * browser needs none, as it builds the DOM directly.
 */
function fitIn(parent: string, nodes: Node[]): Node[] {
  if (!isSSRMode()) return nodes;
  if (parent === 'caption' || CELL.test(parent)) return fitInCell(nodes);
  const [fits, path] =
    parent === 'table'
      ? [/^(?:caption|col|colgroup|thead|tbody|tfoot|tr)$/, ['tbody', 'tr']]
      : /^t(?:head|body|foot)$/.test(parent)
        ? [/^tr$/, ['tr']]
        : parent === 'tr'
          ? [CELL, []]
          : [null, []];
  if (!fits) return nodes;
  const out: Node[] = [];
  let row: Element | null = null;
  let cell: Element | null = null;
  const cells: Element[] = [];
  for (const node of nodes) {
    // A space between inline nodes stays between them.
    if (cell && node.nodeType === Node.TEXT_NODE) {
      cell.append(node);
      continue;
    }
    const tag = (node as Element).localName ?? '';
    if (isBlank(node) || fits.test(tag)) {
      out.push(node);
      if (!isBlank(node)) row = cell = null;
      continue;
    }
    const isCell = CELL.test(tag);
    const parts: Element[] = row
      ? []
      : path.map(part => document.createElement(part));
    if (isCell) cell = null;
    else if (!cell) {
      parts.push((cell = document.createElement('td')));
      cells.push(cell);
    }
    if (parts.length) {
      parts.reduce((outer, inner) => outer.appendChild(inner));
      if (row) row.append(parts[0]);
      else {
        node.parentNode?.insertBefore(parts[0], node);
        out.push(parts[0]);
        if (path.length) row = parts[path.length - 1];
      }
    }
    (cell ?? row)?.append(node);
  }
  for (const made of cells) made.append(...fitInCell([...made.childNodes]));
  return out;
}

/** `nodes` a placeholder rendered, fit to sit beside `host`. */
function fitBeside(host: Element, nodes: Node[]): Node[] {
  const tag = host.localName;
  if (tag === 'caption')
    return nodes.every(
      node => isBlank(node) || (node as Element).localName === tag
    )
      ? nodes
      : [wrapFor(host, nodes)];
  if (tag === 'table')
    return nodes.some(node =>
      NOT_IN_CELL.test((node as Element).localName ?? '')
    )
      ? [wrapFor(host, nodes)]
      : nodes;
  const parent = CELL.test(tag) ? 'tr' : tag === 'tr' ? 'tbody' : 'table';
  return TABLE_PART.test(tag) ? fitIn(parent, nodes) : nodes;
}

/**
 * Gives each branch, loop or case written as a slot of `host` an element of its
 * own, so it stays live when `@defer` moves the slot. Runs before they render.
 */
export function wrapLiveSlots(host: Element): void {
  const walker = document.createTreeWalker(
    host,
    NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_COMMENT
  );
  const marked: Node[] = [];
  do {
    if (nodeExpando(walker.currentNode).__pithyAnchorSlot)
      marked.push(walker.currentNode);
  } while (walker.nextNode());
  for (const node of marked) {
    const x = nodeExpando(node);
    const slots = x.__pithyAnchorSlot;
    // A nested `@defer` is walked again as a host.
    x.__pithyAnchorSlot = undefined;
    const inside = node.nodeType === Node.ELEMENT_NODE;
    const parent = (inside ? node : node.parentNode) as Element;
    const wrapperOf = (slot: string) => {
      const wrapper = wrapFor(parent, []);
      wrapper.setAttribute('slot', slot);
      nodeExpando(wrapper).__pithyLiveSlot = true;
      parent.insertBefore(wrapper, inside ? null : node);
      return wrapper;
    };
    if (typeof slots === 'string') {
      wrapperOf(slots).append(node);
      continue;
    }
    const targets = new Map<string, Node>();
    x.__pithyBranchTargets = slots?.map(slot => {
      if (!slot) return undefined;
      let target = targets.get(slot);
      if (!target) {
        const wrapper = wrapperOf(slot);
        target = inside
          ? wrapper
          : wrapper.appendChild(document.createComment(''));
        targets.set(slot, target);
      }
      return target;
    });
  }
}

/**
 * Takes the slot `name` out of `host`, so the other slot is not looked for in
 * it, as one element that can be hidden, or `null` when it shows nothing; in the browser an empty one that can still fill counts.
 */
function takeSlot(host: Element, name: string): HTMLElement | null {
  const nodes = slotRoots(host, name);
  const shown = nodes.filter(node => !isBlank(node));
  const live = !isSSRMode() && nodes.some(isLive);
  if (!shown.length && !live) return null;
  for (const node of nodes)
    if (node.nodeType === Node.ELEMENT_NODE)
      (node as Element).removeAttribute('slot');
  // A nested `@defer` renders beside its host: both stay together.
  const [only] = shown.length ? shown : nodes;
  if (
    shown.length < 2 &&
    only instanceof HTMLElement &&
    !nodeExpando(only).__pithyDeferHost &&
    !nodes.some(node => node !== only && isLive(node)) &&
    (!TABLE_PART.test(host.localName) || only.localName === host.localName)
  ) {
    only.remove();
    return only;
  }
  const wrapper = wrapFor(host, nodes);
  if (live) nodeExpando(wrapper).__pithyLiveSlot = true;
  wrapper.remove();
  return wrapper;
}

const hasSlot = (host: Node, name: string): boolean =>
  slotRoots(host, name).some(node => !isBlank(node));

/** The text of a string-literal `@placeholder`. */
function literalText(expr: string): string | undefined {
  return /^(['"]).*\1$/s.test(expr) && expr.length > 1
    ? expr.slice(1, -1)
    : undefined;
}

// What a component `@placeholder` rendered on the server, by its host.
const serverPlaceholders = new WeakMap<Element, Node[]>();

/** Whether the server renders `d`'s `@placeholder` with the components. */
export const hasServerPlaceholder = (d: DeferDesc): boolean =>
  d.trigger === 'visible' &&
  !!d.load &&
  d.placeholder !== undefined &&
  literalText(d.placeholder) === undefined;

/**
 * Renders a visible `@defer`'s component `@placeholder` on the server, as an
 * ordinary component in its place: its crash fails the route or reaches a
 * boundary, and so does an error in the expression. Runs with the components.
 */
export function applyServerPlaceholder(
  d: DeferDesc,
  host: HTMLElement,
  ctx: BindingContext,
  disposers: (() => void)[]
): void {
  const expr = d.placeholder;
  if (expr === undefined || hasSlot(host, 'placeholder')) return;

  const localCtx = nearestCtx(host, ctx);
  let component: unknown;
  try {
    component = compileExpression<unknown>(expr, localCtx, null)();
  } catch (err) {
    component = () => {
      throw err;
    };
  }
  if (typeof component !== 'function') return;
  const at = document.createElement('span');
  const inside = host.hasAttribute('data-fallback');
  if (inside) host.prepend(at);
  else host.before(at);
  // `applyComponent` skips a tag that names a native element.
  const tag = nativeTags.has(expr) ? 'Placeholder' : expr;
  const nodes = applyComponent(
    { t: 'comp', pid: '', tag, props: {} },
    at,
    { [tag]: component },
    disposers,
    new Map(),
    localCtx
  );
  if (!nodes) return;
  const placed = inside
    ? (replaceFallback(host, nodes) ?? fitIn(host.localName, nodes))
    : fitBeside(host, nodes);
  serverPlaceholders.set(host, placed);
  if (!inside) belongTo(host, placed);
}

/** DEV: parsing the HTML ends a paragraph at a block, which then escapes a hidden fallback. */
function warnInParagraph(host: Element, nodes: Node[]): void {
  if (!host.closest('p[data-fallback]')) return;
  const block = nodes
    .flatMap(node =>
      node.nodeType === Node.TEXT_NODE || node.nodeType === Node.COMMENT_NODE
        ? []
        : [node as Element, ...(node as Element).querySelectorAll('*')]
    )
    .find(el => ENDS_PARAGRAPH.test(el.localName));
  if (block)
    console.warn(
      `[AOT @defer] The placeholder of a <p @fallback> renders <${block.localName}>, which a paragraph cannot contain: in a static page it shows outside the hidden fallback. Use <div @fallback>.`
    );
}

const ENDS_PARAGRAPH =
  /^(?:address|article|aside|blockquote|center|dd|details|dialog|dir|div|dl|dt|fieldset|figcaption|figure|footer|form|h[1-6]|header|hgroup|hr|li|main|menu|nav|ol|p|pre|search|section|summary|table|ul)$/;

/** Tears a component down; an error in that must not change the load's outcome. */
function release(
  destroy: (() => void) | null | undefined,
  disposeSetup: (() => void) | null
): void {
  try {
    destroy?.();
  } catch (err) {
    if (import.meta.env?.DEV)
      console.warn('[AOT @defer] Error in component destroy():', err);
  }
  try {
    disposeSetup?.();
  } catch (err) {
    if (import.meta.env?.DEV)
      console.warn('[AOT @defer] Error in setup cleanup:', err);
  }
}

function belongTo(host: Element, nodes: Node[]): void {
  for (const node of nodes) nodeExpando(node).__pithyDeferOf = host;
}

/** Marks `element` pending; returns its id, kept from server markup when present. */
function markPending(element: HTMLElement): string {
  const id = element.getAttribute('data-defer-id') ?? nextDeferId();
  element.setAttribute('data-defer-id', id);
  element.setAttribute('data-defer-state', 'pending');
  return id;
}

function markPlaceholder(slot: Element, id: string): void {
  slot.removeAttribute('slot');
  slot.setAttribute('data-defer-placeholder', id);
}

function textPlaceholder(d: DeferDesc): HTMLElement | null {
  const text = d.placeholder && literalText(d.placeholder);
  if (!text) return null;
  const el = document.createElement('span');
  el.textContent = text;
  return el;
}

/** The server's output: with `when`, nothing shows. Runs for a nested `@defer` first. */
function renderPending(d: DeferDesc, host: HTMLElement): void {
  const id = markPending(host);
  const visible = d.trigger === 'visible';
  const rendered = serverPlaceholders.get(host);
  if (host.hasAttribute('data-fallback')) {
    const slots =
      visible &&
      !rendered &&
      replaceFallback(host, slotRoots(host, 'placeholder'));
    if (!slots) {
      renderPendingFallback(host, visible ? (rendered ?? null) : [], d, id);
      return;
    }
    for (const slot of slots) markPlaceholder(slot, id);
  } else if (!rendered && visible) {
    let placeholder: Node | null = takeSlot(host, 'placeholder');
    if (!placeholder) {
      const text = textPlaceholder(d);
      if (text) [placeholder] = fitBeside(host, [text]);
    }
    if (placeholder) {
      (placeholder as Element).setAttribute('data-defer-placeholder', id);
      belongTo(host, [placeholder]);
      host.before(placeholder);
    }
  }
  hideChildren(host, []);
  setHidden(host, true);
}

/**
 * Hides a fallback's own children instead of moving them into an element:
 * parsing the HTML would move a wrapper out of a table or a paragraph.
 */
function renderPendingFallback(
  host: HTMLElement,
  placeholder: Node[] | null,
  d: DeferDesc,
  id: string
): void {
  let shown = placeholder;
  if (import.meta.env?.DEV)
    warnInParagraph(host, shown ?? slotRoots(host, 'placeholder'));
  if (!shown) {
    shown = slotRoots(host, 'placeholder').filter(node => !isBlank(node));
    const text = shown.length ? null : textPlaceholder(d);
    if (text) shown = [text];
    shown = fitIn(host.localName, shown);
    for (const node of shown)
      if (node.nodeType === Node.ELEMENT_NODE)
        markPlaceholder(node as Element, id);
  }
  hideChildren(host, shown);
  // happy-dom reorders nodes `prepend` is given that are already in `host`.
  const first = document.createDocumentFragment();
  first.append(...shown);
  host.prepend(first);
}

/** Hides what is in `host` but not `shown`: the parser can end `host`, or `at` in it, at a child. */
function hideChildren(host: Element, shown: Node[], at: Element = host): void {
  for (const node of Array.from(at.childNodes)) {
    if (shown.includes(node) || isBlank(node)) continue;
    let el = node as Element;
    if (node.nodeType !== Node.ELEMENT_NODE) {
      el = document.createElement('span');
      node.replaceWith(el);
      el.append(node);
    }
    if (Array.from(el.children).some(child => endsHost(host, child)))
      hideChildren(host, shown, el);
    setHidden(el, true);
    // Left inside, its end tag would make the parser add an empty paragraph.
    if (at === host && host.localName === 'p' && endsHost(host, el)) {
      host.before(el);
      belongTo(host, [el]);
    }
  }
}

/**
 * Apply @defer directive from a binding descriptor.
 *
 * Mirrors the JIT `bindDeferDirectives.ts` logic, adapted for descriptor-driven
 * input. Handles visible/when triggers, priority scheduling, timeout, mount
 * generation guards, placeholder/error slot management, error boundary
 * integration, external retry, and full cleanup.
 */
export function applyDefer(
  d: DeferDesc,
  element: HTMLElement,
  ctx: BindingContext,
  disposers: (() => void)[]
): void {
  const trigger = d.trigger as DeferTrigger | undefined;
  const loadExpr = d.load;
  if (!trigger) {
    if (import.meta.env?.DEV) {
      console.warn(`[AOT @defer] Missing trigger for pid="${d.pid}"`);
    }
    return;
  }

  // Validate trigger configuration before any DOM mutations
  if (trigger !== 'visible' && trigger !== 'when') {
    if (import.meta.env?.DEV) {
      console.warn(
        `[AOT @defer] Invalid @defer trigger "${String(trigger)}" for pid="${d.pid}" (supported: "visible", "when")`
      );
    }
    return;
  }
  if (trigger === 'when' && !d.when) {
    if (import.meta.env?.DEV) {
      console.warn(
        `[AOT @defer] @defer="when" requires a @when expression for pid="${d.pid}"`
      );
    }
    return;
  }

  if (!loadExpr) {
    if (import.meta.env?.DEV) {
      console.warn(`[AOT @defer] Missing @load for pid="${d.pid}"`);
    }
    return;
  }

  // The server never starts a load, so it needs no handle.
  if (isSSRMode()) {
    renderPending(d, element);
    return;
  }
  element = deferHost(element);

  // Resolve local context (supports @defer inside @for and other subtrees)
  const localCtx = nearestCtx(element, ctx);

  // Resolve lazy handle from context
  let lazyHandle: LazyHandle<unknown>;
  try {
    const lazyHandleGetter = compileExpression<LazyHandle<unknown>>(
      loadExpr,
      localCtx,
      undefined
    );
    const resolved = lazyHandleGetter();
    if (!isLazyHandle(resolved)) {
      if (import.meta.env?.DEV) {
        console.warn(
          `[AOT @defer] @load="${loadExpr}" did not resolve to a LazyHandle`
        );
      }
      return;
    }
    lazyHandle = resolved;
  } catch {
    if (import.meta.env?.DEV) {
      console.warn(`[AOT @defer] Failed to resolve @load="${loadExpr}"`);
    }
    return;
  }

  const priority = d.priority as LoadingPriority | undefined;
  const timeout = d.timeout;

  const deferId = markPending(element);

  // ─── Extract placeholder and error slots from element children ────
  const parent = element.parentNode;
  let placeholderDestroy: (() => void) | null = null;
  let slotObserver: MutationObserver | null = null;

  /** Renders `@placeholder`, which shows while the slot is missing or empty. */
  function renderPlaceholder(): HTMLElement | null {
    const text = textPlaceholder(d);
    if (text || !d.placeholder || literalText(d.placeholder) !== undefined)
      return text;
    try {
      const placeholder = compileExpression<unknown>(
        d.placeholder,
        localCtx,
        null
      )();
      if (typeof placeholder !== 'function') return null;
      // Its own root: the observer can run this long after the render.
      const [result, disposeSetup] = createRoot(dispose => [
        (placeholder as () => unknown)(),
        dispose,
      ]);
      if (!result || typeof result !== 'object' || !('el' in result)) {
        disposeSetup();
        return null;
      }
      const { el, destroy } = result as { el: Node; destroy?: () => void };
      placeholderDestroy = () => release(destroy, disposeSetup);
      if (import.meta.env?.DEV) warnInParagraph(element, [el]);
      if (el instanceof HTMLElement) return el;
      const wrapper = document.createElement('span');
      wrapper.append(el);
      return wrapper;
    } catch (err) {
      if (import.meta.env?.DEV) {
        console.warn(`[AOT @defer] Error rendering placeholder:`, err);
      }
      return null;
    }
  }

  const slotEl = takeSlot(element, 'placeholder');
  // Without a parent it could not be inserted.
  let placeholderEl = slotEl ?? (parent && renderPlaceholder());
  placeholderEl?.setAttribute('data-defer-placeholder', deferId);

  if (
    slotEl &&
    parent &&
    d.placeholder &&
    nodeExpando(slotEl).__pithyLiveSlot
  ) {
    let fallback: HTMLElement | null | undefined;
    const sync = () => {
      const empty = Array.from(slotEl.childNodes).every(
        node => node === fallback || isBlank(node)
      );
      if (empty && fallback === undefined) {
        const el = renderPlaceholder();
        fallback = el && document.createElement('span');
        fallback?.append(el as HTMLElement);
        if (fallback) slotEl.prepend(fallback);
      }
      // On an element of its own, so the placeholder keeps its display.
      if (fallback) fallback.style.display = empty ? 'contents' : 'none';
    };
    sync();
    slotObserver = new MutationObserver(sync);
    slotObserver.observe(slotEl, {
      childList: true,
      characterData: true,
      subtree: true,
    });
  }

  /** Destroys what `@placeholder` rendered. */
  function releasePlaceholder(): void {
    slotObserver?.disconnect();
    const destroy = placeholderDestroy;
    placeholderDestroy = null;
    destroy?.();
  }

  function removePlaceholder(): void {
    placeholderEl?.remove();
    placeholderEl = null;
    releasePlaceholder();
  }

  // Extract slot="error" element
  let errorEl = takeSlot(element, 'error');
  if (errorEl) {
    errorEl.setAttribute('data-defer-error', deferId);
    setHidden(errorEl, true);
  }

  // ─── Insert placeholder into DOM ────────────────────────────────
  if (!parent) return;

  if (placeholderEl) {
    // For @defer="when", placeholder starts hidden (only shows during loading)
    if (trigger === 'when') {
      setHidden(placeholderEl, true);
    }
    belongTo(element, [placeholderEl]);
    parent.insertBefore(placeholderEl, element);
  }

  if (errorEl) {
    belongTo(element, [errorEl]);
    parent.insertBefore(errorEl, element);
  }

  // Hide the original element
  setHidden(element, true);

  // ─── Mount lifecycle state ────────────────────────────────────────
  let mountedDestroy: (() => void) | null = null;
  let disposeMountedSetup: (() => void) | null = null;
  const condition =
    trigger === 'when' && d.when ? deferCondition(d.when, localCtx) : null;
  let isMounted = false;
  let isMounting = false;
  let mountGeneration = 0;
  let insertedNodes: Node[] = [];

  /**
   * Run and clear the mounted instance's teardown. Claimed before DOM
   * insertion, so a throw between the two still reaches it.
   */
  function releaseMountedComponent(): void {
    if (!mountedDestroy && !disposeMountedSetup) return;
    const destroyMounted = mountedDestroy;
    const disposeSetup = disposeMountedSetup;
    mountedDestroy = null;
    disposeMountedSetup = null;
    release(destroyMounted, disposeSetup);
  }

  /** Remove mounted component nodes from DOM. */
  function unmountComponent(): void {
    mountGeneration++;
    isMounting = false;

    releaseMountedComponent();

    for (const node of insertedNodes) {
      if (node.parentNode) node.parentNode.removeChild(node);
    }
    insertedNodes = [];
    isMounted = false;

    if (placeholderEl) {
      setHidden(placeholderEl, true);
    }

    element.setAttribute('data-defer-state', 'pending');
  }

  /** Surface a mount error: update state, clean up placeholder, propagate to boundary/slot, dispatch event. */
  function handleMountError(error: Error): void {
    element.setAttribute('data-defer-state', 'error');

    removePlaceholder();

    const boundary = boundaryTaking(element);
    if (boundary) {
      setBoundaryError(boundary, error);
    } else if (errorEl) {
      setHidden(errorEl, false);
    }

    element.dispatchEvent(
      new CustomEvent('error', {
        detail: {
          error,
          retry: () => {
            if (errorEl) setHidden(errorEl, true);
            void mountComponent(true);
          },
        },
        bubbles: true,
      })
    );

    if (import.meta.env?.DEV) {
      console.error(`[AOT @defer] Failed to load lazy component:`, error);
    }
  }

  /** Mount the lazy component with timeout support. */
  async function mountComponent(again = false): Promise<void> {
    if (isMounted || isMounting) return;
    // A retry must not mount it while `@when` is false.
    if (condition && !condition.isOn()) return;

    isMounting = true;
    const thisGeneration = mountGeneration;

    element.setAttribute('data-defer-state', 'loading');

    // Show placeholder during loading
    if (placeholderEl) {
      setHidden(placeholderEl, false);
    }

    try {
      const effectiveTimeout =
        typeof timeout === 'number' && Number.isFinite(timeout) && timeout > 0
          ? timeout
          : DEFAULT_LAZY_TIMEOUT;
      const module = await loadWithTimeout(lazyHandle, effectiveTimeout, again);

      // Generation check — abort if unmounted during async gap
      if (thisGeneration !== mountGeneration) {
        isMounting = false;
        return;
      }

      // Fresh parent lookup after async gap
      const freshParent = element.parentNode;
      if (!freshParent) {
        isMounting = false;
        return;
      }

      // Extract component from module (default export or module itself)
      const Component = (module as { default?: unknown }).default || module;

      if (typeof Component === 'function') {
        let disposeSetup: (() => void) | undefined;
        const result = createRoot(disposeRoot => {
          disposeSetup = disposeRoot;
          return (Component as () => unknown)();
        });

        if (result && typeof result === 'object' && 'el' in result) {
          const { el: renderedEl, destroy } = result as {
            el: HTMLElement | DocumentFragment;
            destroy?: () => void;
          };

          mountedDestroy = destroy ?? null;
          disposeMountedSetup = disposeSetup ?? null;

          // Insert component content before original element
          if (renderedEl instanceof DocumentFragment) {
            const nodes = Array.from(renderedEl.childNodes);
            insertedNodes = nodes;
            freshParent.insertBefore(renderedEl, element);
          } else {
            insertedNodes = [renderedEl];
            freshParent.insertBefore(renderedEl, element);
          }

          isMounted = true;
          isMounting = false;

          // Mark loaded only after successful mount
          element.setAttribute('data-defer-state', 'loaded');

          // Remove placeholder and clean up its component (if any)
          removePlaceholder();

          // Remove error element (no longer needed)
          if (errorEl && errorEl.parentNode) {
            errorEl.parentNode.removeChild(errorEl);
            errorEl = null;
          }

          // Dispatch loaded event
          element.dispatchEvent(
            new CustomEvent('loaded', {
              detail: { ttiMs: Date.now(), chunkId: lazyHandle.key },
              bubbles: true,
            })
          );
        } else {
          disposeSetup?.();
          isMounting = false;
          handleMountError(
            new Error('[AOT @defer] Component did not return { el }.')
          );
        }
      } else {
        isMounting = false;
        handleMountError(
          new Error('[AOT @defer] Module did not export a component function.')
        );
      }
    } catch (err) {
      isMounting = false;
      if (!isMounted) releaseMountedComponent();

      // Generation check — abort if unmounted during async gap
      if (thisGeneration !== mountGeneration) return;

      handleMountError(err instanceof Error ? err : new Error(String(err)));
    }
  }

  // ─── Scheduling and cancellation ──────────────────────────────────
  let idleCallbackId: number | undefined;
  let mountScheduled = false;

  /** Trigger mount with priority scheduling. */
  function triggerMount(): void {
    mountScheduled = true;
    const expectedGen = mountGeneration;
    const result = scheduleByPriority(() => {
      mountScheduled = false;
      if (expectedGen !== mountGeneration) return;
      mountComponent();
    }, priority);

    if (typeof result === 'number') {
      idleCallbackId = result;
    }
  }

  /** Cancel any pending scheduled mount. */
  function cancelPendingMount(): void {
    if (mountScheduled) {
      mountScheduled = false;
      mountGeneration++;
      if (
        idleCallbackId !== undefined &&
        typeof cancelIdleCallback !== 'undefined'
      ) {
        cancelIdleCallback(idleCallbackId);
        idleCallbackId = undefined;
      }
    }
  }

  /** Full cleanup. */
  function cleanup(): void {
    cancelPendingMount();
    mountGeneration++;

    if (
      idleCallbackId !== undefined &&
      typeof cancelIdleCallback !== 'undefined'
    ) {
      cancelIdleCallback(idleCallbackId);
      idleCallbackId = undefined;
    }

    unmountComponent();
    releasePlaceholder();
    lazyHandle.cancel();
  }

  // ─── External retry: watch lazyHandle.state ───────────────────────
  const stopStateEffect = watchSignal(lazyHandle.state, handleState => {
    const elementState = element.getAttribute('data-defer-state');

    if (
      handleState === 'loaded' &&
      !isMounted &&
      !isMounting &&
      elementState === 'error'
    ) {
      if (errorEl) setHidden(errorEl, true);
      mountComponent();
    }
  });

  disposers.push(stopStateEffect);

  // ─── Trigger setup ────────────────────────────────────────────────
  if (trigger === 'visible') {
    // Visibility trigger: IntersectionObserver on placeholder or sentinel
    let observeTarget: Element;
    let sentinelEl: HTMLElement | null = null;

    if (placeholderEl && !isBlank(placeholderEl)) {
      observeTarget = placeholderEl;
    } else {
      sentinelEl = document.createElement('span');
      sentinelEl.style.display = 'inline-block';
      sentinelEl.style.width = '1px';
      sentinelEl.style.height = '1px';
      belongTo(element, [sentinelEl]);
      parent.insertBefore(sentinelEl, element);
      observeTarget = sentinelEl;
    }

    const stopObserving = observeVisibilityOnce(observeTarget, triggerMount, {
      rootMargin: DEFAULT_VISIBILITY_MARGIN,
    });

    disposers.push(() => {
      stopObserving();
      if (sentinelEl && sentinelEl.parentNode) {
        sentinelEl.parentNode.removeChild(sentinelEl);
      }
      cleanup();
    });
  } else if (condition) {
    // Boolean trigger: reactive effect watching condition
    const stopEffect = condition.watch(enabled => {
      if (enabled) {
        if (!isMounted && !isMounting && !mountScheduled) {
          triggerMount();
        }
      } else {
        cancelPendingMount();
        if (isMounted || isMounting) {
          unmountComponent();
        }
        if (errorEl) setHidden(errorEl, true);
      }
    });

    disposers.push(() => {
      stopEffect();
      cleanup();
    });
  }
}
