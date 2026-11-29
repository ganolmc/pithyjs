/** @codex
{
  "id": "pithy.feature.error-boundary",
  "title": "Error Boundary System",
  "category": "feature"
}
*/

import { pithyGlobals } from '../../types/globals';
import { declaredValue } from './declaredDirective';
import { effect, Signal, untrack } from '@pithyjs/signals';
import { setStyleProp } from './bindBoundAttributes';
import { nodeExpando } from '../nodeExpando';

const boundElements = new WeakSet<Element>();

/**
 * Represents an active error boundary in the DOM
 */
export interface BoundaryInfo {
  element: Element;
  errorSignal: Signal<Error | null>;
  fallbackElement: Element | null;
  contentPlaceholders: Map<Node, Comment>;
  isActive: boolean;
  /** The receiving boundary of the slot this one was rendered in, detached. */
  slotParent?: BoundaryInfo | null;
}

/**
 * Global registry of active error boundaries
 */
const activeBoundaries: BoundaryInfo[] = [];

/**
 * Current boundary context for async error routing (used in later phases)
 */
let currentBoundaryContext: BoundaryInfo | null = null;

/** A slot being rendered, detached, so its content cannot `closest()` its boundary. */
interface SlotFrame {
  boundary: BoundaryInfo | null;
  anchor: Node;
  /** The component placeholder whose render mounts this slot. */
  host: Element | undefined;
  /** The slot rendering `host`. */
  outer: SlotFrame | null;
  /** Whether `boundary` was resolved here rather than inherited from `outer`. */
  own: boolean;
  /** Whether the slot's nodes land directly in `boundary.element`, when `own`. */
  direct: boolean;
  /** Whether the slot is the boundary's normal content, which its fallback replaces. */
  isContent: boolean;
  /** The boundary context when the frame opened; a later one is nearer. */
  context: Element | null;
  /** Branches open when the boundary's frame opened; a crash in a later one is deferred. */
  branches: number;
}
let slotFrame: SlotFrame | null = null;
let hostInFallback = false;
// Shared like the boundary context, so a nested core copy sees the branch.
const openBranches = (): number => pithyGlobals().__pithyOpenBranches ?? 0;
const addBranches = (n: number): void => {
  pithyGlobals().__pithyOpenBranches = openBranches() + n;
};

/**
 * Flag to ensure timer patching happens only once
 */
let timersPatched = false;

/**
 * Finds the BoundaryInfo for a given DOM element by traversing up the tree
 * @param el - Element to find boundary for
 * @returns BoundaryInfo if found, null otherwise
 */
/** @codexApi {"parent":"pithy.feature.error-boundary","name":"boundaryForElement","stability":"stable","signature":"(el: Element | null) => BoundaryInfo | null"} */
export function boundaryForElement(el: Element | null): BoundaryInfo | null {
  const boundaryEl = el?.closest('[data-error]');
  // A crash in a branch built inside the slot is attributed (`deferCrash`), so
  // the boundary does not hide the slot before its components are bound.
  if (!boundaryEl)
    return openBranches() === slotFrame?.branches ? slotFrameBoundary() : null;

  // Find the registered boundary info
  return (
    activeBoundaries.find(boundary => boundary.element === boundaryEl) || null
  );
}

function slotFrameBoundary(): BoundaryInfo | null {
  return slotFrame && boundaryContext() === slotFrame.context
    ? slotFrame.boundary
    : null;
}

function liveSlotParent(boundary: BoundaryInfo): BoundaryInfo | null {
  const parent = boundary.slotParent;
  return parent && activeBoundaries.includes(parent) ? parent : null;
}

/**
 * Renders a slot whose receiving `<slot>` sits at `anchor`, mounted by the
 * component placeholder `host`. Its content is detached while it renders, so
 * boundaries are resolved through the anchor, then the host's render. Without an
 * anchor (`renderChildren()`), the host is the frame's anchor.
 */
