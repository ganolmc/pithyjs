/** @codex
{
  "id": "pithy.runtime.ssr-crashes",
  "title": "SSR Unhandled Component Crash Collector",
  "category": "runtime",
  "risk": "high"
}
*/

import { untrack } from '@pithyjs/signals';
import { pithyGlobals } from '../types/globals';
import { isSSRMode } from './ssrMode';
import {
  boundaryContext,
  findParentBoundary,
  inOwnFallback,
  inBranch,
  isInHiddenContent,
  registeredClosest,
  setBoundaryError,
  slotOwnerOf,
  type BoundaryInfo,
} from './binds/bindErrorBoundary';

/**
 * A component render crash recorded during a static/server render.
 */
export interface SSRRenderCrash {
  /** The custom-element placeholder the crashed component was to replace. */
  el: Element;
  /** Authored tag name, for the failure message. */
  tag: string;
  /** The error the component threw. */
  error: Error;
}

/**
 * Crashes recorded during the current server render, keyed by the placeholder
 * element so a later binding pass over the same element can retract its own
 * earlier record (see `clearSSRRenderCrash`).
 *
 * Held on `globalThis`, not in this module. `@pithyjs/ssr` depends on
 * `@pithyjs/core` as a regular dependency, so an app and the SSR package can
 * resolve two physical copies: `html()` would record into the app's copy while
 * `renderToString()` collected and reset the SSR package's, reintroducing
 * BUG-018 *and* leaking the app copy's DOM records for the life of the process.
 * The same reasoning already puts `__PITHY_SSR__` and `__getComponentContext`
 * on this bridge.
 *
 * A `Map` (not a `WeakMap`) because the collector must be enumerable at flush
 * time. `resetSSRRenderCrashes()` is what keeps it from retaining DOM across
 * renders — the SSR renderer calls it in a `finally`.
 */
function crashRegistry(): Map<Element, SSRRenderCrash> {
  const g = pithyGlobals();
  return (g.__pithySSRCrashes ??= new Map()) as Map<Element, SSRRenderCrash>;
}

/**
 * Forget any crash previously recorded for `el`.
 *
 * Called only at points where the record is provably no longer the outcome, and
 * NEVER before invoking a component. Retracting eagerly at the top of an attempt
 * hides a failed retry: a component that throws detached and then returns
 * something unusable would have its only record erased, shipping a page with a
 * missing subtree and a green build. The three call sites are:
 *
 *   1. A boundary ACCEPTING the error (`setBoundaryError()` returning `true`).
 *      A boundary merely being in scope is not enough — an already-active one
 *      with no free ancestor rejects the error, and that is as unhandled as
 *      having no boundary at all.
 *   2. A component returning a usable node that then successfully reaches the
 *      document, i.e. after `replaceWith` has not thrown.
 *   3. An element that has left the tree being bound (`scope.contains(el)` in
 *      `bindComponentTags`, `fragment.contains(el)` in `applyBindings`). It can
 *      no longer contribute to the output, so any record for it is stale.
 *
 * Every one of these is mutation-tested; removing any of them turns a correct
 * render into a failed route, or a broken one into a silent success.
 */
/** @codexApi {"parent":"pithy.runtime.ssr-crashes","name":"clearSSRRenderCrash","stability":"internal","signature":"(el: Element) => void"} */
export function clearSSRRenderCrash(el: Element): void {
  crashRegistry().delete(el);
}

/**
 * Record a component failure that no error boundary took ownership of.
 *
 * The precondition is **not** "no boundary was in scope". It is that no boundary
 * ACCEPTED the error, which is a strictly weaker thing: `setBoundaryError()`
 * rejects an error when the nearest boundary is already showing one and no
 * ancestor is free, and both binders call this on that path with a boundary
 * very much present. Getting the two confused is what this whole module exists
 * to prevent.
 *
 * Nor is "crash" limited to a thrown error. The binders also record a component
 * that returned an unusable result, and one whose rendered node failed to reach
 * the document — both leave the raw tag exactly where a throw would, which is
 * the same content loss from the page's point of view.
 *
 * Callers must have established `isSSRMode()` themselves; this does not
 * re-check.
 */
