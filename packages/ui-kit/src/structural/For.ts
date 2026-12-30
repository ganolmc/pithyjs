/** @codex
{
  "id": "pithy.ui-kit.for",
  "title": "<For> Structural Component",
  "category": "feature"
}
*/

import { effect, isSignal, type Signal } from '@pithyjs/signals';
import {
  createLoopManager,
  readChildPayload,
  type LoopManager,
} from '@pithyjs/core';
import { isValidJsIdentifier } from '@pithyjs/shared';

/** @codexApi {"parent":"pithy.ui-kit.for","name":"ForProps","stability":"stable","signature":"interface ForProps<T>"} */
export interface ForProps<T = unknown> {
  /** Reactive or static list of items to render */
  list: Signal<T[]> | T[];
  /** Key extractor — string property name or function */
  trackBy?: string | ((item: T, index: number) => string);
  /** Item variable name exposed to children (default: "item") */
  as?: string;
  /** Index variable name exposed to children (default: "index") */
  indexAs?: string;
  /** Count signal alias (default: "count") */
  countAs?: string;
  /** First signal alias (default: "first") */
  firstAs?: string;
  /** Last signal alias (default: "last") */
  lastAs?: string;
  /** Even signal alias (default: "even") */
  evenAs?: string;
  /** Odd signal alias (default: "odd") */
  oddAs?: string;
  /** Suppress the DEV warning when intentionally shadowing outer loop helpers */
  allowShadow?: boolean;
}

/** @codexApi {"parent":"pithy.ui-kit.for","name":"For","stability":"stable","signature":"<T>(props: ForProps<T>) => { el: DocumentFragment; destroy: () => void }"} */
export function For<T>({
  list,
  trackBy = undefined,
  as: _as = 'item',
  indexAs: _indexAs = 'index',
  countAs: _countAs = 'count',
  firstAs: _firstAs = 'first',
  lastAs: _lastAs = 'last',
  evenAs: _evenAs = 'even',
  oddAs: _oddAs = 'odd',
  allowShadow = false,
}: ForProps<T>): { el: DocumentFragment; destroy: () => void } {
  let as = _as;
  let indexAs = _indexAs;
  let countAs = _countAs;
  let firstAs = _firstAs;
  let lastAs = _lastAs;
  let evenAs = _evenAs;
  let oddAs = _oddAs;

  // Validate all alias props are valid JS identifiers (not reserved words).
  // Fallback always runs (prevents broken templates in prod); warning is DEV-only.
  const validateAlias = (
    value: string,
    name: string,
    fallback: string
  ): string => {
    if (!isValidJsIdentifier(value)) {
      if (import.meta.env?.DEV) {
        console.warn(
          `[<For>] Invalid "${name}" value: "${value}". Must be a valid, non-reserved JS identifier. Falling back to "${fallback}".`
        );
      }
      return fallback;
    }
    return value;
  };
  as = validateAlias(as, 'as', 'item');
  indexAs = validateAlias(indexAs, 'indexAs', 'index');
  countAs = validateAlias(countAs, 'countAs', 'count');
  firstAs = validateAlias(firstAs, 'firstAs', 'first');
  lastAs = validateAlias(lastAs, 'lastAs', 'last');
  evenAs = validateAlias(evenAs, 'evenAs', 'even');
  oddAs = validateAlias(oddAs, 'oddAs', 'odd');

  // 1. Read children from component context
  const {
    context: componentCtx,
    factory: childFactory,
    astNodes: childAstNodes,
    projected,
    slot,
    outer,
  } = readChildPayload();

  if (!childAstNodes && !childFactory) {
    if (projected || slot) {
      throw new Error(
        '[<For>] Children arrived as projected content, which cannot be repeated per item. Pass `componentScopes` from @pithyjs/ui-kit/compiler to htmlTransformPlugin().'
      );
    }
    if (import.meta.env?.DEV) {
      console.warn(
        '[<For>] No child AST nodes found. Ensure <For> has children in the template.'
      );
    }
    const emptyFragment = document.createDocumentFragment();
    return { el: emptyFragment, destroy: () => {} };
  }

  // 2. Build trackBy function
  let trackByFn: (item: T, index: number) => string;

  if (typeof trackBy === 'function') {
    trackByFn = trackBy;
  } else if (typeof trackBy === 'string') {
    trackByFn = (item: T) => String((item as Record<string, unknown>)[trackBy]);
  } else {
    trackByFn = (_item: T, index: number) => String(index);
  }

  // 3. Create anchor and fragment
  const anchor = document.createComment('#for-component');
  const fragment = document.createDocumentFragment();
  fragment.appendChild(anchor);

  // 4. Build parent context (strip all internal __ properties)
  const parentCtx: Record<string, unknown> = componentCtx
    ? Object.fromEntries(
        Object.entries(componentCtx).filter(
          ([k]) => !k.startsWith('__') || k === '__pithyRowLocals'
        )
      )
    : {};
  if (outer) parentCtx.__slotMap = outer;

  // Warn when nested <For> will shadow outer loop helpers without aliases
  if (import.meta.env?.DEV && !allowShadow) {
    const helperNames = [countAs, firstAs, lastAs, evenAs, oddAs];
    const shadowedHelpers = helperNames.filter(
      name => typeof parentCtx[name] === 'function'
    );
    if (shadowedHelpers.length > 0) {
      console.warn(
        `[<For>] Nested <For> detected. Helper signals (${shadowedHelpers.join(', ')}) ` +
          'from the outer loop will be shadowed. Use countAs/firstAs/lastAs/evenAs/oddAs to alias them, ' +
          'or pass allowShadow to suppress this warning.'
      );
    }
  }

  // 5. Delegate to createLoopManager with templateNodes
  const loopManager: LoopManager<T> = createLoopManager({
    anchor,
    trackByFn,
    parentCtx,
    itemVar: as,
    indexVar: indexAs,
    countVar: countAs,
    firstVar: firstAs,
    lastVar: lastAs,
    evenVar: evenAs,
    oddVar: oddAs,
    tag: 'For',
    ...(childFactory
      ? { itemFactory: childFactory }
      : { templateNodes: childAstNodes }),
  });

  // 6. Reactive effect that watches `list`
  if (import.meta.env?.DEV) {
    if (!isSignal(list) && Array.isArray(list)) {
      console.warn(
        "[<For>] list is a static array — updates won't be reactive. Wrap it in signal() for reactivity."
      );
    }
  }

  const disposers: (() => void)[] = [];

  const update = () => {
    let collection: T[];

    if (Array.isArray(list)) {
      collection = list;
    } else if (isSignal(list)) {
      collection = list();
    } else {
      if (import.meta.env?.DEV) {
        console.warn('[<For>] list prop is not an array or signal:', list);
      }
      collection = [];
    }

    if (!Array.isArray(collection)) {
      if (import.meta.env?.DEV) {
        console.warn(
          '[<For>] list signal did not return an array:',
          collection
        );
      }
      collection = [];
    }

    loopManager.update(collection);
  };

  try {
    disposers.push(effect(update));
  } catch (err) {
    // The caller gets no `destroy()` for the rows already built.
    loopManager.destroyAll();
    throw err;
  }

  // 7. Return fragment and destroy
  const destroy = () => {
    for (const d of disposers) d();
    loopManager.destroyAll();
  };

  return { el: fragment, destroy };
}