/** @codexApi {"parent":"pithy.feature.error-boundary","name":"withSlotBoundary","stability":"experimental","signature":"<T>(anchor: Node | undefined, host: Element | undefined, fn: () => T) => T"} */
export function withSlotBoundary<T>(
  anchor: Node | undefined,
  host: Element | undefined,
  fn: () => T
): T {
  const outer = slotFrame;
  const outerContext = boundaryContext();
  const outerInFallback = contextInFallback();
  const at = anchor ?? host;
  if (at) {
    // An anchor an earlier crash hid has no parent to resolve from.
    const hider = hiderOf(at);
    const own = hider ?? registeredClosest(anchor?.parentElement);
    if (own) setContext(own.element);
    const boundary = own ?? outer?.boundary ?? currentBoundaryContext;
    slotFrame =
      boundary === outer?.boundary
        ? {
            ...outer,
            anchor: at,
            host,
            outer,
            own: false,
            direct: false,
            context: boundaryContext(),
          }
        : {
            boundary,
            anchor: at,
            host,
            outer,
            own: true,
            context: boundaryContext(),
            branches: openBranches(),
            direct: hider
              ? hider.contentPlaceholders.has(at)
              : (anchor ?? host)?.parentElement === boundary?.element,
            isContent:
              !!hider ||
              !(
                boundary?.fallbackElement?.contains(at) ||
                (host && boundary && inOwnFallback(boundary, host))
              ),
          };
  }
  const owner = slotFrame?.boundary?.element ?? boundaryContext();
  const inFallback = slotFrame?.boundary
    ? !slotFrame.isContent
    : contextInFallback();
  try {
    const output = fn();
    if (owner) markSlotOutput(output, owner, inFallback);
    return output;
  } finally {
    slotFrame = outer;
    setContext(outerContext, outerInFallback);
  }
}

/** @codexApi {"parent":"pithy.feature.error-boundary","name":"inOwnFallback","stability":"internal","signature":"(boundary: BoundaryInfo, el: Element) => boolean"} */
export function inOwnFallback(boundary: BoundaryInfo, el: Element): boolean {
  if (boundary.fallbackElement?.contains(el)) return true;
  if (boundary.element.contains(el)) return false;
  if (slotFrame?.boundary === boundary) return !slotFrame.isContent;
  if (hostInFallback && currentBoundaryContext === boundary) return true;
  for (let at: Node | null = el; at; at = at.parentNode) {
    const { __pithySlotOwner: owner, __pithySlotInFallback: inFallback } =
      nodeExpando(at);
    if (owner)
      return owner === boundary.element
        ? !!inFallback
        : inOwnFallback(boundary, owner);
  }
  return false;
}

/** @codexApi {"parent":"pithy.feature.error-boundary","name":"boundaryTaking","stability":"internal","signature":"(el: Element) => BoundaryInfo | null"} */
export function boundaryTaking(el: Element): BoundaryInfo | null {
  let at = boundaryForElement(el);
  while (at && inOwnFallback(at, el)) at = findParentBoundary(at);
  return at;
}

function markSlotOutput(
  output: unknown,
  owner: Element,
  inFallback: boolean
): void {
  const el = output instanceof Node ? output : (output as { el?: unknown })?.el;
  if (!(el instanceof Node)) return;
  const nodes =
    el.nodeType === Node.DOCUMENT_FRAGMENT_NODE
      ? Array.from(el.childNodes)
      : [el];
  for (const node of nodes) {
    const expando = nodeExpando(node);
    if (expando.__pithySlotOwner) continue;
    expando.__pithySlotOwner = owner;
    expando.__pithySlotInFallback = inFallback;
  }
}

/** The boundary element of the slot that rendered `node`, if a slot did. */
/** @codexApi {"parent":"pithy.feature.error-boundary","name":"slotOwnerOf","stability":"internal","signature":"(node: Node) => Element | null"} */
export function slotOwnerOf(node: Node): Element | null {
  for (let at: Node | null = node; at; at = at.parentNode) {
    const owner = nodeExpando(at).__pithySlotOwner;
    if (owner) return owner;
  }
  return null;
}

