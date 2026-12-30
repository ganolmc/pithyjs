/** @codex
{
  "id": "pithy.feature.error-boundary",
  "title": "Error Boundary System",
  "category": "feature"
}
*/

import { pithyGlobals } from '../../types/globals';
import { declaredValue } from './declaredDirective';
import { Signal, untrack } from '@pithyjs/signals';
import { watchSignal } from '../watchSignal';
import {
  baseStyleProp,
  setBaseStyleProp,
  setHidden,
  setStyleProp,
} from './bindBoundAttributes';
import { nodeExpando } from '../nodeExpando';
import {
  chooseDetachedParent,
  type DetachedEdge,
  type ParentLinks,
} from './detachedParent';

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
  /** Where it sits, when it was built detached. */
  position?: Position;
}

/**
 * Registry of active error boundaries, shared by every copy of core: a
 * component compiled against one copy can sit in a boundary of another.
 */
const activeBoundaries = (pithyGlobals().__pithyBoundaries ??=
  []) as BoundaryInfo[];

// From the render a boundary was built in: its element cannot `closest()` the
// one around it until it is inserted.
interface Position {
  /** The boundary element it was built under, which may not be registered yet. */
  parentEl: Element;
  inFallback: boolean;
}

type InlineDisplay = readonly [value: string, priority: string];
const fallbackDisplays = new WeakMap<BoundaryInfo, InlineDisplay | null>();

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

// A boundary bound inside the outer slot's content is nearer than that slot's own.
function nearerContext(
  outer: SlotFrame | null,
  host: Element | undefined
): BoundaryInfo | null {
  const context = boundaryContext();
  if (!outer?.boundary || !context || context === outer.context) return null;
  if (openBranches() !== outer.branches) return null;
  const nearer = activeBoundaries.find(b => b.element === context);
  if (!nearer || nearer === outer.boundary) return null;
  return host && inOwnFallback(nearer, host) ? null : nearer;
}

// Until the boundary it was built under is registered (a branch is built before
// the boundaries around it), it has no parent, and its crash is held as one
// outside a slot is. A portal can move the boundary it was built under below
// it; `chooseDetachedParent` then picks an ancestor that cannot lead back.
function detachedParent(boundary: BoundaryInfo): BoundaryInfo | null {
  return detachedEdge(boundary)?.parent ?? null;
}

const parentLinks: ParentLinks<BoundaryInfo> = {
  dom: boundary => registeredClosest(boundary.element.parentElement),
  recorded: boundary => recordedParent(boundary),
};

function detachedEdge(
  boundary: BoundaryInfo
): DetachedEdge<BoundaryInfo> | null {
  return chooseDetachedParent(boundary, parentLinks);
}

function recordedParent(boundary: BoundaryInfo): BoundaryInfo | null {
  const { position } = boundary;
  const parent = position
    ? activeBoundaries.find(b => b.element === position.parentEl)
    : boundary.slotParent;
  return parent && activeBoundaries.includes(parent) ? parent : null;
}

// Outside a slot, a detached boundary has no parent until it is placed: its
// crash is held for the boundary it lands under (`deferCrash`).
function positionAtCreation(): Position | null {
  if (!slotFrame?.boundary) return null;
  const context = boundaryContext();
  return context
    ? { parentEl: context, inFallback: contextInFallback() }
    : { parentEl: slotFrame.boundary.element, inFallback: false };
}

// Composes child → parent steps from the boundary holding `el` until `boundary`.
// Detached, `el` may be held by the boundary whose render is running rather
// than the slot frame's, which can sit further out.
function positionAnswer(boundary: BoundaryInfo, el: Element): boolean | null {
  const context = boundaryContext();
  const starts = [
    registeredClosest(el),
    context && activeBoundaries.find(b => b.element === context),
    boundaryForElement(el),
  ];
  for (const start of starts) {
    if (!start || start === boundary) continue;
    const answer = walkTo(boundary, start);
    if (answer !== null) return answer;
  }
  return null;
}

function walkTo(boundary: BoundaryInfo, from: BoundaryInfo): boolean | null {
  const seen = new Set<BoundaryInfo>();
  for (let at: BoundaryInfo | null = from; at && !seen.has(at); ) {
    seen.add(at);
    const domParent = registeredClosest(at.element.parentElement);
    const edge: DetachedEdge<BoundaryInfo> | null = domParent
      ? null
      : detachedEdge(at);
    const parent: BoundaryInfo | null = domParent ?? edge?.parent ?? null;
    if (!parent) return null;
    if (parent === boundary) {
      if (domParent) return inOwnFallback(boundary, at.element);
      const position = edge?.from.position;
      return position?.parentEl === parent.element ? position.inFallback : null;
    }
    at = parent;
  }
  return null;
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
    const closest = hider ?? registeredClosest(anchor?.parentElement);
    const nearer =
      closest || outerInFallback ? null : nearerContext(outer, host);
    const own = closest ?? nearer;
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
                (boundary && fallbackHas(boundary, at)) ||
                (host && boundary && inOwnFallback(boundary, host))
              ),
          };
    if (own && !slotFrame.isContent) setContext(own.element, true);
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

