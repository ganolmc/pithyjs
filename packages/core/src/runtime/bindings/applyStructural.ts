import { createRoot, effect } from '@pithyjs/signals';
import { compileExpression } from '../../compile/compileExpression';
import { isSSRMode } from '../../compile/ssrMode';
import { createLoopManager } from '../../compile/forLoops/createLoopManager';
import { flashUpdate } from '../../compile/binds/bindTextInterpolations';
import { compileTrackBy } from '../../compile/forLoops/loopHelpers';
import { anchorDisposer, blockDisposer } from '../../compile/disposeOrder';
import { withBranchBoundary } from '../../compile/binds/bindErrorBoundary';
import { withinRender } from '../../compile/ssrCrashes';
import { switchEvalMessage } from '../../compile/evalDiagnostics';
import {
  createLoopContext,
  createLoopSignals,
} from '../../compile/forLoops/loopSignals';
import type { IfDesc, ForDesc, SwitchDesc, BindingContext } from './types';

// ─── Structural directive handlers ────────────────────────────────────────────

function flashBranch(nodes: Node[]): void {
  queueMicrotask(() => {
    for (const node of nodes)
      if (node.nodeType === Node.ELEMENT_NODE) flashUpdate(node as Element);
  });
}

export function applyIf(
  d: IfDesc,
  commentMap: Map<string, Comment>,
  ctx: BindingContext,
  disposers: (() => void)[]
): void {
  const anchor = commentMap.get(`if:${d.pid}`);
  if (!anchor) return;

  let currentNodes: Node[] = [];
  let currentDisposers: (() => void)[] = [];

  function clearCurrent() {
    for (let i = currentDisposers.length - 1; i >= 0; i--) {
      try {
        currentDisposers[i]();
      } catch {
        /* ignore */
      }
    }
    currentDisposers = [];
    for (const node of currentNodes) {
      if (node.parentNode) node.parentNode.removeChild(node);
    }
    currentNodes = [];
  }

  if (isSSRMode()) {
    // SSR: evaluate once synchronously
    let matchIndex = -1;
    for (let i = 0; i < d.branches.length; i++) {
      const b = d.branches[i];
      if (b.expr === undefined) {
        matchIndex = i;
        break;
      }
      const fn = compileExpression(b.expr, ctx, false);
      if (fn()) {
        matchIndex = i;
        break;
      }
    }
    if (matchIndex >= 0)
      withinRender(() => {
        try {
          const { factory } = d.branches[matchIndex];
          const result = withBranchBoundary(anchor, () => factory(ctx));
          if (result?.el) {
            const nodes =
              result.el instanceof DocumentFragment
                ? Array.from(result.el.childNodes)
                : [result.el];
            const parent = anchor.parentNode;
            if (parent) {
              const insertRef = anchor.nextSibling;
              for (const node of nodes) parent.insertBefore(node, insertRef);
            }
            if (typeof result.destroy === 'function')
              disposers.push(anchorDisposer(result.destroy, anchor));
          }
        } catch (err) {
          if (import.meta.env?.DEV)
            console.error(`[AOT @if] Factory error:`, err);
        }
      });
    return;
  }

  // Pre-compile branch expressions once outside effect
  const branchEvaluators = d.branches.map(b =>
    b.expr !== undefined ? compileExpression(b.expr, ctx, false) : null
  );

  let previousMatchIndex = -1;

  const stopEffect = effect(() => {
    let matchIndex = -1;
    for (let i = 0; i < d.branches.length; i++) {
      if (branchEvaluators[i] === null) {
        matchIndex = i;
        break;
      }
      if (branchEvaluators[i]!()) {
        matchIndex = i;
        break;
      }
    }

    if (matchIndex === previousMatchIndex) return;
    previousMatchIndex = matchIndex;

    clearCurrent();

    if (matchIndex >= 0)
      withinRender(() => {
        try {
          const { factory } = d.branches[matchIndex];
          const result = createRoot(disposeRoot => {
            currentDisposers.push(disposeRoot);
            return withBranchBoundary(anchor, () => factory(ctx));
          });
          if (result?.el) {
            const nodes =
              result.el instanceof DocumentFragment
                ? Array.from(result.el.childNodes)
                : [result.el];
            const parent = anchor.parentNode;
            if (parent) {
              const insertRef = anchor.nextSibling;
              for (const node of nodes) parent.insertBefore(node, insertRef);
            }
            currentNodes = nodes;
            if (import.meta.env?.DEV) flashBranch(nodes);
            if (typeof result.destroy === 'function')
              currentDisposers.push(result.destroy);
            else if (import.meta.env?.DEV)
              console.warn(
                '[AOT @if] branch factory returned no destroy(); effects its nested directives create will outlive the branch'
              );
          }
        } catch (err) {
          if (import.meta.env?.DEV)
            console.error(`[AOT @if] Factory error:`, err);
        }
      });
  });

  disposers.push(blockDisposer(stopEffect, clearCurrent, anchor));
}