/**
 * The boundary element that what is being rendered will sit under. A branch,
 * slot or component built detached cannot `closest()` it, so each sets this
 * while it runs; a crash takes the innermost one (`deferCrash`).
 */
// On `globalThis` with the attributed crashes, so a component another copy of
// core binds inside this copy's branch is attributed to the same boundary.
/** @codexApi {"parent":"pithy.feature.error-boundary","name":"boundaryContext","stability":"internal","signature":"() => Element | null"} */
export function boundaryContext(): Element | null {
  return pithyGlobals().__pithyBoundaryContext ?? null;
}

function contextInFallback(): boolean {
  return pithyGlobals().__pithyBoundaryContextInFallback ?? false;
}

function setContext(element: Element | null, inFallback = false): void {
  const g = pithyGlobals();
  g.__pithyBoundaryContext = element;
  g.__pithyBoundaryContextInFallback = inFallback;
}

/**
 * Builds an `@if`/`@case` branch or `@for` item that will be inserted beside
 * `anchor`, or inside it when `inside`. A detached landing place (a component's
 * own template) keeps the enclosing context; an attached one with no boundary
 * has none.
 */
/** @codexApi {"parent":"pithy.feature.error-boundary","name":"withBranchBoundary","stability":"internal","signature":"<T>(anchor: Node, fn: () => T, inside?: boolean) => T"} */
export function withBranchBoundary<T>(
  anchor: Node,
  fn: () => T,
  inside = false
): T {
  const into = inside ? anchor : anchor.parentNode;
  const outer = boundaryContext();
  const outerInFallback = contextInFallback();
  const at = into?.nodeType === Node.ELEMENT_NODE ? (into as Element) : null;
  const closest = at?.closest('[data-error]');
  if (at && closest) {
    const boundary = activeBoundaries.find(b => b.element === closest);
    const inFallback = boundary
      ? inOwnFallback(boundary, at)
      : !!ownFallbackElement(closest)?.contains(at);
    setContext(closest, inFallback);
  } else if (into?.isConnected) setContext(null);
  else setContext(outer, outerInFallback);
  addBranches(1);
  try {
    return fn();
  } finally {
    addBranches(-1);
    setContext(outer, outerInFallback);
  }
}

/** Whether an `@if`/`@case` branch or `@for` item is being built. */
export function inBranch(): boolean {
  return openBranches() > 0;
}

/** Whether a boundary has hidden the detached subtree `node` belongs to. */
/** @codexApi {"parent":"pithy.feature.error-boundary","name":"isInHiddenContent","stability":"internal","signature":"(node: Node) => boolean"} */
export function isInHiddenContent(node: Node): boolean {
  return !!hiderOf(node);
}

/** The registered boundary of `el`'s nearest `[data-error]`, ignoring slot frames. */
/** @codexApi {"parent":"pithy.feature.error-boundary","name":"registeredClosest","stability":"internal","signature":"(el: Element | null | undefined) => BoundaryInfo | null"} */
export function registeredClosest(
  el: Element | null | undefined
): BoundaryInfo | null {
  const boundaryEl = el?.closest('[data-error]');
  return (
    (boundaryEl && activeBoundaries.find(b => b.element === boundaryEl)) || null
  );
}

/** Whether `el`, in the slot being rendered, is normal content an active fallback has replaced. */
/** @codexApi {"parent":"pithy.feature.error-boundary","name":"slotContentHidden","stability":"experimental","signature":"(el: Element) => boolean"} */
export function slotContentHidden(el: Element): boolean {
  // Every boundary the slot frames pass through can hide it, not just the nearest.
  const inner = slotFrame;
  let up = 0;
  for (let frame = inner; frame; up++) {
    if (frame.isContent && frame.boundary?.isActive) {
      // As `hideContent`: an active nested boundary stays visible beside the fallback.
      const child = receiverChild(el, inner as SlotFrame, up);
      if (!activeBoundaries.some(b => b.element === child && b.isActive))
        return true;
    }
    while (!frame.own && frame.outer) frame = frame.outer;
    frame = frame.outer;
  }
  return false;
}