function recordSSRRenderCrash(el: Element, tag: string, error: unknown): void {
  crashRegistry().set(el, {
    el,
    tag,
    error: error instanceof Error ? error : new Error(String(error)),
  });
}

/**
 * Drop every recorded crash. Called by the SSR renderer before a render starts
 * and again in its `finally`, so one route's crash can never fail the next.
 */
/** @codexApi {"parent":"pithy.runtime.ssr-crashes","name":"resetSSRRenderCrashes","stability":"stable","signature":"() => void"} */
export function resetSSRRenderCrashes(): void {
  crashRegistry().clear();
  const g = pithyGlobals();
  g.__pithyAttributedCrashes = [];
  g.__pithyRenderDepth = 0;
}

/**
 * An element that left the tree being bound contributes nothing to the output:
 * its recorded crash is stale, and an attributed one is only logged.
 */
/** @codexApi {"parent":"pithy.runtime.ssr-crashes","name":"forgetCrash","stability":"internal","signature":"(el: Element) => void"} */
export function forgetCrash(el: Element): void {
  clearSSRRenderCrash(el);
  const crash = takeAttributedCrash(el);
  if (crash) logCrash(crash);
}

function takeAttributedCrash(el: Element): AttributedCrash | undefined {
  const list = heldCrashes();
  const at = list?.findIndex(crash => crash.el === el) ?? -1;
  return at >= 0 ? list?.splice(at, 1)[0] : undefined;
}

/**
 * Return the crashes still recorded once the render has finished, and empty
 * the collector.
 *
 * Every surviving record is a failure. A record is only ever retracted by
 * `clearSSRRenderCrash`, i.e. by a genuine re-attempt at the same element that
 * then went better — never by inspecting the finished tree.
 *
 * An earlier draft re-resolved each record's boundary here, dropping any crash
 * whose element had ended up inside an `@error-boundary`. That is unsound,
 * because a boundary *existing* above an element is not the same as that
 * boundary having *handled* the crash. A crash that a boundary rejected, or
 * that ran where no boundary resolved, is placed under one afterwards just the
 * same. Re-resolution dropped such a record: the boundary signal stayed null,
 * its fallback never activated, the raw component tag shipped, and the build
 * went green — the exact BUG-018 symptom, reintroduced by its own fix.
 *
 * A crash in a branch, slot or component built detached is attributed to its
 * boundary instead (`deferCrash`); whatever is still attributed here is
 * recorded.
 */
/** @codexApi {"parent":"pithy.runtime.ssr-crashes","name":"collectUnhandledSSRRenderCrashes","stability":"stable","signature":"() => SSRRenderCrash[]"} */
export function collectUnhandledSSRRenderCrashes(): SSRRenderCrash[] {
  resolveAttributedCrashes('collect');
  const registry = crashRegistry();
  const unhandled = [...registry.values()];
  registry.clear();
  return unhandled;
}

/**
 * Hand a component failure to its `@error-boundary`, or record it if none takes
 * it. Returns whether a boundary accepted ownership.
 *
 * The single funnel for every way a component can fail to produce content: a
 * thrown error, an unusable return value, and a rendered node that never reached
 * the document. They were handled in five separate places and drifted — the
 * throw paths consulted the boundary while the malformed paths recorded
 * directly, so a component under `@error-boundary` that returned garbage left
 * the boundary signal null, rendered no fallback, and failed the route, even
 * though the code called it "the same content loss as a crash".
 *
 * With no `boundary`, a failure in a branch, slot or component built detached
 * is attributed to the boundary its render sits under (`deferCrash`) and counts
 * as handled here; `attribution` says how it is logged if no boundary takes it.
 *
 * Callers still do their own logging, since the wording differs per failure.
 */