export function applyFor(
  d: ForDesc,
  commentMap: Map<string, Comment>,
  ctx: BindingContext,
  disposers: (() => void)[]
): void {
  const anchor = commentMap.get(`for:${d.pid}`);
  if (!anchor) return;

  if (isSSRMode()) {
    const collFn = compileExpression<unknown[]>(d.expr, ctx, []);
    const collection = collFn() ?? [];
    const parent = anchor.parentNode;
    if (!parent) return;

    const insertBefore: Node | null = anchor.nextSibling;
    withinRender(() =>
      withBranchBoundary(anchor, () => {
        for (let i = 0; i < collection.length; i++) {
          const itemCtx = buildItemContext(
            ctx,
            d,
            collection[i],
            i,
            collection.length
          );
          try {
            const result = d.factory(itemCtx);
            if (result?.el) {
              const nodes =
                result.el instanceof DocumentFragment
                  ? Array.from(result.el.childNodes)
                  : [result.el];
              for (const node of nodes) parent.insertBefore(node, insertBefore);
              if (typeof result.destroy === 'function')
                disposers.push(
                  anchorDisposer(result.destroy, nodes[0] ?? anchor)
                );
            }
          } catch (err) {
            if (import.meta.env?.DEV)
              console.error(`[AOT @for] Factory error at index ${i}:`, err);
          }
        }
      })
    );
    return;
  }

  const collFn = compileExpression<unknown[]>(d.expr, ctx, []);
  const loopManager = createLoopManager({
    anchor,
    trackByFn: compileTrackBy(d.trackBy, d.item, d.index, ctx),
    parentCtx: ctx,
    itemVar: d.item,
    indexVar: d.index,
    tag: d.tag,
    itemFactory: itemCtx => {
      const result = d.factory(itemCtx);
      const el = document.createDocumentFragment();
      if (result?.el) el.append(result.el);
      return { el, destroy: result?.destroy ?? (() => {}) };
    },
  });

  const stopEffect = effect(() => {
    try {
      const collection = collFn();
      if (!Array.isArray(collection) && import.meta.env?.DEV)
        console.warn('[AOT @for] collection is not an array:', collection);
      loopManager.update(Array.isArray(collection) ? collection : []);
    } catch (err) {
      if (import.meta.env?.DEV) console.error('[AOT @for] update failed:', err);
      loopManager.update([]);
    }
  });

  disposers.push(
    blockDisposer(stopEffect, () => loopManager.destroyAll(), anchor)
  );
}

function buildItemContext(
  parentCtx: BindingContext,
  d: ForDesc,
  item: unknown,
  index: number,
  length: number
): BindingContext {
  return createLoopContext(
    parentCtx,
    createLoopSignals(item, index, length),
    d.item,
    d.index
  );
}