/**
 * The direct child of a boundary element that will hold `node`: the boundary
 * of `frame` when `up` is 0, else that many boundary changes further out.
 */
function receiverChild(node: Node, frame: SlotFrame, up: number): Node | null {
  const top = rootOf(node);
  if (frame.own && up === 0) return frame.direct ? top : null;
  if (!frame.host || !frame.outer) return null;
  const hostChild = receiverChild(
    frame.host,
    frame.outer,
    frame.own ? up - 1 : up
  );
  if (hostChild !== frame.host) return hostChild;
  // The host's output replaces it; a bare slot puts this content in its place.
  // Anchorless (`renderChildren()`), the host is the anchor: whether it wraps its
  // children is unknown while they render, so they count as unwrapped.
  // A boundary may have hidden the anchor since: its stand-in holds the place.
  const at = standInOf(frame.anchor) ?? frame.anchor;
  const anchorTop = rootOf(at);
  return anchorTop === at ? top : anchorTop;
}

function standInOf(node: Node): Comment | undefined {
  for (const boundary of activeBoundaries) {
    const standIn = boundary.contentPlaceholders.get(node);
    if (standIn) return standIn;
  }
  return undefined;
}

function rootOf(node: Node): Node {
  let top = node;
  while (
    top.parentNode &&
    top.parentNode.nodeType !== Node.DOCUMENT_FRAGMENT_NODE
  )
    top = top.parentNode;
  return top;
}

function hiderOf(node: Node): BoundaryInfo | undefined {
  let top = node;
  while (top.parentNode) top = top.parentNode;
  return activeBoundaries.find(b => b.contentPlaceholders.has(top));
}

/** @codexApi {"parent":"pithy.feature.error-boundary","name":"isHiddenByBoundary","stability":"experimental","signature":"(node: Node) => boolean"} */
export function isHiddenByBoundary(node: Node): boolean {
  return activeBoundaries.some(
    b => !!b.contentPlaceholders.get(node)?.parentNode
  );
}

/**
 * Inserts `content` after `anchor` when an active boundary has hidden the
 * anchor, which a crash during a slot's render can do, and hides it too.
 */
/** @codexApi {"parent":"pithy.feature.error-boundary","name":"insertBesideHidden","stability":"experimental","signature":"(anchor: Node, content: Node) => boolean"} */
export function insertBesideHidden(anchor: Node, content: Node): boolean {
  for (const boundary of activeBoundaries) {
    const standIn = boundary.contentPlaceholders.get(anchor);
    if (!standIn?.parentNode) continue;
    standIn.parentNode.insertBefore(content, standIn.nextSibling);
    if (boundary.isActive) hideContent(boundary);
    return true;
  }
  return false;
}

/**
 * Puts `content` in the place of `node` when an active boundary has hidden it,
 * which a crash during `node`'s own render can do, and hides it there instead.
 */
/** @codexApi {"parent":"pithy.feature.error-boundary","name":"replaceHidden","stability":"experimental","signature":"(node: Node, content: Node[]) => boolean"} */
export function replaceHidden(node: Node, content: Node[]): boolean {
  for (const boundary of activeBoundaries) {
    const standIn = boundary.contentPlaceholders.get(node);
    if (!standIn?.parentNode) continue;
    boundary.contentPlaceholders.delete(node);
    standIn.replaceWith(...content);
    if (boundary.isActive) hideContent(boundary);
    return true;
  }
  return false;
}

/**
 * Finds the parent boundary for a given boundary (for error escalation)
 * @param childBoundary - The child boundary to find parent for
 * @returns Parent BoundaryInfo if found, null otherwise
 */