/** @codexApi {"parent":"pithy.feature.error-boundary","name":"inOwnFallback","stability":"internal","signature":"(boundary: BoundaryInfo, el: Element, owners?: Set<Element>) => boolean"} */
export function inOwnFallback(
  boundary: BoundaryInfo,
  el: Element,
  owners = new Set<Element>()
): boolean {
  if (fallbackHas(boundary, el)) return true;
  if (boundary.element.contains(el)) return false;
  const placed = positionAnswer(boundary, el);
  if (placed !== null) return placed;
  const framed = frameAnswer(boundary, el);
  if (framed !== null) return framed;
  if (hostInFallback && currentBoundaryContext === boundary) return true;
  for (let at: Node | null = el; at; at = at.parentNode) {
    const { __pithySlotOwner: owner, __pithySlotInFallback: inFallback } =
      nodeExpando(at);
    if (owner) {
      if (owner === boundary.element) return !!inFallback;
      if (owners.has(owner)) return false;
      owners.add(owner);
      return inOwnFallback(boundary, owner, owners);
    }
  }
  return false;
}

// A frame's boundary element is detached while a component template renders.
function frameAnswer(boundary: BoundaryInfo, el: Element): boolean | null {
  for (let frame = slotFrame; frame; frame = frame.outer) {
    const at = frame.boundary;
    if (!at) continue;
    if (at === boundary) return !frame.isContent;
    if (at.element === el || at.element.contains(el)) continue;
    if (fallbackHas(boundary, at.element)) return true;
    if (boundary.element.contains(at.element)) return false;
  }
  return null;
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

const fallbackRoots = (el: Element | null): Element[] =>
  el ? (nodeExpando(el).__pithyFallbackRoots ?? [el]) : [];

/** Hides or shows the roots a `@defer` placeholder made the fallback, if any. */
function hideRoots(el: Element, hidden: boolean): boolean {
  const roots = nodeExpando(el).__pithyFallbackRoots;
  roots?.forEach(root => setHidden(root, hidden, 'boundary'));
  return !!roots;
}

/** @codexApi {"parent":"pithy.feature.error-boundary","name":"fallbackHas","stability":"internal","signature":"(boundary: BoundaryInfo, node: Node) => boolean"} */
export const fallbackHas = (boundary: BoundaryInfo, node: Node): boolean =>
  fallbackRoots(boundary.fallbackElement).some(root => root.contains(node));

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
 * Makes the root a component renders in place of a `@fallback` placeholder the
 * boundary's fallback. Runs before the root is inserted, since inserting it can
 * run code that activates the boundary; the returned function undoes it.
 */
/** @codexApi {"parent":"pithy.feature.error-boundary","name":"adoptFallbackRoot","stability":"internal","signature":"(placeholder: Element, nodes: Node[]) => () => void"} */
export function adoptFallbackRoot(
  placeholder: Element,
  nodes: Node[]
): () => void {
  if (!placeholder.hasAttribute('data-fallback')) return noop;
  const root =
    nodes.find((n): n is Element => n.nodeType === Node.ELEMENT_NODE) ?? null;
  const restoreRoot = root ? snapshotRoot(root) : noop;
  if (import.meta.env?.DEV) warnUnhiddenFallback(placeholder, nodes, root);
  const boundary = fallbackOwner(placeholder);
  if (!boundary) {
    root?.setAttribute('data-fallback', '');
    return restoreRoot;
  }
  replacing.add(placeholder);
  const savedFallback = boundary.fallbackElement;
  const savedDisplay = fallbackDisplays.get(boundary) ?? null;
  boundary.fallbackElement = root;
  fallbackDisplays.set(boundary, authoredDisplay(root));
  if (root) {
    root.setAttribute('data-fallback', '');
    if (boundary.isActive) showFallback(boundary);
    else hideFallback(root);
  }
  return () => {
    replacing.delete(placeholder);
    if (boundary.fallbackElement !== root) return;
    boundary.fallbackElement = savedFallback;
    fallbackDisplays.set(boundary, savedDisplay);
    restoreRoot();
  };
}

// A placeholder being replaced by the fallback root stays out of the content a
// boundary hides, so an activation during the insertion cannot move it.
const replacing = new WeakSet<Node>();

// A branch built later, or again, inserts a new placeholder for the same
// fallback: it belongs to the boundary it is a direct child of.
function fallbackOwner(placeholder: Element): BoundaryInfo | null {
  const registered = activeBoundaries.find(
    b => b.fallbackElement === placeholder
  );
  if (registered) return registered;
  const parent = placeholder.parentElement;
  const at = parent
    ? registeredClosest(parent)
    : activeBoundaries.find(b => b.element === boundaryContext());
  if (!at || (parent && parent !== at.element)) return null;
  const current = at.fallbackElement;
  return !current || !at.element.contains(current) ? at : null;
}

function snapshotRoot(root: Element): () => void {
  const mark = root.getAttribute('data-fallback');
  const hadStyle = root.hasAttribute('style');
  const owner = nodeExpando(root).__styleOwners?.props.get('display');
  const [value, priority] = baseStyleProp(root, 'display');
  return () => {
    if (mark === null) root.removeAttribute('data-fallback');
    else root.setAttribute('data-fallback', mark);
    if (!owner) setStyleProp(root, 'display', null);
    setBaseStyleProp(root, 'display', value || null, priority);
    if (owner) setStyleProp(root, 'display', ...owner);
    if (!hadStyle && !root.getAttribute('style')) root.removeAttribute('style');
  };
}

const noop = (): void => {};

function warnUnhiddenFallback(
  placeholder: Element,
  nodes: Node[],
  root: Element | null
): void {
  const tag = placeholder.tagName.toLowerCase();
  const hint = `Wrap the component in an element: <div @fallback><${tag}>…</${tag}></div>.`;
  if (!root)
    console.warn(
      `[ErrorBoundary] <${tag} @fallback> renders no element, so nothing is hidden with the fallback. ${hint}`
    );
  else if (nodes.some(n => n !== root && !isBlankText(n)))
    console.warn(
      `[ErrorBoundary] <${tag} @fallback> renders more than one root, or a root that @if/@for can replace; only the first element is hidden with the fallback. ${hint}`
    );
}

function authoredDisplay(el: Element | null): InlineDisplay | null {
  if (!(el as Partial<ElementCSSInlineStyle> | null)?.style) return null;
  const [value, priority] = baseStyleProp(el as Element, 'display');
  return value && value !== 'none' ? [value, priority] : null;
}

function isBlankText(node: Node): boolean {
  return node.nodeType === Node.TEXT_NODE && !node.textContent?.trim();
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
  if (!parentEl) return detachedParent(childBoundary);

  // Find the closest ancestor boundary element
  const parentBoundaryEl = parentEl.closest('[data-error]');
  if (!parentBoundaryEl) return detachedParent(childBoundary);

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
  if (boundary && attribute) setContext(boundary.element, hostInFallback);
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
  for (const child of Array.from(boundaryEl.children))
    if (child.hasAttribute('data-fallback')) return child;

  // If no direct child fallback found, search deeper but be more careful
  const allFallbacks = Array.from(
    boundaryEl.querySelectorAll('[data-fallback]')
  );
  for (const fallback of allFallbacks) {
    const fallbackBoundary = fallback.parentElement?.closest('[data-error]');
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
  const fallback: Node[] = fallbackRoots(fallbackEl);
  return Array.from(boundaryEl.childNodes).filter(n => {
    // Exclude the fallback element for this boundary
    if (fallback.includes(n) || replacing.has(n)) return false;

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

  showFallback(boundary);
}

// The hide is an override on top of the element's own style: releasing it lets a
// `[style]` binding or the authored inline display decide again.
function showFallback(boundary: BoundaryInfo): void {
  const el = boundary.fallbackElement;
  if (!el || !(el as Partial<ElementCSSInlineStyle>).style) return;
  if (hideRoots(el, false)) return;
  setStyleProp(el, 'display', null);
  const authored = fallbackDisplays.get(boundary);
  const [base, basePriority] = baseStyleProp(el, 'display');
  if (authored) {
    if (base !== authored[0] || basePriority !== authored[1])
      setBaseStyleProp(el, 'display', ...authored);
  } else if (base === 'none') setBaseStyleProp(el, 'display', null);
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

  if (fallbackElement) hideFallback(fallbackElement);
}

function warnIfFallbackShown(boundary: BoundaryInfo): void {
  queueMicrotask(() => {
    const fallback = boundary.fallbackElement as HTMLElement | null;
    if (boundary.isActive || !fallback?.isConnected) return;
    if (fallback.style?.getPropertyValue('display') === 'none') return;
    console.warn(
      '[ErrorBoundary] A @fallback is visible while its boundary shows no error: a `[style.display]` or `style` binding on it overrides the boundary. Bind display on an element inside the fallback instead.',
      fallback
    );
  });
}

/**
 * Hides the fallback element
 * @param fallbackEl - The fallback element to hide
 */
function hideFallback(fallbackEl: Element): void {
  if (!hideRoots(fallbackEl, true)) setStyleProp(fallbackEl, 'display', 'none');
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
  const position = positionAtCreation();

  const boundary: BoundaryInfo = {
    element: boundaryEl,
    errorSignal,
    fallbackElement: fallbackEl,
    contentPlaceholders: new Map(),
    isActive: false,
    slotParent: position
      ? (activeBoundaries.find(b => b.element === position.parentEl) ?? null)
      : null,
  };
  if (position) boundary.position = position;

  fallbackDisplays.set(boundary, authoredDisplay(fallbackEl));

  // Register BEFORE effect so nested lookups can find us
  activeBoundaries.push(boundary);

  // Initially hide fallback
  if (fallbackEl) {
    hideFallback(fallbackEl);
    if (import.meta.env?.DEV) warnIfFallbackShown(boundary);
  }

  // Set up reactive effect to toggle content/fallback based on error state
  const dispose = watchSignal(errorSignal, error => {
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
