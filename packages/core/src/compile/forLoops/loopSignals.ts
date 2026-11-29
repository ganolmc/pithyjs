/** @codex
{
  "id": "pithy.directive.loop-signals",
  "title": "Loop Reactive Signals", 
  "category": "directive"
}
*/

import { batch, signal, Signal } from '@pithyjs/signals';
import { rowLocalsOf, type RowLocals } from '../binds/staleRowProps';

export interface LoopSignals {
  itemSig: Signal<unknown>;
  countSig: Signal<number>;
  idxSig: Signal<number>;
  firstSig: Signal<boolean>;
  lastSig: Signal<boolean>;
  evenSig: Signal<boolean>;
  oddSig: Signal<boolean>;
}

/** @codexApi {"parent":"pithy.directive.loop-signals","name":"createLoopSignals","stability":"stable","signature":"<T>(item: T, idx: number, total: number) => LoopSignals"} */
/**
 * Creates all the reactive signals needed for a loop item
 */
export function createLoopSignals<T>(
  item: T,
  idx: number,
  total: number
): LoopSignals {
  const itemSig = signal<unknown>(item);
  const countSig = signal(total);
  const idxSig = signal(idx);
  const firstSig = signal(idx === 0);
  const lastSig = signal(idx === total - 1);
  const evenSig = signal(idx % 2 === 0);
  const oddSig = signal(idx % 2 === 1);

  return {
    itemSig,
    countSig,
    idxSig,
    firstSig,
    lastSig,
    evenSig,
    oddSig,
  };
}

/** @codexApi {"parent":"pithy.directive.loop-signals","name":"updateLoopSignals","stability":"stable","signature":"(signals: LoopSignals, idx: number, total: number) => void"} */
/**
 * Updates all positional signals for a loop item (idx, first, last, even, odd, count)
 * Uses batch() for optimal performance
 */
export function updateLoopSignals(
  signals: LoopSignals,
  idx: number,
  total: number
): void {
  batch(() => {
    signals.countSig.set(total);
    signals.idxSig.set(idx);
    signals.firstSig.set(idx === 0);
    signals.lastSig.set(idx === total - 1);
    signals.evenSig.set(idx % 2 === 0);
    signals.oddSig.set(idx % 2 === 1);
  });
}

/** @codexApi {"parent":"pithy.directive.loop-signals","name":"createLoopContext","stability":"stable","signature":"(parentCtx: Record<string, unknown>, signals: LoopSignals, itemVar: string, indexVar?: string, countVar?: string, firstVar?: string, lastVar?: string, evenVar?: string, oddVar?: string) => Record<string, unknown>"} */
/**
 * Creates the context object for a loop item with all necessary signals.
 * Helper signal names (count, first, last, even, odd) can be aliased to
 * avoid shadowing in nested loops.
 */
export function createLoopContext(
  parentCtx: Record<string, unknown>,
  signals: LoopSignals,
  itemVar: string,
  indexVar?: string,
  countVar = 'count',
  firstVar = 'first',
  lastVar = 'last',
  evenVar = 'even',
  oddVar = 'odd'
): Record<string, unknown> {
  const ctx: Record<string, unknown> = {
    ...parentCtx,
    [countVar]: signals.countSig,
    [firstVar]: signals.firstSig,
    [lastVar]: signals.lastSig,
    [evenVar]: signals.evenSig,
    [oddVar]: signals.oddSig,
    [itemVar]: signals.itemSig,
    ...(indexVar ? { [indexVar]: signals.idxSig } : {}),
  };
  if (import.meta.env?.DEV) {
    const locals: RowLocals = new Map(rowLocalsOf(parentCtx));
    locals.set(countVar, signals.countSig);
    locals.set(firstVar, signals.firstSig);
    locals.set(lastVar, signals.lastSig);
    locals.set(evenVar, signals.evenSig);
    locals.set(oddVar, signals.oddSig);
    locals.set(itemVar, signals.itemSig);
    if (indexVar) locals.set(indexVar, signals.idxSig);
    ctx.__pithyRowLocals = locals;
  }
  return ctx;
}