/** @codexApi {"parent":"pithy.feature.error-boundary","name":"findParentBoundary","stability":"internal","signature":"(childBoundary: BoundaryInfo) => BoundaryInfo | null"} */
export function findParentBoundary(
  childBoundary: BoundaryInfo
): BoundaryInfo | null {
  // Start searching from the child boundary's parent element
  const parentEl = childBoundary.element.parentElement;
  if (!parentEl) return liveSlotParent(childBoundary);

  // Find the closest ancestor boundary element
  const parentBoundaryEl = parentEl.closest('[data-error]');
  if (!parentBoundaryEl) return liveSlotParent(childBoundary);

  // Find the registered boundary info
  return (
    activeBoundaries.find(boundary => boundary.element === parentBoundaryEl) ||
    null
  );
}

/**
 * Clears the error state of a boundary, restoring normal content
 * @param boundary - The boundary to clear
 */
/** @codexApi {"parent":"pithy.feature.error-boundary","name":"clearBoundaryError","stability":"stable","signature":"(boundary: BoundaryInfo) => void"} */
export function clearBoundaryError(boundary: BoundaryInfo): void {
  if (untrack(() => boundary.errorSignal()) !== null) {
    boundary.errorSignal.set(null);
  }
}

/**
 * Sets an error on a boundary with escalation logic
 * If the boundary is already in error state, escalates to parent boundary
 * Matches React behavior: first error wins, subsequent errors ignored
 *
 * @param boundary - The boundary to set error on
 * @param error - The error to set
 * @returns `true` if some boundary took ownership of `error`; `false` if it was
 *   dropped because this boundary was already showing an error and no ancestor
 *   boundary was free to take it.
 *
 * Callers must not assume the error was handled. A component rendering inside an
 * *active* boundary's `@fallback` hits exactly the `false` path — the fallback is
 * the part the user actually sees, so a crash there that nobody records ships a
 * visibly broken page with a green build. `bindComponentTags` and
 * `applyComponent` use the return value to decide between retracting an SSR
 * crash record and adding one.
 */
/** @codexApi {"parent":"pithy.feature.error-boundary","name":"setBoundaryError","stability":"stable","signature":"(boundary: BoundaryInfo, error: Error) => boolean"} */
export function setBoundaryError(
  boundary: BoundaryInfo,
  error: Error
): boolean {
  // Check if this boundary is already in error state
  if (untrack(() => boundary.errorSignal()) !== null) {
    // Escalate to parent boundary
    const parentBoundary = findParentBoundary(boundary);
    if (parentBoundary) {
      return setBoundaryError(parentBoundary, error);
    }
    // IGNORE subsequent errors (React behavior - first error wins).
    // Nobody owns this error now, and the caller needs to know.
    return false;
  }

  // Set the error on this boundary
  boundary.errorSignal.set(error);
  return true;
}

/** The boundary the component being rendered sits under. */
/** @codexApi {"parent":"pithy.feature.error-boundary","name":"currentBoundary","stability":"experimental","signature":"() => BoundaryInfo | null"} */
export function currentBoundary(): BoundaryInfo | null {
  return currentBoundaryContext;
}

/**
 * Runs a function within the context of a specific boundary
 * Used for scoping async operations to the correct boundary
 * @param boundary - Boundary to run within
 * @param fn - Function to execute
 * @returns Result of function execution
 */
/** @codexApi {"parent":"pithy.feature.error-boundary","name":"runWithBoundary","stability":"stable","signature":"<T>(boundary: BoundaryInfo | null, fn: () => T, host?: Element) => T"} */
export function runWithBoundary<T>(
  boundary: BoundaryInfo | null,
  fn: () => T,
  host?: Element
): T {
  const previous = hostInFallback;
  hostInFallback = !!(host && boundary && inOwnFallback(boundary, host));
  try {
    return runUnder(boundary, fn, true);
  } finally {
    hostInFallback = previous;
  }
}

