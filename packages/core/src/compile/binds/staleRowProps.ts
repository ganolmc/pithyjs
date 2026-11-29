import { effect, untrack } from '@pithyjs/signals';
import { isSSRMode } from '../ssrMode';

export type RowLocals = Map<string, () => unknown>;

const warned = new WeakMap<object, Set<string>>();

// `in` first: a context can be a proxy that warns on reading a missing key.
export function rowLocalsOf(
  ctx: Record<string, unknown>
): RowLocals | undefined {
  return '__pithyRowLocals' in ctx
    ? (ctx.__pithyRowLocals as RowLocals)
    : undefined;
}

function callsLocal(expr: string, name: string): boolean {
  const escaped = name.replace(/\$/g, '\\$');
  return new RegExp(`(?<![\\w$.])${escaped}\\s*(\\?\\.\\s*)?\\(`).test(expr);
}

// Must not throw: a throw here reaches the loop's catch, which clears the list.
function describe(value: unknown): string {
  if (typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'object' && value !== null) return 'an object';
  if (typeof value === 'function') return 'a function';
  return String(value);
}

/**
 * Warns when a component prop in a kept `@for` row would now read differently.
 * Objects are skipped: a list can rebuild them on every write while the
 * component reads live values through them, as Studio's `PropEditor` does.
 */
export function watchStaleRowProp(
  ctx: Record<string, unknown>,
  site: object,
  tag: string,
  prop: string,
  expr: string,
  value: unknown,
  read: () => unknown,
  disposers: (() => void)[]
): void {
  const locals = rowLocalsOf(ctx);
  if (!locals || isSSRMode()) return;
  if (typeof value === 'function') return;
  if (typeof value === 'object' && value !== null) return;

  const used = [...locals].filter(([name]) => callsLocal(expr, name));
  if (used.length === 0) return;

  let subscribed = false;
  let queued = false;
  let disposed = false;

  const compare = () => {
    queued = false;
    if (disposed) return;
    let next: unknown;
    try {
      next = untrack(read);
    } catch {
      return;
    }
    if (Object.is(next, value)) return;
    let props = warned.get(site);
    if (!props) warned.set(site, (props = new Set()));
    if (props.has(prop)) return;
    props.add(prop);
    console.warn(
      `[PithyJS] <${tag} ${prop}="${expr}"> in an @for row still shows ` +
        `${describe(value)}, not ${describe(next)}: a component ` +
        `reads this value once, and a list write kept the row. Pass an ` +
        `accessor (${prop}="() => ${expr}") if the component accepts one, ` +
        `or use a track value that changes with the item.`
    );
  };

  const stop = effect(() => {
    for (const [, accessor] of used) accessor();
    if (!subscribed) {
      subscribed = true;
      return;
    }
    if (queued) return;
    queued = true;
    // Not inline: this effect can run between two loops' syncs in one flush.
    queueMicrotask(compare);
  });
  disposers.push(() => {
    disposed = true;
    stop();
  });
}