export function applySwitch(
  d: SwitchDesc,
  pidMap: Map<string, Element>,
  ctx: BindingContext,
  disposers: (() => void)[]
): void {
  const containerEl = pidMap.get(d.pid);
  if (!containerEl) return;

  let currentNodes: Node[] = [];
  let currentDisposers: (() => void)[] = [];

  function clearCurrent() {
    for (let i = currentDisposers.length - 1; i >= 0; i--) {
      try {
        currentDisposers[i]();
      } catch {
        /* ignore */
      }
    }
    currentDisposers = [];
    for (const node of currentNodes) {
      if (node.parentNode) node.parentNode.removeChild(node);
    }
    currentNodes = [];
  }

  if (isSSRMode()) {
    const switchVal = evaluate(
      compileExpression(d.expr, ctx),
      '@switch',
      d.expr
    );
    let matchIndex = -1;
    let defaultIndex = -1;
    for (let i = 0; i < d.cases.length; i++) {
      const c = d.cases[i];
      if (c.val === undefined) {
        if (defaultIndex === -1) defaultIndex = i;
        continue;
      }
      const caseVal = evaluate(compileExpression(c.val, ctx), '@case', c.val);
      if (caseVal === switchVal) {
        matchIndex = i;
        break;
      }
    }
    if (matchIndex === -1) matchIndex = defaultIndex;
    if (matchIndex >= 0)
      withinRender(() => {
        try {
          const { factory } = d.cases[matchIndex];
          const result = withBranchBoundary(
            containerEl,
            () => factory(ctx),
            true
          );
          if (result?.el) {
            const nodes =
              result.el instanceof DocumentFragment
                ? Array.from(result.el.childNodes)
                : [result.el];
            for (const node of nodes) containerEl.appendChild(node);
            if (typeof result.destroy === 'function')
              disposers.push(anchorDisposer(result.destroy, containerEl));
          }
        } catch (err) {
          if (import.meta.env?.DEV)
            console.error(`[AOT @switch] Factory error:`, err);
        }
      });
    return;
  }

  // Pre-compile switch expression and case values once outside effect
  const switchEval = compileExpression(d.expr, ctx);
  const caseEvals = d.cases.map(c =>
    c.val !== undefined ? compileExpression(c.val, ctx) : null
  );

  let previousMatchIndex = -1;

  const stopEffect = effect(() => {
    const switchVal = evaluate(switchEval, '@switch', d.expr);
    let matchIndex = -1;
    let defaultIndex = -1;
    for (let i = 0; i < d.cases.length; i++) {
      const caseEval = caseEvals[i];
      if (caseEval === null) {
        if (defaultIndex === -1) defaultIndex = i;
        continue;
      }
      if (evaluate(caseEval, '@case', d.cases[i].val ?? '') === switchVal) {
        matchIndex = i;
        break;
      }
    }
    if (matchIndex === -1) matchIndex = defaultIndex;

    if (matchIndex === previousMatchIndex) return;
    previousMatchIndex = matchIndex;

    clearCurrent();

    if (matchIndex >= 0)
      withinRender(() => {
        try {
          const { factory } = d.cases[matchIndex];
          const result = createRoot(disposeRoot => {
            currentDisposers.push(disposeRoot);
            return withBranchBoundary(containerEl, () => factory(ctx), true);
          });
          if (result?.el) {
            const nodes =
              result.el instanceof DocumentFragment
                ? Array.from(result.el.childNodes)
                : [result.el];
            for (const node of nodes) containerEl.appendChild(node);
            currentNodes = nodes;
            if (import.meta.env?.DEV) flashBranch(nodes);
            if (typeof result.destroy === 'function')
              currentDisposers.push(result.destroy);
            else if (import.meta.env?.DEV)
              console.warn(
                '[AOT @switch] branch factory returned no destroy(); effects its nested directives create will outlive the branch'
              );
          }
        } catch (err) {
          if (import.meta.env?.DEV)
            console.error(`[AOT @switch] Factory error:`, err);
        }
      });
  });

  disposers.push(blockDisposer(stopEffect, clearCurrent, containerEl));
}

/** A throwing `@switch` or `@case` reads as `undefined`, as in dev. */
function evaluate(
  fn: () => unknown,
  kind: '@switch' | '@case',
  expr: string
): unknown {
  try {
    return fn();
  } catch (err) {
    if (import.meta.env?.DEV) console.error(switchEvalMessage(kind, expr), err);
    return undefined;
  }
}