function runUnder<T>(
  boundary: BoundaryInfo | null,
  fn: () => T,
  attribute: boolean
): T {
  const previousContext = currentBoundaryContext;
  const previous = boundaryContext();
  const previousInFallback = contextInFallback();
  currentBoundaryContext = boundary;
  if (boundary && attribute) setContext(boundary.element);
  try {
    return fn();
  } finally {
    currentBoundaryContext = previousContext;
    setContext(previous, previousInFallback);
  }
}

function patchTimersOnce(): void {
  if (timersPatched) return;
  timersPatched = true;

  // Patch setTimeout
  const originalSetTimeout = window.setTimeout;
  window.setTimeout = ((
    callback: TimerHandler,
    delay?: number,
    ...args: unknown[]
  ) => {
    // Don't wrap string callbacks; let the browser handle them
    if (typeof callback !== 'function') {
      return originalSetTimeout(callback, delay, ...args);
    }

    const capturedBoundary = currentBoundaryContext;
    const fn = callback as (...callbackArgs: unknown[]) => unknown;
    const wrappedCallback = (...callbackArgs: unknown[]) => {
      // `false`: a detached render in a timer is not part of the render that scheduled it.
      return runUnder(
        capturedBoundary,
        () => {
          try {
            return fn(...callbackArgs);
          } catch (error) {
            if (capturedBoundary) {
              const err =
                error instanceof Error ? error : new Error(String(error));
              setBoundaryError(capturedBoundary, err);
            } else {
              throw error;
            }
          }
        },
        false
      );
    };
    return originalSetTimeout(wrappedCallback, delay, ...args);
  }) as typeof window.setTimeout;

  // Patch setInterval
  const originalSetInterval = window.setInterval;
  window.setInterval = ((
    callback: TimerHandler,
    delay?: number,
    ...args: unknown[]
  ) => {
    // Don't wrap string callbacks; let the browser handle them
    if (typeof callback !== 'function') {
      return originalSetInterval(callback, delay, ...args);
    }

    const capturedBoundary = currentBoundaryContext;
    const fn = callback as (...callbackArgs: unknown[]) => unknown;
    const wrappedCallback = (...callbackArgs: unknown[]) => {
      return runUnder(
        capturedBoundary,
        () => {
          try {
            return fn(...callbackArgs);
          } catch (error) {
            if (capturedBoundary) {
              const err =
                error instanceof Error ? error : new Error(String(error));
              setBoundaryError(capturedBoundary, err);
            } else {
              throw error;
            }
          }
        },
        false
      );
    };
    return originalSetInterval(wrappedCallback, delay, ...args);
  }) as typeof window.setInterval;
}

/**
 * Finds the fallback element within a boundary
 * @param boundaryEl - The boundary element to search within
 * @returns The fallback element or null if not found
 */
function findFallbackElement(boundaryEl: Element): Element | null {
  const fallback = ownFallbackElement(boundaryEl);
  if (fallback || !import.meta.env?.DEV) return fallback;
  console.warn(
    `[ErrorBoundary] No fallback element found for boundary`,
    boundaryEl.tagName,
    'Available children:',
    Array.from(boundaryEl.children).map(
      c =>
        c.tagName +
        (c.hasAttribute('data-fallback') ? '[fallback]' : '') +
        (c.hasAttribute('data-error') ? '[boundary]' : '')
    )
  );
  return null;
}

function ownFallbackElement(boundaryEl: Element): Element | null {
  // Look through direct children first to avoid nested boundary fallbacks
  for (const child of Array.from(boundaryEl.children)) {
    if (child.hasAttribute('data-fallback')) {
      // Double-check that this fallback belongs to this boundary
      const fallbackBoundary = child.closest('[data-error]');
      if (fallbackBoundary === boundaryEl) {
        return child;
      }
    }
  }

  // If no direct child fallback found, search deeper but be more careful
  const allFallbacks = Array.from(
    boundaryEl.querySelectorAll('[data-fallback]')
  );
  for (const fallback of allFallbacks) {
    const fallbackBoundary = fallback.closest('[data-error]');
    if (fallbackBoundary === boundaryEl) {
      return fallback;
    }
  }

  return null;
}