/** @codexApi {"parent":"pithy.runtime.ssr-crashes","name":"reportComponentFailure","stability":"internal","signature":"(el: Element, tag: string, error: Error, boundary: BoundaryInfo | null, attribution?: Attribution) => boolean"} */
export function reportComponentFailure(
  el: Element,
  tag: string,
  error: Error,
  boundary: BoundaryInfo | null,
  attribution: Attribution = {}
): boolean {
  if (!boundary && deferCrash(el, tag, error, attribution)) return true;
  return settleFailure(el, tag, error, boundary, attribution);
}

/** How an attributed crash is logged: `message` if no boundary takes it, `onCaptured` if one does. */
export interface Attribution {
  message?: string | null;
  onCaptured?: () => void;
}

function settleFailure(
  el: Element,
  tag: string,
  error: Error,
  boundary: BoundaryInfo | null,
  attribution: Attribution = {}
): boolean {
  while (boundary && inOwnFallback(boundary, el)) {
    const from: BoundaryInfo = boundary;
    boundary = findParentBoundary(from);
    if (
      !boundary &&
      !from.element.isConnected &&
      deferCrash(el, tag, error, attribution)
    )
      return true;
  }
  // A boundary in scope is not a boundary that accepted: an already-active one
  // with no free ancestor rejects, and that is as unhandled as having none.
  const accepted = boundary ? setBoundaryError(boundary, error) : false;

  if (isSSRMode()) {
    if (accepted || isInHiddenContent(el)) clearSSRRenderCrash(el);
    else recordSSRRenderCrash(el, tag, error);
  }

  return accepted;
}

/** A crash raised where no boundary was reachable, owned by the boundary its render sat under. */
interface AttributedCrash extends SSRRenderCrash {
  /** The boundary the branch, slot or component was built for: the crash waits until it is inside. */
  boundaryEl: Element;
  message: string | null;
  onCaptured?: () => void;
  ops: CrashOps;
  /** The outermost render it was attributed in; `0` outside any. */
  render: number;
}

/** The copy of core that attributed a crash answers these, against its own boundaries. */
interface CrashOps {
  locate: (el: Element) => BoundaryInfo | null;
  owner: (node: Node) => Element | null;
  hidden: (node: Node) => boolean;
  parent: (boundary: BoundaryInfo) => BoundaryInfo | null;
  ownFallback: (boundary: BoundaryInfo, el: Element) => boolean;
  settle: typeof settleFailure;
}

const ops: CrashOps = {
  locate: registeredClosest,
  owner: slotOwnerOf,
  hidden: isInHiddenContent,
  parent: findParentBoundary,
  ownFallback: inOwnFallback,
  settle: settleFailure,
};

let taskEndQueued = false;

// A crash that is neither in place nor hidden when a render ends may belong to
// content its caller inserts right after (a slot rendered from an effect): it
// waits once, to the end of the task, before it is reported.
function resolveAtTaskEnd(): void {
  if (taskEndQueued) return;
  taskEndQueued = true;
  queueMicrotask(() => {
    taskEndQueued = false;
    resolveAttributedCrashes('task');
  });
}

// Shared on `globalThis` for the reason the registry is: a second copy of core
// must neither miss these nor resolve them in the middle of a render.

function heldCrashes(): AttributedCrash[] | undefined {
  return pithyGlobals().__pithyAttributedCrashes as
    | AttributedCrash[]
    | undefined;
}

function renderDepth(change = 0): number {
  const g = pithyGlobals();
  return (g.__pithyRenderDepth = (g.__pithyRenderDepth ?? 0) + change);
}

function currentRender(): number {
  return renderDepth() > 0 ? (pithyGlobals().__pithyRenderId ?? 0) : 0;
}

function crashedElements(): WeakSet<Element> {
  const g = pithyGlobals();
  return (g.__pithyCrashedElements ??= new WeakSet()) as WeakSet<Element>;
}

/** Whether `el` crashed and was attributed; a retry would run its setup twice, which a build never does. */
/** @codexApi {"parent":"pithy.runtime.ssr-crashes","name":"hasCrashed","stability":"internal","signature":"(el: Element) => boolean"} */
export function hasCrashed(el: Element): boolean {
  return crashedElements().has(el);
}

