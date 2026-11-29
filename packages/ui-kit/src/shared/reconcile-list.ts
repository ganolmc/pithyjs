/** @codex
{
  "id": "pithy.ui-kit.reconcile-list",
  "title": "Imperative Keyed List Reconciler",
  "category": "runtime"
}
*/

/**
 * Keyed, imperative list reconciler for section components.
 *
 * The framework's <For> / createLoopManager render from a compiled AST, which
 * imperatively-built section rows (document.createElement) can't drive — hence
 * this parallel primitive.
 */

import { effect } from '@pithyjs/signals';
import { type Reactive, readReactive } from './clickable';

/** A reconciled row: its element, an in-place patcher, and a disposer. */
/** @codexApi {"parent":"pithy.ui-kit.reconcile-list","name":"ListRow","stability":"stable","signature":"interface ListRow<T>"} */
export interface ListRow<T> {
  el: HTMLElement;
  /** Patch the row's content to reflect a new item with the same key. */
  update: (item: T, index: number) => void;
  destroy: () => void;
}

/** @codexApi {"parent":"pithy.ui-kit.reconcile-list","name":"ReconcileListOptions","stability":"stable","signature":"interface ReconcileListOptions<T>"} */
export interface ReconcileListOptions<T> {
  /** Container the rows live in. Rows are appended/reordered as direct children. */
  parent: HTMLElement;
  /** Static array or `() => T[]` accessor (editor wraps reactive props as accessors). */
  list: Reactive<T[]>;
  /** Stable key per item. Falls back to index when omitted. */
  keyOf?: (item: T, index: number) => string;
  /** Build a row's DOM + patcher + disposer for a never-before-seen key. */
  renderRow: (item: T, index: number) => ListRow<T>;
}

/**
 * Reconcile `parent`'s children against `list`, reusing rows by key.
 *
 * When `list` is an accessor, the reconcile runs inside an `effect` so editor
 * signal writes live-patch. Returns a disposer that stops the effect and
 * destroys all live rows.
 */
/** @codexApi {"parent":"pithy.ui-kit.reconcile-list","name":"reconcileList","stability":"stable","signature":"<T>(options: ReconcileListOptions<T>) => () => void"} */
export function reconcileList<T>({
  parent,
  list,
  keyOf,
  renderRow,
}: ReconcileListOptions<T>): () => void {
  const keyFn = keyOf ?? ((_item: T, index: number) => String(index));
  const rows = new Map<string, ListRow<T>>();

  const globalScope = globalThis as { __pithyRenderingComponent?: boolean };

  function run(): void {
    const wasRendering = globalScope.__pithyRenderingComponent;
    globalScope.__pithyRenderingComponent = true;
    try {
      reconcile();
    } finally {
      globalScope.__pithyRenderingComponent = wasRendering;
    }
  }

  function reconcile(): void {
    const raw = readReactive(list);
    const collection = Array.isArray(raw) ? raw : [];

    const newKeys: string[] = [];
    const newKeySet = new Set<string>();
    for (let i = 0; i < collection.length; i++) {
      const k = keyFn(collection[i], i);
      newKeys.push(k);
      if (import.meta.env?.DEV && newKeySet.has(k)) {
        console.warn(`[reconcileList] duplicate key detected: ${k}`);
      }
      newKeySet.add(k);
    }

    for (const [key, row] of rows) {
      if (!newKeySet.has(key)) {
        row.destroy();
        row.el.remove();
        rows.delete(key);
      }
    }

    // Build / patch rows in target order, then place each before a moving cursor
    // walking backwards so a row only moves when it is genuinely out of order.
    let cursor: ChildNode | null = null;
    for (let i = collection.length - 1; i >= 0; i--) {
      const key = newKeys[i];
      const item = collection[i];
      let row = rows.get(key);
      if (row) {
        row.update(item, i);
      } else {
        row = renderRow(item, i);
        rows.set(key, row);
      }
      if (row.el.nextSibling !== cursor || row.el.parentNode !== parent) {
        parent.insertBefore(row.el, cursor);
      }
      cursor = row.el;
    }
  }

  if (typeof list === 'function') {
    const stop = effect(run);
    return () => {
      stop();
      for (const row of rows.values()) row.destroy();
      rows.clear();
    };
  }

  run();
  return () => {
    for (const row of rows.values()) row.destroy();
    rows.clear();
  };
}