/**
 * Gets current content nodes (excluding fallback) - recomputed each time
 * @param boundaryEl - The boundary element
 * @param fallbackEl - The fallback element to exclude
 * @returns Array of content nodes
 */
function getCurrentContentNodes(
  boundaryEl: Element,
  fallbackEl: Element | null
): Node[] {
  return Array.from(boundaryEl.childNodes).filter(n => {
    // Exclude the fallback element for this boundary
    if (n === fallbackEl) return false;

    // Exclude placeholder comments from other boundaries
    if (
      n.nodeType === Node.COMMENT_NODE &&
      (n as Comment).data === 'pithy-boundary-hidden'
    ) {
      return false;
    }

    // Don't hide nested boundary elements that are currently showing their fallback
    if (n.nodeType === Node.ELEMENT_NODE) {
      const element = n as Element;
      if (element.hasAttribute('data-error')) {
        // This is a nested boundary - check if it's currently in error state
        const nestedBoundary = activeBoundaries.find(
          b => b.element === element
        );
        if (nestedBoundary && nestedBoundary.isActive) {
          // If a nested boundary is already active, keep it visible instead of replacing with our fallback
          return false;
        }
      }
    }

    return true;
  });
}

/**
 * Hides content by replacing nodes with comment placeholders
 * @param boundary - The boundary info
 */
function hideContent(boundary: BoundaryInfo): void {
  const { element, fallbackElement, contentPlaceholders } = boundary;
  const nodes = getCurrentContentNodes(element, fallbackElement);

  for (const node of nodes) {
    if (contentPlaceholders.has(node)) continue;
    const placeholder = document.createComment('pithy-boundary-hidden');
    node.parentNode?.replaceChild(placeholder, node);
    contentPlaceholders.set(node, placeholder);
  }

  // Always show the fallback element if it exists
  if (fallbackElement) {
    setStyleProp(fallbackElement, 'display', null);
  }
}

/**
 * Restores content by replacing comment placeholders with original nodes
 * @param boundary - The boundary info
 */
function restoreContent(boundary: BoundaryInfo): void {
  const { fallbackElement, contentPlaceholders } = boundary;

  for (const [node, placeholder] of Array.from(contentPlaceholders.entries())) {
    placeholder.parentNode?.replaceChild(node, placeholder);
    contentPlaceholders.delete(node);
  }

  if (fallbackElement) {
    setStyleProp(fallbackElement, 'display', 'none');
  }
}

/**
 * Hides the fallback element
 * @param fallbackEl - The fallback element to hide
 */
function hideFallback(fallbackEl: Element): void {
  setStyleProp(fallbackEl, 'display', 'none');
}

/**
 * Creates and registers an error boundary
 * @param boundaryEl - The boundary element
 * @param errorSignal - The error signal from context
 * @param disposers - Array to add cleanup functions to
 * @returns The created BoundaryInfo
 */
function createBoundary(
  boundaryEl: Element,
  errorSignal: Signal<Error | null>,
  disposers: (() => void)[]
): BoundaryInfo {
  const fallbackEl = findFallbackElement(boundaryEl);

  const boundary: BoundaryInfo = {
    element: boundaryEl,
    errorSignal,
    fallbackElement: fallbackEl,
    contentPlaceholders: new Map(),
    isActive: false,
    slotParent: slotFrame?.boundary ?? null,
  };

  // Register BEFORE effect so nested lookups can find us
  activeBoundaries.push(boundary);

  // Initially hide fallback
  if (fallbackEl) {
    hideFallback(fallbackEl);
  }

  // Set up reactive effect to toggle content/fallback based on error state
  const dispose = effect(() => {
    const error = errorSignal();
    const hasError = error !== null;

    if (hasError && !boundary.isActive) {
      // Show error state
      boundary.isActive = true;
      hideContent(boundary);
    } else if (!hasError && boundary.isActive) {
      // Show normal state
      boundary.isActive = false;
      restoreContent(boundary);
    }
  });

  // Add cleanup function
  disposers.push(() => {
    dispose();

    // Restore any hidden content
    if (boundary.isActive) {
      restoreContent(boundary);
    }

    // Remove from registry
    const index = activeBoundaries.indexOf(boundary);
    if (index >= 0) {
      activeBoundaries.splice(index, 1);
    }
  });

  return boundary;
}