/**
 * Brackets a render transaction: a template bind, or one structural update
 * that builds a branch and inserts it. Attributed crashes are resolved when the
 * outermost one ends, so a boundary hides its content only once everything in
 * it is bound and in place.
 */
/** @codexApi {"parent":"pithy.runtime.ssr-crashes","name":"withinRender","stability":"internal","signature":"<T>(fn: () => T) => T"} */
export function withinRender<T>(fn: () => T): T {
  const g = pithyGlobals();
  if (renderDepth() === 0) g.__pithyRenderId = (g.__pithyRenderId ?? 0) + 1;
  const render = g.__pithyRenderId ?? 0;
  renderDepth(1);
  let failed = false;
  try {
    return fn();
  } catch (err) {
    failed = true;
    throw err;
  } finally {
    renderDepth(-1);
    // Never throws, so a failed render keeps its own error. Its caller disposes
    // what it bound, boundaries included, so its own crashes are only reported.
    if (failed && renderDepth() === 0) reportCrashesOf(render);
    else resolveAttributedCrashes();
  }
}

function branchFailures(): WeakSet<Element> {
  const g = pithyGlobals();
  return (g.__pithyBranchFailures ??= new WeakSet()) as WeakSet<Element>;
}

/** Logs a component failure, and marks `el` when it failed in a branch. */
/** @codexApi {"parent":"pithy.runtime.ssr-crashes","name":"logFailure","stability":"internal","signature":"(el: Element, log: () => void) => void"} */
export function logFailure(el: Element, log: () => void): void {
  if (inBranch()) branchFailures().add(el);
  log();
}

/** Whether `el` failed while its branch was built; the pass that binds the inserted branch would retry it (BUG-161). */
/** @codexApi {"parent":"pithy.runtime.ssr-crashes","name":"failedInBranch","stability":"internal","signature":"(el: Element) => boolean"} */
export function failedInBranch(el: Element): boolean {
  return branchFailures().has(el);
}

/**
 * Attributes a crash that reached no boundary through the DOM to the boundary
 * its render sits under (`boundaryContext`): a branch, slot or component built
 * detached. Returns `false` with no such context, so the caller handles the
 * crash as before.
 */
/** @codexApi {"parent":"pithy.runtime.ssr-crashes","name":"deferCrash","stability":"internal","signature":"(el: Element, tag: string, error: Error, attribution?: Attribution) => boolean"} */
export function deferCrash(
  el: Element,
  tag: string,
  error: Error,
  { message = null, onCaptured }: Attribution = {}
): boolean {
  const boundaryEl = boundaryContext();
  if (!boundaryEl) return false;
  crashedElements().add(el);
  takeAttributedCrash(el);
  (pithyGlobals().__pithyAttributedCrashes ??= []).push({
    el,
    tag,
    error,
    boundaryEl,
    message,
    onCaptured,
    ops,
    render: currentRender(),
  });
  if (renderDepth() === 0) resolveAtTaskEnd();
  return true;
}

function hold(crash: AttributedCrash): void {
  (pithyGlobals().__pithyAttributedCrashes ??= []).push(crash);
  if (renderDepth() === 0) resolveAtTaskEnd();
}

function reportCrashesOf(render: number): void {
  const list = heldCrashes();
  if (!list?.length) return;
  for (const crash of list.splice(0)) {
    if (crash.render !== render) list.push(crash);
    else
      try {
        unhandled(crash);
      } catch (err) {
        reportResolveFailure([crash], err);
      }
  }
}

function logCrash(crash: AttributedCrash): void {
  if (crash.message) console.error(crash.message, crash.error);
}

function unhandled(crash: AttributedCrash): void {
  crash.ops.settle(crash.el, crash.tag, crash.error, null);
  logCrash(crash);
}