/**
 * Register a single element as an error boundary.
 * Used by AOT applyBindings where the boundary element is known directly
 * (unlike bindErrorBoundary which scans children via querySelectorAll).
 *
 * @param boundaryEl - The element with data-error attribute
 * @param context - Reactive context containing error signals
 * @param disposers - Array to add cleanup functions to
 */
/** @codexApi {"parent":"pithy.feature.error-boundary","name":"registerBoundary","stability":"stable","signature":"(boundaryEl: Element, context: Record<string, unknown>, disposers: (() => void)[]) => void"} */
export function registerBoundary(
  boundaryEl: Element,
  context: Record<string, unknown>,
  disposers: (() => void)[]
): void {
  patchTimersOnce();

  const signalName = boundaryEl.getAttribute('data-error');
  if (!signalName) return;

  const errorSignal = context[signalName] as Signal<Error | null> | undefined;
  if (!errorSignal || typeof errorSignal !== 'function') {
    if (import.meta.env?.DEV) {
      console.warn(
        `[ErrorBoundary] Signal "${signalName}" not found in context for boundary ${boundaryEl.tagName}`
      );
    }
    return;
  }

  // Validate that the signal is writable — computed signals or non-signal
  // functions will throw at runtime when setBoundaryError calls .set()
  if (typeof errorSignal.set !== 'function') {
    if (import.meta.env?.DEV) {
      console.warn(
        `[ErrorBoundary] Signal "${signalName}" is not writable (no .set method) for boundary ${boundaryEl.tagName}`
      );
    }
    return;
  }

  createBoundary(boundaryEl, errorSignal, disposers);
}

/**
 * Binds error boundaries in the DOM fragment
 * Scans for [data-error] elements and sets up error boundary behavior
 *
 * @param fragment - DOM fragment to scan
 * @param context - Reactive context containing error signals
 * @param disposers - Array to add cleanup functions to
 */
/** @codexApi {"parent":"pithy.feature.error-boundary","name":"bindErrorBoundary","stability":"stable","signature":"(fragment: Element | DocumentFragment, context: Record<string, unknown>, disposers: (() => void)[]) => void"} */
export function bindErrorBoundary(
  fragment: Element | DocumentFragment,
  context: Record<string, unknown>,
  disposers: (() => void)[]
): void {
  // Patch timers on first boundary registration
  patchTimersOnce();

  const boundaryElements = Array.from(
    fragment.querySelectorAll('[data-error]')
  );

  for (const boundaryEl of boundaryElements) {
    if (boundElements.has(boundaryEl)) continue;
    const signalName = declaredValue(boundaryEl, 'data-error');
    if (!signalName) continue;

    const errorSignal = context[signalName] as Signal<Error | null> | undefined;
    if (!errorSignal || typeof errorSignal !== 'function') {
      if (import.meta.env?.DEV) {
        console.warn(
          `[ErrorBoundary] Signal "${signalName}" not found in context for boundary ${boundaryEl.tagName}`
        );
      }
      continue;
    }

    // Validate that the signal is writable — computed signals or non-signal
    // functions will throw at runtime when setBoundaryError calls .set()
    if (typeof errorSignal.set !== 'function') {
      if (import.meta.env?.DEV) {
        console.warn(
          `[ErrorBoundary] Signal "${signalName}" is not writable (no .set method) for boundary ${boundaryEl.tagName}`
        );
      }
      continue;
    }

    // Create and register the boundary (registration happens inside createBoundary)
    createBoundary(boundaryEl, errorSignal, disposers);
    boundElements.add(boundaryEl);
    disposers.push(() => boundElements.delete(boundaryEl));
  }
}