/**
 * Resolves attributed crashes once they are in place. Each goes to the nearest
 * registered boundary at its final position, exactly as a crash placed there
 * would, and within one resolution a boundary takes at most one error. In the
 * browser this waits for the
 * outermost render to end. A static render binds text once, so there the
 * component pass of the template that owns a boundary resolves its crashes
 * (`scope`), before that template's text is bound and after its components
 * ran. `task` runs at the end of the task; `collect` after the HTML is
 * serialized, and only records.
 */
/** @codexApi {"parent":"pithy.runtime.ssr-crashes","name":"resolveAttributedCrashes","stability":"internal","signature":"(mode?: 'render' | 'task' | 'collect', scope?: ParentNode) => void"} */
export function resolveAttributedCrashes(
  mode: 'render' | 'task' | 'collect' = 'render',
  scope?: ParentNode
): void {
  const list = heldCrashes();
  if (!list?.length) return;
  const midRender = mode === 'render' && renderDepth() > 0;
  if (midRender && (!scope || !isSSRMode())) return;
  const groups = new Map<BoundaryInfo, AttributedCrash[]>();
  const into = (boundary: BoundaryInfo, crash: AttributedCrash) => {
    const group = groups.get(boundary);
    if (group) group.push(crash);
    else groups.set(boundary, [crash]);
  };
  let waiting = false;
  for (const crash of list.splice(0)) {
    try {
      if (mode === 'collect') {
        unhandled(crash);
        continue;
      }
      if (midRender && !scope?.contains(crash.boundaryEl)) {
        list.push(crash);
        continue;
      }
      const target = placedAt(crash);
      if (partOfShown(crash, target)) {
        logCrash(crash);
        continue;
      }
      if (target) into(target, crash);
      // In its boundary with no registered one around it, or out of time.
      else if (
        mode === 'task' ||
        (!midRender && crash.boundaryEl.contains(crash.el))
      )
        unhandled(crash);
      else {
        // Not inserted yet: its caller may insert it right after.
        list.push(crash);
        waiting ||= !midRender;
      }
    } catch (err) {
      reportResolveFailure([crash], err);
    }
  }
  if (waiting) resolveAtTaskEnd();
  const innermostFirst = [...groups.entries()]
    .map(entry => ({ entry, depth: depthOf(entry[0].element) }))
    .sort((a, b) => b.depth - a.depth)
    .map(({ entry }) => entry);
  const run: Run = {
    groups,
    handled: new Set(),
    settled: new Set(),
    resolved: new Set(),
    final: mode === 'task',
  };
  for (const [boundary, group] of innermostFirst) {
    try {
      resolveGroup(boundary, group, run);
    } catch (err) {
      reportResolveFailure(group, err);
    }
  }
}

function reportResolveFailure(crashes: AttributedCrash[], err: unknown): void {
  for (const crash of crashes)
    if (isSSRMode()) recordSSRRenderCrash(crash.el, crash.tag, crash.error);
  console.error('❌ Resolving a component crash failed:', err);
}

function depthOf(node: Node): number {
  let depth = 0;
  for (let at = node.parentNode; at; at = at.parentNode) depth++;
  return depth;
}

interface Run {
  groups: Map<BoundaryInfo, AttributedCrash[]>;
  handled: Set<BoundaryInfo>;
  settled: Set<BoundaryInfo>;
  resolved: Set<BoundaryInfo>;
  final: boolean;
}

function settleContent(boundary: BoundaryInfo, run: Run): void {
  if (run.settled.has(boundary)) return;
  run.settled.add(boundary);
  for (const [inner, group] of run.groups)
    if (
      inner !== boundary &&
      boundary.element.contains(inner.element) &&
      !boundary.fallbackElement?.contains(inner.element)
    )
      resolveGroup(inner, group, run);
  for (const crash of run.groups.get(boundary) ?? []) {
    if (boundary.fallbackElement?.contains(crash.el)) continue;
    if (partOfShown(crash, boundary)) logCrash(crash);
    else deliver(crash, boundary, run);
  }
}

/**
 * One boundary's crashes, content before fallback, so the outcome does not
 * depend on the order they happened in. Each is handled as a crash placed there
 * directly: a content crash goes to the boundary, a fallback crash further out.
 */
function resolveGroup(
  boundary: BoundaryInfo,
  group: AttributedCrash[],
  run: Run
): void {
  if (run.resolved.has(boundary)) return;
  run.resolved.add(boundary);
  settleContent(boundary, run);
  for (const crash of group) {
    if (!boundary.fallbackElement?.contains(crash.el)) continue;
    const outer = crash.ops.parent(boundary);
    if (!outer && !run.final && !boundary.element.isConnected) hold(crash);
    else if (partOfShown(crash, outsideOwnFallback(crash, outer)))
      logCrash(crash);
    else deliver(crash, outer, run);
  }
}

function outsideOwnFallback(
  crash: AttributedCrash,
  from: BoundaryInfo | null
): BoundaryInfo | null {
  let at = from;
  while (at && crash.ops.ownFallback(at, crash.el)) at = crash.ops.parent(at);
  return at;
}

// Slot content a portal moves out of its boundary goes to that boundary, as a
// component crash in it does through the slot frame. Only the nodes a slot
// rendered carry an owner: a root a component mounts during setup has none.
function placedAt(crash: AttributedCrash): BoundaryInfo | null {
  const { el, ops } = crash;
  const at = ops.locate(el);
  if (at || !el.isConnected) return at;
  const owner = ops.owner(el);
  return owner && !owner.contains(el) ? ops.locate(owner) : null;
}

// A delivery earlier in the resolution can hide it. A nearest boundary still
// free takes it, though an ancestor hides both, as it would a crash placed there.
function partOfShown(
  crash: AttributedCrash,
  nearest: BoundaryInfo | null
): boolean {
  return crash.ops.hidden(crash.el) && (!nearest || showsError(nearest));
}

// As `setBoundaryError` decides: by the signal, which a `batch()` sets before
// the boundary's effect updates `isActive`.
function showsError(boundary: BoundaryInfo): boolean {
  return untrack(() => boundary.errorSignal()) !== null;
}

/**
 * Hands a crash to the first boundary from `from` outward that is not already
 * showing an error, as `setBoundaryError` escalates a crash placed there. One
 * that reaches a boundary showing an error from this resolution is part of it.
 */
function deliver(
  crash: AttributedCrash,
  from: BoundaryInfo | null,
  run: Run
): void {
  const { handled, final } = run;
  for (let at = from; at; at = crash.ops.parent(at)) {
    if (crash.ops.ownFallback(at, crash.el)) {
      if (!final && !at.element.isConnected && !crash.ops.parent(at)) {
        hold(crash);
        return;
      }
      settleContent(at, run);
      continue;
    }
    if (handled.has(at)) {
      logCrash(crash);
      return;
    }
    if (showsError(at)) continue;
    let accepted = false;
    try {
      accepted = crash.ops.settle(crash.el, crash.tag, crash.error, at);
    } catch (err) {
      // An effect of the boundary threw; the crash is settled only if it took it.
      if (!showsError(at)) reportResolveFailure([crash], err);
      else console.error('❌ Resolving a component crash failed:', err);
      handled.add(at);
      return;
    }
    if (accepted) {
      handled.add(at);
      crash.onCaptured?.();
    } else logCrash(crash);
    return;
  }
  unhandled(crash);
}

/**
 * Before a component inside a boundary's fallback renders in a static render,
 * that boundary takes its crashes, so content the component renders from the
 * error (text is bound once there) has it.
 */
/** @codexApi {"parent":"pithy.runtime.ssr-crashes","name":"resolveBeforeFallback","stability":"internal","signature":"(el: Element) => void"} */
export function resolveBeforeFallback(el: Element): void {
  if (!isSSRMode() || !heldCrashes()?.length) return;
  const owner = el.closest('[data-fallback]')?.closest('[data-error]');
  if (owner) resolveAttributedCrashes('render', owner);
}
